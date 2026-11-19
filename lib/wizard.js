// Lectura de la página de resultados del Shopping Wizard de Cardmarket.
// Funciona con la web en español o en inglés.
(function (g) {
  const COUNTRIES = {
    Alemania: 'Germany', Austria: 'Austria', 'Bélgica': 'Belgium', Bulgaria: 'Bulgaria', Chipre: 'Cyprus',
    Croacia: 'Croatia', Dinamarca: 'Denmark', Eslovaquia: 'Slovakia', Eslovenia: 'Slovenia', 'España': 'Spain',
    Estonia: 'Estonia', Finlandia: 'Finland', Francia: 'France', Grecia: 'Greece', 'Hungría': 'Hungary',
    Irlanda: 'Ireland', Italia: 'Italy', Letonia: 'Latvia', Lituania: 'Lithuania', Luxemburgo: 'Luxembourg',
    Malta: 'Malta', 'Países Bajos': 'Netherlands', Polonia: 'Poland', Portugal: 'Portugal',
    'República Checa': 'Czech Republic', Chequia: 'Czechia', 'Rumanía': 'Romania', Suecia: 'Sweden',
  };
  const LANGUAGES = {
    'Inglés': 'English', 'Francés': 'French', 'Alemán': 'German', 'Español': 'Spanish', Italiano: 'Italian',
    'Chino-S': 'S-Chinese', 'Japonés': 'Japanese', 'Portugués': 'Portuguese', Ruso: 'Russian',
    Coreano: 'Korean', 'Chino-T': 'T-Chinese',
  };
  const LABELLED = '[data-bs-original-title],[data-original-title],[aria-label],[title]';

  function labelOf(el) {
    if (!el) return '';
    return (el.getAttribute('data-bs-original-title') || el.getAttribute('data-original-title') ||
      el.getAttribute('title') || el.getAttribute('aria-label') || '').trim();
  }

  function labelsIn(root) {
    if (!root) return [];
    const nodes = [...root.querySelectorAll(LABELLED)];
    if (root.matches(LABELLED)) nodes.unshift(root);
    return nodes.map(labelOf).filter(Boolean);
  }

  function parsePrice(text) {
    const match = (text || '').match(/(\d[\d.]*(?:,\d{1,2})?)\s*€/);
    return match ? parseFloat(match[1].replace(/\./g, '').replace(',', '.')) : NaN;
  }

  function parseItem(row) {
    const cells = row.cells;
    const product = cells[1].innerHTML.match(/product-images\.s3\.cardmarket\.com\/\d+\/([^/]+)\/(\d+)\//);
    const checkbox = row.querySelector('[data-id-article]');
    const extras = labelsIn(cells[7]);
    const has = (pattern) => extras.some((label) => pattern.test(label));
    const language = labelsIn(cells[5])[0] || '';
    return {
      articleId: checkbox ? checkbox.getAttribute('data-id-article') : '',
      productId: product ? product[2] : '',
      setCode: product ? product[1] : '',
      qty: parseInt(cells[2].textContent.trim(), 10),
      name: cells[3].textContent.trim(),
      expansion: labelsIn(cells[4])[0] || '',
      language: LANGUAGES[language] || language,
      condition: cells[6].textContent.trim().toUpperCase(),
      foil: has(/foil/i),
      signed: has(/firmad|signed/i),
      altered: has(/alterad|altered/i),
      playset: has(/playset/i),
      price: parsePrice(cells[8].textContent),
    };
  }

  function parseOrder(card) {
    const link = card.querySelector('.seller-name a[href*="/Users/"]');
    const location = labelsIn(card.querySelector('.seller-name')).find((label) => label.includes(':')) || '';
    const country = location.slice(location.lastIndexOf(':') + 1).trim();
    const amounts = [...card.querySelectorAll('dl dd')].map((dd) => dd.textContent);
    const items = [...card.querySelectorAll('table tbody tr')].map(parseItem);
    return {
      seller: link ? link.textContent.trim() : '',
      sellerUrl: link ? new URL(link.getAttribute('href'), 'https://www.cardmarket.com').href : '',
      country: COUNTRIES[country] || country,
      cards: items.reduce((sum, item) => sum + item.qty, 0),
      value: parsePrice(amounts[1]),
      shipping: parsePrice(amounts[2]),
      total: parsePrice(amounts[3]),
      items,
    };
  }

  function round(n) {
    return Math.round(n * 100) / 100;
  }

  function parseResults(root, url) {
    const summary = [...root.querySelectorAll('#ShoppingWizardResult dl dd')].map((dd) => dd.textContent);
    const orders = [...root.querySelectorAll('.detailed-result-card')].map(parseOrder);
    const totals = {
      cards: parseInt(summary[2], 10),
      value: parsePrice(summary[1]),
      shipping: parsePrice(summary[3]),
      orders: parseInt(summary[4], 10),
      total: parsePrice(summary[5]),
    };

    const problems = [];
    const sum = (field) => round(orders.reduce((acc, order) => acc + order[field], 0));
    if (orders.length !== totals.orders) problems.push('pedidos');
    if (orders.reduce((acc, order) => acc + order.cards, 0) !== totals.cards) problems.push('cartas');
    if (sum('value') !== totals.value) problems.push('valor');
    if (sum('shipping') !== totals.shipping) problems.push('envíos');
    for (const order of orders) {
      if (!order.seller || !order.country) problems.push('vendedor');
      for (const item of order.items) {
        if (!item.articleId || !item.productId || !Number.isFinite(item.price) || !item.language || !item.condition) {
          problems.push(`artículo ${item.name}`);
        }
      }
    }

    const id = ((url || '').match(/\/Results\/([^/?#]+)/) || [])[1] || String(totals.total);
    return { id, url: url || '', totals, orders, problems: [...new Set(problems)] };
  }

  g.CMWizard = { parseResults };
})(self);
