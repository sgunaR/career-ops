#!/usr/bin/env node
/**
 * Live LinkedIn people discovery using the india-scan Chrome login profile.
 *
 *   node local/india-scan/discover-people.mjs --json <<'EOF'
 *   {"searches":[{"company":"Acme","titleQuery":"SAP BTP","domain":"sap"}],"excludeSlugs":[],"maxPeople":12}
 *   EOF
 *
 * Or: --company Acme --title "SAP BTP" --domain sap --max 12
 *
 * Read-only. Never clicks Connect. Requires prior:
 *   node local/india-scan/run.mjs --login linkedin
 */
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { discoverPeopleWithChromeSession } from './lib/people-search.mjs';
import { BROWSER_DATA_DIR } from './lib/paths.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const out = {
    json: false,
    headless: true,
    maxPeople: 12,
    company: '',
    title: '',
    domain: 'sap',
    exclude: [],
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') out.json = true;
    else if (a === '--headed') out.headless = false;
    else if (a === '--headless') out.headless = true;
    else if (a === '--max' || a === '--maxPeople') out.maxPeople = Number(argv[++i]) || 12;
    else if (a === '--company') out.company = argv[++i] || '';
    else if (a === '--title') out.title = argv[++i] || '';
    else if (a === '--domain') out.domain = argv[++i] || 'sap';
    else if (a === '--exclude') out.exclude = String(argv[++i] || '').split(',').filter(Boolean);
    else if (a === '--help' || a === '-h') out.help = true;
  }
  return out;
}

async function readStdinJson() {
  if (process.stdin.isTTY) return null;
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return null;
  return JSON.parse(raw);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(`Usage:
  node local/india-scan/discover-people.mjs --json < input.json
  node local/india-scan/discover-people.mjs --company Acme --title "SAP BTP" --domain sap --json

Browser profile: ${BROWSER_DATA_DIR}
Login once: node local/india-scan/run.mjs --login linkedin`);
    process.exit(0);
  }

  if (!existsSync(BROWSER_DATA_DIR)) {
    const payload = {
      ok: false,
      needsLogin: true,
      error: `No browser profile at ${BROWSER_DATA_DIR}. Run: node local/india-scan/run.mjs --login linkedin`,
      people: [],
    };
    console.log(JSON.stringify(payload));
    process.exit(2);
  }

  let body = null;
  try {
    body = await readStdinJson();
  } catch (err) {
    console.log(JSON.stringify({ ok: false, error: `bad stdin json: ${err.message}`, people: [] }));
    process.exit(1);
  }

  const searches =
    body?.searches ||
    (args.company
      ? [{ company: args.company, titleQuery: args.title || 'Software Engineer', domain: args.domain }]
      : []);
  const companyTargets = body?.companyTargets;

  if (!searches.length && !companyTargets?.length) {
    console.log(JSON.stringify({ ok: false, error: 'no searches (pass stdin JSON or --company)', people: [] }));
    process.exit(1);
  }

  const result = await discoverPeopleWithChromeSession({
    searches: searches.length ? searches : undefined,
    companyTargets,
    minPerCompany: body?.minPerCompany,
    excludeSlugs: body?.excludeSlugs || args.exclude,
    maxPeople: body?.maxPeople || args.maxPeople,
    headless: body?.headless ?? args.headless,
    requestDelayMs: body?.requestDelayMs,
  });

  console.log(JSON.stringify(result));
  process.exit(result.ok === false || result.needsLogin ? 2 : 0);
}

main().catch((err) => {
  console.log(JSON.stringify({ ok: false, error: err?.message || String(err), people: [] }));
  process.exit(1);
});
