# local-reset (pull-safe cleanup scripts)

Gitignored operational scripts live under `local/maintenance/` after bootstrap (entry stubs stay at `local/*.mjs`). They wipe discovery
inbox, scan history, reports, tracker, and generated PDFs — never `cv.md`, profile, or board logins.

```bash
node templates/local-reset/bootstrap.mjs
```

| Script | Role |
|--------|------|
| `reset-scan-inbox.mjs` | `pipeline.md`, `scan-history.tsv`, `scan-runs.tsv` (+ optional portal health / liveness temps) |
| `reset-evaluations.mjs` | `reports/`, `applications.md`, optional `batch/tracker-additions/`, `output/` |
| `reset-all.mjs` | Both of the above (default: also clears `output/` PDFs) |
| `clean-liveness-temps.mjs` | `batch/liveness-*.txt` only |

Prefer `--dry-run` before `--yes`. The web **Setup → Maintenance** buttons call the same scripts via `/api/local-tools/run`.

Full flag list: `docs/portal-expansion-reference.md` §7.5–7.5b and `web/src/lib/local-data-inventory.ts`.