const $ = (id) => document.getElementById(id);
const euro = (n) => n.toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });
const offerKey = (slug) => `offers:${slug}`;
const STALE_MS = 3 * 60 * 60 * 1000;
const TIME_LIMIT_SECONDS = 90;

let wants = [];
let wizard = null;
let settings = structuredClone(CMCore.DEFAULT_SETTINGS);

const toReview = () => wants.filter((w) => w.review !== false);

function renderWizardSummary() {
  const box = $('wizardSummary');
  if (!wizard) {
    box.textContent = '';
    return;
  }
  const { totals } = wizard;
  const cards = wizard.orders.reduce((sum, order) => sum + order.cards, 0);
  const soldOut = (wizard.soldOut || []).reduce((sum, s) => sum + s.count, 0);
  box.textContent = `Wizard importado: ${cards} cartas, ${totals.orders} pedidos, ${euro(totals.total)} ` +
    `(${euro(totals.shipping)} de envío). Hay que revisar ${toReview().length} cartas.` +
    (soldOut ? ` Atención: ${soldOut} cartas ya no están a la venta y no se incluyen; vuelve a ejecutar el Wizard para comprarlas.` : '');
}

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

async function loadOffers() {
  const stored = await chrome.storage.local.get(wants.map((w) => offerKey(w.slug)));
  const bySlug = {};
  for (const w of wants) {
    if (stored[offerKey(w.slug)]) bySlug[w.slug] = stored[offerKey(w.slug)];
  }
  return bySlug;
}

// Ofertas leídas en las páginas de vendedores, añadidas a las de cada carta.
async function withSellerOffers(offers) {
  const all = await chrome.storage.local.get(null);
  const merged = {};
  for (const [slug, entry] of Object.entries(offers)) merged[slug] = { ...entry, offers: [...entry.offers] };
  for (const [key, value] of Object.entries(all)) {
    if (!key.startsWith('seller:')) continue;
    for (const offer of value.offers) {
      if (!merged[offer.slug]) merged[offer.slug] = { offers: [], at: value.at };
      merged[offer.slug].offers.push(offer);
    }
  }
  return merged;
}

async function renderCapture() {
  const offers = await loadOffers();
  const body = $('captureBody');
  body.replaceChildren();
  let done = 0;
  for (const w of wants) {
    const entry = offers[w.slug];
    if (entry && w.review !== false) done += 1;
    const valid = entry ? entry.offers.filter(CMCore.isEligible).length : 0;
    let state = 'Pendiente';
    if (!entry && w.review === false) state = 'Oferta del Wizard';
    else if (entry && entry.failed > 0) state = `${entry.failed} filas sin leer`;
    else if (entry && valid === 0) state = 'Sin ofertas válidas';
    else if (entry) state = 'Capturada';
    const link = el('a', { href: CMCore.cardUrl(w.slug), textContent: w.name, target: '_blank', rel: 'noopener' });
    body.append(el('tr', {},
      el('td', {}, link),
      el('td', { className: 'num', textContent: String(w.qty) }),
      el('td', { className: 'num', textContent: entry ? String(valid) : '–' }),
      el('td', { textContent: state })));
  }
  const total = toReview().length;
  $('progress').textContent = wants.length ? `${done} de ${total} cartas revisadas` : 'Guarda primero tu lista';
  $('startCapture').disabled = done === total;
  $('optimize').disabled = done === 0 && !wizard;
}

function tierEditor(containerId, tiers) {
  const body = el('tbody');
  tiers.forEach((tier) => {
    const input = (field, value, label) => el('td', {}, el('input', {
      type: 'number', min: '0', step: field === 'cost' ? '0.01' : '1', value: String(value), ariaLabel: label,
    }));
    const noLimit = (v) => (v >= CMCore.NO_LIMIT ? '' : v);
    const row = el('tr', {},
      input('maxCards', noLimit(tier.maxCards), 'Máximo de cartas'),
      input('maxValue', noLimit(tier.maxValue), 'Valor máximo del pedido'),
      input('cost', tier.cost, 'Coste de envío'));
    body.append(row);
  });
  const head = el('thead', {}, el('tr', {},
    el('th', { textContent: 'Hasta cartas' }),
    el('th', { textContent: 'Hasta valor (€)' }),
    el('th', { textContent: 'Envío (€)' })));
  $(containerId).replaceChildren(el('table', {}, head, body));
}

function renderShipping() {
  tierEditor('shippingSpain', settings.shipping.spain);
  tierEditor('shippingEu', settings.shipping.eu);
}

function readTiers(containerId) {
  return [...$(containerId).querySelectorAll('tbody tr')].map((row) => {
    const [cards, value, cost] = [...row.querySelectorAll('input')].map((i) => i.value.trim());
    const parsedCost = parseFloat(cost);
    if (!Number.isFinite(parsedCost) || parsedCost < 0) throw new Error('Revisa los costes de envío.');
    return {
      maxCards: cards === '' ? CMCore.NO_LIMIT : parseInt(cards, 10),
      maxValue: value === '' ? CMCore.NO_LIMIT : parseFloat(value),
      cost: parsedCost,
    };
  });
}

