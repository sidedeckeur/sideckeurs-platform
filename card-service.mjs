import {
  catalogStatus,
  findCards,
  searchCards,
  syncCatalog
} from './card-catalog.mjs';

export function cardResponse(method, url) {
  const routes = ['/api/cards', '/api/cards/status', '/api/cards/search'];

  if (!routes.includes(url.pathname)) return null;

  const reply = (status, body) => ({status, body});

  if (method !== 'GET') {
    return reply(405, {error: 'Method not allowed'});
  }

  const status = catalogStatus();

  if (url.pathname === '/api/cards/status') {
    return reply(200, status);
  }

  if (!status.ready) {
    return reply(503, {error: 'Card catalog unavailable'});
  }

  if(url.pathname==='/api/cards/search'){
    const query=(url.searchParams.get('q')||'').trim(),rarity=(url.searchParams.get('rarity')||'').trim(),page=Number(url.searchParams.get('page')||1);
    if(query.length<2||query.length>100||rarity.length>100||!Number.isInteger(page)||page<1||page>500)return reply(400,{error:'Invalid search'});
    return reply(200,searchCards({query,rarity,page}));
  }

  const keys = ['id', 'name', 'fname'].filter(
    key => url.searchParams.has(key)
  );

  if (keys.length !== 1) {
    return reply(400, {error: 'Invalid search'});
  }

  const key = keys[0];
  const value = url.searchParams.get(key).trim();

  if (!value || value.length > 200 ||
      (key === 'id' && !/^\d{1,10}$/.test(value))) {
    return reply(400, {error: 'Invalid search'});
  }

  const cards = findCards({[key]: value});

  if (!cards.length) {
    return reply(404, {error: 'No cards found', data: []});
  }

  return reply(200, {
    data: cards.slice(0, 200),
    total: cards.length
  });
}

export function startCardSync() {
  const run = async () => {
    try {
      const result = await syncCatalog();

      console.log(
        '[Card catalog]',
        result.updated ? 'Updated' : 'Unchanged',
        result.version,
        result.cards,
        `(${result.frenchNames} noms français)`
      );
    } catch (error) {
      console.warn(
        '[Card catalog] Sync failed:',
        error.message
      );
    }
  };

  const timer = setInterval(run, 60 * 60 * 1000);
  timer.unref();

  void run();

  return () => clearInterval(timer);
}
