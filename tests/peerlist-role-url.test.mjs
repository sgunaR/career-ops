import assert from 'node:assert/strict';
import test from 'node:test';
import { createPeerlistScraper, normalizePeerlistRoleSlug } from '../templates/india-scan/lib/scrapers/peerlist.mjs';
import { cardExperienceVerdict } from '../lib/card-years.mjs';

test('normalizePeerlistRoleSlug strips paths and query', () => {
  assert.strictEqual(
    normalizePeerlistRoleSlug('https://peerlist.io/jobs/role/backend-engineer?page=2'),
    'backend-engineer',
  );
});

test('Peerlist role URLs use roleName+page from page 2', () => {
  const s = createPeerlistScraper({});
  assert.strictEqual(s.buildRoleUrl('software-engineer', 1), 'https://peerlist.io/jobs/role/software-engineer');
  assert.match(
    s.buildRoleUrl('software-engineer', 2),
    /^https:\/\/peerlist\.io\/jobs\/role\/software-engineer\?roleName=software-engineer&page=2$/,
  );
});

test('Peerlist card YoE: filter when shown, keep when missing', () => {
  const cfg = {
    enabled: true,
    years: 2.5,
    stretchYears: 1,
    action: 'drop',
    dropBoards: new Set(['peerlist']),
  };
  assert.strictEqual(
    cardExperienceVerdict(cfg, { source: 'peerlist', experienceText: '4+ years' }),
    'out',
  );
  assert.strictEqual(
    cardExperienceVerdict(cfg, { source: 'peerlist', experienceText: '5-8 years' }),
    'out',
  );
  assert.strictEqual(
    cardExperienceVerdict(cfg, { source: 'peerlist', location: 'Remote (India)' }),
    'unknown',
  );
});