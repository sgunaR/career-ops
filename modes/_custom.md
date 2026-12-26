# Custom Instructions -- career-ops

<!-- ============================================================
     THIS FILE IS YOURS. It will NEVER be auto-updated.
     Procedural rules only — no factual claims about experience.
     ============================================================ -->

## House Rules

- Prefer Cursor Agent on this repo for evaluations (Cursor Pro + Auto). Do not route the main workflow through OpenCode/OpenRouter unless I ask.
- **No Gemini for pipeline:** do not use `gemini-eval.mjs` or `GEMINI_API_KEY` for inbox drain or bulk scoring — I only pay for Cursor. Prep scripts (`local/pipeline-drain.mjs`) may extract JDs only; A–G reports + PDFs run via `/career-ops pipeline` in Cursor.
- **Pipeline waves:** process Pending in waves of **~20** URLs at a time (context + cost stay sane). When a wave finishes, **immediately start the next wave** until Pending is empty — do not stop after one wave unless I say stop. I may still trim the inbox by hand before a run.
- **Single CV (2026-10-20):** always use **`cv.md`** for Full-Stack, Software Engineer, Backend, AI Engineer, SAP BTP, SAP CPI Consultant, and hybrids. Never pick `cv-full-stack.md` or `cv-sap-btp-cpi.md` for new PDFs or board uploads (those files are retired). Tailor by reordering/rephrasing from `cv.md` only — lead with SAP bullets for SAP titles, Full-Stack/AI bullets for software/AI titles. Never "Track A/B" labels.
- **Board + LinkedIn uploads:** Hirist / Instahyre / Naukri / LinkedIn → same `cv.md` (or PDF built from it).
- Experience band: **~2.5 years** actual; prefer Mid / Software Engineer. **Shortlist YOE up to 3 years** (keep 0–3 / “up to 3” / “3+” asks for eval). Pre-screen-skip **4+ YOE** hard requirements and Staff / Principal / Manager / Architect unless I override (`shortlist_yoe_max: 3` in profile.yml).
- Below 4.0/5: recommend against applying unless I give a specific reason.
- SAP-only discovery experiment is **ended** — use the broad title_filter + india-scan keywords again.
- **India-board JD extract = saved Chrome profile (2026-10-31):** For Naukri / LinkedIn / Instahyre / Foundit / Hirist / Cutshort / Peerlist / Wellfound / Indeed-India URLs in `/career-ops pipeline` (and auto-pipeline), **do not** mark `[!]` or fall back to bare WebFetch first. Extract with the persistent india-scan browser session (already logged into those boards):

  ```bash
  node local/india-scan/extract-jd.mjs "<url>" [more urls...]
  ```

  Profile dir: `local/india-scan/.browser-data` (same as `node local/india-scan/run.mjs --login <board>`). Needs headed Chrome + `all` permissions when the sandbox blocks the channel. One process at a time — never parallelize workers against that shared profile (Playwright lock + cookie contamination). After JD text is on disk, evaluation of *already-extracted* JDs may still fan out in parallel. Only leave `[!]` if extract-jd reports `blocked: true`, login wall, or empty JD after a real profile attempt. Re-login when needed: `node local/india-scan/run.mjs --login naukri` (etc.).

- **Applying never uses the scan profile (2026-12-25):** `local/india-scan/.browser-data` is for scanning and JD extraction only. The web app's Apply button opens a blank browser each time.

- **No-CLI-login fallback for bulk pipeline processing (2026-09-27, amended 2026-10-31):** I don't run `claude login`, so `batch/batch-runner.sh` is not available. For large inbox waves: (1) **sequentially** run `extract-jd.mjs` over Indian-board / login-walled Pending URLs using the saved profile above; (2) cheap title/YOE pre-screen; (3) then dispatch parallel Agent subagents **only on URLs that already have JD text** (or open ATS boards that don't need the profile). Those eval workers may use WebFetch for employer/ATS corroboration and must mark `**Verification:** unconfirmed (parallel subagent, …)` when they skip live browser liveness — but they must **not** re-open the india-scan profile. Trigger phrase still works: **"Process the pipeline inbox using parallel subagents (no CLI login available)."**

## Custom Workflows

### CV output — smallcaps LaTeX is the default (2026-10-31)

**House default:** every auto-CV after evaluation (score ≥ `auto_pdf_score_threshold`) and every `/career-ops pdf` uses **smallcaps LaTeX → PDF** (not `.tex` only):

