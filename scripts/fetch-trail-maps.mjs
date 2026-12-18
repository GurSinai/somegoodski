// Saves each indexed resort's trail map into src/assets/trailmaps/<slug>.jpg, 1600 px wide:
// sharp at the PDF's print size (pages render at 2× of 794 px) without making the site heavy.
// skiresort.com images can't be drawn into a PDF straight from their server (no CORS),
// so the PDFs use these copies. Needs ffmpeg on PATH (or FFMPEG=path/to/ffmpeg).
// Run after scripts/index-resorts.mjs: node scripts/fetch-trail-maps.mjs [--force]
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WIDTH = 1600;
const force = process.argv.includes('--force');
const ffmpeg = process.env.FFMPEG || 'ffmpeg';
const index = JSON.parse(readFileSync(new URL('../src/data/resorts-europe.json', import.meta.url), 'utf8'));
const dir = new URL('../src/assets/trailmaps/', import.meta.url);
mkdirSync(dir, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'trailmaps-'));

let saved = 0;
for (const r of index.resorts) {
  const url = r.map?.full ?? r.map?.thumb;
  if (!url) continue;
  const out = fileURLToPath(new URL(`${r.slug}.jpg`, dir));
  if (existsSync(out) && !force) continue;
  const res = await fetch(url, { headers: { 'User-Agent': 'SomeGoodSki trail-map fetch' } });
  if (!res.ok) { console.warn(`skip ${r.slug}: HTTP ${res.status}`); continue; }
  const raw = join(tmp, `${r.slug}.jpg`);
  writeFileSync(raw, Buffer.from(await res.arrayBuffer()));
  // never upscale a map that's already smaller
  execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', raw, '-vf', `scale='min(${WIDTH},iw)':-2`, '-q:v', '4', out]);
  saved++;
  await new Promise((ok) => setTimeout(ok, 300)); // be gentle
}
rmSync(tmp, { recursive: true, force: true });
console.log(`saved ${saved} trail maps`);
