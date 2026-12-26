import assert from 'node:assert/strict';
import test from 'node:test';
import { createNaukriScraper } from '../templates/india-scan/lib/scrapers/naukri.mjs';
import { createLinkedInScraper } from '../templates/india-scan/lib/scrapers/linkedin.mjs';
import { createHiristScraper } from '../templates/india-scan/lib/scrapers/hirist.mjs';
import { createIndeedIndiaScraper } from '../templates/india-scan/lib/scrapers/indeed-india.mjs';
import { createFounditScraper } from '../templates/india-scan/lib/scrapers/foundit.mjs';
import { getRemoteIndiaScraper, mergeRemoteJobs } from '../templates/india-scan/lib/registry.mjs';
import { createCutshortScraper } from '../templates/india-scan/lib/scrapers/cutshort.mjs';
import { splitHiristHeading, splitInstahyreHeading } from '../templates/india-scan/lib/company-title.mjs';
import { createLock, createPageStop, isBlockedResult, runLimited } from '../templates/india-scan/lib/page-stop.mjs';

test('India boards request a one-day freshness facet when the site has one', () => {
  const naukri = createNaukriScraper({});
  assert.match(naukri.buildSearchUrl(['ai engineer'], 1), /jobAge=1/);

  const linkedin = createLinkedInScraper({ linkedin_days: 1, linkedin_locations: ['India'] });
  assert.match(linkedin.guestUrl(['full stack developer'], 'India', 1), /f_TPR=r86400/);

  const hirist = createHiristScraper({});
  assert.match(hirist.buildSearchUrl(['full stack'], 1), /posting=3/);

  const indeed = createIndeedIndiaScraper({ indeed_location: 'India' });
  assert.match(indeed.buildSearchUrl(['full stack developer'], 1), /fromage=1/);

  const foundit = createFounditScraper({});
  assert.match(foundit.buildSearchUrl(['full stack developer'], 1), /jobFreshness=1/);

  const cutshort = createCutshortScraper({});
  assert.match(cutshort.buildSearchUrl(['backend'], 1), /hiringActivityOnJob=1-days/);
});

test('remote_india adds an India-wide remote search on supported boards only', () => {
  const on = { remote_india: true, naukri_location: 'Hyderabad', indeed_location: 'Hyderabad, Telangana' };
  assert.equal(getRemoteIndiaScraper('naukri', { ...on, remote_india: false }), null);
  assert.equal(getRemoteIndiaScraper('foundit', on), null);

  const naukri = getRemoteIndiaScraper('naukri', on).buildSearchUrl(['devops engineer'], 1);
  assert.match(naukri, /\/devops-engineer-jobs\?/);
  assert.match(naukri, /wfhType=2/);
  // LinkedIn's logged-out endpoint ignores f_WT, so its rows cannot be trusted as remote.
  assert.equal(getRemoteIndiaScraper('linkedin', on), null);
  assert.match(getRemoteIndiaScraper('indeed-india', on).buildSearchUrl(['devops'], 1), /l=Remote/);
  assert.match(getRemoteIndiaScraper('instahyre', on).buildSearchUrl(['devops'], 1), /location=Work\+From\+Home/);
  assert.match(getRemoteIndiaScraper('hirist', on).buildSearchUrl(['devops'], 1), /loc=Remote/);
});

test('remote rows are labelled remote and do not replace city rows', () => {
  const merged = mergeRemoteJobs(
    [{ url: 'a', location: 'Hyderabad' }],
    [
      { url: 'a', location: 'Remote' },
      { url: 'b', location: 'Bengaluru' },
      { url: 'c', location: 'Remote' },
      { url: 'd' },
    ],
  );
  assert.deepEqual(merged.map((j) => j.location), ['Hyderabad', 'Remote (Bengaluru)', 'Remote', 'Remote']);
});

test('paging stops on a repeated page, and on a run of pages with only known jobs', () => {
  const repeat = createPageStop();
  assert.equal(repeat(['a', 'b']), '');
  assert.equal(repeat(['b', 'c']), '');
  assert.match(repeat(['a', 'c']), /repeats/);

  const known = createPageStop({ isKnown: (u) => u.startsWith('old') });
  assert.equal(known(['old1']), '');
  assert.equal(known(['old2', 'new1']), '', 'one new job on the page resets the count');
  assert.equal(known(['old3']), '');
  assert.match(known(['old4']), /known jobs/);
});

test('boards run side by side up to the limit, and shared steps never overlap', async () => {
  let running = 0;
  let peak = 0;
  let inLock = 0;
  const done = [];
  const lock = createLock();
  await runLimited(['a', 'b', 'c', 'd', 'e'], 2, async (b) => {
    peak = Math.max(peak, ++running);
    await new Promise((r) => setTimeout(r, 5));
    await lock(async () => {
      assert.equal(++inLock, 1);
      await new Promise((r) => setTimeout(r, 1));
      inLock--;
      done.push(b);
    });
    running--;
  });
  assert.equal(peak, 2);
  assert.deepEqual(done.sort(), ['a', 'b', 'c', 'd', 'e']);
  await assert.rejects(lock(async () => { throw new Error('x'); }));
  assert.equal(await lock(async () => 1), 1, 'a failed step does not jam the lock');
});

test('a refusing board is told apart from an ordinary page error', () => {
  assert.equal(isBlockedResult(['Foundit Access Denied — try --login foundit or headed mode']), true);
  assert.equal(isBlockedResult(['page 2: Timeout 60000ms exceeded']), false);
  assert.equal(isBlockedResult([]), false);
});

test('Naukri builds later pages from the address page 1 was redirected to', () => {
  const naukri = createNaukriScraper({ naukri_location: 'Hyderabad' });
  assert.equal(
    naukri.buildNextPageUrl(['devops'], 2, 'https://www.naukri.com/devops-jobs-in-hyderabad-secunderabad?jobAge=1'),
    'https://www.naukri.com/devops-jobs-in-hyderabad-secunderabad-2?jobAge=1',
  );
  assert.match(naukri.buildNextPageUrl(['devops'], 2, ''), /devops-jobs-in-hyderabad-2\?jobAge=1/);
});

test('Instahyre and Hirist headings give up the company name', () => {
  const ih = (h, slug) => splitInstahyreHeading(h, `https://www.instahyre.com/job-1-${slug}/`);
  assert.deepEqual(ih('Zensar - DevOps Engineer - Azure', 'devops-engineer-azure-at-zensar-hyderabad'), { company: 'Zensar', title: 'DevOps Engineer - Azure' });
  assert.deepEqual(ih('Foo - Bar Labs - SRE', 'sre-at-foo-bar-labs-hyderabad'), { company: 'Foo - Bar Labs', title: 'SRE' });
  assert.deepEqual(splitHiristHeading('Leegality - Backend Engineer - Python'), { company: 'Leegality', title: 'Backend Engineer - Python' });
  for (const h of ['AI Engineer - LLM Agents & Workflow Automation', 'SAP - Integration Consultant', 'Principal Cloud Site Reliability Engineer', 'SAP Basis Consultant - SAP HANA']) {
    assert.deepEqual(splitHiristHeading(h), { company: '', title: h });
  }
});
