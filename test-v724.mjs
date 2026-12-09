import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const dir = fs.mkdtempSync(
  path.join(os.tmpdir(), 'sideckeurs-v724-')
);

const originalFetch = globalThis.fetch;
const moduleFile = path.join(dir, 'card-catalog.mjs');
const catalogFile = path.join(dir, 'card-catalog.json');

try {
  fs.copyFileSync(
    new URL('./card-catalog.mjs', import.meta.url),
    moduleFile
  );

  let version = '1.0';
  let failure = false;
  let downloads = 0;
  let checks = 0;
  let invalid = false;
  let badResponse = '';

  function oversizedStream(chunkSize, count) {
    let sent = 0;
    const chunk = new Uint8Array(chunkSize);

    return new Response(new ReadableStream({
      pull(controller) {
        if (sent++ < count) {
          controller.enqueue(chunk);
        } else {
          controller.close();
        }
      }
    }));
  }

  const cards = Array.from(
    {length: 10000},
    (_, i) => ({
      id: i + 1,
      name: 'Card ' + (i + 1),
      card_images: [{id: i + 1}]
    })
  );

  cards[0].card_images.push({id: 20001});

  globalThis.fetch = async url => {
    if (failure) throw Error('Simulated outage');

    if (String(url).endsWith('checkDBVer.php')) {
      checks++;

      if (badResponse === 'version-header') {
        return new Response('{}', {
          headers: {'content-length': '65537'}
        });
      }

      if (badResponse === 'version-stream') {
        return oversizedStream(40960, 2);
      }
      return Response.json([{
        database_version: version,
        last_update: '2026-12-08 00:00:00'
      }]);
    }

    if (String(url).endsWith('cardinfo.php')) {
      downloads++;

      if (badResponse === 'catalog-header') {
        return new Response('{}', {
          headers: {'content-length': '67108865'}
        });
      }

      if (badResponse === 'catalog-stream') {
        return oversizedStream(1024 * 1024, 65);
      }
      return Response.json({
        data: invalid ? [] : cards
      });
    }

    throw Error('Unexpected request');
  };

  const catalog = await import(
    pathToFileURL(moduleFile).href
  );

  assert.equal(catalog.catalogStatus().ready, false);

  await Promise.all(
    Array.from({length: 10}, () => catalog.syncCatalog())
  );

  assert.equal(downloads, 1);
  assert.equal(checks, 2);
  assert.equal(catalog.catalogStatus().cards, 10000);
  console.log('PASS - Concurrent synchronization');

  assert.equal(
    catalog.findCards({id: '1'})[0].name,
    'Card 1'
  );

  assert.equal(
    catalog.findCards({name: 'card 1'})[0].id,
    1
  );

  assert.ok(
    catalog.findCards({fname: 'Card 10'}).length > 1
  );

  assert.equal(
    catalog.findCards({id: 20001})[0].id,
    1
  );

  assert.equal(
    catalog.findCards({id: 99999}).length,
    0
  );

  console.log('PASS - Local search and alternate IDs');

  const unchanged = await catalog.syncCatalog();

  assert.equal(unchanged.updated, false);
  assert.equal(downloads, 1);
  console.log('PASS - Unchanged version');

  const backup = fs.readFileSync(catalogFile, 'utf8');

  failure = true;

  await assert.rejects(catalog.syncCatalog());

  assert.equal(catalog.catalogStatus().version, '1.0');
  assert.equal(fs.readFileSync(catalogFile, 'utf8'), backup);
  console.log('PASS - External service outage');

  const reloaded = await import(
    pathToFileURL(moduleFile).href + '?restart=1'
  );

  assert.equal(reloaded.catalogStatus().ready, true);
  assert.equal(reloaded.findCards({id: 1})[0].name, 'Card 1');
  console.log('PASS - Persistent storage after restart');

  failure = false;
  invalid = true;
  version = '2.0';

  await assert.rejects(catalog.syncCatalog());

  assert.equal(catalog.catalogStatus().version, '1.0');
  assert.equal(fs.readFileSync(catalogFile, 'utf8'), backup);
  console.log('PASS - Invalid catalog rejected');

  invalid = false;

  for (const mode of [
    'version-header',
    'version-stream',
    'catalog-header',
    'catalog-stream'
  ]) {
    badResponse = mode;

    await assert.rejects(
      catalog.syncCatalog(),
      /Remote response too large/
    );

    assert.equal(catalog.catalogStatus().ready, true);
    assert.equal(catalog.catalogStatus().version, '1.0');
    assert.equal(fs.readFileSync(catalogFile, 'utf8'), backup);
    assert.equal(fs.existsSync(catalogFile + '.write'), false);

    console.log('PASS - Oversized response rejected:', mode);
  }

  badResponse = '';

  cards[0].desc = 123;

  await assert.rejects(
    catalog.syncCatalog(),
    /Invalid card/
  );

  assert.equal(catalog.catalogStatus().version, '1.0');
  assert.equal(fs.readFileSync(catalogFile, 'utf8'), backup);

  delete cards[0].desc;

  console.log('PASS - Invalid card structure rejected');

  const updated = await catalog.syncCatalog();

  assert.equal(updated.updated, true);
  assert.equal(updated.version, '2.0');
  console.log('PASS - New version downloaded');

  console.log('\nV7.2.4 CATALOG TESTS PASSED');

} finally {
  globalThis.fetch = originalFetch;
  fs.rmSync(dir, {recursive: true, force: true});
}
