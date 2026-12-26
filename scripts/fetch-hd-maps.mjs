// Saves a high-resolution trail map (a PDF) for each resort in scripts/hd-maps.json as
// public/trailmaps/<resort id>.pdf. An entry gives a direct "url", or a "skimap" name: then the
// newest PDF map of the first matching ski area on skimap.org, which collects resorts' official
// maps. "area" pins a skimap ski area id. What it did goes to scripts/hd-maps-report.txt.
// Run by .github/workflows/fetch-hd-maps.yml (resort sites can't be reached from every machine).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const MAX_MB = 45; // GitHub warns over 50 MB a file
const list = JSON.parse(readFileSync(new URL('./hd-maps.json', import.meta.url), 'utf8'));
const dir = new URL('../public/trailmaps/', import.meta.url);
mkdirSync(dir, { recursive: true });
const report = [];
const UA = { 'User-Agent': 'Mozilla/5.0 (SomeGoodSki trail-map fetch; github.com/gursinai/somegoodski)' };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const get = async (url) => { await sleep(400); return fetch(url, { headers: UA, redirect: 'follow' }); };
const text = async (url) => { const r = await get(url); if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`); return r.text(); };
const abs = (href, base) => new URL(href.replace(/&amp;/g, '&'), base).href;
const strip = (html) => html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

async function skimapArea(name) {
  const url = `https://skimap.org/search/results?query=${encodeURIComponent(name)}`;
  const html = await text(url);
  const hits = [...html.matchAll(/href="([^"]*\/skiareas\/view\/(\d+))"[^>]*>([\s\S]*?)<\/a>/gi)]
    .map((m) => ({ id: m[2], name: strip(m[3]).trim() })).filter((h) => h.name);
  const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return hits.find((h) => norm(h.name).includes(norm(name))) ?? hits[0];
}

/** The ski area's maps, newest year first, each with its PDF if it has one. */
async function skimapMaps(areaId) {
  const html = await text(`https://skimap.org/skiareas/view/${areaId}`);
  const ids = [...new Set([...html.matchAll(/\/skimaps\/view\/(\d+)/g)].map((m) => m[1]))].slice(0, 12);
  const maps = [];
  for (const id of ids) {
    const page = `https://skimap.org/skimaps/view/${id}`;
    try {
      const h = await text(page);
      const pdf = [...h.matchAll(/href="([^"]+\.pdf)"/gi)].map((m) => abs(m[1], page))[0];
      const t = strip(h);
      const year = Number((t.match(/\b(?:Year|Season)\b[^0-9]{0,20}((?:19|20)\d{2})/i) ?? t.match(/\b(20[0-3]\d)\b/) ?? [])[1] ?? 0);
      maps.push({ id, pdf, year });
    } catch (e) { maps.push({ id, error: e.message, year: 0 }); }
  }
  return maps.sort((a, b) => b.year - a.year);
}

async function save(id, url) {
  const res = await get(url);
  const buf = Buffer.from(await res.arrayBuffer());
  if (!res.ok || buf.subarray(0, 4).toString() !== '%PDF') return `not a PDF (HTTP ${res.status})`;
  if (buf.length > MAX_MB * 1048576) return `too big (${(buf.length / 1048576).toFixed(1)} MB)`;
  writeFileSync(new URL(`${id}.pdf`, dir), buf);
  return `saved ${(buf.length / 1048576).toFixed(1)} MB`;
}

for (const [id, entry] of Object.entries(list)) {
  if (existsSync(new URL(`${id}.pdf`, dir)) && !entry.replace) { report.push(`${id}: kept`); continue; }
  try {
    if (entry.url) { report.push(`${id}: ${entry.url} -> ${await save(id, entry.url)}`); continue; }
    const area = entry.area ? { id: String(entry.area), name: '(pinned)' } : await skimapArea(entry.skimap);
    if (!area) { report.push(`${id}: no skimap area for "${entry.skimap}"`); continue; }
    const maps = await skimapMaps(area.id);
    const best = maps.find((m) => m.pdf);
    const seen = maps.map((m) => `${m.id}:${m.year}${m.pdf ? ':pdf' : ''}`).join(' ');
    if (!best) { report.push(`${id}: area ${area.id} "${area.name}" has no PDF map [${seen}]`); continue; }
    report.push(`${id}: area ${area.id} "${area.name}", map ${best.id} (${best.year || 'year?'}) ${best.pdf} -> ${await save(id, best.pdf)} [${seen}]`);
  } catch (e) {
    report.push(`${id}: FAILED ${e.message}`);
  }
}
writeFileSync(new URL('./hd-maps-report.txt', import.meta.url), report.join('\n') + '\n');
console.log(report.join('\n'));
