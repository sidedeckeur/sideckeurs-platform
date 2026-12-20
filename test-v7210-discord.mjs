import assert from 'node:assert/strict';
import {buildWishlistMessage} from './discord-publish.mjs';

const origin = 'https://sideckeurs.duckdns.org';

const card = (n, found = 0, target = 3) => ({
  name: `Carte ${n}`,
  cardId: String(10000000 + n),
  target,
  found,
  rarity: 'Ultra Rare',
  notes: 'NOTE PRIVÉE',
  price: '999'
});

const profile = {
  name: 'Test @everyone',
  wishlist: [
    card(1, 1),
    card(2, 3),
    ...Array.from({length: 12}, (_, i) => card(i + 3))
  ]
};

const message = buildWishlistMessage(profile, origin, () => []);

assert.equal(message.embeds.length, 10);
console.log('PASS - Maximum de 10 cartes');

assert.equal(message.embeds[0].title, '2 × Carte 1');
console.log('PASS - Quantités restantes');

assert(!message.embeds.some(e => e.title.includes('Carte 2')));
console.log('PASS - Cartes trouvées exclues');

assert.equal(message.allowed_mentions.parse.length, 0);
assert(!message.content.includes('@everyone'));
console.log('PASS - Mentions Discord neutralisées');

assert(message.embeds[0].thumbnail.url.includes('/card-images/cards/'));
console.log('PASS - Images intégrées');

assert(!JSON.stringify(message).includes('NOTE PRIVÉE'));
assert(!JSON.stringify(message).includes('999'));
console.log('PASS - Notes et prix privés exclus');

assert.throws(
  () => buildWishlistMessage({name:'Vide',wishlist:[card(1,3)]},origin),
  /Aucune carte/
);
console.log('PASS - Liste vide refusée');

console.log('\n7/7 TESTS DISCORD RÉUSSIS');
