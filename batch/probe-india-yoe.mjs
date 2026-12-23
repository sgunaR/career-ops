#!/usr/bin/env node
/**
 * Probe india-scan boards for years-of-experience (YOE) scrape / URL-filter signals.
 * Uses the same persistent Chrome profile as india-scan (local/india-scan/.browser-data).
 *
 *   node batch/probe-india-yoe.mjs
 *   node batch/probe-india-yoe.mjs --headless
 */
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_INDIA_ROOT = join(ROOT, 'local', 'india-scan');

const YOE_RE =
  /\b(\d{1,2})\s*[-–—]\s*(\d{1,2})\s*(?:yrs?|years?)\b|\b(\d{1,2})\s*\+?\s*(?:yrs?|years?)(?:\s+exp(?:erience)?)?\b|\b(\d{1,2})\s*to\s*(\d{1,2})\s*(?:yrs?|years?)\b/gi;

const URL_EXP_RE = /(?:minexp|maxexp|experience|exp=|yrs|yearsofexperience|f_E)/i;

function parseArgs(argv) {
  const out = { headless: false, indiaRoot: DEFAULT_INDIA_ROOT, keywords: ['devops engineer'] };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--headless') out.headless = true;
    else if (argv[i] === '--india-root' && argv[i + 1]) out.indiaRoot = argv[++i];
    else if (argv[i] === '--keywords' && argv[i + 1]) {
      out.keywords = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
    }
  }
  return out;
}

function extractYoeSnippets(text) {
  const hits = [];
  if (!text) return hits;
  for (const m of text.matchAll(YOE_RE)) hits.push(m[0]);
  return [...new Set(hits)].slice(0, 8);
}

