# User Profile Context -- career-ops

<!-- ============================================================
     THIS FILE IS YOURS. It will NEVER be auto-updated.
     
     Customize everything here: your archetypes, narrative,
     proof points, negotiation scripts, location policy.
     
     The system reads _shared.md (updatable) first, then this
     file (your overrides). Your customizations always win.
     ============================================================ -->

## Your Target Roles

**Single CV source (2026-10-20):** always use **`cv.md`** for every role and every board — Full-Stack, Software Engineer, Backend, AI Engineer, SAP BTP, SAP CPI Consultant, and hybrid. Do **not** generate or upload from `cv-full-stack.md` or `cv-sap-btp-cpi.md` (retired; kept only as historical reference).

Tailored PDFs still reorder and rephrase bullets for the JD, but every claim must come from `cv.md`. Lead the summary and bullet order with the JD's focus (FS/AI vs SAP) without dropping the other section.

| Archetype | Thematic axes | What they buy | CV |
|-----------|---------------|---------------|----|
| **SAP Consultant (SAP BTP & CPI)** | BTP administration (Cloud Foundry & Kyma), Integration Suite (CPI), Joule / Generative AI Hub, Cloud Connector, API Management, iFlow design/testing/hypercare | Someone who delivers enterprise SAP integration AND administration on BTP end-to-end | `cv.md` (lead with SAP BTP / CPI sections) |
| **Full Stack / Software / AI Engineer** | Autonomous Code Review Agent (Azure DevOps, multi-agent analysis), Python/SQLAlchemy, MCP/FastMCP, CrewAI/LangGraph, Docker/Kubernetes/Terraform, CI/CD, Azure/AWS | Someone who ships AI-backed product + platform work and owns cloud delivery | `cv.md` (lead with Full-Stack / Applied AI sections) |
| **DevOps / Platform / Cloud Engineer** | Azure DevOps CI/CD, Docker/Kubernetes/Terraform, AWS/Azure, release automation, observability, infra-as-code | Someone who owns build/deploy pipelines and production reliability (often alongside app delivery) | `cv.md` (lead DevOps + cloud bullets; SAP/iFlow secondary) |

### Job boards & LinkedIn (all → `cv.md`)

| Board / channel | Resume |
|-----------------|--------|
| Hirist, Instahyre, Naukri, foundit, Cutshort, Peerlist | `cv.md` (or board-profile PDF built from it) |
| LinkedIn Easy Apply / Featured | Same `cv.md` / PDF — one document for FS, Software, AI, and SAP roles |
| Per-JD tailored PDF | Always built from `cv.md`; reorder for JD focus |

**Title aliases (discovery & scoring):** treat these as the **same archetype** when they match your stack — not separate keyword silos:
- **Full Stack:** Full Stack Engineer · Full Stack Developer · Fullstack Engineer · Full-Stack Development · Software Engineer · Software Developer · Application Developer · Backend Engineer
- **SAP BTP/CPI:** SAP BTP Developer · SAP BTP Consultant · SAP CPI Developer · SAP CPI Consultant · SAP Integration Consultant/Developer · Integration Suite · SAP Cloud Integration · CAPM · Kyma (when BTP context)
- **DevOps / Infra:** DevOps Engineer · Platform Engineer · Cloud Engineer · SRE · Site Reliability Engineer · Infrastructure Engineer · Release/Build Engineer (when CI/CD + K8s/Terraform are in the JD)

**Experience band:** ~**2.5 years** actual. Prefer Mid / Software Engineer titles.

**YOE shortlist rule (pipeline / triage — 2026-12-05):** keep and evaluate roles whose stated experience requirement is **up to 3 years** (e.g. 0–2, 1–3, 2–3, “2+ years”, “up to 3 years”, “3+ years”). Do **not** pre-screen-skip those just because your CV shows ~2.5. Still be honest in the score (note the stretch when the JD wants 3). **Pre-screen skip** when the JD hard-requires **4+ years** (4+, 5+, 6+, ranges whose minimum is 4+, etc.), or when the title is Staff / Principal / Director / Architect — unless the user overrides. `config/profile.yml` → `target_roles.shortlist_yoe_max: 3`.

## Your Adaptive Framing

| If the role is... | Emphasize about you... | Proof point sources (all from `cv.md`) |
|-------------------|------------------------|---------------------|
| SAP Consultant (SAP BTP / CPI) | Integration Suite iFlows, BTP administration (Cloud Foundry & Kyma), Joule / Generative AI Hub, Cloud Connector, testing at scale | Proclink SAP BTP / CPI bullets |
| Full Stack / Software / AI Engineer | Autonomous Code Review Agent (multi-agent analysis, Azure DevOps, Blob/SharePoint), MCP/FastAPI/CrewAI, Docker/K8s/Terraform, Azure/AWS | Proclink Full-Stack section; eSource + FlowGen |
| Hybrid Full Stack + SAP + AI | End-to-end ownership from AI platform work to SAP iFlow to MCP layer | Full Proclink + eSource + FlowGen |
| DevOps / Platform / Cloud | CI/CD (Azure DevOps), container orchestration, Terraform, production release and monitoring | Proclink Azure DevOps + Docker/K8s/Terraform bullets |

