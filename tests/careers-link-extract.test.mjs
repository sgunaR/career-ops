#!/usr/bin/env node
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractCareersUrls, guessCorporateSeedUrls } from '../lib/careers-link-extract.mjs';

test('extractCareersUrls finds ATS and careers paths', () => {
  const html = `
    <a href="https://job-boards.greenhouse.io/acme">GH</a>
    <a href="/careers/open-roles">rel</a>
    <a href="https://acme.wd5.myworkdayjobs.com/AcmeCareers">WD</a>
  `;
  const links = extractCareersUrls(html, 'https://www.acme.com/');
  assert.ok(links.some((u) => u.includes('greenhouse.io/acme')));
  assert.ok(links.some((u) => u.includes('myworkdayjobs.com')));
  assert.ok(links.some((u) => u.includes('acme.com/careers')));
});

test('guessCorporateSeedUrls builds bounded https seeds', () => {
  const urls = guessCorporateSeedUrls('stripe');
  assert.ok(urls.some((u) => u === 'https://www.stripe.com/careers'));
  assert.ok(urls.length <= 12);
});