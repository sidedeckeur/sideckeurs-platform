import assert from 'node:assert/strict';
import {publishWishlist} from './discord-publish.mjs';

const originalFetch = globalThis.fetch;
const profile = {
  name: 'Test Sideckeurs',
  wishlist: [{
    name: 'Dragon Blanc',
    cardId: '89631139',
    target: 3,
    found: 1,
    rarity: 'Ultra Rare'
  }]
};

const env = {
  STM_DISCORD_BOT_TOKEN: 'FAUX_TOKEN_TEST',
  STM_DISCORD_CHANNEL_ID: '1583956539792957470',
  STM_ORIGIN: 'https://sideckeurs.duckdns.org'
};

let calls = 0;

try {
  globalThis.fetch = async (url, options) => {
    calls++;
    assert.equal(
      url,
      'https://discord.com/api/v10/channels/1583956539792957470/messages'
    );
    assert.equal(options.method, 'POST');
    assert.equal(options.headers.Authorization, 'Bot FAUX_TOKEN_TEST');

    const body = JSON.parse(options.body);
    assert.equal(body.flags, 32768);
    assert.equal(body.components[0].type, 17);
    assert.equal(body.components[0].components.filter(c=>c.type===12).length, 1);
    assert.deepEqual(body.allowed_mentions, {parse: []});

    return {
      ok: true,
      json: async () => ({id: 'MESSAGE_TEST'})
    };
  };

  const result = await publishWishlist(profile, env);
  assert.equal(result.success, true);
  assert.equal(result.count, 1);
  assert.equal(result.messageId, 'MESSAGE_TEST');
  assert.equal(calls, 1);
  console.log('PASS - Publication simulée réussie');

  globalThis.fetch = async () => ({
    ok: false,
    status: 403
  });

  await assert.rejects(
    publishWishlist(profile, env),
    /HTTP 403/
  );
  console.log('PASS - Refus Discord HTTP 403');

  globalThis.fetch = async () => {
    throw new Error('Connexion interrompue');
  };

  await assert.rejects(
    publishWishlist(profile, env),
    /Connexion interrompue/
  );
  console.log('PASS - Erreur réseau détectée');

  await assert.rejects(
    publishWishlist(profile, {
      ...env,
      STM_DISCORD_BOT_TOKEN: ''
    }),
    /Configuration Discord incomplète/
  );
  console.log('PASS - Token absent refusé');

  console.log('\n4/4 TESTS HTTP DISCORD RÉUSSIS');
} finally {
  globalThis.fetch = originalFetch;
}
