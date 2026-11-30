// Panel flotante en las páginas de carta. Solo lee la página abierta y
// únicamente cambia de página cuando pulsas un botón.
(async function () {
  const { wants = [], aliases = {} } = await chrome.storage.local.get(['wants', 'aliases']);
  if (!wants.length) return;

  const match = location.pathname.match(/\/Magic\/Cards\/([^/?#]+)/);
  if (!match) return;
  const urlSlug = decodeURIComponent(match[1]).toLowerCase();

  const panel = document.createElement('div');
  panel.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647;width:280px;' +
    'padding:12px;border-radius:10px;background:#16202e;color:#f2f5f9;font:14px/1.4 system-ui,sans-serif;' +
    'box-shadow:0 6px 24px rgba(0,0,0,.4)';
  const title = document.createElement('strong');
  const status = document.createElement('div');
  status.style.margin = '6px 0 10px';
  const button = document.createElement('button');
  button.style.cssText = 'width:100%;padding:8px;border:0;border-radius:6px;background:#3b82f6;color:#fff;font-weight:600;cursor:pointer';
  const hint = document.createElement('div');
  hint.style.cssText = 'margin:0 0 10px;color:#4ade80';
  const calcNow = document.createElement('button');
  calcNow.textContent = 'Calcular ya con lo revisado';
  calcNow.style.cssText = 'width:100%;margin-top:6px;padding:6px;border:1px solid #3b82f6;border-radius:6px;' +
    'background:transparent;color:#93c5fd;cursor:pointer';
  calcNow.onclick = () => { chrome.runtime.sendMessage({ type: 'openResult' }); };
  panel.append(title, status, hint, button, calcNow);
  document.body.appendChild(panel);

  const offerKey = (slug) => `offers:${slug}`;
  const euro = (n) => n.toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });

  async function pendingWants() {
    const stored = await chrome.storage.local.get(wants.map((w) => offerKey(w.slug)));
    return wants.filter((w) => w.review !== false && !stored[offerKey(w.slug)]);
  }

  function findWant() {
    const aliased = aliases[urlSlug];
    const key = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    return wants.find((w) => key(w.slug) === key(urlSlug) || w.slug === aliased);
  }

  async function showNextButton() {
    const pending = (await pendingWants()).filter((w) => w.slug !== currentWant.slug);
    if (!pending.length) {
      button.textContent = 'Calcular la compra';
      button.onclick = () => { chrome.runtime.sendMessage({ type: 'openResult' }); };
      calcNow.style.display = 'none';
      return;
    }
    calcNow.style.display = '';
    button.textContent = `Siguiente: ${pending[0].name} (quedan ${pending.length})`;
    button.onclick = () => { location.href = CMCore.cardUrl(pending[0].slug); };
  }

  const currentWant = findWant();

  if (!currentWant) {
    const pending = await pendingWants();
    title.textContent = 'Carta fuera de la lista';
    if (!pending.length) {
      status.textContent = 'Ya has capturado todas las cartas.';
      button.remove();
      return;
    }
    status.textContent = `Si esta página corresponde a "${pending[0].name}", asígnala.`;
    button.textContent = `Usar para ${pending[0].name}`;
    button.onclick = async () => {
      aliases[urlSlug] = pending[0].slug;
      await chrome.storage.local.set({ aliases });
      location.reload();
    };
    return;
  }

  title.textContent = currentWant.name;

  // Resalta la oferta que la compra optimizada indica comprar en esta carta.
  const { lastPlan } = await chrome.storage.local.get('lastPlan');
  const planned = lastPlan ? lastPlan.add.filter((a) => a.slug === currentWant.slug) : [];
  let scrolled = false;
  function highlightPlanned() {
    if (!planned.length) return;
    const found = planned.map((a) => ({ a, row: document.getElementById(`articleRow${a.offerId}`) }));
    for (const { row } of found) {
      if (row) {
        row.style.outline = '3px solid #22c55e';
        row.style.outlineOffset = '-3px';
      }
    }
    hint.textContent = 'Compra optimizada: ' + found.map(({ a, row }) =>
      `${a.qty} × de ${a.seller} a ${euro(a.price)}${row ? ' (resaltada en verde)' : ' (no aparece ahora en esta página)'}`).join('; ');
    const first = found.find((f) => f.row);
    if (first && !scrolled) {
      first.row.scrollIntoView({ block: 'center' });
      scrolled = true;
    }
  }

  async function capture() {
    highlightPlanned();
    const result = CMParser.parsePage(document);
    const failed = result.rows - result.offers.length;
    if (result.rows === 0) {
      status.textContent = 'No veo ofertas en esta página.';
      await showNextButton();
      return;
    }
    await chrome.storage.local.set({
      [offerKey(currentWant.slug)]: { offers: result.offers, at: Date.now(), rows: result.rows, failed, problems: result.problems },
    });
    const eligible = result.offers.filter(CMCore.isEligible).length;
    status.textContent = `${result.offers.length} ofertas leídas, ${eligible} válidas.`;
    if (failed > 0) {
      status.textContent += ` Atención: ${failed} filas sin leer (${Object.keys(result.problems).join(', ')}).`;
      status.style.color = '#fbbf24';
    } else {
      status.style.color = '';
    }
    await showNextButton();
  }

  let timer;
  new MutationObserver((mutations) => {
    if (mutations.every((m) => panel.contains(m.target))) return;
    clearTimeout(timer);
    timer = setTimeout(capture, 600);
  }).observe(document.body, { childList: true, subtree: true });

  await capture();
})();
