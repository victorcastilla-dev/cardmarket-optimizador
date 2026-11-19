// Panel en la página de resultados del Shopping Wizard. Solo lee esta página
// y no hace nada hasta que pulsas el botón.
(function () {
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
    status.textContent = `No he podido leer bien esta página (${wizard.problems.join(', ')}).`;
    status.style.color = '#fbbf24';
    return;
  }

  const reviewable = CMCore.ordersToReview(wizard);
  const shipping = reviewable.reduce((sum, order) => sum + order.shipping, 0);
  status.textContent = reviewable.length
    ? `${reviewable.length} pedidos se podrían juntar con otros. Pagan ${euro(shipping)} de envío.`
    : 'No hay pedidos que merezca la pena juntar.';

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
})();
