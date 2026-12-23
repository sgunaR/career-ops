#!/usr/bin/env node
/**
 * local/companies.mjs — query data/companies.tsv for future targeting.
 *
 * Usage:
 *   node local/companies.mjs --summary
 *   node local/companies.mjs --kind services
 *   node local/companies.mjs --kind product --sap none
 *   node local/companies.mjs --sap sap_partner_si
 *   node local/companies.mjs --export names
 *   node local/companies.mjs --export names --kind startup
 */
import { readCompaniesTsv, COMPANIES_PATH, KINDS, SAP_ROLES } from '../lib/company-classify.mjs';
import { existsSync } from 'node:fs';

function parseArgs(argv) {
  const out = {
    summary: false,
    exportNames: false,
    kind: null,
    sap: null,
    help: false,
    limit: 200,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--summary') out.summary = true;
    else if (a === '--export' && argv[i + 1] === 'names') {
      out.exportNames = true;
      i += 1;
    } else if (a === '--kind' && argv[i + 1]) {
      out.kind = argv[++i];
    } else if (a === '--sap' && argv[i + 1]) {
      out.sap = argv[++i];
    } else if (a === '--limit' && argv[i + 1]) {
      out.limit = Number(argv[++i]);
    } else if (a === '--help' || a === '-h') out.help = true;
    else throw new Error(`Unknown arg: ${a}`);
  }
  if (!out.summary && !out.exportNames && !out.kind && !out.sap) out.summary = true;
  return out;
}

function printHelp() {
  console.log(`
local/companies.mjs — list / filter company directory

  node local/companies.mjs --summary
  node local/companies.mjs --kind services|product|startup|mixed|unknown
  node local/companies.mjs --sap sap_partner_si|unknown
  node local/companies.mjs --export names [--kind …] [--sap …]

File: data/companies.tsv (run node local/harvest-companies.mjs first)
`);
}

function main() {
  const args = parseArgs(process.argv);
  if (args.help) {
    printHelp();
    return;
  }

  if (!existsSync(COMPANIES_PATH)) {
    console.error(`Missing ${COMPANIES_PATH}\nRun: node local/harvest-companies.mjs`);
    process.exit(1);
  }

  if (args.kind && !KINDS.has(args.kind)) {
    console.error(`Invalid --kind ${args.kind}`);
    process.exit(1);
  }
  if (args.sap && !SAP_ROLES.has(args.sap)) {
    console.error(`Invalid --sap ${args.sap}`);
    process.exit(1);
  }

  let rows = [...readCompaniesTsv(COMPANIES_PATH).values()];
  if (args.kind) rows = rows.filter((r) => r.company_kind === args.kind);
  if (args.sap) rows = rows.filter((r) => r.sap_role === args.sap);
  rows.sort((a, b) => a.display_name.localeCompare(b.display_name));

  if (args.exportNames) {
    for (const r of rows) console.log(r.display_name);
    return;
  }

  if (args.summary && !args.kind && !args.sap) {
    const byKind = {};
    const bySap = {};
    for (const r of rows) {
      byKind[r.company_kind] = (byKind[r.company_kind] || 0) + 1;
      bySap[r.sap_role] = (bySap[r.sap_role] || 0) + 1;
    }
    console.log(`Company directory — ${rows.length} companies\n`);
    console.log('By company_kind:');
    for (const [k, n] of Object.entries(byKind).sort((a, b) => b[1] - a[1])) {
      console.log(`  ${k.padEnd(12)} ${n}`);
    }
    console.log('\nBy sap_role:');
    for (const [k, n] of Object.entries(bySap).sort((a, b) => b[1] - a[1])) {
      console.log(`  ${k.padEnd(16)} ${n}`);
    }
    console.log(`\nFile: ${COMPANIES_PATH}`);
    console.log('Filter: node local/companies.mjs --kind services');
    console.log('Names:  node local/companies.mjs --export names --sap sap_partner_si');
    return;
  }

  const show = rows.slice(0, args.limit);
  console.log(
    `${'company'.padEnd(28)} ${'kind'.padEnd(10)} ${'sap_role'.padEnd(16)} ${'conf'.padEnd(8)} sources`,
  );
  console.log('-'.repeat(90));
  for (const r of show) {
    console.log(
      `${r.display_name.slice(0, 27).padEnd(28)} ${r.company_kind.padEnd(10)} ${r.sap_role.padEnd(16)} ${r.confidence.padEnd(8)} ${r.sources}`,
    );
  }
  if (rows.length > show.length) console.log(`… ${rows.length - show.length} more (raise --limit)`);
}

try {
  main();
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
