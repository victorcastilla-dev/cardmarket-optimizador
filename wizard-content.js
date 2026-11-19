// Panel en la página de resultados del Shopping Wizard. Solo lee esta página
// y no hace nada hasta que pulsas el botón.
(async function () {
  const euro = (n) => n.toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });
  const wizard = CMWizard.parseResults(document, location.href);

  const panel = document.createElement('div');
  panel.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647;width:300px;' +
    'padding:12px;border-radius:10px;background:#16202e;color:#f2f5f9;font:14px/1.4 system-ui,sans-serif;' +
    'box-shadow:0 6px 24px rgba(0,0,0,.4)';
  const title = document.createElement('strong');
  title.textContent = 'Optimizador de compra';
  const status = document.createElement('div');
  status.style.margin = '6px 0 10px';
  panel.append(title, status);
  document.body.appendChild(panel);

  if (wizard.problems.length) {
    status.textContent = `No he podido leer bien esta página: ${wizard.problems.join('; ')}. ` +
      'Guárdala con Ctrl+S y pásamela para corregirlo.';
    status.style.color = '#fbbf24';
    return;
  }

  const reviewable = CMCore.ordersToReview(wizard);
  const shipping = reviewable.reduce((sum, order) => sum + order.shipping, 0);
  status.textContent = reviewable.length
    ? `${reviewable.length} pedidos se podrían juntar con otros. Pagan ${euro(shipping)} de envío.`
    : 'No hay pedidos que merezca la pena juntar.';

  if (wizard.soldOut.length) {
    const count = wizard.soldOut.reduce((sum, s) => sum + s.count, 0);
    const warning = document.createElement('div');
    warning.style.cssText = 'margin:0 0 10px;color:#fbbf24';
    warning.textContent = `${count} ${count === 1 ? 'carta ya no está' : 'cartas ya no están'} a la venta ` +
      `(${wizard.soldOut.map((s) => s.seller).join(', ')}) y no entran en el cálculo. ` +
      'Pulsa Reiniciar Shopping Wizard para que las busque de nuevo.';
    panel.append(warning);
  }

  const button = document.createElement('button');
  button.style.cssText = 'width:100%;padding:8px;border:0;border-radius:6px;background:#3b82f6;color:#fff;font-weight:600;cursor:pointer';
  const cards = reviewable.reduce((sum, order) => sum + order.items.length, 0);
  button.textContent = cards ? `Optimizar: revisar ${cards} cartas` : 'Ver el resumen';
  button.onclick = async () => {
    button.disabled = true;
    button.textContent = 'Preparando…';
    const reply = await chrome.runtime.sendMessage({ type: 'importWizard', wizard });
    if (reply && reply.ok) {
      button.textContent = 'Listo';
      return;
    }
    button.disabled = false;
    button.textContent = 'Reintentar';
    status.textContent = (reply && reply.error) || 'No se pudo importar el resultado.';
  };
  panel.append(button);

  // Si ya hay una compra optimizada para este resultado, ayuda a dejarla en el carrito.
  const { lastPlan } = await chrome.storage.local.get('lastPlan');
  if (!lastPlan || lastPlan.wizardId !== wizard.id || !lastPlan.remove.length) return;

  const section = document.createElement('div');
  section.style.cssText = 'margin-top:12px;padding-top:10px;border-top:1px solid #334155';
  const info = document.createElement('div');
  info.style.marginBottom = '8px';
  info.textContent = `Compra optimizada: quita ${lastPlan.remove.length} cartas de este resultado` +
    (lastPlan.add.length ? ` y añade ${lastPlan.add.length} de otros vendedores.` : '.');
  const uncheck = document.createElement('button');
  uncheck.style.cssText = button.style.cssText + ';background:#16a34a';
  uncheck.textContent = `Desmarcar ${lastPlan.remove.length} cartas`;
  uncheck.onclick = () => {
    const notFound = [];
    for (const id of lastPlan.remove) {
      const checkbox = document.querySelector(`table input[data-id-article="${id}"]`);
      if (!checkbox) notFound.push(id);
      else if (checkbox.checked) checkbox.click();
    }
    uncheck.disabled = true;
    // Comprueba si la web ha quitado esas cartas también del botón general.
    setTimeout(() => {
      const stillIncluded = lastPlan.remove.filter((id) =>
        document.querySelector(`#ShoppingWizardResult input[name="idArticle[${id}]"]`));
      const total = `Al final, las cartas del carrito deben sumar ${euro(lastPlan.cardsTotal)}.`;
      if (notFound.length) {
        info.textContent = `No encuentro ${notFound.length} de las cartas en esta página. Quítalas a mano del carrito. ${total}`;
        info.style.color = '#fbbf24';
      } else if (stillIncluded.length) {
        info.textContent = 'Desmarcadas, pero el botón general podría añadirlas igualmente. Usa los botones de carrito ' +
          `de cada vendedor y luego añade las cartas nuevas desde la página del optimizador. ${total}`;
        info.style.color = '#fbbf24';
      } else {
        info.textContent = 'Desmarcadas. Pulsa Añadir al carrito y luego añade las cartas nuevas desde la página ' +
          `del optimizador. ${total}`;
      }
      uncheck.textContent = 'Hecho';
    }, 600);
  };
  section.append(info, uncheck);
  panel.append(section);
})();
