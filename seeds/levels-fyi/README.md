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

### Grow the job-board harvest (optional)

1. In Cursor, run Levels.fyi MCP `search-jobs` with `locationSlug: greater-hyderabad-area`, queries like `software engineer`, `devops`, `product manager`; page with `offset` / `nextOffset`, `limit: 25`.
2. Save each response under `seeds/levels-fyi/jobs-pages/page-*.json` (must include a top-level `jobs` array).
3. `node batch/levels-fyi-harvest-hyderabad-jobs.mjs` → `hyderabad-levels-jobs.json`
4. Re-run `node batch/levels-fyi-build-hyderabad.mjs` and regenerate `hyderabad-open-jobs-employers.tsv` (or filter TSV where `sources` contains `levels-jobs`).

## Make `npm run scan` use the full Levels list (batched)

Scan only hits **resolved ATS boards**, not raw company names. The 65k TSV is the **probe queue**:

```bash
# Repeat until offset reaches 65k (resume continues automatically)
node batch/levels-fyi-discover-batch.mjs --limit 200
node batch/levels-fyi-discover-batch.mjs --resume --limit 200
```

Writes `discovered-tracked-companies.json`. In `portals.yml` (uncomment when ready):

```yaml
tracked_companies_extra: seeds/levels-fyi/discovered-tracked-companies.json
```

Then `npm run scan` merges those boards with your normal `tracked_companies` and applies `title_filter` / `location_filter` (Hyderabad, India, etc.).

**Expectations:** most of 65k will **not** resolve (no public GH/Lever/Ashby slug, or zero open jobs). Workday needs manual hints — batch skips Workday. A full run takes **days** of probing; start with `--limit 50` and watch `discover-batch-state.json`.

## Push to remote

```bash
git add seeds/levels-fyi/
git commit -m "Update Levels.fyi company seeds"
git push
```

Consider tracking **TSV only** if JSON size is an issue; both are included by default.