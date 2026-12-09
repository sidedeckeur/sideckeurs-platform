import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const dir = fs.mkdtempSync(
  path.join(os.tmpdir(), 'sideckeurs-scheduler-')
);

const originalFetch = globalThis.fetch;
const originalInterval = globalThis.setInterval;
const originalClear = globalThis.clearInterval;

let tick;
let stopped = false;
let stop;
let version = '1.0';
let unavailable = false;
let downloads = 0;
let checks = 0;

const timer = {unref() {}};

try {
  for (const file of [
    'card-catalog.mjs',
    'card-service.mjs'
  ]) {
    fs.copyFileSync(
      new URL('./' + file, import.meta.url),
      path.join(dir, file)
    );
  }

  const cards = Array.from(
    {length: 10000},
    (_, i) => ({
      id: i + 1,
      name: 'Card ' + (i + 1)
    })
  );

  const catalogFile = path.join(
    dir, 'card-catalog.json'
  );

  fs.writeFileSync(catalogFile, JSON.stringify({
    version,
    lastSync: '2026-12-08T00:00:00Z',
    cards
  }));

  globalThis.fetch = async url => {
    if (String(url).endsWith('checkDBVer.php')) {
      checks++;

      if (unavailable) {
        throw Error('Simulated outage');
      }

      return {
        ok: true,
        json: async () => [{
          database_version: version,
          last_update: '2026-12-08 00:00:00'
        }]
      };
    }

    if (String(url).endsWith('cardinfo.php')) {
      downloads++;
      return {
        ok: true,
        json: async () => ({data: cards})
      };
    }

    throw Error('Unexpected request');
  };

  globalThis.setInterval = (callback, delay) => {
    assert.equal(delay, 3600000);
    tick = callback;
    return timer;
  };

  globalThis.clearInterval = value => {
    assert.equal(value, timer);
    stopped = true;
  };

  const service = await import(pathToFileURL(
    path.join(dir, 'card-service.mjs')
  ).href);

  const status = () => service.cardResponse(
    'GET',
    new URL('http://localhost/api/cards/status')
  ).body;

  stop = service.startCardSync();

  await new Promise(resolve => setImmediate(resolve));

  assert.equal(checks, 1);
  assert.equal(downloads, 0);
  console.log('PASS - Startup verification');

  assert.equal(typeof tick, 'function');
  console.log('PASS - 60 minute interval');

  await tick();

  assert.equal(checks, 2);
  assert.equal(downloads, 0);
  console.log('PASS - Scheduled verification');

  const backup = fs.readFileSync(catalogFile, 'utf8');

  unavailable = true;
  await tick();

  assert.equal(status().ready, true);
  assert.equal(status().version, '1.0');
  assert.equal(fs.readFileSync(catalogFile, 'utf8'), backup);
  console.log('PASS - Scheduled outage protection');

  unavailable = false;
  version = '2.0';

  await tick();

  assert.equal(downloads, 1);
  assert.equal(status().version, '2.0');
  console.log('PASS - Automatic recovery');

  await tick();

  assert.equal(downloads, 1);
  console.log('PASS - No unnecessary download');

  stop();
  stop = null;

  assert.equal(stopped, true);
  console.log('PASS - Scheduler stopped correctly');

  console.log('\nV7.2.4 SCHEDULER TESTS PASSED');

} finally {
  if (stop) stop();

  globalThis.fetch = originalFetch;
  globalThis.setInterval = originalInterval;
  globalThis.clearInterval = originalClear;

  fs.rmSync(dir, {recursive: true, force: true});
}
