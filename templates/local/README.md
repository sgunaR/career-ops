# `local/` workspace (gitignored)

Pull-safe scripts and machine-specific tooling live here. Upstream career-ops ships templates under `templates/local/`; after clone run:

```bash
npm run bootstrap:local
# or: node templates/local/bootstrap.mjs
```

Pair with user-layer setup:

```bash
node doctor.mjs --json --init-templates --init-local
```

## Layout

| Path | Purpose |
|------|---------|
| `local/india-scan/` | India job boards (Naukri, LinkedIn, …) |
| `local/maintenance/` | Reset/cleanup scripts (inbox, reports, output) |
| `local/scanners/` | Multi-company scan wrappers + company harvest |
| `local/lib/` | Shared helpers (`company-classify`, `ai-classify`) |
| `local/parsers/` | Optional portal parser extras |
| `local/pipeline/` | Your pipeline drain / wave scripts (empty after bootstrap) |
| `local/cv/` | LaTeX/smallcaps CV tooling (optional; `templates/cv-smallcaps/` too) |
| `local/logs/`, `local/archive/` | Run logs and one-off scripts |
| `local/company-registry.yml` | Employer classification overrides (optional) |

**Stable entrypoints:** `node local/reset-all.mjs`, `node local/scan-companies.mjs`, etc. are thin stubs that delegate into the subfolders above — safe for the web UI and docs.

## Existing messy `local/`?

```bash
node templates/local/migrate-layout.mjs --dry-run
node templates/local/migrate-layout.mjs --yes
```

Then re-run `npm run bootstrap:local` to refresh shipped scripts.

## Data files created on bootstrap (if missing)

- `data/pipeline.md` — scan inbox
- `data/scan-history.tsv`, `data/scan-runs.tsv` — dedup / counters
- `data/companies.tsv` — employer directory (header only)
- `batch/tracker-additions/` — directory for merge-tracker TSVs