function solve(lp) {
  return new Promise((resolve, reject) => {
    const worker = new Worker('solver-worker.js');
    worker.onmessage = (event) => {
      worker.terminate();
      if (event.data.ok) resolve(event.data);
      else reject(new Error(event.data.error));
    };
    worker.onerror = (event) => {
      worker.terminate();
      reject(new Error(event.message || 'Error en el cálculo'));
    };
    worker.postMessage({ lp, timeLimit: TIME_LIMIT_SECONDS });
  });
}

function totalBox(label, value, className = '') {
  return el('div', { className: `total ${className}` },
    el('span', { textContent: label }), el('strong', { textContent: value }));
}

function renderChanges(changes, plan) {
  const { add, remove } = changes;
  if (!add.length && !remove.length) {
    return el('p', { className: 'message', textContent:
      'No hay una compra mejor con estas ofertas. Añade al carrito el resultado del Wizard tal cual.' });
  }
  const wizardLink = el('a', { href: wizard.url, textContent: 'el resultado del Wizard', target: '_blank', rel: 'noopener' });
  const steps = el('ol', {},
    el('li', {}, 'Abre ', wizardLink,
      `, pulsa «Desmarcar ${remove.length} cartas» en el panel y después «Añadir al carrito».`),
    ...add.map((a) => el('li', {},
      `Añade ${a.qty} × `,
      el('a', { href: a.pageUrl || CMCore.cardUrl(a.slug), textContent: a.cardName, target: '_blank', rel: 'noopener' }),
      ` de ${a.seller} (${euro(a.price)}). La oferta aparecerá resaltada en verde.`)));
  return el('div', {},
    el('h3', { textContent: 'Cómo dejar la compra en el carrito' }),
    steps,
    el('p', { className: 'message', textContent:
      `Al terminar, las cartas del carrito deben sumar ${euro(plan.cardsTotal)}. ` +
      `Se sustituyen: ${remove.map((r) => `${r.cardName} de ${r.seller}`).join(', ')}.` }));
}

function renderResults(plan, baseline, model, status, changes) {
  const results = $('results');
  results.replaceChildren();
  const reference = wizard ? wizard.totals.total : baseline.total;
  const savings = reference - plan.total;

  if (status !== 'Optimal') {
    results.append(el('p', { className: 'warning', textContent:
      'El cálculo llegó al tiempo máximo. Esta es la mejor compra encontrada, pero podría existir otra algo más barata.' }));
  }
  for (const s of model.shortages) {
    results.append(el('p', { className: 'warning', textContent:
      `${s.name}: necesitas ${s.wanted} y solo hay ${s.available} disponibles entre las ofertas capturadas.` }));
  }

  results.append(el('div', { className: 'totals' },
    totalBox('Total estimado', euro(plan.total)),
    totalBox('Cartas', euro(plan.cardsTotal)),
    totalBox('Envíos', euro(plan.shippingTotal)),
    totalBox('Vendedores', String(plan.orders.length)),
    totalBox('Ahorro estimado', euro(savings), 'good')));
  results.append(el('p', { className: 'message', textContent: wizard
    ? `El ahorro compara con el resultado del Wizard: ${euro(reference)} con ${wizard.totals.orders} vendedores.`
    : `El ahorro compara con comprar cada carta a su precio más bajo: ${euro(baseline.total)} con ${baseline.orders.length} vendedores.` }));

  const flagged = plan.orders.flatMap((order) => order.items).filter((item) => CMCore.ruleIssues(item.offer).length);
  if (flagged.length) {
    results.append(el('p', { className: 'warning', textContent:
      `${flagged.length} cartas no cumplen tus condiciones: ` +
      flagged.map((item) => `${item.cardName} (${CMCore.ruleIssues(item.offer).join(', ')})`).join(', ') + '.' }));
  }
  if (changes) results.append(renderChanges(changes, plan));

  for (const order of plan.orders) {
    const rows = order.items.map((item) => el('tr', {},
      el('td', { className: 'num', textContent: String(item.qty) }),
      el('td', { textContent: item.cardName }),
      el('td', { textContent: item.offer.expansion || '–' }),
      el('td', { textContent: [item.offer.condition, item.offer.language, item.offer.foil ? 'Foil' : ''].filter(Boolean).join(' · ') }),
      el('td', { className: 'num', textContent: euro(item.offer.price) })));
    const sellerLink = el('a', { href: order.items[0].offer.sellerUrl, textContent: order.seller, target: '_blank', rel: 'noopener' });
    results.append(el('div', { className: 'order' },
      el('div', { className: 'order-head' },
        el('strong', {}, sellerLink, ` (${order.country})`),
        el('span', { textContent: `${order.cards} cartas · ${euro(order.value)} + ${euro(order.shipping)} de envío` })),
      el('div', { className: 'table-wrap' }, el('table', {}, el('tbody', {}, ...rows)))));
  }
}

