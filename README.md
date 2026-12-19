# Mercadillo · Aldea Ecuestre — catálogo web

Catálogo en línea (en español) de los artículos del mercadillo, pensado para
abrirse desde un código QR en el móvil.

- **Enlace público:** https://alvarojperez.github.io/aldea-ecuestre-catalog/
- **Hoja de datos:** «Mercadillo» en Google Sheets (pública, solo lectura:
  *Cualquiera con el enlace* → *Lector*), pestaña **Hoja 1**.

## Cómo funciona

- **Datos al publicar, nunca en el navegador.** GitHub Actions descarga la
  hoja en cada despliegue (`scripts/sync.mjs`, con el identificador como
  secreto `GOOGLE_SHEET_ID`) y la página solo recibe `data.json`. Ni la
  dirección de la hoja ni el *Precio mínimo* llegan nunca al navegador de
  quien visita el catálogo. Los despliegues ocurren en cada `push` y, de
  forma automática, **cada ~15 minutos** (`schedule` del workflow), así que
  los cambios en la hoja tardan como mucho ese rato en aparecer.
- **Copia guardada.** `npm run sync` regenera `data.json` en local (ver
  «Desarrollo local»); el `data.json` del repositorio sirve de respaldo si
  el secreto no estuviera disponible.
- **Qué se muestra:** código (`n.º …`), artículo, marca y *Precio etiqueta*.
  **No** se muestran el propietario (privacidad, a petición) ni el
  *Precio mínimo* (dato interno: el script de sincronización lo elimina, y la
  página nunca lo pinta).
  ⚠️ Ojo: quien tenga el enlace de la hoja pública sí puede ver la hoja
  entera, incluido el precio mínimo. Si eso importa, conviene mover el
  precio mínimo a otra hoja privada; el catálogo no lo necesita.
- **Filas ignoradas:** sin código numérico, o sin nombre de artículo
  (filas de reserva como las de «Virginia» o códigos sin artículo).
- **Categorías:** la hoja no tiene columna de categoría, así que se infieren
  del nombre del artículo con las reglas de palabras clave de
  `CATEGORY_RULES` en `app.js` (Monturas, Cabezadas y riendas, Filetes y
  bocados, Cinchas, Sudaderos y mantas, Protecciones, Jinete —ropa, botas y
  fustas del jinete—, Cuadra y Otros). Para ajustar una categoría, añade la
  palabra a su regla; lo que empieza por «Protector…» cuenta siempre como
  Protección y lo que empieza por «Cincha» como Cincha.

## Marcar un artículo como vendido

1. En la hoja, añade en la **columna I** la cabecera **`Vendido`**.
2. Cuando se venda un artículo, escribe **`SÍ`** en su fila
   (también valen `x`, `✓`, `vendido`…).
3. El catálogo lo mostrará con la insignia **VENDIDO**, atenuado y al final
   de los resultados, en cuanto ocurra el siguiente despliegue automático
   (~15 min; para forzarlo, en GitHub: *Actions → Deploy catalog… → Run
   workflow*). Quien lo consulta puede ocultarlos con «Solo disponibles».
   Para un artículo apartado, escribe **`Reservado`** y saldrá con la
   insignia «Reservado».

No borres las cabeceras de las columnas A–H ni cambies su orden: el catálogo
las localiza por nombre, así que podéis renombrarlas con cuidado, pero no
duplicarlas.

## Desarrollo local

Sin dependencias (Node ≥ 18 solo para los scripts):

```bash
GOOGLE_SHEET_ID=<id-de-la-hoja> npm run sync   # regenera data.json
npm run dev                                     # http://localhost:8138
```

## Publicar (gratis)

La web es estática (`index.html`, `styles.css`, `app.js`, `data.json`), así
que funciona en cualquier hosting estático:

- **GitHub Pages (en uso):** repositorio público
  `alvarojperez/aldea-ecuestre-catalog`, publicado con GitHub Actions
  (`.github/workflows/pages.yml`). Cada `push` a `main` —y cada ~15 min en
  automático— regenera los datos y publica la nueva versión. Ojo: si el
  repositorio volviera a privado, Pages dejaría de funcionar en el plan
  gratuito.
- **Cloudflare Pages:** `npx wrangler login` y después
  `npx wrangler pages deploy . --project-name aldea-ecuestre-catalog`
  (configuración incluida en `wrangler.toml`).
- **Vercel:** `npx vercel deploy --prod` tras `vercel login`
  (configuración incluida en `vercel.json`).

## Código QR

El cartel imprimible con el código QR está en **`qr-poster.html`** y también
en la dirección corta **`/qr`** (`qr.html`, mismo contenido; en GitHub Pages
`/qr` sirve `qr.html`). Ábrelo en el navegador e imprímelo (o guárdalo como
PDF) para colocarlo en el centro. El QR apunta a la URL pública de arriba:
si la dirección cambia, regenera el QR con esa URL y vuelve a imprimir el
cartel (y actualiza las dos copias del cartel).
