#!/usr/bin/env node
/**
 * India job board scanner — zero LLM cost, Playwright + persistent login.
 * Lives under local/india-scan/ (gitignored). Bootstrap from templates/india-scan/.
 *
 * Usage:
 *   node templates/india-scan/bootstrap.mjs
 *
 *   node local/india-scan/run.mjs --login naukri
 *   node local/india-scan/run.mjs --login linkedin
 *   node local/india-scan/run.mjs --login instahyre
 *
 *   # Health (selector canary)
 *   node local/india-scan/health.mjs
 *   node local/india-scan/run.mjs --health
 *   node local/india-scan/run.mjs --health --board cutshort
 *
 *   # One board
 *   node local/india-scan/run.mjs --board naukri --max-pages 3
 *   node local/india-scan/run.mjs --board hirist --max-pages 2 --dry-run
 *
 *   # All implemented boards
 *   node local/india-scan/run.mjs --all --max-pages 2
 *
 *   # Several boards (comma list)
 *   node local/india-scan/run.mjs --boards naukri,foundit,indeed-india --max-pages 2
 */
import { getBrowserContext, newPage, closeBrowser, openLoginPage, sleep } from './lib/browser.mjs';
import { createLock, isBlockedResult, runLimited } from './lib/page-stop.mjs';
import { loadIndiaScanConfig } from './lib/config.mjs';
import { getRemoteIndiaScraper, getScraper, mergeRemoteJobs, IMPLEMENTED_BOARDS, PLANNED_BOARDS } from './lib/registry.mjs';
import {
  buildFiltersFromPortals,
  filterJob,
  experienceLabelForJob,
  appendOffers,
  loadInboxDedupForWriters,
  loadKnownUrls,
  inboxDuplicateReason,
  inboxAdmit,
  recordScanHistory,
  recordScanRun,
  sortByFreshness,
  normalizeUrlKey,
} from './lib/pipeline.mjs';
import {
  clearInstahyreWorkexCache,
  instahyreJobIdFromUrl,
  enrichInstahyreJobsWithWorkex,
  enrichInstahyreJobsFromDetailPage,
} from '../../lib/instahyre-public-job.mjs';
import { resolveCutshortProfileTagList } from './lib/cutshort-profile-tags.mjs';

function printHelp() {
  console.log(`
India scan — Playwright discovery (zero LLM cost)

Login (once per board):
  node local/india-scan/run.mjs --login <board>
    boards: naukri | linkedin | instahyre | cutshort | foundit | hirist | indeed-india
    (planned / skipped: apna)

Health check (selector canary):
  node local/india-scan/run.mjs --health [--board <name>]

Scan one board:
  node local/india-scan/run.mjs --board naukri --max-pages 3
  node local/india-scan/run.mjs --board hirist --max-pages 2 --dry-run

Scan all implemented boards:
  node local/india-scan/run.mjs --all --max-pages 2

Scan a list:
  node local/india-scan/run.mjs --boards naukri,foundit,indeed-india --max-pages 2

Options:
  --board <name>       Single board (${IMPLEMENTED_BOARDS.join(' | ')})
  --boards a,b         Comma-separated boards
  --all                All implemented boards (${IMPLEMENTED_BOARDS.join(', ')})
  --max-pages <n>      URL pages for naukri/linkedin/foundit/indeed/hirist/peerlist (default: config max_pages).
                       Cutshort profile-tags uses cutshort_lazy_scroll_max_rounds, not this flag.
  --dry-run            Do not write pipeline / scan-history / scan-runs
  --login <board>      Open login page, save session, quit
  --health             Selector health check
  --help               Show this help

If you omit --board / --boards / --all, config.yml "boards" list is used.
`);
}

