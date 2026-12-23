import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCardYearsText,
  classifyCardYears,
  cardExperienceVerdict,
  hiristMaxExpFromBand,
  hiristExpBandFromProfile,
  founditExperienceRangesFromBand,
} from '../lib/card-years.mjs';

test('parseCardYearsText ranges and plus', () => {
  assert.deepEqual(parseCardYearsText('5-10 Yrs')?.min, 5);
  assert.deepEqual(parseCardYearsText('4 - 7 years')?.min, 4);
  assert.deepEqual(parseCardYearsText('8+ years')?.min, 8);
  assert.equal(parseCardYearsText('₹20L - ₹30L / yr'), null);
  assert.equal(parseCardYearsText('Fresher')?.min, 0);
});

test('classifyCardYears band', () => {
  const band = { years: 2.5, stretchYears: 1 };
  assert.equal(classifyCardYears(parseCardYearsText('2-4 yrs'), band), 'in');
  assert.equal(classifyCardYears(parseCardYearsText('5-10 yrs'), band), 'out');
});

test('cardExperienceVerdict drop board allowlist', () => {
  const cfg = {
    enabled: true,
    years: 2,
    stretchYears: 1,
    action: 'drop',
    dropBoards: new Set(['naukri']),
  };
  assert.equal(
    cardExperienceVerdict(cfg, { source: 'naukri', experienceText: '8-12 yrs' }),
    'out',
  );
  assert.equal(
    cardExperienceVerdict(cfg, { source: 'linkedin', experienceText: '8-12 yrs' }),
    'unknown',
  );
});

test('cardExperienceVerdict instahyre requires workex when configured', () => {
  const cfg = {
    enabled: true,
    years: 2.5,
    stretchYears: 1,
    action: 'drop',
    dropBoards: new Set(['instahyre']),
    requireWorkexBoards: new Set(['instahyre']),
  };
  assert.equal(cardExperienceVerdict(cfg, { source: 'instahyre', title: 'DevOps' }), 'out');
  assert.equal(
    cardExperienceVerdict(cfg, { source: 'instahyre', experienceText: '2-4 years' }),
    'in',
  );
  assert.equal(
    cardExperienceVerdict(cfg, { source: 'instahyre', experienceText: '6-10 years' }),
    'out',
  );
});

test('hiristMaxExpFromBand', () => {
  assert.equal(hiristMaxExpFromBand(2.5, 1), 6);
});

test('hiristExpBandFromProfile', () => {
  assert.deepEqual(hiristExpBandFromProfile(2.5, 1), { minExp: 2, maxExp: 4 });
});

test('founditExperienceRangesFromBand', () => {
  assert.equal(founditExperienceRangesFromBand(2.5, 1), '0~4');
});