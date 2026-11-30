# Ficha para Chrome Web Store y Edge Add-ons

Textos listos para copiar en el formulario de publicación.

## Datos básicos

- **Nombre:** Optimizador de compra para Cardmarket
- **Resumen (máx. 132 caracteres):** Mejora el resultado del Shopping Wizard de Cardmarket juntando pedidos para pagar menos envío. Extensión no oficial.
- **Categoría:** Compras (Chrome) / Compras (Edge)
- **Idioma:** Español
- **Política de privacidad:** enlace público a `PRIVACY.md` en el repositorio de GitHub.

## Descripción

Optimizador de compra para Cardmarket mejora el resultado del Shopping Wizard de Cardmarket para Magic: The Gathering. El Wizard suele repartir tu lista entre muchos vendedores y pagas un envío por cada pedido. Esta extensión busca cómo juntar cartas en menos pedidos para que pagues menos en total.

Cómo funciona:
1. Ejecuta el Shopping Wizard como siempre y pulsa «Optimizar» en el panel que aparece en la página de resultados.
2. La extensión abre las ofertas de los vendedores con más inventario, filtradas por tu lista de wants, y las fichas de las cartas que merece la pena revisar. Pasas de una a otra con un botón.
3. Calcula la combinación más barata con los gastos de envío reales del Wizard y te dice qué cartas quitar y añadir.
4. En la página del Wizard desmarca las cartas sustituidas, y las cartas nuevas aparecen resaltadas en verde.

Reglas de compra: estado EX o mejor, foil o no foil indistinto, y prioridad a inglés o español si cuestan hasta 0,10 € más.

Privacidad: todo se guarda en tu navegador. La extensión no compra nada por ti, no navega sola por Cardmarket y no envía datos de tu cuenta a ningún sitio.

Extensión no oficial, sin relación con Cardmarket ni con Sammelkartenmarkt GmbH & Co. KG. Magic: The Gathering es una marca de Wizards of the Coast.

## Pestaña «Prácticas de privacidad» (Chrome)

**Propósito único:**
Ayudar a comprar cartas de Magic: The Gathering en Cardmarket más baratas, optimizando el resultado del Shopping Wizard para reducir los gastos de envío.

**Justificación de permisos:**
- `storage`: guarda en el navegador el resultado del Wizard importado, las ofertas leídas, la lista de wants elegida y las tarifas de envío, para calcular la compra entre varias páginas.
- `https://api.scryfall.com/*` (permiso de host): obtiene el nombre en inglés de cada carta a partir de su número de producto de Cardmarket, necesario para abrir la ficha correcta de cada carta.
- Scripts de contenido en `www.cardmarket.com`: muestran el panel de la extensión y leen las ofertas en la página de resultados del Shopping Wizard, en las fichas de carta y en las ofertas de vendedores. Solo se ejecutan en esas páginas.

**¿Usa código remoto?** No. Todo el código, incluido el solver de optimización (HiGHS compilado a WebAssembly), va dentro del paquete.

**Uso de datos:** marca que la extensión **no recoge** ninguna de las categorías de datos de usuario. La información de las páginas de Cardmarket se procesa y guarda solo en el navegador, y a Scryfall solo se envían números de producto, que no identifican al usuario.

Marca las tres certificaciones: no se venden datos a terceros, no se usan para fines ajenos al propósito único y no se usan para determinar solvencia ni conceder préstamos.

## Imágenes que tienes que preparar

- **Icono de la tienda:** `icons/icon128.png` (ya incluido).
- **Capturas de pantalla:** al menos una, de 1280 × 800 o 640 × 400 píxeles. Sugerencias:
  1. El panel en la página de resultados del Wizard.
  2. El panel en la página de ofertas de un vendedor.
  3. La página del optimizador con el resultado y el ahorro.
- **Imagen promocional pequeña (opcional en Chrome):** 440 × 280 píxeles.

Antes de hacer las capturas, tapa tu nombre de usuario de Cardmarket y tu saldo si aparecen.