async function optimize() {
  const button = $('optimize');
  button.disabled = true;
  $('results').replaceChildren();
  $('optimizeMessage').textContent = 'Calculando…';
  try {
    const offers = await loadOffers();
    const captured = await withSellerOffers(offers);
    const pool = wizard ? CMCore.offersWithWizard(wants, captured, wizard) : captured;
    const rates = CMCore.withLearnedShipping(settings, wizard);
    const model = CMCore.buildModel(wants, pool, rates);
    if (!model.needs.length) throw new Error('No hay ofertas válidas capturadas.');
    const solution = await solve(model.lp);
    if (!['Optimal', 'Time limit reached'].includes(solution.status)) {
      throw new Error(`No se pudo resolver (${solution.status}).`);
    }
    const plan = CMCore.interpretSolution(solution.primal, model, rates);
    let changes = null;
    if (wizard) {
      const raw = CMCore.planChanges(plan, wizard);
      changes = { remove: raw.remove, add: raw.add.map((a) => ({ ...a, slug: model.needs[a.cardIndex].slug })) };
      // Los paneles de Cardmarket usan este plan para desmarcar y resaltar ofertas.
      await chrome.storage.local.set({ lastPlan: {
        wizardId: wizard.id,
        remove: changes.remove.map((r) => r.articleId),
        add: changes.add,
        cardsTotal: plan.cardsTotal,
      } });
    }
    renderResults(plan, CMCore.cheapestPerCard(model, rates), model, solution.status, changes);
    const pending = toReview().filter((w) => !offers[w.slug]).length;
    const stale = Object.values(offers).some((o) => Date.now() - o.at > STALE_MS);
    const notes = [];
    if (pending) notes.push(`Faltan ${pending} cartas por capturar.`);
    if (stale) notes.push('Algunas ofertas tienen más de 3 horas.');
    $('optimizeMessage').textContent = notes.join(' ') || 'Listo. Confirma los envíos en el carrito antes de pagar.';
  } catch (error) {
    $('optimizeMessage').textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

async function init() {
  const stored = await chrome.storage.local.get(['wants', 'listText', 'settings', 'wizard']);
  wants = stored.wants || [];
  wizard = stored.wizard || null;
  if (stored.settings) settings = stored.settings;
  $('list').value = stored.listText || '';
  renderShipping();
  renderWizardSummary();
  await renderCapture();

  $('saveList').onclick = async () => {
    const previous = new Set(wants.map((w) => w.slug));
    wants = CMCore.parseList($('list').value);
    wizard = null;
    await chrome.storage.local.remove('wizard');
    renderWizardSummary();
    const keep = new Set(wants.map((w) => w.slug));
    const removed = [...previous].filter((slug) => !keep.has(slug)).map(offerKey);
    if (removed.length) await chrome.storage.local.remove(removed);
    await chrome.storage.local.set({ wants, listText: $('list').value });
    const copies = wants.reduce((sum, w) => sum + w.qty, 0);
    $('listMessage').textContent = `${wants.length} cartas distintas, ${copies} copias en total.`;
    await renderCapture();
  };

  $('clearData').onclick = async () => {
    if (!confirm('¿Borrar la lista, las ofertas capturadas y las tarifas guardadas?')) return;
    await chrome.storage.local.clear();
    location.reload();
  };

  $('startCapture').onclick = async () => {
    const offers = await loadOffers();
    const next = toReview().find((w) => !offers[w.slug]);
    if (next) chrome.tabs.create({ url: CMCore.cardUrl(next.slug) });
  };

  $('saveShipping').onclick = async () => {
    try {
      settings = { shipping: { spain: readTiers('shippingSpain'), eu: readTiers('shippingEu') } };
      await chrome.storage.local.set({ settings });
      $('shippingMessage').textContent = 'Tarifas guardadas.';
    } catch (error) {
      $('shippingMessage').textContent = error.message;
    }
  };

  $('resetShipping').onclick = async () => {
    settings = structuredClone(CMCore.DEFAULT_SETTINGS);
    await chrome.storage.local.remove('settings');
    renderShipping();
    $('shippingMessage').textContent = 'Valores restaurados.';
  };

  $('optimize').onclick = optimize;

  chrome.storage.onChanged.addListener((changes) => {
    if (changes.wizard) location.reload();
    else if (Object.keys(changes).some((key) => key.startsWith('offers:'))) renderCapture();
  });

  if (location.hash === '#calcular' && !$('optimize').disabled) optimize();
}

init();
