let calls = 0;

globalThis.fetch = async (url, options = {}) => {
  const target = String(url);

  if (!target.startsWith('https://discord.com/api/v10/channels/')) {
    throw new Error('TEST: requête réseau externe interdite');
  }

  if (options.method !== 'POST') {
    throw new Error('TEST: méthode Discord inattendue');
  }

  const body = JSON.parse(options.body);

  if (body.components?.[0]?.type !== 17 || body.allowed_mentions?.parse?.length) {
    throw new Error('TEST: message Discord invalide');
  }

  calls++;

  await new Promise(resolve => setTimeout(resolve, 150));

  return {
    ok: true,
    status: 200,
    json: async () => ({
      id: 'MESSAGE_FICTIF_' + calls
    })
  };
};
