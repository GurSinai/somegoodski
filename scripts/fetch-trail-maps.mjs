// Saves each indexed resort's small trail map into src/assets/trailmaps/<slug>.jpg.
// skiresort.com images can't be drawn into a PDF straight from their server (no CORS),
// so the PDFs use these copies. Run after scripts/index-resorts.mjs: node scripts/fetch-trail-maps.mjs
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const index = JSON.parse(readFileSync(new URL('../src/data/resorts-europe.json', import.meta.url), 'utf8'));
const dir = new URL('../src/assets/trailmaps/', import.meta.url);
mkdirSync(dir, { recursive: true });

let saved = 0;
for (const r of index.resorts) {
  if (!r.map?.thumb) continue;
  const file = new URL(`${r.slug}.jpg`, dir);
  if (existsSync(file)) continue;
  const res = await fetch(r.map.thumb, { headers: { 'User-Agent': 'SomeGoodSki trail-map fetch' } });
  if (!res.ok) { console.warn(`skip ${r.slug}: HTTP ${res.status}`); continue; }
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  saved++;
  await new Promise((ok) => setTimeout(ok, 300)); // be gentle
}
console.log(`saved ${saved} trail maps`);