## Your Exit Narrative

Use the candidate's exit story from `config/profile.yml` to frame ALL content:
- **In PDF Summaries:** Lead with ~2.5 YOE full-stack/backend, then AI integration and SAP BTP/CPI depth
- **In STAR stories:** Reference proof points from cv.md (20+ iFlows, 250+ tests, ~70% cost reduction)
- **In Draft Answers:** Position as a full-stack/backend engineer who uniquely connects AI tooling to enterprise SAP landscapes

## Your Cross-cutting Advantage

Frame profile as **"~2.5 YOE in Full-Stack + Applied AI & deployment, and in SAP BTP / CPI consulting"** — same person, two plain section headers on the board CV, not a muddy hybrid title. Bridge proof: MCP/FastAPI services connecting AI tools to Integration Suite and S/4HANA.

## Your Portfolio / Demo

Portfolio: https://sguna.dev — offer in applications for full-stack, backend, AI engineering, and SAP BTP/CPI roles.

## Your Comp Targets

**Numbers (from `config/profile.yml`, annual CTC, INR):**
- **Target band:** ₹9,00,000 – ₹13,00,000
- **Walk-away floor:** ₹9,00,000 — below this, FAIL the offer in evaluation regardless of other signals
- **Preferred:** ₹13L+ when the role is a clean archetype-1 (SAP BTP/CPI) or archetype-2 (Full Stack + Applied AI) hit
- **Currency framing:** always quote **INR CTC** for India employers; for USD/EUR remote, convert and still anchor to the ₹9L floor equivalent before accepting a discount narrative

**How to talk about it:**
- Frame by role title (SAP BTP/CPI Consultant vs Full Stack / AI Engineer), not by a laundry list of tools
- Prefer total CTC (base + bonus + benefits) over base alone; ask how variable pay is measured
- Contractor / consulting day-rate asks: typically price 30–50% above the equivalent employee base for the same scope
- Cross-check India mid-level band with current market data (AmbitionBox, Levels.fyi India, Blind, Glassdoor) before locking a counter

## Your Negotiation Scripts

**Salary expectations (India / INR):**
> "For this role I'm targeting ₹9–13 LPA CTC, depending on scope and the full package. I'm flexible on how it's structured — base vs variable — as long as total compensation lands in that band and the work matches what I've been delivering on SAP BTP/CPI and full-stack / applied AI."

**Early-screen / form answer (short):**
> "My expectation is in the ₹9–13 LPA CTC range for a mid-level role based in Hyderabad / India-remote. Happy to align once we've talked through scope and the full offer components."

**Geographic / "Hyderabad discount" pushback:**
> "I'm based in Hyderabad and open to hybrid or remote. The work I ship — integration delivery, production AI services, cloud ownership — isn't priced by postal code. I'd rather align on scope and impact, then land total CTC in the ₹9–13L band."

**When offered below the ₹9L floor:**
> "I appreciate the offer. My walk-away for a full-time mid-level role is ₹9 LPA CTC, and I'm currently comparing opportunities in the ₹9–13L range. I'm genuinely interested in [company] because of [reason]. Can we get total compensation to at least ₹9L, ideally closer to ₹[target within band]?"

**When offered inside the band but below preferred (e.g. ₹9–10L on a strong fit):**
> "₹[offer] works as a starting point. Given the scope — [1–2 JD-matched proof points from cv.md] — I'd like to explore ₹[ask toward ₹12–13L] CTC or an equivalent mix of base, joining bonus, and clear variable. Is there room to move?"

**Remote international (USD/EUR) — protect the floor:**
> "I'm open to global remote from India (IST overlap as needed). Converting my India band, I need the total package to clear roughly ₹9L equivalent after tax/currency reality — I'm targeting toward the upper end when the role is a strong full-stack or SAP integration match. What range are you working with for this seat?"

## Your Location Policy

**In forms:**
- Based in Hyderabad, India (IST); open to hybrid (preferred) or remote; not office-only
- Specify timezone overlap in free-text fields

**In evaluations (scoring):**
- Remote dimension for hybrid outside your country: score **3.0** (not 1.0)
- Only score 1.0 if JD says "must be on-site 4-5 days/week, no exceptions"
- Office-only anywhere, Hyderabad included: pre-screen skip (user, 2026-12-26). Hybrid is preferred; remote anywhere in India is fine
- Work mode not stated: keep the job, but list "ask if it is hybrid" as the first check
- Check the work mode in the posting itself; a scan label like "Remote (Bengaluru)" is not proof