```bash
node local/make-cv.mjs <payload.json> --company <slug> [--jd jds/…] [--report NNN] [--keywords "…"]
# builds .tex, fact-gates, compiles PDF with repo `./tectonic`, registers with --report
```

Artifact: `output/cv-{candidate}-{company}-{date}.pdf` (smallcaps). Tracker PDF column = that file.

(`local/cv-template.smallcaps.tex` — seeded via `node templates/cv-smallcaps/bootstrap.mjs`. Engine: `node install-latex-engine.mjs` once.)

`config/profile.yml` → `cv.output_format: latex` must stay set. **Do not** fall back to `templates/cv-template.html` / `build-cv-html.mjs` for keepers unless I explicitly ask for `html` or `both` in chat.

| Key | This profile |
|-----|----------------|
| `cv.output_format` | **`latex`** (smallcaps) — not `html` |
| `auto_pdf_score_threshold` | **4.0** — below → report only, PDF ❌ |

**Routing (same as `modes/auto-pipeline.md` Step 3):**

- `latex` (default here) → `local/make-cv.mjs` / smallcaps
- `html` → only if I ask → `modes/pdf.md` (`build-cv-html.mjs` + `generate-pdf.mjs`)
- `both` → only if I ask → html then latex (tracker PDF column = HTML PDF)
- `text` → `modes/text.md` (markdown only; never a PDF)

Parallel eval subagents: same rule — read `cv.output_format` and build **smallcaps**, never the old HTML template by habit.

**Smallcaps payload shape (binding — matches the full board CV):**

1. Start from **`local/cv-payload-base.json`** (full `cv.md` experience). Company-specific `local/cv-payload-*.json` clones are fine when they still pass completeness.
2. Tailor **only** `summary` + `competencies` (+ Proclink bullet *order*: SAP-first for SAP titles, Full-Stack/AI-first otherwise). **Never drop or merge experience bullets** to reuse an old HTML payload. Tightening wording inside a bullet is OK (Naukri word-count).
3. **Skills on the PDF:** keep **5–15** keywords (Naukri/board ATS). Full inventory stays in `cv.md` for evaluation — do not dump every `cv.md` skill onto the PDF.
4. **Naukri phrasing:** prefer `multiagent`, `file system`, `evaluation loops`, `CPI flows` (not bare `iFlows` / `eval` / `filesystem` / hyphenated multi-* that Naukri flags). No personal pronouns (`them`/`I`/`my`). Vary verbs (`built`/`designed`/`report` overuse). Bold key metrics/tech (~10%). **2 pages is OK** for this profile — do not force 1 page.
5. **Forbidden:** converting `output/cv-*.json` / HTML-template payloads into smallcaps (those are abbreviated). **Forbidden:** the short example stubs in `local/cv-payload-*.example.json` as a keeper CV.
6. `node local/make-cv.mjs` **hard-fails** if any employer has fewer experience bullets than `cv.md`; skill-token gaps are warnings only.

**Always (any format):**

1. Base CV is **`cv.md`**. Read `config/profile.yml` + `modes/_profile.md`. Never invent skills/metrics. No `cv-full-stack.md` / `cv-sap-btp-cpi.md`.
2. Re-read `cv.md` every generation. Every employer stays in `experience` with **every** bullet from `cv.md`. SAP-first vs FS/AI-first by JD title. India → A4 when on the HTML path.
3. Archive JD to `jds/{slug}.md`; run `jd-skill-gap.mjs` before drafting.
4. After every report: `node merge-tracker.mjs`. Register PDFs with `--report` / `register-pdf.mjs --mark`.

### LinkedIn network tracker (long-term relationships)

Use the web **Network** page (`/network`) — four tabs:

1. **My connections** — reads local `data/Connections.csv`. Group by domain lanes (**SAP primary**, Full-Stack, AI, DevOps, Cybersecurity). Prefer **Junior → Senior** craft peers who’ll actually connect/refer — not Directors/VPs. Titles vary by JD; match the domain, not one exact title.
2. **Suggest** — live 2nd-degree people at funnel companies via the same india-scan LinkedIn Chrome profile as job scraping (`local/india-scan/.browser-data`, `--login linkedin`). Free — no Brave key. Excludes Connections.csv; photos from the page / unavatar; Save prospect optional. Never auto-sends invites.
3. **Pending / withdraw** — track invites you sent; after **14 days** unanswered, withdraw on LinkedIn sent-invites UI, then mark withdrawn here.
4. **Relationship board** — stage board for long-term nurture → referral-ready.

