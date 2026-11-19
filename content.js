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
  panel.append(title, status, button);
  document.body.appendChild(panel);

  const offerKey = (slug) => `offers:${slug}`;

  async function pendingWants() {
    const stored = await chrome.storage.local.get(wants.map((w) => offerKey(w.slug)));
    return wants.filter((w) => w.review !== false && !stored[offerKey(w.slug)]);
  }

  function findWant() {
    const aliased = aliases[urlSlug];
    return wants.find((w) => w.slug.toLowerCase() === urlSlug || w.slug === aliased);
  }

  async function showNextButton() {
    const pending = (await pendingWants()).filter((w) => w.slug !== currentWant.slug);
    if (!pending.length) {
      button.textContent = 'Calcular la compra';
      button.onclick = () => { chrome.runtime.sendMessage({ type: 'openResult' }); };
      return;
    }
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

  async function capture() {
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
