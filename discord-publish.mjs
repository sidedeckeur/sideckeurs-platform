const DISCORD_API = 'https://discord.com/api/v10';

const safe = (value, max = 200) =>
  String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/@/g, '@\u200b')
    .trim()
    .slice(0, max);

export function buildWishlistMessage(profile, origin) {
  const rows = (profile.wishlist || [])
    .filter(card => card.found < card.target)
    .slice(0, 10);

  if (!rows.length) {
    throw new Error('Aucune carte recherchée à publier.');
  }

  const username = safe(profile.name || 'Membre Sideckeurs', 80);

  return {
    content: `🃏 **Recherche de cartes — ${username}**`,
    allowed_mentions: { parse: [] },
    embeds: rows.map(card => {
      const remaining = card.target - card.found;
      const imageId = card.imageId || card.cardId;

      const embed = {
        title: safe(`${remaining} × ${card.name}`, 256),
        description: safe(
          [card.rarity, card.edition, card.language, card.condition]
            .filter(Boolean)
            .join(' · ') || 'Rareté non précisée',
          4096
        ),
        color: 0xD4AF37
      };

      if (/^\d{1,10}$/.test(String(imageId || ''))) {
        embed.thumbnail = {
          url: `${origin}/card-images/cards/${imageId}.jpg`
        };
      }

      return embed;
    })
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
      body: JSON.stringify(message),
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
