import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveCutshortProfileTagList } from '../templates/india-scan/lib/cutshort-profile-tags.mjs';

test('resolveCutshortProfileTagList uses explicit tags', () => {
  const r = resolveCutshortProfileTagList({ cutshort_profile_tags: ['devops', 'fullstack'] });
  assert.deepEqual(r.tags, ['devops', 'fullstack']);
  assert.match(r.source, /cutshort_profile_tags/);
});