// Lectura de la página de ofertas de un vendedor filtrada por una lista de wants:
// /Magic/Users/<vendedor>/Offers/Singles?idWantslist=<id>
(function (g) {
  const LABELLED = '[data-bs-original-title],[data-original-title],[aria-label],[title]';

  function labelOf(el) {
    if (!el) return '';
    return (el.getAttribute('data-bs-original-title') || el.getAttribute('data-original-title') ||
      el.getAttribute('title') || el.getAttribute('aria-label') || '').trim();
  }

  function labelsIn(root) {
    if (!root) return [];
    return [...root.querySelectorAll(LABELLED)].map(labelOf).filter(Boolean);
  }

  function parsePrice(text) {
    const match = (text || '').match(/(\d[\d.]*(?:,\d{1,2})?)\s*€/);
    return match ? parseFloat(match[1].replace(/\./g, '').replace(',', '.')) : NaN;
  }

  // Último tramo del enlace a la carta, sin el sufijo de versión: "Phyrexian-Arena-V3" -> "Phyrexian-Arena".
  function cardSlugOf(href) {
    const last = decodeURIComponent((href || '').split(/[?#]/)[0].split('/').filter(Boolean).pop() || '');
    return last.replace(/-V\d+$/i, '');
  }

  function parseRow(row) {
    const link = row.querySelector('.col-seller a[href*="/Products/Singles/"]');
    const labels = labelsIn(row.querySelector('.product-attributes'));
    const language = labels.map(CMWizard.normalizeLanguage).find((l) => CMWizard.LANGUAGES_EN.has(l)) || '';
    const product = (row.querySelector('.col-thumbnail') || row).innerHTML
      .match(/product-images\.s3\.cardmarket\.com\/\d+\/([^/]+)\/(\d+)\//);
    const conditionEl = row.querySelector('.article-condition');
    const has = (pattern) => labels.some((l) => pattern.test(l));
    const offer = {
      id: (row.id || '').replace(/^stockRow/, ''),
      productId: product ? product[2] : '',
      cardSlug: link ? cardSlugOf(link.getAttribute('href')) : '',
      cardName: link ? link.textContent.trim() : '',
      expansion: labelOf(row.querySelector('.expansion-symbol')),
      condition: conditionEl ? conditionEl.textContent.trim().toUpperCase() : '',
      language,
      foil: has(/^foil$/i),
      signed: has(/firmad|signed/i),
      altered: has(/alterad|altered/i),
      playset: has(/playset/i),
      price: parsePrice((row.querySelector('.col-offer .price-container') || {}).textContent),
      qty: parseInt(((row.querySelector('.col-offer .amount-container .item-count') || {}).textContent || '').trim(), 10),
    };
    const ok = offer.id && offer.cardSlug && offer.condition && offer.language &&
      Number.isFinite(offer.price) && Number.isInteger(offer.qty);
    return ok ? offer : null;
  }

  function wantslistOptions(root) {
    for (const el of root.querySelectorAll('[data-component-name="CategoryOffersFilterComponent"][data-props]')) {
      try {
        const props = JSON.parse(el.getAttribute('data-props'));
        const options = ((props.options || {}).idWantslistOptions || []).filter((o) => o.value);
        if (options.length) return options.map((o) => ({ id: String(o.value), name: o.label }));
      } catch {
        // Ignora bloques que no sean JSON válido.
      }
    }
    return [];
  }

  function parseSellerPage(root, href) {
    const url = new URL(href);
    const sellerMatch = url.pathname.match(/^(\/[a-z]{2}\/Magic\/Users\/([^/]+))\/Offers\/Singles/);
    const rows = [...root.querySelectorAll('#UserOffersTable .article-row')];
    const offers = rows.map(parseRow).filter(Boolean);
    const next = root.querySelector('a.pagination-control[data-direction="next"]:not(.disabled)[href]');
    const flag = root.querySelector('h1 [title], h1 [data-bs-original-title]');
    return {
      seller: sellerMatch ? decodeURIComponent(sellerMatch[2]) : '',
      sellerUrl: sellerMatch ? `${url.origin}${sellerMatch[1]}` : '',
      country: CMWizard.normalizeCountry(labelOf(flag)),
      wantslistId: url.searchParams.get('idWantslist') || '',
      wantslists: wantslistOptions(root),
      nextUrl: next ? new URL(next.getAttribute('href'), url.origin).href : '',
      rows: rows.length,
      offers,
    };
  }

  g.CMSeller = { parseSellerPage, cardSlugOf };
})(self);
