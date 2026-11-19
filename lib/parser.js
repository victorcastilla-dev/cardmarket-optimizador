// Lectura de las filas de ofertas de Cardmarket (versión en inglés de la web).
// Los selectores están agrupados aquí para ajustarlos si cambia la página.
(function (g) {
  const SELECTORS = {
    row: '.article-row',
    seller: '.seller-name a[href*="/Users/"]',
    sellerArea: '.seller-name',
    attributes: '.product-attributes',
    condition: '.article-condition',
    price: '.price-container',
    quantity: '.amount-container .item-count, .item-count',
    expansion: '.expansion-symbol',
  };
  const LANGUAGES = new Set([
    'English', 'French', 'German', 'Spanish', 'Italian', 'S-Chinese', 'Japanese',
    'Portuguese', 'Russian', 'Korean', 'T-Chinese',
  ]);
  const LABELLED = '[aria-label],[data-bs-original-title],[data-original-title],[title]';

  function labelOf(el) {
    return (el.getAttribute('aria-label') || el.getAttribute('data-bs-original-title') ||
      el.getAttribute('data-original-title') || el.getAttribute('title') || '').trim();
  }

  function labelsIn(root) {
    if (!root) return [];
    const nodes = [...root.querySelectorAll(LABELLED)];
    if (root.matches(LABELLED)) nodes.unshift(root);
    return nodes.map(labelOf).filter(Boolean);
  }

  function parsePrice(text) {
    const match = (text || '').match(/(\d[\d.]*(?:,\d{1,2})?)\s*€/);
    if (!match) return NaN;
    return parseFloat(match[1].replace(/\./g, '').replace(',', '.'));
  }

  function parseRow(row) {
    const missing = [];
    const sellerLink = row.querySelector(SELECTORS.seller);
    const seller = sellerLink ? sellerLink.textContent.trim() : '';
    if (!seller) missing.push('vendedor');

    const locationLabel = labelsIn(row.querySelector(SELECTORS.sellerArea))
      .map((l) => l.match(/^Item location:\s*(.+)$/i))
      .find(Boolean);
    const country = locationLabel ? locationLabel[1].trim() : '';
    if (!country) missing.push('país');

    const conditionEl = row.querySelector(SELECTORS.condition);
    const condition = conditionEl ? conditionEl.textContent.trim().toUpperCase() : '';
    if (!condition) missing.push('estado');

    const attributes = row.querySelector(SELECTORS.attributes);
    const labels = labelsIn(attributes);
    const language = labels.find((l) => LANGUAGES.has(l)) || '';
    if (!language) missing.push('idioma');

    const expansionEl = row.querySelector(SELECTORS.expansion);
    const expansion = expansionEl ? labelOf(expansionEl) || expansionEl.textContent.trim() : '';

    const priceEl = row.querySelector(SELECTORS.price);
    const price = parsePrice(priceEl ? priceEl.textContent : '');
    if (!Number.isFinite(price)) missing.push('precio');

    const qtyEl = row.querySelector(SELECTORS.quantity);
    const qty = qtyEl ? parseInt(qtyEl.textContent.trim(), 10) : NaN;
    if (!Number.isInteger(qty)) missing.push('cantidad');

    if (missing.length) return { ok: false, missing };

    const has = (word) => labels.some((l) => l.toLowerCase() === word);
    return {
      ok: true,
      offer: {
        id: (row.id || '').replace(/^articleRow/, '') || `${seller}|${expansion}|${condition}|${language}|${price}`,
        seller,
        sellerUrl: sellerLink.href,
        country,
        condition,
        language,
        expansion,
        price,
        qty,
        foil: has('foil'),
        signed: has('signed'),
        altered: has('altered'),
        playset: has('playset'),
      },
    };
  }

  function parsePage(root) {
    const rows = [...root.querySelectorAll(SELECTORS.row)];
    const offers = [];
    const problems = {};
    for (const row of rows) {
      const result = parseRow(row);
      if (result.ok) offers.push(result.offer);
      else for (const field of result.missing) problems[field] = (problems[field] || 0) + 1;
    }
    return { rows: rows.length, offers, problems };
  }

  g.CMParser = { parsePage, parseRow, parsePrice };
})(self);
