# Optimizador de compra para Cardmarket

Extensión para Chrome y Edge que mejora el resultado del **Shopping Wizard** de Cardmarket (Magic: The Gathering). Busca cómo juntar pedidos para pagar menos envío y te dice exactamente qué cambiar antes de comprar.

> Proyecto personal no oficial. No está afiliado a Cardmarket ni tiene su aprobación.

## Cómo funciona

1. Ejecutas el Shopping Wizard en Cardmarket como siempre.
2. En la página de resultados aparece un panel. Al pulsar **Optimizar**, la extensión lee los pedidos, los precios y los gastos de envío reales.
3. Primero te abre la página de ofertas de los 4 vendedores del Wizard con más inventario, filtrada por tu lista de wants. Así ve de una vez qué otras cartas tuyas tienen y si conviene juntarlas en su pedido. La primera vez tendrás que elegir tu lista de wants en el panel.
4. Después te abre las fichas de las cartas que merece la pena revisar: las de pedidos con una sola carta o en los que el envío cuesta más que las cartas. Pasas de una página a otra con el botón **Siguiente**.
5. En la última carta, **Calcular la compra** busca la combinación más barata. Si quieres parar antes, cada ficha tiene el botón **Calcular ya con lo revisado**.
6. Para dejar la compra en el carrito, vuelve a la página del Wizard y pulsa **Desmarcar** en el panel para quitar las cartas sustituidas. Las cartas nuevas aparecen resaltadas en verde en la página donde se encontraron.

Las cartas que no revisas mantienen la oferta del Wizard, así que el resultado nunca es peor que el original salvo por la regla del idioma (ver abajo).

## Reglas de compra

- Estado **EX o mejor**.
- **Foil o no foil da igual**: manda el precio.
- Se descartan las cartas firmadas, alteradas y los playsets.
- Una carta en **inglés o español** gana si cuesta hasta **0,10 €** más que en otro idioma.
- Una carta solo cambia de vendedor si el coste total baja, contando lo que suba el envío del vendedor nuevo.
- A igualdad de coste se mantiene la oferta del Wizard para no pedirte cambios innecesarios.

Las reglas están en [lib/core.js](lib/core.js).

## Instalación

1. Descarga o clona este repositorio.
2. Abre `chrome://extensions` en Chrome o `edge://extensions` en Edge.
3. Activa el **modo de desarrollador**.
4. Pulsa **Cargar descomprimida** y elige la carpeta del proyecto.

Tras actualizar el código, pulsa **Recargar** en la tarjeta de la extensión.

## Publicar en las tiendas

1. Sube el número de `version` en `manifest.json`.
2. Genera el paquete: `powershell -ExecutionPolicy Bypass -File build.ps1`. Crea `dist/optimizador-cardmarket-<versión>.zip` solo con los archivos de la extensión.
3. Sube ese ZIP a [Chrome Web Store](https://chrome.google.com/webstore/devconsole) o a [Edge Add-ons](https://partner.microsoft.com/dashboard/microsoftedge/overview).
4. Rellena la ficha con los textos de [store/ficha-tienda.md](store/ficha-tienda.md) y enlaza la [política de privacidad](PRIVACY.md).

## Privacidad

- Todo se guarda en el almacenamiento local del navegador. No hay servidor propio.
- La extensión solo lee las páginas de Cardmarket que tú abres y solo cambia de página cuando pulsas un botón.
- Para conocer el nombre en inglés de cada carta consulta la API pública de [Scryfall](https://scryfall.com/docs/api). Solo envía el número de producto de Cardmarket, nunca datos de tu cuenta.
- Nunca añade nada al carrito ni compra por ti.

## Limitaciones

- Solo considera los vendedores que aparecen en las ofertas cargadas de cada ficha y los 4 vendedores grandes revisados. Puede existir una combinación mejor con vendedores que no se muestran.
- En la página de cada vendedor solo lee la página abierta (ordenada de más barata a más cara). Si tiene más páginas, el panel ofrece abrir la siguiente.
- El envío de pedidos de más de 25 € es una estimación si el Wizard no incluye ningún pedido así. Puedes ajustar las tarifas en la página del optimizador.
- No revisa los pedidos de varias cartas en los que el envío cuesta menos que las cartas.
- Si Cardmarket cambia el diseño de sus páginas, puede dejar de leerlas. Los selectores están en [lib/parser.js](lib/parser.js) y [lib/wizard.js](lib/wizard.js).
- Confirma siempre el total en el carrito antes de pagar.

## Estructura

| Archivo | Función |
|---|---|
| `manifest.json` | Configuración de la extensión (Manifest V3) |
| `wizard-content.js` | Panel en la página de resultados del Wizard |
| `content.js` | Panel en las fichas de carta: captura ofertas y pasa a la siguiente |
| `seller-content.js` | Panel en las ofertas de un vendedor filtradas por tu lista de wants |
| `lib/seller.js` | Lectura de las ofertas de un vendedor |
| `background.js` | Importa el resultado del Wizard y traduce los nombres con Scryfall |
| `app.html`, `app.js`, `app.css` | Página del optimizador con el resultado |
| `solver-worker.js` | Ejecuta el cálculo en segundo plano |
| `lib/core.js` | Reglas de compra, tarifas de envío y modelo de optimización |
| `lib/wizard.js` | Lectura de la página de resultados del Wizard |
| `lib/parser.js` | Lectura de las ofertas en las fichas de carta |
| `vendor/` | Solver [HiGHS](https://highs.dev) compilado para el navegador ([highs-js](https://github.com/lovasoa/highs-js)) |

La compra óptima se calcula como un problema de programación lineal entera: elige cuántas copias comprar de cada oferta y qué tarifa de envío paga cada vendedor, minimizando precio más envíos.

## Licencia

Software propietario de uso gratuito. Puedes instalarlo, usarlo y modificarlo para tu uso privado, pero no venderlo, redistribuirlo, publicarlo en otras tiendas ni incluirlo en productos o servicios comerciales sin permiso escrito del titular. Ver [LICENSE](LICENSE).

El solver de `vendor/` es de terceros y se distribuye con su propia licencia MIT. Ver [vendor/HIGHS-LICENSE.txt](vendor/HIGHS-LICENSE.txt).
