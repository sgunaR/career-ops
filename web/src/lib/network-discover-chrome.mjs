/**
 * Spawn india-scan LinkedIn Chrome-session people discovery (free, no Brave key).
 * Uses the same persistent profile as job scraping: local/india-scan/.browser-data/
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { PEER_TITLE_QUERIES } from "./network-suggest.mjs";

export function indiaScanDiscoverScript(root) {
  return path.join(root, "local", "india-scan", "discover-people.mjs");
}

export function indiaScanBrowserData(root) {
  return path.join(root, "local", "india-scan", ".browser-data");
}

export function chromeSessionAvailable(root) {
  const script = indiaScanDiscoverScript(root);
  const data = indiaScanBrowserData(root);
  return fs.existsSync(script) && fs.existsSync(data);
}

/**
 * @param {string} root career-ops root
 * @param {{
 *   companies: Array<{ company: string, primaryDomain?: string, domains?: string[], role?: string }>,
 *   domain?: string|null,
 *   excludeSlugs?: string[],
 *   maxPeople?: number,
 *   maxCompanies?: number,
 *   timeoutMs?: number,
 * }} opts
 */
export function buildChromeSearches(opts = {}) {
  const domain = opts.domain && opts.domain !== "all" ? opts.domain : null;
  let companies = [...(opts.companies || [])];
  if (domain) {
    companies = companies.filter(
      (c) =>
        c.primaryDomain === domain ||
        (Array.isArray(c.domains) && c.domains.includes(domain)),
    );
  }
  companies = companies.slice(0, opts.maxCompanies ?? 4);
  const searches = [];
  for (const c of companies) {
    const lane = domain || c.primaryDomain || (c.domains && c.domains[0]) || "sap";
    const titles = PEER_TITLE_QUERIES[lane] || PEER_TITLE_QUERIES.fullstack;
    searches.push({
      company: c.company,
      titleQuery: titles[0] || "Software Engineer",
      domain: lane,
    });
  }
  return searches;
}

/**
 * Run discover-people.mjs and return parsed JSON.
 */
/** Chrome people search needs ~60–90s per company (2nd + wider network). */
export function chromeDiscoverTimeoutMs(companyCount = 1) {
  const n = Math.max(1, Number(companyCount) || 1);
  return Math.min(900_000, 120_000 + n * 90_000);
}

export function runChromePeopleDiscover(root, payload, opts = {}) {
  const script = indiaScanDiscoverScript(root);
  const targetCount =
    payload?.companyTargets?.length || payload?.searches?.length || 1;
  const timeoutMs = opts.timeoutMs ?? chromeDiscoverTimeoutMs(targetCount);

  return new Promise((resolve) => {
    if (!fs.existsSync(script)) {
      resolve({
        ok: false,
        needsBootstrap: true,
        error: "local/india-scan/discover-people.mjs missing — run: node templates/india-scan/bootstrap.mjs",
        people: [],
      });
      return;
    }
    if (!fs.existsSync(indiaScanBrowserData(root))) {
      resolve({
        ok: false,
        needsLogin: true,
        error: "No Chrome profile yet. Run: node local/india-scan/run.mjs --login linkedin",
        people: [],
      });
      return;
    }

    const child = spawn(process.execPath, [script, "--json"], {
      cwd: root,
      env: { ...process.env },
      stdio: ["pipe", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      try {
        child.kill("SIGTERM");
      } catch {
        /* ignore */
      }
      resolve({
        ok: false,
        error: `chrome discover timed out after ${timeoutMs}ms`,
        people: [],
        stderr: stderr.slice(-2000),
      });
    }, timeoutMs);

    child.stdout.on("data", (d) => {
      stdout += d.toString("utf8");
    });
    child.stderr.on("data", (d) => {
      stderr += d.toString("utf8");
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({ ok: false, error: err.message, people: [] });
    });
    child.on("close", () => {
      clearTimeout(timer);
      const line = stdout.trim().split("\n").filter(Boolean).pop() || "";
      try {
        const json = JSON.parse(line);
        if (stderr) json.stderr = stderr.slice(-2000);
        resolve(json);
      } catch {
        resolve({
          ok: false,
          error: "chrome discover returned non-JSON",
          people: [],
          stdout: stdout.slice(-2000),
          stderr: stderr.slice(-2000),
        });
      }
    });

    child.stdin.write(
      JSON.stringify({
        ...payload,
        headless: payload.headless === true || payload.headless === false ? payload.headless : false,
      }),
    );
    child.stdin.end();
  });
}
