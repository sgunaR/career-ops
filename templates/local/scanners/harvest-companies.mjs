#!/usr/bin/env node
/**
 * local/harvest-companies.mjs — upsert data/companies.tsv from scan discoveries.
 *
 * Reads data/scan-history.tsv + data/pipeline.md, classifies via
 * local/company-registry.yml + heuristics (zero LLM).
 *
 * Usage:
 *   node local/harvest-companies.mjs
 *   node local/harvest-companies.mjs --dry-run
 *   node local/harvest-companies.mjs --summary
 *   node local/harvest-companies.mjs --no-ai     # skip the AI-assist fallback pass
 *   node local/harvest-companies.mjs --cli cursor  # force CLI (else CAREER_OPS_CLI / .env / Config)
 */
import {
  collectSightings,
  classifyCompany,
  isJunkEmployerName,
  loadRegistry,
  readCompaniesTsv,
  writeCompaniesTsv,
  mergeRows,
  upgradeUnknownHeuristics,
  COMPANIES_PATH,
  REGISTRY_PATH,
} from '../lib/company-classify.mjs';
import { classifyUnknownWithAI } from '../lib/ai-classify.mjs';

function parseArgs(argv) {
  const out = { dryRun: false, summary: false, help: false, noAi: false, aiOnly: false, cli: null };
  const args = argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--dry-run') out.dryRun = true;
    else if (a === '--summary') out.summary = true;
    else if (a === '--no-ai') out.noAi = true;
    else if (a === '--ai-only') out.aiOnly = true;
    else if (a === '--cli') out.cli = args[++i] ?? null;
    else if (a.startsWith('--cli=')) out.cli = a.slice('--cli='.length);
    else if (a === '--help' || a === '-h') out.help = true;
    else throw new Error(`Unknown arg: ${a}`);
  }
  return out;
}

function printHelp() {
  console.log(`
local/harvest-companies.mjs — build/update data/companies.tsv from scans

  node local/harvest-companies.mjs
  node local/harvest-companies.mjs --dry-run
  node local/harvest-companies.mjs --summary   # after harvest, print kind roll-up
  node local/harvest-companies.mjs --no-ai     # skip the AI-assist fallback pass
  node local/harvest-companies.mjs --ai-only   # re-run AI on existing unknowns only
  node local/harvest-companies.mjs --cli <id>  # claude|cursor|opencode|codex|… (else CAREER_OPS_CLI)

Sources: data/scan-history.tsv + data/pipeline.md
Registry: local/company-registry.yml
AI fallback: for companies still "unknown" after the registry + heuristics,
uses the CLI you configured (CAREER_OPS_CLI / .env / web Config / --cli) —
not a hardcoded probe list. Caches confident results into
local/company-registry.yml. See local/lib/ai-classify.mjs.
`);
}

