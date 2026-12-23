/**
 * local/lib/ai-classify.mjs — AI fallback for companies still "unknown" after
 * registry + heuristics.
 *
 * Uses the SAME CLI the user configured for career-ops — not a hardcoded probe
 * order. Resolution (highest wins):
 *   1. opts.cli / harvest --cli <id>
 *   2. process.env.CAREER_OPS_CLI
 *   3. CAREER_OPS_CLI in the project .env
 *
 * If nothing is configured, the step is skipped with a clear message (set the
 * CLI on the web Config page, or export CAREER_OPS_CLI / put it in .env).
 */
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KINDS, SAP_ROLES, normalizeSapRole } from './company-classify.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const PROBE_TIMEOUT_MS = 12_000;
const PER_CALL_TIMEOUT_MS = 120_000;
const CHUNK_SIZE = 25;

/**
 * Headless argv builders — aligned with web/src/lib/clis.ts + AGENTS.md.
 * `id` is the career-ops CLI id (CAREER_OPS_CLI / Config page); `bin` is PATH name.
 */
const CLI_SPECS = {
  claude: { bin: 'claude', args: (p) => ['-p', p] },
  codex: { bin: 'codex', args: (p) => ['exec', p] },
  opencode: { bin: 'opencode', args: (p) => ['run', p] },
  pi: { bin: 'pi', args: (p) => ['--no-session', '-p', p] },
  copilot: { bin: 'copilot', args: (p) => ['-p', p, '--silent'] },
  qwen: { bin: 'qwen', args: (p) => ['-p', p] },
  antigravity: { bin: 'agy', args: (p) => ['-p', p] },
  agy: { bin: 'agy', args: (p) => ['-p', p] },
  grok: { bin: 'grok', args: (p) => ['-p', p] },
  gemini: { bin: 'gemini', args: (p) => ['-p', p] },
  kimi: { bin: 'kimi', args: (p) => ['-p', p] },
  hermes: { bin: 'hermes', args: (p) => ['chat', '-q', p, '--oneshot', '-Q', '--no-restore-cwd'] },
  // Cursor Agent CLI — aligned with web/src/lib/clis.ts
  cursor: { bin: 'cursor', args: (p) => ['agent', '-p', p] },
  agent: { bin: 'cursor', args: (p) => ['agent', '-p', p] },
};

function readDotEnvCli() {
  const envPath = join(ROOT, '.env');
  if (!existsSync(envPath)) return null;
  try {
    for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*CAREER_OPS_CLI\s*=\s*(.+?)\s*$/);
      if (!m) continue;
      return m[1].replace(/^["']|["']$/g, '').trim() || null;
    }
  } catch {
    /* ignore */
  }
  return null;
}

/**
 * @param {string|null|undefined} forced
 * @returns {{ id: string, source: string } | { id: null, source: string, reason: string }}
 */
export function resolveConfiguredCli(forced) {
  if (forced && String(forced).trim()) {
    const id = String(forced).trim().toLowerCase();
    return { id, source: 'flag' };
  }
  if (process.env.CAREER_OPS_CLI?.trim()) {
    return { id: process.env.CAREER_OPS_CLI.trim().toLowerCase(), source: 'env' };
  }
  const fromFile = readDotEnvCli();
  if (fromFile) return { id: fromFile.toLowerCase(), source: '.env' };
  return {
    id: null,
    source: 'none',
    reason:
      'No CLI configured. Set CAREER_OPS_CLI in .env, export CAREER_OPS_CLI, pick a CLI on the web Config page, or pass --cli <id>.',
  };
}

function specFor(id) {
  return CLI_SPECS[id] || null;
}

function buildPrompt(rows) {
  const list = rows
    .map((r) => `- key="${r.company_key}" name="${r.display_name}" titles="${(r.sample_titles || '').slice(0, 200)}"`)
    .join('\n');
  return [
    'You are classifying employers for a personal job-search tracker. For each company below, using ONLY',
    'genuine public knowledge, classify two fields. Do not invent — if you do not recognize a company,',
    'answer "unknown"/"unknown" with confidence "low".',
    '',
    'company_kind — one of: product | services | startup | mixed | unknown',
    '  product  = builds and sells its own software/product/platform, or a well-known consumer/enterprise brand',
    '  services = IT services, staffing, consulting, or outsourcing firm that builds FOR other companies',
    '  startup  = small, early-stage company (genuine funding-stage signal, not just an unfamiliar name)',
    '  mixed    = a large enterprise that meaningfully does both product and services (e.g. IBM)',
    '  unknown  = you do not recognize this company or cannot tell',
    '',
    'sap_role — one of: sap_partner_si | unknown',
    '  sap_partner_si = publicly known SAP implementation / consulting / SI partner',
    '  unknown        = not an SAP partner (or you cannot tell) — use this for almost everyone',
    '',
    'Companies:',
    list,
    '',
    'Respond with ONLY a JSON array, no markdown code fences, no explanation — exactly:',
    '[{"company_key":"...","company_kind":"...","sap_role":"...","confidence":"high|medium|low"}]',
  ].join('\n');
}

