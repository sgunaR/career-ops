# Levels.fyi company seeds (git-tracked)

Public reference data for employer discovery. Safe to push to remote (unlike `data/`, which is gitignored).

| File | Description |
|------|-------------|
| `companies-full.tsv` | **65,077** company slugs from [Levels.fyi sitemap](https://www.levels.fyi/sitemaps/companies-sitemap.xml) |
| `companies-full.json` | Same data + metadata |
| `hyderabad-companies.tsv` | Hyderabad-focused subset (~130 rows: directory token + scan history + job board) |
| `hyderabad-open-jobs-employers.tsv` | **Stricter narrow list:** employers with Levels.fyi postings in Greater Hyderabad (best “office + apply” signal) |
| `hyderabad-levels-jobs.json` | Companies harvested from Levels `search-jobs` (`greater-hyderabad-area`) |
| `jobs-pages/` | Drop raw MCP `search-jobs` JSON here, then run `levels-fyi-harvest-hyderabad-jobs.mjs` |

## Refresh full list

```bash
node batch/levels-fyi-fetch-companies-sitemap.mjs
```

Writes here and mirrors to `data/levels-fyi/companies-full.*` for local tools.

## Refresh Hyderabad subset

```bash
node batch/levels-fyi-build-hyderabad.mjs
```

Sources: slug/name contains `hyderabad`, `data/scan-history.tsv` Hyderabad postings (mapped to Levels slugs), and `hyderabad-levels-jobs.json` when present.

For day-to-day targeting, prefer **`hyderabad-open-jobs-employers.tsv`** (Levels shows open roles in Hyderabad for these employers). The wider `hyderabad-companies.tsv` also includes small/local firms from scan history and slug heuristics.

**Not every row is a verified GCC office** — confirm on the employer careers page before `discover-ats` / apply.

### Grow the job-board harvest (CLI — same MCP as Cursor)

```bash
# Uses india-scan keywords (or portals title_filter) + Hyderabad location
npm run levels:search-jobs
npm run levels:search-jobs -- --dry-run
npm run levels:search-jobs -- --query "full stack engineer" --max-pages 3
```

Optional override: copy `templates/config/levels-fyi-search.example.yml` → `config/levels-fyi-search.yml`.

Writes `levels-search-companies.{json,tsv}`, raw pages under `jobs-pages/levels-search-*.json`, and **appends to `data/pipeline.md` + one `added` row per new URL in `data/scan-history.tsv`** when the **job title** matches **`portals.yml` `title_filter`** (same tracked roles as `npm run scan`). MCP `search-jobs` uses **`postedWithinDays: 10`** (cap; override in `config/levels-fyi-search.yml` cannot exceed 10). India scan and `npm run scan` keep `portals.yml` age rules. MCP keywords only discover candidates on Levels; they do not bypass title_filter. Re-ingest saved pages:

```bash
npm run levels:ingest-pipeline
```

Then:

```bash
node batch/levels-fyi-harvest-hyderabad-jobs.mjs
node batch/levels-fyi-build-hyderabad.mjs
```

Manual MCP path (still supported): save Cursor `search-jobs` JSON as `jobs-pages/page-*.json`, then run the harvest commands above.

## Make `npm run scan` grow the ATS net from the 65k list

Scan only hits **resolved ATS boards**, not raw company slugs. The 65k TSV is the **probe queue**.

**Default:** `npm run scan` runs **deep discover (~25 companies, resume)** then **scan.mjs** with `portals.yml` `tracked_companies_extra` → `discovered-tracked-companies.json`. Your `title_filter` and `location_filter` apply to every board.

**Deep discover** (after slug probes fail): Levels company page + corporate `/careers` guesses + optional search → harvest ATS URLs → probe with the full `providers/` layer (Workday included when a URL is found). Slug-only fast path: `npm run discover:levels-batch -- --shallow`.

```bash
npm run scan                          # deep discover +25, then scan all known boards
npm run scan -- --skip-discover       # scan only (no new probes)
npm run scan -- --discover-limit 40   # bigger discover batch this run
npm run scan -- --hyderabad           # probe Hyderabad subset instead of full 65k
npm run scan:core                     # scan.mjs only (no discover step)
npm run discover:levels-loop -- --limit 25 --max-batches 500   # overnight 65k walk
```

Manual discover (same as step 1 inside `npm run scan`):

```bash
npm run discover:levels-batch -- --resume --limit 25
```

Optional: `config/levels-ats-scan.yml` (copy from `templates/config/levels-ats-scan.example.yml`) to set `discover_limit_per_run`, `hyderabad_only`, etc. Unresolved companies log to `discover-unresolved.jsonl` (runtime — do not commit).

**On sgunaR fork:** `portals.yml` usually points `tracked_companies_extra` at `discovered-hyderabad-tracked-companies.json`. Prefer Hyderabad discover over the 65k loop unless you intentionally want a global walk. See [COLLABORATOR_SETUP.md](../../COLLABORATOR_SETUP.md).

**Expectations:** many of 65k still will not resolve (JS-only portals, no public URL, zero open jobs). A full walk takes **days** — loop with `discover:levels-loop` and watch `discover-batch-state.json`.

## Push to remote

```bash
git add seeds/levels-fyi/
git commit -m "Update Levels.fyi company seeds"
git push
```

Consider tracking **TSV only** if JSON size is an issue; both are included by default.