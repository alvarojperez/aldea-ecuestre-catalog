#!/usr/bin/env node
// Regenera data.json (copia guardada) desde la hoja pública de Google Sheets.
// Uso: npm run sync   (o: node scripts/sync.mjs)
// No incluye "Precio mínimo" (dato interno) ni el propietario (privacidad):
// el catálogo público solo muestra artículo, marca, precio y código.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

export const SHEET_ID = "1C3l1aDCSqVg5CtmlWAObKV3Nf9PSH97kR03d1_-GpcI";
const CSV_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv&gid=0`;

const norm = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

export function parsePrice(v) {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  const s = String(v ?? "").replace(/€/g, "").replace(/\s/g, "");
  if (!s) return null;
  const n = Number(s.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

export function parseCSV(text) {
  const rows = [];
  let row = [], field = "", inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += c;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const TRUTHY = new Set(["si", "sí", "x", "✓", "vendido", "sold", "true", "1", "reservado"]);

export function rowsToItems(rows) {
  const headerIdx = rows.findIndex((r) => r.some((c) => norm(c) === "codigo"));
  if (headerIdx < 0) throw new Error("No se encontró la fila de cabecera (Código, Artículo, …)");
  const headers = rows[headerIdx].map(norm);
  const col = (name, fallback) => {
    const i = headers.findIndex((h) => h === name);
    return i >= 0 ? i : fallback;
  };
  const cCode = col("codigo", 0);
  const cName = headers.findIndex((h) => h.startsWith("articulo"));
  const cBrand = col("marca", 3);
  const cPrice = headers.findIndex((h) => h.startsWith("precio etiqueta"));
  const cSold = headers.findIndex((h) => h.includes("vendido") || h === "estado" || h === "sold");

  const items = [];
  for (const r of rows.slice(headerIdx + 1)) {
    const codigo = String(r[cCode] ?? "").trim();
    const nombre = String(r[cName >= 0 ? cName : 1] ?? "").trim();
    if (!/^\d+$/.test(codigo) || !nombre) continue; // filas en blanco / de reserva
    let marca = String(r[cBrand] ?? "").trim();
    if (marca === "?") marca = "";
    const estadoRaw = cSold >= 0 ? norm(r[cSold]) : "";
    const vendido = TRUTHY.has(estadoRaw) && estadoRaw !== "reservado";
    const reservado = estadoRaw === "reservado";
    items.push({
      codigo: Number(codigo),
      nombre,
      marca,
      precio: parsePrice(r[cPrice]),
      vendido,
      reservado,
    });
  }
  return items;
}

async function main() {
  const res = await fetch(CSV_URL, { headers: { "user-agent": "Mozilla/5.0" } });
  if (!res.ok) throw new Error(`HTTP ${res.status} al descargar la hoja. ¿Sigue pública ("Cualquiera con el enlace")?`);
  const text = await res.text();
  const items = rowsToItems(parseCSV(text));
  if (!items.length) throw new Error("La hoja no devolvió artículos.");
  const out = {
    updatedAt: new Date().toISOString(),
    source: "google-sheets",
    count: items.length,
    items,
  };
  const dest = join(dirname(fileURLToPath(import.meta.url)), "..", "data.json");
  writeFileSync(dest, JSON.stringify(out, null, 2) + "\n");
  console.log(`OK: ${items.length} artículos → data.json (sin propietario ni precio mínimo)`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => { console.error("Error:", e.message); process.exit(1); });
}