Stored in `data/network.md` (local PII). Never auto-message. Distinct from `/followups` and `contacts.tsv`.

### Apply route tag (2026-12-26)

Every evaluation gets one tag saying how to apply. After `node merge-tracker.mjs` (it needs the tracker row), run:

```bash
node local/referral-tag.mjs --report NNN [--large] [--ats workday] --write
```

It saves `**Apply route:**` in the report header and `Route: …` in the tracker note. Show the tag in the summary table I get after a run.

| Tag | When | What I do |
|-----|------|-----------|
| **Refer first** | 4.0+ and I have a connection there, or it applies through Workday or Greenhouse, or it is a large employer | Ask someone, wait **at most 3 days**, then apply anyway. If the job closes sooner, apply now |
| **Apply + refer** | 4.0+ everywhere else | Apply today, then ask someone, giving the job ID and the email I applied with |
| **Apply directly** | Below 4.0, an agency handles it, or the employer is hidden | No referral effort |
| **Do not apply** | Below 3.0 | Nothing |

- `--large`: pass it when the employer is big enough to run an employee referral programme (your judgement; roughly 1,000+ staff).
- `--ats`: pass it when you know which system the Apply button leads to and the report URL is only a job board.
- Never reapply or use a second email to get a referral. The invite itself still carries no referral ask (see Daily Referral Connects); ask after they accept.

**Referral message style (2026-12-26):** every referral message names the exact role and the employer's job ID when known, gives experience and degree in one line, asks for the referral, says the resume is attached, then lists three results with a number each, the job link and my portfolio. The points live in `referral_message` in `config/profile.yml` and every number must be in `cv.md`. The connection note is the same for everyone (`connection_note` there): it names no job and asks for nothing.

**Referral in the pipeline:** the four route tags (Refer first, Apply + refer, Apply directly, Do not apply) are only labels on Evaluated jobs. **Referral asked** is a tab that only I fill, from the status dropdown; never move a job there unless I say I asked. It is the `Referral asked YYYY-MM-DD` note on an Evaluated row, not a tracker status. Once I apply, the job is simply Applied. When I say I asked for a referral, run `node set-status.mjs --row <tracker#> --keep-status --note "Referral asked YYYY-MM-DD"`.

### Daily Referral Connects (tactical — separate from Network)

Evaluations tell you *whether* to apply; **Referrals** tells you *who* to connect with today at funnel employers.

**Three different artifacts — do not merge the workflows:**

| File / UI | Purpose |
|-----------|---------|
| **`/referrals`** + `node referral-daily.mjs` | **Daily ritual:** rotates 2 apply-funnel companies (Evaluated ≥ 4.0), discovers fresh 2nd-degree peers, logs invite status in `data/referral-connects.md`. |
| `data/referral-outreach.md` | Static company-wise queue + manual LinkedIn search links (refresh from tracker after new evaluations). |
| `data/network.md` + **Network** | Optional long-term relationship board (prospect → referral-ready). |
| `data/Connections.csv` | Your existing 1st-degree export — warm intros / “already connected” filter only; **not** the daily queue. |

**Daily loop (binding):**

1. `node referral-daily.mjs plan` — see today’s rotation (2 companies).
2. `node referral-daily.mjs run` — or web **Referrals → Run today’s radar** (needs `node local/india-scan/run.mjs --login linkedin`).
3. Discovery aims for **≥3 mid-level IC peers per company** (Junior–Senior/Lead; founders/CEO/recruiter auto-skipped). Mark **Invited** / **Skip** / **Connected** in Referrals. **Fill funnel** on `/referrals` or `node referral-daily.mjs fill` for all Evaluated ≥4.0 employers.
4. **No referral ask** on the invite. Optionally **Save prospect** on Network only if you want long-term nurture.
5. Formal apply still via `apply` / tracker; referrals complement recruiter paths.

Never auto-send LinkedIn invites or messages from scripts.

### Ordered daily wave (fast path)

