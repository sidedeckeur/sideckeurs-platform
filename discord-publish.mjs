import {findCards} from './card-catalog.mjs';
const DISCORD_API = 'https://discord.com/api/v10';

const safe = (value, max = 200) =>
  String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/@/g, '@\u200b')
    .trim()
    .slice(0, max);


function rarityColor(rarity) {
  const r = rarity.toLowerCase();

  if (r.includes('starlight')) return 0xC4E7FF;
  if (r.includes('quarter century')) return 0xD4AF37;
  if (r.includes('collector')) return 0x79C7BD;
  if (r.includes('ultimate')) return 0xCB9252;
  if (r.includes('secret')) return 0xD6C3EE;
  if (r.includes('ultra')) return 0xE4C36F;
  if (r.includes('super')) return 0x81A9DA;
  if (r === 'common') return 0xA0A0A0;
  return 0xBFA16A;
}

function englishName(card, lookup) {
  if (card.cardId) {
    try {
      const [entry] = lookup({id: card.cardId});
      if (entry?.name) return entry.name;
    } catch {}
  }
  return card.name;
}

const markdown = value =>
  String(value).replace(/[\\`*_~|<>\[\]()]/g, '\\$&');

export function buildWishlistMessage(profile, origin, lookup = findCards) {
  const missing = (profile.wishlist || [])
    .filter(card => card.found < card.target);

  const rows = missing.slice(0, 10);

  if (!rows.length) {
    throw new Error('Aucune carte recherchée à publier.');
  }

  const total = rows.reduce(
    (sum, card) => sum + card.target - card.found, 0
  );

  const username = markdown(safe(
    profile.name || 'Membre Sideckeurs', 80
  ));

  const content = [
    '# SIDECKEURS · CARD EXCHANGE',
    '## Cartes recherchées',
    'Publié par **' + username + '**',
    rows.length + ' carte(s) · ' + total + ' exemplaire(s)',
    ...(missing.length > 10
      ? ['10 premières cartes sur ' + missing.length + '.']
      : [])
  ].join('\n');

  return {
    content,
    allowed_mentions: {parse: []},
    embeds: rows.map(card => {
      const remaining = card.target - card.found;
      const name = englishName(card, lookup);
      const rarity = safe(card.rarity || 'Any rarity', 100);
      const imageId = card.imageId || card.cardId;

      const embed = {
        title: safe(`${remaining} × ${name}`, 230),
        description: 'Rareté : **' + markdown(rarity) + '**',
        color: rarityColor(rarity)
      };

      if (/^\d{1,10}$/.test(String(imageId || ''))) {
        embed.thumbnail = {
          url: `${origin}/card-images/cards/${imageId}.jpg`
        };
      }

      return embed;
    }),
    components: [{
      type: 1,
      components: [{
        type: 2,
        style: 5,
        label: 'Accéder à Sideckeurs',
        url: origin
      }]
    }]
  };
}


export function cardExchangePayload(message) {
  const components = [
    {type: 10, content: message.content}
  ];

  for (const card of message.embeds) {
    const match = card.title.match(/^(\d+) × (.*)$/);

    components.push(
      {type: 14, divider: true, spacing: 1},
      {
        type: 10,
        content: `# ×${match[1]}\n**${markdown(match[2])}**\n${card.description.replace(/^Rareté : /, '')}`
      }
    );

    if (card.thumbnail?.url) {
      components.push({
        type: 12,
        items: [{
          media: {url: card.thumbnail.url}
        }]
      });
    }
  }

  components.push(...message.components);

  return {
    flags: 32768,
    allowed_mentions: {parse: []},
    components: [{
      type: 17,
      accent_color: 0xD4AF37,
      components
    }]
  };
}

export async function publishWishlist(profile, env = process.env) {
  const token = env.STM_DISCORD_BOT_TOKEN;
  const channel = env.STM_DISCORD_CHANNEL_ID;
  const origin = env.STM_ORIGIN;

  if (!token || !/^\d{16,22}$/.test(channel || '')) {
    throw new Error('Configuration Discord incomplète.');
  }

  if (!/^https:\/\/[^/?#]+$/.test(origin || '')) {
    throw new Error('Origine du site invalide.');
  }

  const message = buildWishlistMessage(profile, origin);

  const response = await fetch(
    `${DISCORD_API}/channels/${channel}/messages`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bot ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(cardExchangePayload(message)),
      signal: AbortSignal.timeout(10000)
    }
  );

  if (!response.ok) {
    throw new Error(`Publication Discord impossible (HTTP ${response.status}).`);
  }

  const result = await response.json();

  return {
    success: true,
    messageId: result.id,
    count: message.embeds.length
  };
}