async function main() {
  const args = parseArgs(process.argv);
  if (!existsSync(args.indiaRoot)) {
    console.error(`India scan root missing: ${args.indiaRoot}\nRun: node templates/india-scan/bootstrap.mjs`);
    process.exit(1);
  }

  const lib = join(args.indiaRoot, 'lib');
  const { loadIndiaScanConfig } = await import(pathToFileURL(join(lib, 'config.mjs')).href);
  const { getScraper, IMPLEMENTED_BOARDS } = await import(pathToFileURL(join(lib, 'registry.mjs')).href);
  const { newPage, closeBrowser, sleep } = await import(pathToFileURL(join(lib, 'browser.mjs')).href);
  const { LinkedInScraper } = await import(pathToFileURL(join(lib, 'scrapers', 'linkedin.mjs')).href);

  const config = loadIndiaScanConfig();
  const keywords = args.keywords;

  /** @type {Record<string, object>} */
  const report = {};

  const page = await newPage({ headless: args.headless });

  for (const board of IMPLEMENTED_BOARDS) {
    const scraper = getScraper(board, config);
    const entry = {
      board,
      status: 'ok',
      searchUrl: '',
      urlHasExpFacet: false,
      cardsSampled: 0,
      cardsWithYoeInText: 0,
      yoeSnippets: [],
      domHints: [],
      notes: [],
      blocked: false,
    };
    report[board] = entry;

    try {
      let searchUrl;
      if (board === 'linkedin') {
        const li = /** @type {InstanceType<typeof LinkedInScraper>} */ (scraper);
        searchUrl = li.guestUrl(keywords, 'India', 1);
      } else if (typeof scraper.buildSearchUrl === 'function') {
        searchUrl = scraper.buildSearchUrl(keywords, 1);
      } else {
        entry.status = 'skip';
        entry.notes.push('no buildSearchUrl');
        continue;
      }
      entry.searchUrl = searchUrl;
      entry.urlHasExpFacet = URL_EXP_RE.test(searchUrl);

      console.log(`\n[probe] ${board} → ${searchUrl}`);
      await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 90_000 });
      await sleep(board === 'foundit' ? 4000 : 2500);

      const title = await page.title();
      if (/access denied|just a moment|security check|cloudflare|blocked|captcha/i.test(title)) {
        entry.blocked = true;
        entry.notes.push(`page title: ${title.slice(0, 80)}`);
      }

      const sel = scraper.getJobListSelector?.() || 'body';
      try {
        await page.waitForSelector(sel.split(',')[0].trim(), { timeout: 15_000 });
      } catch {
        entry.notes.push('job list selector timeout');
      }

      const probe = await page.evaluate((listSel) => {
        const yoeRe =
          /\b(\d{1,2})\s*[-–—]\s*(\d{1,2})\s*(?:yrs?|years?)\b|\b(\d{1,2})\s*\+?\s*(?:yrs?|years?)(?:\s+exp(?:erience)?)?\b|\b(\d{1,2})\s*to\s*(\d{1,2})\s*(?:yrs?|years?)\b/gi;

        const domHints = [];
        for (const el of document.querySelectorAll(
          '[class*="exp" i], [class*="experience" i], [data-testid*="exp" i], [class*="yrs" i], span.experience, .exp, .experience'
        )) {
          const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
          if (t && t.length < 80 && /yrs?|years?|exp/i.test(t)) domHints.push(t.slice(0, 60));
        }

        const selectors = listSel.split(',').map((s) => s.trim()).filter(Boolean);
        let cards = [];
        for (const s of selectors) {
          const nodes = [...document.querySelectorAll(s)];
          if (nodes.length) {
            cards = nodes.slice(0, 15);
            break;
          }
        }
        if (!cards.length) {
          const links = [...document.querySelectorAll('a[href*="/job"]')].slice(0, 12);
          cards = links.map((a) => a.closest('article, li, div[class*="card" i], div[class*="tuple" i]') || a);
        }

        const samples = [];
        let withYoe = 0;
        for (const card of cards) {
          if (!card) continue;
          const text = (card.innerText || card.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 500);
          if (!text) continue;
          const hits = [...text.matchAll(yoeRe)].map((m) => m[0]);
          if (hits.length) withYoe++;
          samples.push({ text: text.slice(0, 220), hits });
        }

        const currentUrl = location.href;
        const filterLinks = [...document.querySelectorAll('a[href]')]
          .map((a) => a.getAttribute('href') || '')
          .filter((h) => /exp|experience|yrs|minexp|maxexp|year/i.test(h))
          .slice(0, 6);

        return {
          cardsSampled: samples.length,
          cardsWithYoe: withYoe,
          samples,
          domHints: [...new Set(domHints)].slice(0, 10),
          currentUrl,
          filterLinks,
        };
      }, sel);

      entry.cardsSampled = probe.cardsSampled;
      entry.cardsWithYoeInText = probe.cardsWithYoe;
      entry.urlHasExpFacet = entry.urlHasExpFacet || URL_EXP_RE.test(probe.currentUrl);
      for (const s of probe.samples) {
        for (const h of s.hits) entry.yoeSnippets.push(h);
      }
      entry.yoeSnippets = [...new Set(entry.yoeSnippets)].slice(0, 10);
      entry.domHints = probe.domHints;
      if (probe.filterLinks.length) entry.notes.push(`filter hrefs: ${probe.filterLinks.join(' | ')}`);

      const pct =
        probe.cardsSampled > 0 ? Math.round((probe.cardsWithYoe / probe.cardsSampled) * 100) : 0;
      entry.notes.push(`${probe.cardsWithYoe}/${probe.cardsSampled} cards matched YOE regex (${pct}%)`);
    } catch (err) {
      entry.status = 'error';
      entry.notes.push(String(err?.message || err).split('\n')[0]);
    }
  }

  await closeBrowser();

  console.log('\n=== YOE probe summary ===\n');
  const rows = [];
  for (const b of IMPLEMENTED_BOARDS) {
    const e = report[b];
    const scrapeCard =
      e.cardsWithYoeInText > 0 && e.cardsSampled > 0
        ? e.cardsWithYoeInText / e.cardsSampled >= 0.3
          ? 'strong'
          : 'partial'
        : 'weak';
    const urlFacet = e.urlHasExpFacet ? 'yes' : 'no';
    rows.push({
      board: b,
      card_yoe: scrapeCard,
      url_facet: urlFacet,
      yoe_pct: e.cardsSampled
        ? `${Math.round((e.cardsWithYoeInText / e.cardsSampled) * 100)}%`
        : '—',
      blocked: e.blocked ? 'yes' : '',
      snippets: e.yoeSnippets.slice(0, 3).join('; ') || '—',
    });
    console.log(`${b.padEnd(14)} card=${scrapeCard.padEnd(7)} url_facet=${urlFacet.padEnd(3)} ${e.notes[0] || ''}`);
    if (e.yoeSnippets.length) console.log(`  examples: ${e.yoeSnippets.slice(0, 5).join(', ')}`);
    if (e.domHints.length) console.log(`  dom: ${e.domHints.slice(0, 4).join(' | ')}`);
  }

  console.log('\n(JSON)');
  console.log(JSON.stringify({ keywords, rows, detail: report }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});