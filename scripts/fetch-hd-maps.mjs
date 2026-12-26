// Saves a high-resolution trail map for each resort in scripts/hd-maps.json into
// src/assets/trailmaps-hd/<resort id>.pdf (or .jpg/.png when a much newer map exists only as an image).
// An entry gives a direct "url", or a "skimap" name: then the newest winter (downhill) map of the
// best matching ski area on skimap.org, which collects resorts' official maps; "area" pins a skimap
// ski area id, "maps" a list of skimap map ids (the first PDF wins, else the first large image). What it did goes to scripts/hd-maps-report.txt.
// Run by .github/workflows/fetch-hd-maps.yml (resort sites can't be reached from every machine).
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const MAX_MB = 45; // GitHub warns over 50 MB a file
const MIN_IMAGE_KB = 400; // a smaller image is no sharper than the map the site already has
const list = JSON.parse(readFileSync(new URL('./hd-maps.json', import.meta.url), 'utf8'));
const dir = new URL('../src/assets/trailmaps-hd/', import.meta.url);
mkdirSync(dir, { recursive: true });
const report = [];
const UA = { 'User-Agent': 'Mozilla/5.0 (SomeGoodSki trail-map fetch; github.com/gursinai/somegoodski)' };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const get = async (url, init = {}) => { await sleep(300); return fetch(url, { headers: UA, redirect: 'follow', signal: AbortSignal.timeout(60_000), ...init }); };
const text = async (url) => { const r = await get(url); if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`); return r.text(); };
const strip = (html) => html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** The ski area that matches the name and has the most maps. */
async function skimapArea(name) {
  const html = await text(`https://skimap.org/search/results?query=${encodeURIComponent(name)}`);
  const hits = [...html.matchAll(/href="[^"]*\/skiareas\/view\/(\d+)"[^>]*>([\s\S]*?)<\/a>/gi)]
    .map((m) => { const t = strip(m[2]); return { id: m[1], name: t, maps: Number((t.match(/(\d+) ski maps?/) ?? [])[1] ?? 0) }; })
    .filter((h) => h.name && !/Fantasy|Abandoned|Planned/i.test(h.name));
  const named = hits.filter((h) => norm(h.name).includes(norm(name)));
  return (named.length ? named : hits).sort((a, b) => b.maps - a.maps)[0];
}

/** The area's winter downhill maps, newest first. */
async function winterMaps(areaId) {
  const html = await text(`https://skimap.org/skiareas/view/${areaId}`);
  const at = [...html.matchAll(/\/skimaps\/view\/(\d+)/g)];
  const maps = new Map();
  at.forEach((m, i) => {
    const seg = strip(html.slice(m.index, at[i + 1]?.index ?? m.index + 3000));
    const prev = maps.get(m[1]);
    if (!prev || seg.length > prev.text.length) maps.set(m[1], { id: m[1], text: seg });
  });
  return [...maps.values()]
    .map((m) => ({ ...m, year: Number((m.text.match(/Published in ((?:19|20)\d{2})/) ?? [])[1] ?? 0) }))
    .filter((m) => /downhill/i.test(m.text) && !/summer|biking|hiking|snowshoe|cross-country|nordic/i.test(m.text))
    .sort((a, b) => b.year - a.year);
}

/** Where skimap keeps a map's file (its map page redirects there). */
async function fileOf(mapId) {
  const r = await get(`https://skimap.org/skimaps/view/${mapId}`, { redirect: 'manual' });
  return r.headers.get('location');
}

async function download(url) {
  const res = await get(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

const mb = (b) => `${(b.length / 1048576).toFixed(1)} MB`;

for (const [id, entry] of Object.entries(list)) {
  if (!entry.replace && ['pdf', 'jpg', 'png'].some((e) => existsSync(new URL(`${id}.${e}`, dir)))) { report.push(`${id}: kept`); continue; }
  try {
    if (entry.url) {
      const buf = await download(entry.url);
      if (buf.subarray(0, 4).toString() !== '%PDF') { report.push(`${id}: ${entry.url} is not a PDF`); continue; }
      writeFileSync(new URL(`${id}.pdf`, dir), buf);
      report.push(`${id}: ${entry.url} -> saved ${mb(buf)}`);
      continue;
    }
    const area = entry.maps ? { id: '-', name: `pinned maps ${entry.maps.join(', ')}` } : entry.area ? { id: String(entry.area), name: '(pinned)' } : await skimapArea(entry.skimap);
    if (!area) { report.push(`${id}: no skimap area for "${entry.skimap}"`); continue; }
    // "maps" pins skimap map ids, best first (e.g. the whole ski area rather than one resort's map)
    const maps = entry.maps ? entry.maps.map((m, i) => ({ id: String(m), year: 9999 - i })) : (await winterMaps(area.id)).slice(0, 15);
    const newest = maps[0]?.year ?? 0;
    // the newest PDF, unless it's much older than the newest map: then the newest large image
    let pdf = null;
    let image = null;
    for (const m of maps) {
      if (pdf && image) break;
      const file = await fileOf(m.id);
      if (!file) continue;
      if (!pdf && /\.pdf$/i.test(file)) pdf = { m, file };
      else if (!image && /\.(jpe?g|png)$/i.test(file)) {
        const head = await get(file, { method: 'HEAD' });
        if (Number(head.headers.get('content-length') ?? 0) >= MIN_IMAGE_KB * 1024) image = { m, file };
      }
    }
    const pick = pdf && (pdf.m.year >= newest - 2 || !image) ? pdf : image;
    if (pick) {
      const buf = await download(pick.file);
      const ext = /\.pdf$/i.test(pick.file) ? 'pdf' : /\.png$/i.test(pick.file) ? 'png' : 'jpg';
      if (buf.length <= MAX_MB * 1048576 && (ext !== 'pdf' || buf.subarray(0, 4).toString() === '%PDF')) {
        for (const e of ['pdf', 'jpg', 'png']) if (e !== ext && existsSync(new URL(`${id}.${e}`, dir))) rmSync(new URL(`${id}.${e}`, dir));
        writeFileSync(new URL(`${id}.${ext}`, dir), buf);
        report.push(`${id}: area ${area.id} "${area.name.slice(0, 60)}", map ${pick.m.id} (${pick.m.year}, newest ${newest}) ${ext.toUpperCase()} ${pick.file} -> saved ${mb(buf)}`);
        continue;
      }
    }
    report.push(`${id}: area ${area.id} "${area.name.slice(0, 60)}": no usable map [${maps.map((m) => `${m.id}:${m.year}`).join(' ')}]`);
  } catch (e) {
    report.push(`${id}: FAILED ${e.message}`);
  }
}
writeFileSync(new URL('./hd-maps-report.txt', import.meta.url), report.join('\n') + '\n');
console.log(report.join('\n'));
