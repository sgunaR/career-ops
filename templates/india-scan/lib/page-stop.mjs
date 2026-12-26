/**
 * When to stop paging one search. Boards answer a page number past the end with an earlier page
 * instead of an empty one (Naukri showed the same single job on all 5 pages, 2026-12-24), so
 * "no cards" alone never ends a search early.
 */

/** Pages in a row holding only jobs we already know before a search ends. No board sorts strictly by date, so one is too few. */
export const DEFAULT_KNOWN_PAGES = 2;

/**
 * @param {{ isKnown?: (url: string) => boolean, knownPages?: number }} [opts]
 * @returns {(urls: string[]) => string} reason to stop after this page, or '' to go on
 */
export function createPageStop({ isKnown, knownPages = DEFAULT_KNOWN_PAGES } = {}) {
  const seen = new Set();
  let knownRun = 0;
  return (urls) => {
    const fresh = urls.filter((u) => u && !seen.has(u));
    for (const u of fresh) seen.add(u);
    if (!fresh.length) return 'page repeats earlier results';
    knownRun = isKnown && fresh.every((u) => isKnown(u)) ? knownRun + 1 : 0;
    return knownRun >= knownPages ? `${knownRun} pages with only known jobs` : '';
  };
}

/** Errors after which more requests to the same board are pointless for this run. */
const BLOCKED_RE = /access denied|security check|blocked|rate-limited|\b429\b/i;

export function isBlockedResult(errors) {
  return (errors ?? []).some((e) => BLOCKED_RE.test(e));
}

/**
 * Run `worker` over `items`, at most `limit` at a time, starting them in order.
 * `worker` handles its own errors.
 */
export async function runLimited(items, limit, worker) {
  const queue = [...items];
  const lane = async () => {
    while (queue.length) await worker(queue.shift());
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, lane));
}

/** Serialise async calls: board scans overlap, but duplicate checks and counters must not. */
export function createLock() {
  let tail = Promise.resolve();
  return (fn) => {
    const run = tail.then(fn);
    tail = run.catch(() => {});
    return run;
  };
}