async function main() {
  const args = parseArgs(process.argv);
  if (args.help) {
    printHelp();
    return;
  }

  const { byAlias } = await loadRegistry(REGISTRY_PATH);
  const sightings = args.aiOnly ? new Map() : await collectSightings();
  const existing = readCompaniesTsv(COMPANIES_PATH);
  // Drop junk placeholder rows from anonymous boards
  for (const [k, row] of [...existing.entries()]) {
    if (k === '?' || isJunkEmployerName(row.display_name)) existing.delete(k);
  }
  const today = new Date().toISOString().slice(0, 10);

  // Rebuild so registry aliases collapse onto canonical keys
  /** @type {Map<string, any>} */
  const nextMap = new Map();
  let created = 0;
  let updated = 0;

  for (const [, sight] of sightings) {
    if (!sight.displayName || sight.displayName.trim() === '?') continue;
    const classified = await classifyCompany(
      {
        displayName: sight.displayName,
        titles: [...sight.titles],
        sources: [...sight.sources],
      },
      byAlias,
    );

    const dates = sight.dates.length ? sight.dates.sort() : [today];
    const first = dates[0];
    const last = dates[dates.length - 1];
    const titles = [...sight.titles].slice(0, 5);

    /** @type {any} */
    const next = {
      company_key: classified.company_key,
      display_name: classified.display_name,
      company_kind: classified.company_kind,
      sap_role: classified.sap_role,
      confidence: classified.confidence,
      sources: [...sight.sources].sort().join('|'),
      first_seen: first,
      last_seen: last,
      sample_titles: titles.join('|'),
      notes: classified.notes || '',
    };

    const prev = nextMap.get(classified.company_key) || existing.get(classified.company_key);
    if (!prev) {
      nextMap.set(classified.company_key, next);
      created += 1;
    } else {
      nextMap.set(classified.company_key, mergeRows(prev, next));
      updated += 1;
    }
  }

  // Keep prior rows not superseded by a canonical registry key this run
  for (const [k, row] of existing) {
    if (nextMap.has(k)) continue;
    const reg = byAlias.get(k);
    if (reg && nextMap.has(reg.aliases[0])) continue; // collapsed alias
    nextMap.set(k, row);
  }

  // AI-assist fallback: only for rows the registry + heuristics still call
  // "unknown", and only if not disabled. See local/lib/ai-classify.mjs for
  // the full contract (never guesses, always cheap-to-skip, caches results).
  let heuristicsUpgraded = 0;
  for (const [key, row] of nextMap) {
    const up = upgradeUnknownHeuristics(row);
    if (up.company_kind !== row.company_kind) {
      nextMap.set(key, up);
      heuristicsUpgraded += 1;
    }
  }
  if (heuristicsUpgraded) {
    console.log(`Heuristic upgrade: ${heuristicsUpgraded} employers moved out of unclassified`);
  }

  let aiOutcome = null;
  if (!args.noAi) {
    const unknownRows = [...nextMap.values()]
      .filter((r) => r.company_kind === 'unknown' && !isJunkEmployerName(r.display_name))
      .map((r) => ({ company_key: r.company_key, display_name: r.display_name, sample_titles: r.sample_titles }));
    aiOutcome = await classifyUnknownWithAI(unknownRows, {
      registryPath: REGISTRY_PATH,
      cli: args.cli || process.env.CAREER_OPS_CLI || null,
    });
    for (const [key, result] of aiOutcome.results) {
      if (result.company_kind === 'unknown') continue;
      const row = nextMap.get(key);
      if (!row) continue;
      row.company_kind = result.company_kind;
      row.sap_role = result.sap_role === 'sap_partner_si' ? 'sap_partner_si' : 'unknown';
      row.confidence = result.confidence;
      row.notes = row.notes ? row.notes : `AI-classified ${today}`;
    }
  }

  if (!args.dryRun) {
    writeCompaniesTsv(nextMap, COMPANIES_PATH);
  }

  const byKind = {};
  const bySap = {};
  for (const row of nextMap.values()) {
    byKind[row.company_kind] = (byKind[row.company_kind] || 0) + 1;
    bySap[row.sap_role] = (bySap[row.sap_role] || 0) + 1;
  }

  console.log(`Company directory harvest — ${today}`);
  console.log(`Sightings:   ${sightings.size}`);
  console.log(`Created:     ${created}`);
  console.log(`Updated:     ${updated}`);
  console.log(`Total rows:  ${nextMap.size}${args.dryRun ? ' (dry-run — not written)' : ''}`);
  if (!args.dryRun) console.log(`Wrote:       ${COMPANIES_PATH}`);
  console.log(`Registry:    ${byAlias.size} aliases`);

  console.log('\nBy company_kind:');
  for (const [k, n] of Object.entries(byKind).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${k.padEnd(12)} ${n}`);
  }
  console.log('\nBy sap_role:');
  for (const [k, n] of Object.entries(bySap).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${k.padEnd(16)} ${n}`);
  }

  const remainingUnknown = [...nextMap.values()].filter(
    (r) => r.company_kind === 'unknown' && !isJunkEmployerName(r.display_name),
  ).length;

  console.log('\nAI-assist fallback:');
  if (args.noAi) {
    console.log('  skipped (--no-ai)');
  } else if (aiOutcome.used) {
    console.log(`  used: ${aiOutcome.cliUsed} (source: ${aiOutcome.cliSource || 'config'})`);
    console.log(`  classified: ${aiOutcome.classified}`);
    if (aiOutcome.appendedToRegistry) {
      console.log(`  cached to registry: ${aiOutcome.appendedToRegistry} (future runs resolve these for free)`);
    }
  } else {
    console.log(`  ${aiOutcome.skippedReason || 'no unknowns to classify'}`);
  }
  console.log(`  still unclassified: ${remainingUnknown}`);
  console.log(
    `HARVEST_AI_SUMMARY\t${JSON.stringify({
      heuristicsUpgraded,
      aiClassified: aiOutcome?.classified ?? 0,
      aiUsed: Boolean(aiOutcome?.used),
      aiSkippedReason: aiOutcome?.skippedReason ?? (args.noAi ? '--no-ai' : null),
      remainingUnknown,
    })}`,
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