Canonical playbook: `docs/portal-expansion-plan.md` (numbered steps 1–14: setup → discover → run → shortlist → evaluate → CV → apply → contacts → cover letter → track). Board-by-board detail and regression lanes: `docs/portal-expansion-reference.md`. The web app mirrors the same steps under `/local`; after changing a `/local` page run `node local/restore-dashboard-local.mjs --sync`.

```text
1. India boards (₹0)     → one board first, not --all
2. Career pages + remote (₹0) → npm run scan  (or --company for careers-only)
3. Shortlist (optional) → data/pipeline.md — then pipeline waves of ~20 until empty
4. /career-ops pipeline  → fit vs profile (paid)
5. Keepers               → pdf → apply (stop before Submit) → email/contacto → set-status Applied
6. Referral connects      → /referrals or node referral-daily.mjs run (daily queue → data/referral-connects.md)
7. Network (optional)     → long-term nurture in data/network.md; ask referral only when referral-ready
```

### india-scan (Phase 3b — low / zero LLM cost)

Indian boards use **local Playwright scripts** in `local/india-scan/` (gitignored — safe on `git pull`).

Implemented: naukri, linkedin, instahyre, cutshort, foundit, hirist, indeed-india, peerlist, wellfound. Deferred: apna.

```bash
node templates/cv-smallcaps/bootstrap.mjs # once / after CV seed updates (required for PDF gen)
node templates/india-scan/bootstrap.mjs   # once / after india-scan template updates
npm run verify:india                      # health canary (like verify-portals)
node local/reset-scan-inbox.mjs --yes     # optional: wipe discovery inbox/history (keeps reports)
node local/reset-evaluations.mjs --yes    # optional: wipe reports + tracker (keeps discovery)
# Multi-company (never edit scan.mjs): node local/scan-companies.mjs SAP,Himalayas
node local/india-scan/run.mjs --login naukri
node local/india-scan/run.mjs --login linkedin

# Daily: India first (audit 2026-12-01: naukri+instahyre+cutshort ≈ 65% kept; LinkedIn/Wellfound/Peerlist throttled by 24h age + rate limits)
node local/india-scan/run.mjs --boards naukri,instahyre,cutshort --max-pages 1
# Full rotation: node local/india-scan/run.mjs --all --max-pages 1  (see local/india-scan/title-coverage-report.md)
# Optional slow boards: peerlist, wellfound, linkedin — after primary trio
npm run scan

# Review data/pipeline.md  |  web UI: cd web && npm run dev
# /career-ops pipeline     # shortlisted URLs only (paid)
```

1. India boards — **one board**, **list**, or **all**, with `--max-pages N`.
2. `npm run scan` for remote aggregators + tracked career pages (or `--company` for careers-only).
3. Shortlist in `data/pipeline.md`.
4. `/career-ops pipeline` only for picks (paid step).
5. Keepers → pdf → apply assist → email/contacto → `set-status Applied`.

Filters: **balanced** title_filter + india-scan keywords — Full Stack (developer/engineer variants), Software/Backend, DevOps/Platform/Cloud/SRE, AI, and **SAP BTP/CPI** (consultant **and** developer spellings). See `portals.yml` `title_filter` and `local/india-scan/config.yml`. YOE/skills still need `/career-ops pipeline`.

### company-careers

When I paste a new company careers URL:

1. Detect ATS (Workday / Greenhouse / Ashby / Lever / SuccessFactors / other).
2. If supported → add to `tracked_companies` in `portals.yml` with the right `provider` / `api`.
3. If not → offer local parser or agent-only handling.
4. Validate with `node validate-portals.mjs --file portals.yml`.
5. Prefer `node scan.mjs --company <Name>` to verify without a full remote sweep.
6. **Do not add companies to `tracked_companies` unless I ask** — default monitored set is remote boards + SAP + India (india-scan).

## Output Preferences

- After scans: lead with new-offer count, then top matches by title fit (Full Stack / Backend / AI / SAP BTP–CPI), then known flaky sources (EchoJobs 403, Remote.co 403, Muse timeouts, Hubstaff freelance noise, Peerlist/Wellfound need login).
- Reports: score + one-line verdict first; keep YOE framing at ~2.5 years actual, and note when the JD asks for up to 3 (eligible stretch) vs 4+ (skip).

## Off-Limits

- Never auto-submit an application.
- Never put personalization into `modes/_shared.md` or other system-layer files.
- Never fabricate CV claims; keywords reformulate only from `cv.md` / profile / article-digest.