function parseArgs(argv) {
  const out = {
    help: false,
    health: false,
    dryRun: false,
    login: null,
    all: false,
    boards: [],
    maxPages: null,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') out.help = true;
    else if (a === '--health') out.health = true;
    else if (a === '--dry-run') out.dryRun = true;
    else if (a === '--all') out.all = true;
    else if (a === '--login' && argv[i + 1]) out.login = argv[++i].toLowerCase();
    else if ((a === '--board' || a === '--boards') && argv[i + 1]) {
      const raw = argv[++i];
      out.boards.push(...raw.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
    } else if (a === '--max-pages' && argv[i + 1]) {
      const n = Number(argv[++i]);
      if (!Number.isInteger(n) || n < 1) {
        throw new Error(`--max-pages must be a positive integer (got ${argv[i]})`);
      }
      out.maxPages = n;
    } else if (a.startsWith('-')) {
      throw new Error(`Unknown flag: ${a} (try --help)`);
    }
  }
  // de-dupe boards while preserving order
  out.boards = [...new Set(out.boards)];
  return out;
}

/** Boards that use category/role feeds instead of the keywords × max-pages loop. */
function boardSkipsKeywordLoop(board, config) {
  if (board === 'cutshort') {
    const mode = config.cutshort_scrape_mode || 'keywords';
    return mode === 'profile-tags' || mode === 'public-categories';
  }
  if (board === 'hirist' && (config.hirist_scrape_mode || 'keywords') === 'categories') return true;
  if (board === 'peerlist' && (config.peerlist_scrape_mode || 'keywords') === 'categories') return true;
  return false;
}

/** Resolve which boards to run. */
function resolveBoards(args, config) {
  const raw = args.all
    ? [...IMPLEMENTED_BOARDS]
    : args.boards.length
      ? args.boards
      : Array.isArray(config.boards) && config.boards.length
        ? config.boards.map((b) => String(b).toLowerCase())
        : [...IMPLEMENTED_BOARDS];
  const out = [];
  for (const name of raw) {
    const b = String(name).trim().toLowerCase();
    if (!b) continue;
    if (b === 'wellfound') {
      console.warn('⏭️  skip wellfound — removed from india-scan');
      continue;
    }
    if (!IMPLEMENTED_BOARDS.includes(b)) {
      if (PLANNED_BOARDS.includes(b)) console.warn(`⏭️  skip ${b} — not implemented yet`);
      else console.warn(`⏭️  skip unknown board: ${b}`);
      continue;
    }
    out.push(b);
  }
  return [...new Set(out)];
}

/** Offer shape matching scan.mjs writers (dashboard reads pipeline + scan-history). */
function normalizeOffer(job) {
  const source = job.source || 'india-scan';
  return {
    url: job.url,
    title: job.title,
    company: job.company || source || 'Unknown',
    location: job.location || '',
    source,
    salary: job.salary,
    experienceText: job.experienceText,
    note: (() => {
      const yrs = experienceLabelForJob(job);
      const base = `india:${source}`;
      return yrs ? `${base} | yrs: ${yrs}` : base;
    })(),
    postedAt: typeof job.postedAt === 'number' && Number.isFinite(job.postedAt) ? job.postedAt : undefined,
  };
}

/**
 * @param {object[]} jobs raw scraper rows
 * @param {object} ctx counters + sinks
 */
async function ingestScrapedJobs(jobs, ctx) {
  const { board, filters, dedup, perBoard, historyBuckets } = ctx;
  for (const job of jobs) {
    const offer = normalizeOffer(job);
    const reject = await filterJob(offer, filters);
    if (reject === 'title') {
      ctx.filteredTitle++;
      historyBuckets.title.push(offer);
      continue;
    }
    if (reject === 'location') {
      ctx.filteredLocation++;
      historyBuckets.location.push(offer);
      continue;
    }
    if (reject === 'age') {
      ctx.filteredAge++;
      historyBuckets.age.push(offer);
      continue;
    }
    if (reject === 'experience') {
      ctx.filteredExperience++;
      historyBuckets.experience.push(offer);
      continue;
    }
    const dup = await inboxDuplicateReason(offer, dedup);
    if (dup) {
      ctx.duplicates++;
      historyBuckets.dup.push(offer);
      continue;
    }
    await inboxAdmit(offer, dedup);
    if (!perBoard.has(board)) perBoard.set(board, []);
    perBoard.get(board).push(offer);
  }
}

async function runHealth(boards) {
  const { spawn } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const healthPath = fileURLToPath(new URL('./health.mjs', import.meta.url));
  const healthArgs = [healthPath];
  for (const b of boards) {
    healthArgs.push('--board', b);
  }
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, healthArgs, { stdio: 'inherit', cwd: process.cwd() });
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`health exit ${code}`))));
  });
}

