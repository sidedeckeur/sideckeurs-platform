const footer = document.getElementById('card-catalog-status');
const language = document.getElementById('lang');

let status = null;
let unavailable = false;
let pending = false;

function render() {
  if (!footer) return;

  const fr = language?.textContent.trim() !== 'FR';
  const locale = fr ? 'fr-CA' : 'en-CA';

  const t = (a, b) => fr ? a : b;

  const title = footer.querySelector('[data-catalog-title]');
  const detail = footer.querySelector('[data-catalog-detail]');
  const dot = footer.querySelector('[data-catalog-dot]');

  if (unavailable || !status?.ready) {
    dot.dataset.state = 'unavailable';

    title.textContent = t(
      'Catalogue Yu-Gi-Oh!',
      'Yu-Gi-Oh! catalog'
    );

    detail.textContent = unavailable
      ? t('Statut indisponible', 'Status unavailable')
      : status
        ? t('Catalogue indisponible', 'Catalog unavailable')
        : t('Chargement du statut...', 'Loading status...');

    return;
  }

  dot.dataset.state = 'ready';

  const count = new Intl.NumberFormat(locale)
    .format(status.cards);

  const date = status.lastSync
    ? new Intl.DateTimeFormat(locale, {
        dateStyle: 'medium',
        timeStyle: 'short'
      }).format(new Date(status.lastSync))
    : t('Inconnue', 'Unknown');

  title.textContent =
    'Yu-Gi-Oh! · ' + count + ' ' +
    t('cartes', 'cards');

  detail.textContent =
    'V' + status.version + ' · ' +
    t('Dernière synchronisation : ', 'Last sync: ') +
    date;
}

async function refresh() {
  if (pending) return;
  pending = true;

  try {
    const response = await fetch('/api/cards/status', {
      cache: 'no-store',
      signal: AbortSignal.timeout(8000)
    });

    if (!response.ok) throw Error('Unavailable');

    status = await response.json();
    unavailable = false;
  } catch {
    unavailable = true;
  } finally {
    pending = false;
    render();
  }
}

if (footer) {
  render();
  refresh();

  setInterval(() => {
    if (!document.hidden) refresh();
  }, 300000);

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh();
  });

  if (language) {
    new MutationObserver(render).observe(language, {
      childList: true,
      characterData: true,
      subtree: true
    });
  }
}
