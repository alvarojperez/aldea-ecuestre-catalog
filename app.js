"use strict";
/* Mercadillo · Aldea Ecuestre — catálogo estático con sincronización en directo.
   Fuente viva: Google Sheets (gviz JSON, sin clave). Respaldo: data.json
   generado con `npm run sync`. Ver README.md. */

const SHEET_ID = "1C3l1aDCSqVg5CtmlWAObKV3Nf9PSH97kR03d1_-GpcI";
const GVIZ_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:json&sheet=${encodeURIComponent("Hoja 1")}`;
const REFRESH_MS = 90_000;

const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtPrice = (n) => n == null || Number.isNaN(n) ? "Precio a consultar" :
  new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n);

function parsePrice(v) {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  const s = String(v ?? "").replace(/€/g, "").replace(/\s/g, "");
  if (!s) return null;
  const n = Number(s.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/* ---------- Categorías (inferidas del nombre del artículo) ---------- */
const CATEGORY_RULES = [
  ["Monturas", ["montura", "monturero", "bareback", "estribos", "acciones"]],
  ["Cabezadas y riendas", ["cabezada", "riendas", "ramal", "frontalera", "serreta", "martingala", "petral", "pecho", "collar", "alemanas", "orejeras"]],
  ["Filetes y bocados", ["filete", "bocado", "pelham", "portugues", "pasalenguas", "olivas", "cazuelas", "embocadura", "elevador", "llaves", "palillos"]],
  ["Cinchas", ["cinchuelo", "cincha"]],
  ["Sudaderos y mantas", ["sudadero", "sudaderos", "suadero", "suero", "salva cruz", "manta", "camisa nylon"]],
  ["Protecciones", ["protector", "campana", "vendas", "venda", "panos", "salvador"]],
  ["Jinete", ["chaqueta", "chaleco", "pantalon", "sudadera", "botas", "espuela", "airbag", "guante", "casco", "gorra", "fusta", "tralla"]],
  ["Cuadra", ["cubo", "cazo", "cepillo", "red de", "red heno", "mascara", "organizador", "fustero", "tijerilla", "pelota", "funda"]],
];
function categoryOf(item) {
  const n = norm(item.nombre);
  // Lo que empieza por "Protector…" es una protección aunque lleve cincha
  // (p. ej. "Protector de cola azul con cincha"); y al revés con las cinchas.
  if (n.startsWith("protector")) return "Protecciones";
  if (n.startsWith("cincha") || n.startsWith("cinchuelo")) return "Cinchas";
  for (const [cat, keys] of CATEGORY_RULES) if (keys.some((k) => n.includes(k))) return cat;
  return "Otros";
}

// Color sólido por categoría: solo tiñe el punto junto al nombre de la sección.
const CAT_COLORS = {
  "Monturas": "#a97644", "Cabezadas y riendas": "#5d84a6", "Filetes y bocados": "#7d9159",
  "Cinchas": "#9c657d", "Sudaderos y mantas": "#4d9191", "Protecciones": "#bb9b4a",
  "Jinete": "#77689f", "Cuadra": "#8b8b7d", "Otros": "#977d63",
};

/* ---------- Carga de datos ---------- */
const TRUTHY = new Set(["si", "sí", "x", "✓", "vendido", "sold", "true", "1"]);
function cleanItem(raw) {
  const codigo = Number(raw.codigo);
  const nombre = String(raw.nombre ?? "").trim();
  if (!Number.isInteger(codigo) || !nombre) return null;
  let marca = String(raw.marca ?? "").trim();
  if (marca === "?") marca = "";
  return {
    codigo, nombre, marca,
    precio: parsePrice(raw.precio),
    vendido: !!raw.vendido, reservado: !!raw.reservado,
    categoria: categoryOf({ nombre }),
  };
}

async function fetchLive() {
  const res = await fetch(GVIZ_URL, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  const json = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
  // Sin headers=0, gviz devuelve las filas ya sin título/cabecera y los
  // nombres de columna en table.cols[].label (p. ej. "Mercadillo Código").
  const rows = json.table.rows.map((r) => (r.c || []).map((c) => (c == null ? "" : (c.f ?? c.v ?? ""))));
  const headers = (json.table.cols || []).map((c) => norm(c.label));
  const col = (test, fb) => { const i = headers.findIndex(test); return i >= 0 ? i : fb; };
  const ci = {
    codigo: col((h) => h.includes("codigo"), 0),
    nombre: col((h) => h.startsWith("articulo"), 1),
    marca: col((h) => h === "marca", 3),
    precio: col((h) => h.startsWith("precio etiqueta"), 4),
    estado: col((h) => h.includes("vendido") || h === "estado" || h === "sold", -1),
  };
  return rows.map((r) => {
    const estado = ci.estado >= 0 ? norm(r[ci.estado]) : "";
    return cleanItem({
      codigo: r[ci.codigo], nombre: r[ci.nombre],
      marca: r[ci.marca], precio: r[ci.precio],
      vendido: TRUTHY.has(estado), reservado: estado === "reservado",
    });
  }).filter(Boolean);
}

async function fetchSnapshot() {
  const res = await fetch(`data.json?v=${Date.now()}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  return { items: data.items.map(cleanItem).filter(Boolean), updatedAt: data.updatedAt };
}