async function main() {
  let args;
  try {
    args = parseArgs(process.argv);
  } catch (err) {
    console.error(err.message);
    printHelp();
    process.exit(1);
  }

  if (args.help) {
    printHelp();
    process.exit(0);
  }

  const config = loadIndiaScanConfig();

  if (args.login) {
    const known = [...IMPLEMENTED_BOARDS, ...PLANNED_BOARDS];
    if (!known.includes(args.login)) {
      console.error(`Unknown board for --login: ${args.login}`);
      console.error(`Known: ${known.join(', ')}`);
      process.exit(1);
    }
    try {
      // Verify the session actually took: after the login wait, reload the board's own search
      // page and reuse the same check `--health` uses (real cards + isLoggedIn markers), instead
      // of trusting an Enter press or (over the web app, which has no TTY to press Enter in) a
      // blind timer. Only possible for a board with a real scraper (not a PLANNED_BOARDS stub).
      const keywords = config.keywords?.[0]?.length ? config.keywords[0] : ['software engineer'];
      const verify = IMPLEMENTED_BOARDS.includes(args.login)
        ? (page) => getScraper(args.login, config).healthCheck(page, keywords)
        : undefined;
      const result = await openLoginPage(args.login, { headless: false, verify });
      console.log(`Session saved under local/india-scan/.browser-data/`);
      if (!result) console.log('Login complete — exiting. (No automatic check ran for this board.)');
      else if (!result.verified) console.log('Login saved, but not confirmed — run `--health --board ' + args.login + '` to check again after a moment.');
      else console.log('Login complete and verified — exiting.');
    } catch (err) {
      console.error(err);
      try {
        await closeBrowser();
      } catch {
        /* ignore */
      }
      process.exit(1);
    }
    process.exit(0);
  }

  const boards = resolveBoards(args, config);

  if (args.health) {
    try {
      await runHealth(boards);
      process.exit(0);
    } catch (err) {
      console.error(err.message || err);
      process.exit(1);
    }
  }

  const maxPages = args.maxPages ?? config.max_pages;
  console.log(`Boards: ${boards.join(', ')} | max-pages: ${maxPages}${args.dryRun ? ' | dry-run' : ''}`);

  const filters = await buildFiltersFromPortals();
  const dedup = await loadInboxDedupForWriters();

  let totalFound = 0;
  let filteredTitle = 0;
  let filteredLocation = 0;
  let filteredAge = 0;
  let filteredExperience = 0;
  let duplicates = 0;
  let scrapeErrors = 0;
  let boardsRun = 0;
  /** @type {ReturnType<normalizeOffer>[]} */
  const historyBuckets = { title: [], location: [], age: [], experience: [], dup: [] };
  /** @type {ReturnType<normalizeOffer>[]} */
  const toAdd = [];
  /** New offers per board, in scrape order: the cap is shared out fairly after every board ran. */
  const perBoard = new Map();
  /** Every job seen in earlier runs or by an earlier search of this one: paging stops among these. */
  const { knownUrls, urlKey } = await loadKnownUrls();
  const isKnown = (url) => knownUrls.has(urlKey(url));
  // Open the one shared browser first: boards then only add tabs to it.
  await getBrowserContext({ headless: config.headless });
  clearInstahyreWorkexCache();

  /** Boards overlap, but duplicate checks and these counters must see one batch at a time. */
  const lock = createLock();
  const ingest = (board, jobs) =>
    lock(async () => {
      const ctx = {
        board,
        filters,
        dedup,
        perBoard,
        historyBuckets,
        filteredTitle: 0,
        filteredLocation: 0,
        filteredAge: 0,
        filteredExperience: 0,
        duplicates: 0,
      };
      await ingestScrapedJobs(jobs, ctx);
      filteredTitle += ctx.filteredTitle;
      filteredLocation += ctx.filteredLocation;
      filteredAge += ctx.filteredAge;
      filteredExperience += ctx.filteredExperience;
      duplicates += ctx.duplicates;
      for (const job of jobs) knownUrls.add(urlKey(job.url));
    });

  /** Boards that threw: reported at the end, after the other boards' results are saved. */
  const failedBoards = [];
  /** Boards given up part-way because they refused two searches in a row. */
  const blockedBoards = [];
  const boardMinutes = new Map();
  const scanStarted = Date.now();
  try {
    const scanBoard = async (board, page) => {
      if (PLANNED_BOARDS.includes(board) && !IMPLEMENTED_BOARDS.includes(board)) {
        console.log(`⏳ skip ${board} — scraper not built yet`);
        return;
      }
      const scraper = getScraper(board, config);
      if (!scraper) {
        console.warn(`Unknown board: ${board}`);
        return;
      }
      const remoteScraper = getRemoteIndiaScraper(board, config);
      /**
       * City search, then the India-wide remote one. A city search that failed (blocked,
       * rate-limited) is not followed by more requests to the same board.
       */
      const withRemote = async (search) => {
        const city = await search(scraper, maxPages);
        if (!remoteScraper || city.errors?.length) return city;
        console.log(`  + India-wide remote`);
        const remote = await search(remoteScraper, Math.min(maxPages, config.remote_india_max_pages));
        return { jobs: mergeRemoteJobs(city.jobs, remote.jobs), errors: remote.errors };
      };
      boardsRun++;
      let refusals = 0;

      const instahyreDeferYoe =
        board === 'instahyre' && config.instahyre_fetch_yoe && Boolean(filters.experience?.enabled);
      /** @type {Map<string, object>} */
      const instahyreByUrl = instahyreDeferYoe ? new Map() : null;

      if (board === 'cutshort') {
        const mode = config.cutshort_scrape_mode || 'keywords';
        const ingestCutshort = async (jobs, errors) => {
          if (errors?.length) {
            scrapeErrors += errors.length;
            console.warn(`  warnings: ${errors.slice(0, 3).join('; ')}`);
          }
          totalFound += jobs.length;
          await ingest(board, jobs);
        };
        const useLazy = (config.cutshort_profile_scrape || 'lazy-scroll') === 'lazy-scroll';
        const scrollOpts = {
          lazyScroll: useLazy,
          maxScrollRounds: config.cutshort_lazy_scroll_max_rounds,
          scrollPauseMs: config.cutshort_lazy_scroll_pause_ms,
        };
        const { tags: profileTags, source: tagSource } = resolveCutshortProfileTagList(config);
        const combinedTags =
          config.cutshort_profile_tags_combined ||
          (() => {
            try {
              if (!config.cutshort_profile_jobs_url) return '';
              return new URL(config.cutshort_profile_jobs_url).searchParams.get('tags') || '';
            } catch {
              return '';
            }
          })();
        const findjobsPages =
          Number(config.cutshort_findjobs_max_pages) > 0
            ? Number(config.cutshort_findjobs_max_pages)
            : maxPages;

        if (mode === 'profile-tags' || mode === 'both') {
          if (config.cutshort_profile_each_category !== false && profileTags.length) {
            console.log(
              `\n━━ cutshort | ${profileTags.length} job categories (${tagSource}) · ${useLazy ? 'lazy-scroll each' : 'DOM each'} ━━`,
            );
            /** @type {Map<string, object>} */
            const dedup = new Map();
            for (const tag of profileTags) {
              console.log(`\n━━ cutshort | category: ${tag} ━━`);
              const { jobs, errors } = await scraper.scrapeProfileTag(page, tag, scrollOpts);
              for (const j of jobs) {
                if (j.url) dedup.set(j.url, j);
              }
              if (errors?.length) {
                scrapeErrors += errors.length;
                console.warn(`  warnings: ${errors.slice(0, 3).join('; ')}`);
              }
              await sleep(config.request_delay_ms || 0);
            }
            console.log(`[cutshort] ${dedup.size} unique jobs across categories`);
            await ingestCutshort([...dedup.values()], []);
          } else if (combinedTags && !useLazy && config.cutshort_profile_scrape === 'findjobs-api') {
            console.log(`\n━━ cutshort | combined categories (findjobs API) ━━`);
            const { jobs, errors } = await scraper.scrapeFindjobsByCombinedTags(page, combinedTags, {
              maxPages: findjobsPages,
              note: 'profile-combined-tags',
            });
            await ingestCutshort(jobs, errors);
          } else if (combinedTags || config.cutshort_profile_jobs_url) {
            const url = config.cutshort_profile_jobs_url || `${scraper.profileUrl}?tags=${encodeURIComponent(combinedTags)}`;
            console.log(`\n━━ cutshort | all selected categories (one feed, lazy-scroll) ━━`);
            const { jobs, errors } = await scraper.scrapeProfileLazyScroll(page, url, {
              ...scrollOpts,
              note: 'profile-combined-lazy',
            });
            await ingestCutshort(jobs, errors);
          } else if (profileTags.length) {
            for (const tag of profileTags) {
              console.log(`\n━━ cutshort | profile tag: ${tag} ━━`);
              const { jobs, errors } = await scraper.scrapeProfileTag(page, tag, scrollOpts);
              await ingestCutshort(jobs, errors);
              await sleep(config.request_delay_ms || 0);
            }
          }
        }
        if (
          (mode === 'public-categories' || mode === 'both') &&
          config.cutshort_public_categories?.length
        ) {
          for (const slug of config.cutshort_public_categories) {
            console.log(`\n━━ cutshort | public category: ${slug} ━━`);
            const { jobs, errors } = await scraper.scrapePublicCategory(page, slug);
            await ingestCutshort(jobs, errors);
            await sleep(config.request_delay_ms || 0);
          }
        }
      }

      if (board === 'hirist') {
        const mode = config.hirist_scrape_mode || 'keywords';
        const ingestHirist = async (jobs, errors) => {
          if (errors?.length) {
            scrapeErrors += errors.length;
            console.warn(`  warnings: ${errors.slice(0, 3).join('; ')}`);
          }
          totalFound += jobs.length;
          await ingest(board, jobs);
        };
        const cats = config.hirist_categories || [];
        if ((mode === 'categories' || mode === 'both') && cats.length) {
          console.log(
            `\n━━ hirist | ${cats.length} categories · loc=${config.hirist_location || 'India'} · minexp=${scraper.minExp} maxexp=${scraper.maxExp} posting=${scraper.postingDays} ━━`,
          );
          /** @type {Map<string, object>} */
          const dedup = new Map();
          for (const cat of cats) {
            console.log(`\n━━ hirist | category: ${cat} ━━`);
            const { jobs, errors } = await withRemote((s, pages) => s.scrapeCategory(page, cat, {
              maxPages: pages,
              requestDelayMs: config.request_delay_ms,
              isKnown,
            }));
            for (const j of jobs) {
              if (j.url) dedup.set(j.url, j);
            }
            if (errors?.length) {
              scrapeErrors += errors.length;
              console.warn(`  warnings: ${errors.slice(0, 3).join('; ')}`);
            }
            await sleep(config.request_delay_ms || 0);
          }
          console.log(`[hirist] ${dedup.size} unique jobs across categories`);
          await ingestHirist([...dedup.values()], []);
        }
      }

      if (board === 'peerlist') {
        const mode = config.peerlist_scrape_mode || 'keywords';
        const ingestPeerlist = async (jobs, errors) => {
          if (errors?.length) {
            scrapeErrors += errors.length;
            console.warn(`  warnings: ${errors.slice(0, 3).join('; ')}`);
          }
          totalFound += jobs.length;
          await ingest(board, jobs);
        };
        const roles = config.peerlist_categories || [];
        if ((mode === 'categories' || mode === 'both') && roles.length && scraper.scrapeRole) {
          console.log(
            `\n━━ peerlist | ${roles.length} role categories · india_only=${config.peerlist_india_only !== false} ━━`,
          );
          /** @type {Map<string, object>} */
          const dedup = new Map();
          for (const role of roles) {
            console.log(`\n━━ peerlist | role: ${role} ━━`);
            const { jobs, errors } = await scraper.scrapeRole(page, role, {
              maxPages,
              isKnown,
              isTooOld: (postedAt) => !filters.age(postedAt),
              requestDelayMs: config.request_delay_ms,
            });
            for (const j of jobs) {
              if (j.url) dedup.set(j.url, j);
            }
            if (errors?.length) {
              scrapeErrors += errors.length;
              console.warn(`  warnings: ${errors.slice(0, 3).join('; ')}`);
            }
            await sleep(config.request_delay_ms || 0);
          }
          console.log(`[peerlist] ${dedup.size} unique jobs across roles`);
          await ingestPeerlist([...dedup.values()], []);
        }
      }

      if (boardSkipsKeywordLoop(board, config)) {
        /* category/role feeds handled above (cutshort / hirist / peerlist) */
      } else for (const kwGroup of config.keywords) {
        const keywords = Array.isArray(kwGroup) ? kwGroup : [kwGroup];
        if (config.board_keyword_skip[board]?.includes(keywords.join(' ').toLowerCase())) continue;
        console.log(`\n━━ ${board} | ${keywords.join(' ')} | pages≤${maxPages} ━━`);
        const { jobs, errors } = await withRemote((s, pages) => s.scrapeSearch(page, {
          keywords,
          maxPages: pages,
          requestDelayMs: config.request_delay_ms,
          fetchInstahyreYoe: instahyreDeferYoe ? false : undefined,
          isKnown,
        }));
        refusals = isBlockedResult(errors) ? refusals + 1 : 0;
        if (errors.length) {
          scrapeErrors += errors.length;
          console.warn(`  warnings: ${errors.slice(0, 3).join('; ')}`);
        }
        totalFound += jobs.length;

        if (instahyreByUrl) {
          for (const job of jobs) {
            if (job.url) instahyreByUrl.set(job.url, job);
          }
        } else {
          await ingest(board, jobs);
        }
        if (refusals >= 2) {
          blockedBoards.push(board);
          console.warn(`\n⏭️  ${board} refused two searches in a row — skipping its remaining keywords this run`);
          break;
        }
      }

      if (instahyreByUrl && instahyreByUrl.size) {
        const uniqueJobs = [...instahyreByUrl.values()];
        // One request per job: only for new jobs whose title and place already fit, newest (highest id) first.
        const jobId = (j) => Number(instahyreJobIdFromUrl(j.url)) || 0;
        const fitting = uniqueJobs
          .filter(
            (j) =>
              !isKnown(j.url) && filters.title(j.title) && filters.location(j.location || '', j.url || '', j.title || ''),
          )
          .sort((a, b) => jobId(b) - jobId(a));
        const lookup = fitting.slice(0, config.instahyre_yoe_max_lookups);
        console.log(
          `\n[instahyre] YoE lookup for ${lookup.length} of ${fitting.length} new fitting job(s) (${uniqueJobs.length} unique)…`,
        );
        const answered = new Set();
        await enrichInstahyreJobsWithWorkex(lookup, {
          concurrency: config.instahyre_yoe_concurrency,
          pauseMs: config.instahyre_yoe_pause_ms,
          onAnswered: (job) => answered.add(job),
          onProgress: (done, total) => {
            if (done === total || done % 25 === 0) {
              console.log(`[instahyre] workex API ${done}/${total}`);
            }
          },
        });
        const missing = [...answered].filter((j) => !j.experienceText);
        if (missing.length && config.instahyre_yoe_page_fallback) {
          console.log(`[instahyre] reading YoE from job pages for ${missing.length} listing(s)…`);
          await enrichInstahyreJobsFromDetailPage(page, missing, {
            pauseMs: Math.max(config.instahyre_yoe_pause_ms, 600),
            onProgress: (done, total) => {
              if (done === total || done % 10 === 0) {
                console.log(`[instahyre] detail YoE ${done}/${total}`);
              }
            },
          });
        }
        // Without an answer a job would count as "experience out" for good. Leave it unrecorded for the next scan.
        const waiting = new Set(fitting.filter((j) => !answered.has(j)));
        if (waiting.size) {
          console.log(
            `[instahyre] ${waiting.size} new job(s) left for the next scan (${answered.size < lookup.length ? 'Instahyre is refusing lookups for now' : 'lookup limit per scan'})`,
          );
        }
        await ingest(board, uniqueJobs.filter((j) => !waiting.has(j)));
      }
    };

    await runLimited(boards, config.parallel_boards, async (board) => {
      const started = Date.now();
      let page;
      try {
        page = await newPage({ headless: config.headless });
        await scanBoard(board, page);
      } catch (err) {
        // Results are written once, after every board: one broken scraper must not drop the rest.
        scrapeErrors++;
        failedBoards.push(board);
        console.error(`\n❌ ${board} failed, continuing with the other boards:`, err);
      } finally {
        await page?.close().catch(() => {});
        boardMinutes.set(board, (Date.now() - started) / 60_000);
      }
    });
  } finally {
    await closeBrowser();
  }

  // Round-robin across boards until the cap: a board scraped first (Naukri, LinkedIn) must not
  // use up the whole allowance and starve the ones after it. Each board's own queue is sorted
  // freshest-and-priority-first (portals.yml priority_posting_age_hours), so within the cap the
  // last-24h postings win a slot over the 24-48h ones before undated/older postings are reached.
  const queues = await Promise.all(boards.map((b) => perBoard.get(b) ?? []).map((q) => sortByFreshness([...q], filters)));
  const offerCap = config.max_new_offers;
  if (offerCap == null) {
    while (queues.some((q) => q.length)) {
      for (const q of queues) {
        if (q.length) toAdd.push(q.shift());
      }
    }
  } else {
    while (toAdd.length < offerCap && queues.some((q) => q.length)) {
      for (const q of queues) {
        if (q.length && toAdd.length < offerCap) toAdd.push(q.shift());
      }
    }
  }
  const capped = offerCap == null ? toAdd : toAdd.slice(0, offerCap);
  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log(`India scan — ${new Date().toISOString().slice(0, 10)}`);
  console.log(`Boards run:            ${boardsRun} (${boards.join(', ')})`);
  console.log(`Max pages / keyword:   ${maxPages}`);
  console.log(`Time taken:            ${((Date.now() - scanStarted) / 60_000).toFixed(1)} min (${[...boardMinutes].map(([b, m]) => `${b} ${m.toFixed(1)}`).join(', ')})`);
  if (blockedBoards.length) console.log(`Cut short (refused):   ${blockedBoards.join(', ')}`);
  console.log(`Raw cards scraped:     ${totalFound}`);
  console.log(`Filtered (title):      ${filteredTitle}`);
  console.log(`Filtered (location):   ${filteredLocation}`);
  console.log(`Filtered (age):        ${filteredAge} (older than portals.yml max_posting_age_hours)`);
  console.log(`Filtered (experience): ${filteredExperience} (card YOE above band; portals.yml experience_filter)`);
  console.log(`Duplicates skipped:    ${duplicates} (same URL or same company+role)`);
  console.log(`New offers:            ${capped.length}`);
  const priorityKept = capped.filter((o) => filters.isPriority(o.postedAt)).length;
  console.log(`  of which fresh (within priority_posting_age_hours): ${priorityKept}`);
  for (const [b, q] of perBoard) {
    const kept = capped.filter((o) => o.source === b).length;
    console.log(`  ${b.padEnd(14)} ${String(kept).padStart(3)} kept of ${q.length} new`);
  }
  if (args.dryRun) console.log('(dry run — pipeline / dashboard not updated)');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

  const cappedKeys = new Set(
    await Promise.all(capped.map((o) => normalizeUrlKey(o.url))),
  );
  /** Passed filters but not written to pipeline (cap or round-robin). */
  const deferred = [];
  for (const q of perBoard.values()) {
    for (const o of q) {
      const k = await normalizeUrlKey(o.url);
      if (!cappedKeys.has(k)) deferred.push(o);
    }
  }

  const historyRows = await recordScanHistory(
  { ...historyBuckets, deferred },
  { dryRun: args.dryRun },
  );
  if (!args.dryRun && historyRows > 0) {
    console.log(`Scan-history: ${historyRows} new row(s) (filters, dupes, and/or capped-out matches).`);
  }

  await appendOffers(capped, { dryRun: args.dryRun });
  await recordScanRun(
    {
      boards: boardsRun,
      found: totalFound,
      filteredTitle,
      filteredLocation,
      filteredAge,
      filteredExperience,
      dupes: duplicates,
      newAdded: capped.length,
      errors: scrapeErrors,
    },
    { dryRun: args.dryRun },
  );

  if (!args.dryRun && capped.length > 0) {
    console.log('→ Visible in web dashboard: Pipeline inbox + What\'s New.');
    console.log('→ Review data/pipeline.md, then /career-ops pipeline for shortlisted URLs only.');
  }

  if (failedBoards.length) {
    console.error(`\n❌ Boards that failed: ${failedBoards.join(', ')} (results from the other boards were kept)`);
  }
  process.exit(failedBoards.length ? 1 : 0);
}

main().catch(async (err) => {
  console.error(err);
  try {
    await closeBrowser();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
