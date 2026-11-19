importScripts('lib/core.js');

const APP_URL = chrome.runtime.getURL('app.html');
const LOOKUP_PAUSE_MS = 120;

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function lookupName(productId) {
  try {
    const response = await fetch(`https://api.scryfall.com/cards/cardmarket/${productId}`, {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return null;
    const card = await response.json();
    return card.name || null;
  } catch {
    return null;
  }
}

// Traduce cada producto a su nombre en inglés, que es el de la ficha de la carta.
async function resolveNames(wizard, known) {
  const names = { ...known };
  const ids = new Set(wizard.orders.flatMap((order) => order.items.map((item) => item.productId)));
  for (const id of ids) {
    if (names[id]) continue;
    const name = await lookupName(id);
    if (name) names[id] = name;
    await pause(LOOKUP_PAUSE_MS);
  }
  return names;
}

async function importWizard(parsed) {
  const all = await chrome.storage.local.get(null);
  const names = await resolveNames(parsed, all.productNames || {});
  const wizard = CMCore.applyNames(parsed, names);
  const wants = CMCore.wantsFromWizard(wizard);

  // Un resultado nuevo del Wizard invalida las ofertas capturadas antes.
  if (!all.wizard || all.wizard.id !== wizard.id) {
    await chrome.storage.local.remove(['lastPlan',
      ...Object.keys(all).filter((key) => key.startsWith('offers:') || key.startsWith('seller:'))]);
  }
  const sellerQueue = CMCore.sellersToCheck(wizard);
  await chrome.storage.local.set({
    wizard,
    wants,
    sellerQueue,
    productNames: names,
    listText: wants.map((want) => `${want.qty} ${want.name}`).join('\n'),
  });

  // Primero los vendedores grandes (una página cubre todas tus cartas), después las fichas pendientes.
  const stored = await chrome.storage.local.get(null);
  const nextSeller = sellerQueue.find((q) => !stored[`seller:${q.seller}`]);
  const nextCard = wants.find((want) => want.review && !stored[`offers:${want.slug}`]);
  let url = `${APP_URL}#calcular`;
  if (nextSeller) url = CMCore.sellerOffersUrl(nextSeller.url, stored.wantslistId);
  else if (nextCard) url = CMCore.cardUrl(nextCard.slug);
  await chrome.tabs.create({ url });
}

chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: APP_URL });
});

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message.type === 'openResult') {
    chrome.tabs.create({ url: `${APP_URL}#calcular` });
    return false;
  }
  if (message.type !== 'importWizard') return false;
  importWizard(message.wizard)
    .then(() => reply({ ok: true }))
    .catch((error) => reply({ ok: false, error: String((error && error.message) || error) }));
  return true;
});
