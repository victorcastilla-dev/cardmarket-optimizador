// Panel en la página de ofertas de un vendedor filtrada por tu lista de wants.
// Solo lee esta página y únicamente cambia de página cuando pulsas un botón.
(async function () {
  const euro = (n) => n.toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });
  const stored = await chrome.storage.local.get(null);
  const wants = stored.wants || [];
  if (!wants.length) return;

  const page = CMSeller.parseSellerPage(document, location.href);
  if (!page.seller) return;

  const panel = document.createElement('div');
  panel.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647;width:300px;' +
    'padding:12px;border-radius:10px;background:#16202e;color:#f2f5f9;font:14px/1.4 system-ui,sans-serif;' +
    'box-shadow:0 6px 24px rgba(0,0,0,.4)';
  const title = document.createElement('strong');
  title.textContent = `Optimizador · ${page.seller}`;
  const status = document.createElement('div');
  status.style.margin = '6px 0 10px';
  panel.append(title, status);
  document.body.appendChild(panel);

  const primaryStyle = 'width:100%;padding:8px;border:0;border-radius:6px;background:#3b82f6;color:#fff;font-weight:600;cursor:pointer';
  const secondaryStyle = 'width:100%;margin-top:6px;padding:6px;border:1px solid #3b82f6;border-radius:6px;' +
    'background:transparent;color:#93c5fd;cursor:pointer';
  function addButton(text, style, onclick) {
    const button = document.createElement('button');
    button.textContent = text;
    button.style.cssText = style;
    button.onclick = onclick;
    panel.append(button);
    return button;
  }

  // Sin lista de wants en el filtro, la página muestra todo el inventario: hay que elegirla una vez.
  if (!page.wantslistId) {
    if (!page.wantslists.length) {
      status.textContent = 'Abre la pestaña Wants del filtro y elige la lista que usaste en el Wizard.';
      return;
    }
    status.textContent = 'Elige la lista de wants que usaste en el Wizard. Se recordará para los demás vendedores.';
    for (const list of page.wantslists) {
      addButton(`Usar «${list.name}»`, secondaryStyle, async () => {
        await chrome.storage.local.set({ wantslistId: list.id });
        location.href = CMCore.sellerOffersUrl(page.sellerUrl, list.id);
      });
    }
    return;
  }
  if (stored.wantslistId !== page.wantslistId) await chrome.storage.local.set({ wantslistId: page.wantslistId });

  // Guarda las ofertas de las cartas de tu compra. Las páginas siguientes se suman a las anteriores.
  const order = stored.wizard && stored.wizard.orders.find((o) => o.seller === page.seller);
  const country = order ? order.country : page.country;
  const slugs = new Map(wants.map((w) => [w.slug.toLowerCase(), w.slug]));
  const matched = page.offers
    .filter((o) => slugs.has(o.cardSlug.toLowerCase()))
    .map((o) => ({
      ...o, slug: slugs.get(o.cardSlug.toLowerCase()), seller: page.seller, sellerUrl: page.sellerUrl,
      country, pageUrl: location.href,
    }));
  const key = `seller:${page.seller}`;
  const previous = stored[key] ? stored[key].offers.filter((o) => !matched.some((m) => m.id === o.id)) : [];
  await chrome.storage.local.set({ [key]: { at: Date.now(), offers: [...previous, ...matched] } });

  const cards = new Set(matched.map((m) => m.slug)).size;
  const others = page.offers.length - matched.length;
  status.textContent = `${matched.length} ofertas de ${cards} cartas de tu compra en esta página` +
    (others ? ` (${others} de otras cartas de tu lista).` : '.');
  if (page.rows > page.offers.length) {
    status.textContent += ` Atención: ${page.rows - page.offers.length} filas sin leer.`;
    status.style.color = '#fbbf24';
  }

  // Resalta las ofertas de este vendedor que la compra optimizada indica comprar.
  const planned = stored.lastPlan ? stored.lastPlan.add.filter((a) => a.seller === page.seller) : [];
  const rows = planned.map((a) => ({ a, row: document.getElementById(`stockRow${a.offerId}`) })).filter((p) => p.row);
  if (rows.length) {
    for (const { row } of rows) {
      row.style.outline = '3px solid #22c55e';
      row.style.outlineOffset = '-3px';
    }
    rows[0].row.scrollIntoView({ block: 'center' });
    const hint = document.createElement('div');
    hint.style.cssText = 'margin:0 0 10px;color:#4ade80';
    hint.textContent = 'Compra optimizada: ' +
      rows.map(({ a }) => `${a.qty} × ${a.cardName} a ${euro(a.price)}`).join('; ') + ' (resaltadas en verde).';
    panel.insertBefore(hint, status.nextSibling);
  }

  // Siguiente paso: otro vendedor, después las cartas pendientes y por último el cálculo.
  const queue = stored.sellerQueue || [];
  const nextSeller = queue.find((q) => q.seller !== page.seller && !stored[`seller:${q.seller}`]);
  const nextCard = wants.find((w) => w.review !== false && !stored[`offers:${w.slug}`]);
  if (nextSeller) {
    addButton(`Siguiente vendedor: ${nextSeller.seller}`, primaryStyle, () => {
      location.href = CMCore.sellerOffersUrl(nextSeller.url, page.wantslistId);
    });
  } else if (nextCard) {
    addButton(`Siguiente: ${nextCard.name}`, primaryStyle, () => { location.href = CMCore.cardUrl(nextCard.slug); });
  } else {
    addButton('Calcular la compra', primaryStyle, () => { chrome.runtime.sendMessage({ type: 'openResult' }); });
  }
  if (page.nextUrl) {
    addButton('Ver también la página siguiente', secondaryStyle, () => { location.href = page.nextUrl; });
  }
  if (nextSeller || nextCard) {
    addButton('Calcular ya con lo revisado', secondaryStyle, () => { chrome.runtime.sendMessage({ type: 'openResult' }); });
  }
})();
