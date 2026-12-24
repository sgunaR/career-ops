import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCutshortScraper } from '../templates/india-scan/lib/scrapers/cutshort.mjs';

const runner = readFileSync(new URL('../templates/india-scan/run.mjs', import.meta.url), 'utf8');

test('the Cutshort scraper has every scrape method run.mjs calls for it', () => {
  const scraper = createCutshortScraper({});
  const start = runner.indexOf("if (board === 'cutshort') {\n        const mode");
  const block = runner.slice(start, runner.indexOf("if (board === 'hirist') {", start));
  const called = new Set([...block.matchAll(/scraper\.(scrape\w+)\(/g)].map((m) => m[1]));
  assert.ok(called.has('scrapeProfileTag'));
  for (const name of called) assert.equal(typeof scraper[name], 'function', name);
});

test('category URLs use underscores inside a tag, as Cutshort does', () => {
  const scraper = createCutshortScraper({});
  assert.equal(
    scraper.buildProfileTagUrl('ml-engineering'),
    'https://cutshort.io/profile/all-jobs?tags=ml_engineering',
  );
  assert.equal(scraper.buildProfileTagUrl('devops'), 'https://cutshort.io/profile/all-jobs?tags=devops');
});

test('the place is read past the "Save for later" line, so the location filter sees it', async () => {
  const lines = (place) => ['Some Engineer', 'Apply now', 'Save for later', place, '3 - 5 yrs'].join('\n');
  const parse = async (place) => {
    const card = { innerText: lines(place), parentElement: null, querySelectorAll: () => [] };
    const link = { href: 'https://cutshort.io/job/x-1?a=b', innerText: 'Some Engineer', parentElement: card };
    const page = {
      evaluate: async (fn) => {
        globalThis.document = { querySelectorAll: () => [link] };
        try {
          return fn();
        } finally {
          delete globalThis.document;
        }
      },
    };
    return (await createCutshortScraper({}).parseJobCards(page))[0];
  };
  assert.equal((await parse('Bengaluru (Bangalore)')).location, 'Bengaluru (Bangalore)');
  assert.equal((await parse('Remote only')).location, 'Remote only');
  assert.equal((await parse('Hyderabad')).experienceText, '3 - 5 yrs');
});
