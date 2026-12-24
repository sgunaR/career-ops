import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('../templates/india-scan/', import.meta.url));
const skip = process.platform === 'darwin' ? false : 'macOS only (launchd, BSD date)';
const epoch = (h, m, day = 25) => Math.floor(new Date(2026, 11, day, h, m).getTime() / 1000);

test('a scan is due only once the latest slot has been missed', { skip }, () => {
  const state = mkdtempSync(join(tmpdir(), 'india-schedule-'));
  try {
    writeFileSync(join(state, 'scheduled-scan.last'), String(epoch(20, 31, 24)));
    const due = (now, slot = '20:30') =>
      execFileSync('/bin/bash', [join(dir, 'scheduled-scan.sh'), '--status'], {
        env: { ...process.env, SCAN_STATE_DIR: state, SCAN_NOW: String(now), SCAN_SLOT: slot },
        encoding: 'utf8',
      }).match(/due: (yes|no)/)[1];
    assert.equal(due(epoch(9, 0)), 'no');
    assert.equal(due(epoch(20, 30)), 'yes');
    assert.equal(due(epoch(8, 0, 26)), 'yes');
    assert.equal(due(epoch(9, 0), '08:05'), 'yes');
  } finally {
    rmSync(state, { recursive: true, force: true });
  }
});

test('the installer writes the requested time and rejects a bad one', { skip }, () => {
  const run = (time) =>
    spawnSync('/bin/bash', [join(dir, 'install-schedule.sh'), '--print', '--time', time], { encoding: 'utf8' });
  const plist = run('08:05').stdout;
  assert.match(plist, /<key>Hour<\/key>\s*<integer>8<\/integer>/);
  assert.match(plist, /<key>Minute<\/key>\s*<integer>5<\/integer>/);
  assert.match(plist, /<key>SCAN_SLOT<\/key>\s*<string>08:05<\/string>/);
  assert.notEqual(run('25:00').status, 0);
});
