import assert from 'node:assert/strict';
import test from 'node:test';
import { createNaukriScraper } from '../templates/india-scan/lib/scrapers/naukri.mjs';
import { createLinkedInScraper } from '../templates/india-scan/lib/scrapers/linkedin.mjs';
import { createHiristScraper } from '../templates/india-scan/lib/scrapers/hirist.mjs';
import { createIndeedIndiaScraper } from '../templates/india-scan/lib/scrapers/indeed-india.mjs';
import { createFounditScraper } from '../templates/india-scan/lib/scrapers/foundit.mjs';
import { getRemoteIndiaScraper, mergeRemoteJobs } from '../templates/india-scan/lib/registry.mjs';
import { createCutshortScraper } from '../templates/india-scan/lib/scrapers/cutshort.mjs';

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
  assert.match(getRemoteIndiaScraper('linkedin', on).buildSearchUrl(['devops'], 1), /geoId=102713980.*f_WT=2/);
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