function extractJsonArray(text) {
  const match = String(text || '').match(/\[[\s\S]*\]/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function tryCli(cli, prompt, timeoutMs) {
  const result = spawnSync(cli.bin, cli.args(prompt), {
    encoding: 'utf8',
    timeout: timeoutMs,
    maxBuffer: 10 * 1024 * 1024,
    windowsHide: true,
    input: '',
    cwd: ROOT,
  });
  if (result.error) {
    const reason = result.error.code === 'ENOENT' ? `${cli.bin} not installed` : result.error.message;
    return { ok: false, reason };
  }
  if (result.signal === 'SIGTERM' || result.status === null) {
    return { ok: false, reason: `${cli.bin} timed out after ${timeoutMs / 1000}s` };
  }
  const out = `${result.stdout || ''}\n${result.stderr || ''}`.trim();
  if (result.status !== 0) {
    return { ok: false, reason: `${cli.bin}: ${(out || 'non-zero exit').slice(0, 200)}` };
  }
  if (/^Error:/m.test(out) && !extractJsonArray(out)) {
    return { ok: false, reason: `${cli.bin}: ${out.slice(0, 200)}` };
  }
  return { ok: true, output: result.stdout };
}

/** YAML single-quoted scalar — backslashes stay literal (avoids `\[` parse errors). */
function yamlSq(s) {
  const t = String(s ?? '')
    .replace(/\\([\[\]])/g, '$1') // undo markdown escapes from board titles
    .replace(/[\r\n\t]+/g, ' ')
    .trim();
  return `'${t.replace(/'/g, "''")}'`;
}

function appendToRegistry(registryPath, rows, results, existingAliases) {
  const today = new Date().toISOString().slice(0, 10);
  const lines = [];
  let added = 0;
  for (const row of rows) {
    const r = results.get(row.company_key);
    if (!r || r.company_kind === 'unknown' || r.confidence === 'low') continue;
    if (existingAliases.has(row.company_key)) continue;
    lines.push(
      `  - name: ${yamlSq(row.display_name)}`,
      `    aliases: [${row.company_key}]`,
      `    company_kind: ${r.company_kind}`,
      `    sap_role: ${normalizeSapRole(r.sap_role)}`,
      `    notes: ${yamlSq(`AI-classified ${today}, confidence: ${r.confidence}`)}`,
    );
    added += 1;
  }
  if (!added) return 0;
  appendFileSync(
    registryPath,
    [
      '',
      `  # ── AI-assisted classification (auto-appended ${today}) ──────────────`,
      `  # Generated by local/lib/ai-classify.mjs from a "Refresh directory" run.`,
      `  # Safe to hand-edit or delete; append-only.`,
      ...lines,
      '',
    ].join('\n'),
    'utf8',
  );
  return added;
}

/**
 * @param {{ company_key: string, display_name: string, sample_titles?: string }[]} unknownRows
 * @param {{ registryPath?: string, cli?: string|null }} [opts]
 */
export async function classifyUnknownWithAI(unknownRows, { registryPath, cli: forcedCli } = {}) {
  const outcome = {
    used: false,
    cliUsed: null,
    cliSource: null,
    classified: 0,
    skippedReason: null,
    results: new Map(),
    appendedToRegistry: 0,
  };
  if (!unknownRows.length) {
    outcome.skippedReason = 'no unclassified companies this run';
    return outcome;
  }

  const resolved = resolveConfiguredCli(forcedCli);
  outcome.cliSource = resolved.source;
  if (!resolved.id) {
    outcome.skippedReason = resolved.reason;
    return outcome;
  }

  const spec = specFor(resolved.id);
  if (!spec) {
    outcome.skippedReason =
      `Configured CLI "${resolved.id}" is not supported for company classification. ` +
      `Supported: ${Object.keys(CLI_SPECS).join(', ')}.`;
    return outcome;
  }

  // Probe the configured CLI only — never silently fall through to another.
  const probe = tryCli(spec, 'Reply with exactly the JSON array [{"ok":true}] and nothing else.', PROBE_TIMEOUT_MS);
  if (!probe.ok) {
    outcome.skippedReason =
      `Configured CLI "${resolved.id}" (${spec.bin}, via ${resolved.source}) failed: ${probe.reason}. ` +
      `Fix that CLI, or change CAREER_OPS_CLI / the web Config selection.`;
    return outcome;
  }

  const chunks = [];
  for (let i = 0; i < unknownRows.length; i += CHUNK_SIZE) {
    chunks.push(unknownRows.slice(i, i + CHUNK_SIZE));
  }

  for (let i = 0; i < chunks.length; i++) {
    console.log(`AI company classification: batch ${i + 1}/${chunks.length} (${chunks[i].length} employers)`);
    const call = tryCli(spec, buildPrompt(chunks[i]), PER_CALL_TIMEOUT_MS);
    if (!call.ok) {
      if (i === 0) {
        outcome.skippedReason = `AI classification failed on first batch (${call.reason})`;
        return outcome;
      }
      break;
    }
    const parsed = extractJsonArray(call.output);
    if (!parsed) continue;
    for (const item of parsed) {
      if (!item || typeof item.company_key !== 'string') continue;
      outcome.results.set(item.company_key, {
        company_kind: KINDS.has(item.company_kind) ? item.company_kind : 'unknown',
        sap_role: normalizeSapRole(item.sap_role),
        confidence: ['high', 'medium', 'low'].includes(item.confidence) ? item.confidence : 'low',
      });
    }
  }

  outcome.cliUsed = `${resolved.id} (${spec.bin})`;
  outcome.used = outcome.results.size > 0;
  outcome.classified = [...outcome.results.values()].filter((r) => r.company_kind !== 'unknown').length;

  if (outcome.classified > 0 && registryPath) {
    const existingAliases = new Set();
    if (existsSync(registryPath)) {
      const text = readFileSync(registryPath, 'utf8');
      for (const m of text.matchAll(/aliases:\s*\[([^\]]*)\]/g)) {
        for (const a of m[1].split(',')) {
          const clean = a.trim().replace(/^["']|["']$/g, '');
          if (clean) existingAliases.add(clean);
        }
      }
    }
    outcome.appendedToRegistry = appendToRegistry(registryPath, unknownRows, outcome.results, existingAliases);
  }

  return outcome;
}
