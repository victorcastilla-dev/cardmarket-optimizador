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

  function parseItem(row, amounts) {
    const cells = row.cells;
    const product = cells[1].innerHTML.match(/product-images\.s3\.cardmarket\.com\/\d+\/([^/]+)\/(\d+)\//);
    const checkbox = row.querySelector('[data-id-article]');
    const articleId = checkbox ? checkbox.getAttribute('data-id-article') : '';
    const extras = labelsIn(cells[7]);
    const has = (pattern) => extras.some((label) => pattern.test(label));
    const language = labelsIn(cells[5])[0] || '';
    return {
      articleId,
      productId: product ? product[2] : '',
      setCode: product ? product[1] : '',
      qty: amounts[articleId] || parseInt(cells[2].textContent.replace(/\D/g, ''), 10),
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
    const figures = [...card.querySelectorAll('dl dd')].map((dd) => dd.textContent);
    // Copias de cada artículo, tal como las envía el botón de añadir al carrito.
    const amounts = {};
    for (const input of card.querySelectorAll('input[name^="amount["]')) {
      const id = (input.name.match(/^amount\[(\d+)\]$/) || [])[1];
      const qty = parseInt(input.value, 10);
      if (id && qty > 0) amounts[id] = qty;
    }
    const items = [...card.querySelectorAll('table tbody tr')].map((row) => parseItem(row, amounts));
    const value = parsePrice(figures[1]);

    // Con varias copias, la columna de precio puede mostrar el total de la línea.
    const unitSum = round(items.reduce((sum, item) => sum + item.price * item.qty, 0));
    const lineSum = round(items.reduce((sum, item) => sum + item.price, 0));
    if (unitSum !== value && lineSum === value) {
      for (const item of items) item.price = Math.round((item.price / item.qty) * 10000) / 10000;
    }

    const cards = items.reduce((sum, item) => sum + item.qty, 0);
    // "3804 Ventas | 39579 Artículos disponibles": el segundo número es el tamaño de su inventario.
    const stock = labelOf(card.querySelector('.sell-count')).match(/\|\D*?(\d[\d.]*)/);
    // Si un artículo se vende mientras tanto, desaparece de la lista pero se sigue contando.
    const listed = parseInt(figures[0], 10);
    return {
      seller: link ? link.textContent.trim() : '',
      sellerUrl: link ? new URL(link.getAttribute('href'), 'https://www.cardmarket.com').href : '',
      country: COUNTRIES[country] || country,
      cards,
      inventory: stock ? parseInt(stock[1].replace(/\./g, ''), 10) : 0,
      missing: Math.max(0, (Number.isInteger(listed) ? listed : cards) - Math.max(cards, items.length)),
      value,
      shipping: parsePrice(figures[2]),
      total: parsePrice(figures[3]),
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
    // El resumen puede contar copias o artículos distintos: se acepta cualquiera de los dos.
    const copies = orders.reduce((acc, order) => acc + order.cards, 0);
    const articles = orders.reduce((acc, order) => acc + order.items.length, 0);
    if (orders.length !== totals.orders) problems.push(`pedidos (resumen ${totals.orders}, leídos ${orders.length})`);
    // Faltan cartas ya vendidas: es un aviso, no un error, si cuadran con lo que falta en cada pedido.
    const missing = orders.reduce((acc, order) => acc + order.missing, 0);
    const matches = (count) => count === totals.cards || count + missing === totals.cards;
    if (!matches(copies) && !matches(articles)) {
      problems.push(`cartas (resumen ${totals.cards}, leídas ${copies} copias en ${articles} artículos)`);
    }
    if (sum('value') !== totals.value) problems.push(`valor (resumen ${totals.value}, leído ${sum('value')})`);
    if (sum('shipping') !== totals.shipping) problems.push(`envíos (resumen ${totals.shipping}, leídos ${sum('shipping')})`);
    for (const order of orders) {
      if (!order.seller || !order.country) problems.push('vendedor');
      const itemsValue = round(order.items.reduce((acc, item) => acc + item.price * item.qty, 0));
      if (itemsValue !== order.value) problems.push(`precios de ${order.seller} (${itemsValue} frente a ${order.value})`);
      for (const item of order.items) {
        if (!item.articleId || !item.productId || !Number.isFinite(item.price) || !item.language || !item.condition) {
          problems.push(`artículo ${item.name}`);
        }
      }
    }

    const id = ((url || '').match(/\/Results\/([^/?#]+)/) || [])[1] || String(totals.total);
    const soldOut = orders.filter((order) => order.missing > 0)
      .map((order) => ({ seller: order.seller, count: order.missing }));
    return { id, url: url || '', totals, orders, soldOut, problems: [...new Set(problems)] };
  }

  const normalizeCountry = (name) => COUNTRIES[name] || name;
  const normalizeLanguage = (name) => LANGUAGES[name] || name;
  const LANGUAGES_EN = new Set(Object.values(LANGUAGES));

  g.CMWizard = { parseResults, normalizeCountry, normalizeLanguage, LANGUAGES_EN };
})(self);