/* ---------- Estado y render ---------- */
const $ = (id) => document.getElementById(id);
let items = [], lastUpdate = null, liveOk = false;
const state = { q: "", cat: "", price: "", sort: "codigo", onlyAvail: false };

function statusRank(i) { return i.vendido ? 2 : i.reservado ? 1 : 0; }
function filtered() {
  const q = norm(state.q).replace(/^#/, "").trim();
  let out = items.filter((i) => {
    if (state.cat && i.categoria !== state.cat) return false;
    if (state.onlyAvail && (i.vendido || i.reservado)) return false;
    if (state.price) {
      const [lo, hi] = state.price.split("-").map(Number);
      if (i.precio == null || i.precio < lo || i.precio >= hi) return false;
    }
    if (q) {
      const hay = norm(`${i.nombre} ${i.marca} ${i.categoria} ${i.codigo} #${i.codigo}`);
      if (!q.split(/\s+/).every((t) => hay.includes(t))) return false;
    }
    return true;
  });
  const by = {
    "codigo": (a, b) => a.codigo - b.codigo,
    "precio-asc": (a, b) => (a.precio ?? 1e9) - (b.precio ?? 1e9) || a.codigo - b.codigo,
    "precio-desc": (a, b) => (b.precio ?? -1) - (a.precio ?? -1) || a.codigo - b.codigo,
    "nombre": (a, b) => norm(a.nombre).localeCompare(norm(b.nombre)) || a.codigo - b.codigo,
  }[state.sort];
  return out.sort((a, b) => statusRank(a) - statusRank(b) || by(a, b));
}

function renderStats() {
  const when = lastUpdate ? lastUpdate.toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
  $("liveText").textContent = liveOk
    ? `En directo · ${when}`
    : `Última versión guardada (${when}) · pulsa Actualizar para reintentar`;
  $("liveDot").className = "live-dot " + (liveOk ? "on" : "off");
  const note = $("snapshotNote");
  if (!liveOk && items.length) {
    note.textContent = "Ahora mismo no podemos actualizar el catálogo; es posible que algún artículo vendido aún aparezca disponible. Pregunta el código en el mercadillo.";
    note.classList.remove("hidden");
  } else note.classList.add("hidden");
}

function renderChips() {
  const counts = new Map();
  for (const i of items) counts.set(i.categoria, (counts.get(i.categoria) || 0) + 1);
  const cats = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  $("categoryChips").innerHTML =
    `<button type="button" class="chip ${state.cat === "" ? "active" : ""}" data-cat="">Todo<span class="n">${items.length}</span></button>` +
    cats.map(([c, n]) => `<button type="button" class="chip ${state.cat === c ? "active" : ""}" data-cat="${esc(c)}">${esc(c)}<span class="n">${n}</span></button>`).join("");
}

function cardHTML(i) {
  const badge = i.vendido ? `<span class="badge sold">Vendido</span>` : i.reservado ? `<span class="badge reserved">Reservado</span>` : "";
  return `<article class="card ${i.vendido ? "is-sold" : ""}" style="--cat:${CAT_COLORS[i.categoria] || CAT_COLORS.Otros}" data-codigo="${i.codigo}" tabindex="0" role="button"
      aria-label="${esc(i.nombre)}, código ${i.codigo}, ${fmtPrice(i.precio)}${i.vendido ? ", vendido" : ""}">
    <div class="card-top">
      <span class="card-cat"><span class="cat-dot" aria-hidden="true"></span>${esc(i.categoria)}</span>
      ${badge ? `<span class="card-top-right">${badge}</span>` : ""}
    </div>
    <p class="card-name">${esc(i.nombre)}</p>
    ${i.marca ? `<p class="card-brand">${esc(i.marca)}</p>` : ""}
    <div class="card-meta"><span class="code-chip">n.º ${i.codigo}</span><span class="card-price">${fmtPrice(i.precio)}</span></div>
  </article>`;
}

function render() {
  const list = filtered();
  const grid = $("grid");
  grid.innerHTML = list.map(cardHTML).join("");
  $("emptyState").classList.toggle("hidden", list.length > 0);
  const dirty = state.q || state.cat || state.price || state.onlyAvail;
  $("clearBtn").classList.toggle("hidden", !dirty);
  $("resultCount").textContent = list.length === items.length
    ? `${items.length} artículos en el catálogo`
    : `${list.length} de ${items.length} artículos`;
  renderChips();
}

async function copiarTexto(texto) {
  try { await navigator.clipboard.writeText(texto); return true; } catch { /* sigue abajo */ }
  try {
    const ta = document.createElement("textarea");
    ta.value = texto;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;top:0;left:0;opacity:0";
    document.body.appendChild(ta);
    ta.select(); ta.setSelectionRange(0, texto.length);
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch { return false; }
}

function openDetail(item, push = true) {
  const estado = item.vendido ? "Vendido" : item.reservado ? "Reservado" : "Disponible";
  const badge = item.vendido ? `<span class="badge sold">Vendido</span>` : item.reservado ? `<span class="badge reserved">Reservado</span>` : "";
  $("detailContent").innerHTML = `
    <div class="detail-body" style="--cat:${CAT_COLORS[item.categoria] || CAT_COLORS.Otros}">
      <div class="card-top">
        <span class="card-cat"><span class="cat-dot" aria-hidden="true"></span>${esc(item.categoria)}</span>
        <span class="card-top-right">${badge}<span class="code-chip">n.º ${item.codigo}</span></span>
      </div>
      <h2 id="detailName">${esc(item.nombre)}</h2>
      <p class="detail-price">${fmtPrice(item.precio)}</p>
      <dl class="detail-rows">
        <div><dt>Código</dt><dd>n.º ${item.codigo}</dd></div>
        ${item.marca ? `<div><dt>Marca</dt><dd>${esc(item.marca)}</dd></div>` : ""}
        <div><dt>Categoría</dt><dd>${esc(item.categoria)}</dd></div>
        <div><dt>Estado</dt><dd>${estado}</dd></div>
      </dl>
      <p class="detail-note">${item.vendido
        ? "<strong>Este artículo ya se ha vendido.</strong> Gracias por tu interés; échale un ojo a otros artículos parecidos en el catálogo."
        : `Para conseguirlo, pregunta en el mercadillo por el <strong>código n.º ${item.codigo}</strong>. El precio es el de la etiqueta.`}</p>
      <div class="detail-actions">
        <button type="button" class="btn-share" id="shareBtn">Copiar enlace</button>
        <button type="button" class="btn-ghost" id="detailClose2">Volver al catálogo</button>
      </div>
    </div>`;
  const dlg = $("detailDialog");
  if (!dlg.open) dlg.showModal();
  $("detailClose2").addEventListener("click", () => dlg.close());
  $("shareBtn").addEventListener("click", async () => {
    const url = `${location.origin}${location.pathname}?n=${item.codigo}`;
    // Solo la URL: en macOS/iOS, compartir con title/text mezcla el
    // enlace con el texto (llega "…?n=1 Chaqueta…") y deja de servir.
    if (await copiarTexto(url)) { toast("Enlace copiado"); return; }
    if (navigator.share) {
      try { await navigator.share({ url }); return; }
      catch (e) { if (e?.name === "AbortError") return; }
    }
    toast(url);
  });
  if (push) history.replaceState(null, "", `?n=${item.codigo}`);
}

let toastTimer;
function toast(msg) {
  const t = $("toast"); t.textContent = msg; t.classList.remove("hidden");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add("hidden"), 3200);
}

async function load({ initial = false } = {}) {
  try {
    items = await fetchLive();
    if (items.length < 10) throw new Error("Respuesta inesperada");
    liveOk = true; lastUpdate = new Date();
  } catch {
    if (!items.length || initial) {
      const snap = await fetchSnapshot().catch(() => ({ items: [], updatedAt: null }));
      items = snap.items; lastUpdate = snap.updatedAt ? new Date(snap.updatedAt) : null;
    }
    liveOk = false;
    if (initial && !items.length) lastUpdate = new Date();
  }
  renderStats(); render();
  maybeOpenFromURL();
}

function maybeOpenFromURL() {
  const n = Number(new URLSearchParams(location.search).get("n"));
  if (!n) return;
  const item = items.find((i) => i.codigo === n);
  if (!item) return;
  openDetail(item, false);
  const card = document.querySelector(`[data-codigo="${n}"]`);
  if (card) { card.classList.add("flash"); setTimeout(() => card.classList.remove("flash"), 2600); }
}

function clearFilters() {
  Object.assign(state, { q: "", cat: "", price: "", onlyAvail: false, sort: "codigo" });
  $("searchInput").value = ""; $("priceSelect").value = ""; $("sortSelect").value = "codigo";
  $("availToggle").checked = false; render();
}

/* ---------- Eventos ---------- */
$("searchInput").addEventListener("input", (e) => { state.q = e.target.value; render(); });
$("priceSelect").addEventListener("change", (e) => { state.price = e.target.value; render(); });
$("sortSelect").addEventListener("change", (e) => { state.sort = e.target.value; render(); });
$("availToggle").addEventListener("change", (e) => { state.onlyAvail = e.target.checked; render(); });
$("categoryChips").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-cat]"); if (!btn) return;
  state.cat = btn.dataset.cat; render();
});
$("clearBtn").addEventListener("click", clearFilters);
$("emptyClearBtn").addEventListener("click", clearFilters);
$("refreshBtn").addEventListener("click", async () => {
  $("refreshBtn").textContent = "Actualizando…";
  await load(); $("refreshBtn").textContent = "Actualizar";
});
$("grid").addEventListener("click", (e) => {
  const card = e.target.closest("[data-codigo]"); if (!card) return;
  const item = items.find((i) => i.codigo === Number(card.dataset.codigo));
  if (item) openDetail(item);
});
$("grid").addEventListener("keydown", (e) => {
  if (e.key !== "Enter" && e.key !== " ") return;
  const card = e.target.closest("[data-codigo]"); if (!card) return;
  e.preventDefault();
  const item = items.find((i) => i.codigo === Number(card.dataset.codigo));
  if (item) openDetail(item);
});
$("dialogClose").addEventListener("click", () => $("detailDialog").close());
$("detailDialog").addEventListener("close", () => history.replaceState(null, "", location.pathname));
$("detailDialog").addEventListener("click", (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
document.addEventListener("keydown", (e) => {
  const typing = /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || "");
  if (e.key === "/" && !typing) { e.preventDefault(); $("searchInput").focus(); }
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && lastUpdate && Date.now() - lastUpdate > REFRESH_MS) load();
});
setInterval(() => { if (document.visibilityState === "visible") load(); }, REFRESH_MS);

/* ---------- Arranque ---------- */
$("grid").innerHTML = Array.from({ length: 8 }, () => '<div class="skeleton" aria-hidden="true"></div>').join("");
load({ initial: true });
