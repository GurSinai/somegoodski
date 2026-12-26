import type { ReactElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { loadAllHotelPhotos } from './hotelPhotos';

const A4_WIDTH_PX = 794; // A4 at 96 dpi
const MARGIN_PT = 28; // top margin on pages a tall sheet continues onto
const SQUEEZE = 1.2; // content up to 20% taller than a page is shrunk onto it rather than split

/**
 * Where a page may end, in CSS px from the sheet's top, best first: above an element marked
 * data-pdf-block (outermost blocks first, so a whole list or box moves to the next page),
 * then below a table row or data-pdf-row when a block is taller than a page.
 */
function safeBreaks(host: HTMLElement): number[][] {
  const top = host.getBoundingClientRect().top;
  const levels: number[][] = [];
  host.querySelectorAll<HTMLElement>('[data-pdf-block]').forEach((el) => {
    let depth = 0;
    for (let p = el.parentElement; p && p !== host; p = p.parentElement) if (p.hasAttribute('data-pdf-block')) depth++;
    (levels[depth] ??= []).push(el.getBoundingClientRect().top - top);
  });
  const rows: number[] = [];
  host.querySelectorAll('tr, [data-pdf-row]').forEach((el) => rows.push(el.getBoundingClientRect().bottom - top));
  return [...levels.filter(Boolean), rows];
}

interface LinkBox { url: string; x: number; y: number; w: number; h: number } // CSS px from the sheet's top left

/** Web links on the sheet, so the PDF (an image of the page) can make them clickable. */
function linkBoxes(host: HTMLElement): LinkBox[] {
  const origin = host.getBoundingClientRect();
  return [...host.querySelectorAll<HTMLAnchorElement>('a[href^="http"]')].map((a) => {
    const r = a.getBoundingClientRect();
    return { url: a.href, x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height };
  });
}

const loadLibs = () => Promise.all([import('html2canvas'), import('jspdf')]);

/**
 * Loads the PDF libraries ahead of time. The local release server stops when idle; once
 * loaded, exporting keeps working even if it has gone away.
 */
export function preloadPdfLibs() {
  loadLibs().catch(() => {}); // a failed preload is retried on export
}

/** A full page at the end of the PDF with a trail map at its own resolution (not through html2canvas). */
export interface EndMap {
  title: string;
  pdf?: string; // a high-resolution map as a PDF
  page?: number; // the PDF's page with the map (1 if not given)
  image?: string; // otherwise an image
  link?: { label: string; url: string }; // e.g. the resort's official website
  credit?: string;
}

export interface PdfOptions {
  endMap?: EndMap;
}

const MAP_PX = 4200; // the map's longest side when drawn from a PDF: sharp when zoomed, a few MB in the file

/** Draws a page of a PDF onto a canvas, its longest side about MAP_PX. */
async function pdfPageCanvas(url: string, pageNo = 1): Promise<HTMLCanvasElement> {
  const pdfjs = await import('pdfjs-dist');
  const { default: workerUrl } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const doc = await pdfjs.getDocument({ url }).promise;
  try {
    const page = await doc.getPage(Math.min(pageNo, doc.numPages));
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: MAP_PX / Math.max(base.width, base.height) });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    return canvas;
  } finally {
    doc.destroy();
  }
}

async function imageCanvas(url: string): Promise<HTMLCanvasElement> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  canvas.getContext('2d')!.drawImage(img, 0, 0);
  return canvas;
}

/** Adds the end map as the PDF's last page, landscape for a wide map. A map that won't load is left out. */
async function addEndMap(pdf: import('jspdf').jsPDF, map: EndMap, first: boolean) {
  let canvas: HTMLCanvasElement | null = null;
  if (map.pdf) canvas = await pdfPageCanvas(map.pdf, map.page).catch(() => null);
  if (!canvas && map.image) canvas = await imageCanvas(map.image).catch(() => null);
  if (!canvas) return;
  const landscape = canvas.width > canvas.height;
  if (first) pdf.deletePage(1);
  pdf.addPage('a4', landscape ? 'l' : 'p');
  const W = pdf.internal.pageSize.getWidth();
  const H = pdf.internal.pageSize.getHeight();
  const M = 20;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(13);
  pdf.setTextColor(15, 23, 42);
  pdf.text(map.title, M, M + 10);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  if (map.link) {
    pdf.setTextColor(2, 132, 199);
    const label = `Official website: ${map.link.label}`;
    pdf.textWithLink(label, W - M - pdf.getTextWidth(label), M + 10, { url: map.link.url });
  }
  const top = M + 20;
  const bottom = map.credit ? 14 : 0;
  const scale = Math.min((W - 2 * M) / canvas.width, (H - top - M - bottom) / canvas.height);
  const w = canvas.width * scale;
  const h = canvas.height * scale;
  pdf.addImage(canvas.toDataURL('image/jpeg', 0.9), 'JPEG', (W - w) / 2, top, w, h, undefined, 'FAST');
  if (map.credit) {
    pdf.setTextColor(148, 163, 184);
    pdf.setFontSize(7.5);
    pdf.text(map.credit, W - M, top + h + 10, { align: 'right' });
  }
}

export interface SavedPdf {
  url: string; // object URL, valid until the next export replaces it
  filename: string;
}

let lastUrl: string | null = null;

/** Saves through a link attached to the page, which every browser treats as a normal download. */
function saveBlob(blob: Blob, filename: string): string {
  if (lastUrl) URL.revokeObjectURL(lastUrl);
  const url = (lastUrl = URL.createObjectURL(blob));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  return url;
}

/**
 * Renders React pages off-screen and saves them as one PDF (each element starts a new page;
 * a tall element continues onto further pages). Rendering through the browser keeps the
 * app's styling and any script (e.g. Hebrew names) intact. Returns a link to the file in
 * case the browser didn't save it automatically. An end map, if given, becomes the last page.
 */
export async function downloadPdf(pages: ReactElement[], filename: string, options: PdfOptions = {}): Promise<SavedPdf> {
  // hotel photos come from this device (or the account): load them first, so pages draw them in one go
  const [[{ default: html2canvas }, { jsPDF }]] = await Promise.all([loadLibs(), loadAllHotelPhotos().catch(() => {})]);
  const host = document.createElement('div');
  host.style.cssText = `position:fixed;left:-20000px;top:0;width:${A4_WIDTH_PX}px;background:#fff;`;
  host.className = 'pdf-render'; // html2canvas draws text a little low; styles can compensate under this class
  document.body.appendChild(host);
  const root = createRoot(host);

  try {
    const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    let first = true;

    for (const page of pages) {
      flushSync(() => root.render(page));
      await document.fonts.ready;
      const canvas = await html2canvas(host, { scale: 2, backgroundColor: '#ffffff', useCORS: true, logging: false });
      const slicePx = Math.floor((canvas.width * pageH) / pageW);
      const px = canvas.width / host.offsetWidth;
      const links = linkBoxes(host);
      /** Clickable areas over the links drawn in canvas rows [from, to), placed at (left, top) pt and `ptPerPx` scale. */
      const addLinks = (from: number, to: number, left: number, top: number, ptPerPx: number) => {
        for (const l of links) {
          const y0 = l.y * px;
          if (y0 < from || y0 + l.h * px > to) continue;
          pdf.link(left + l.x * px * ptPerPx, top + (y0 - from) * ptPerPx, l.w * px * ptPerPx, l.h * px * ptPerPx, { url: l.url });
        }
      };
      // slightly too tall for one page: shrink it to fit rather than spilling a few lines over
      if (canvas.height <= slicePx * 1.25) {
        if (!first) pdf.addPage();
        first = false;
        const scale = Math.min(1, slicePx / canvas.height);
        const w = pageW * scale;
        pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', (pageW - w) / 2, 0, w, (canvas.height * w) / canvas.width);
        addLinks(0, canvas.height, (pageW - w) / 2, 0, w / canvas.width);
        continue;
      }
      // break between rows and blocks, never through them; continuation pages get a top margin
      const breaks = safeBreaks(host).map((level) => level.map((b) => Math.round(b * px)));
      const marginPx = Math.round((MARGIN_PT * canvas.width) / pageW);
      let y = 0;
      while (y < canvas.height - slicePx * 0.03) {
        const top = y === 0 ? 0 : marginPx;
        const room = slicePx - top - (y === 0 ? 0 : marginPx / 2);
        let end = y + room;
        // a short leftover (a row or two and the footer) is squeezed onto this page instead
        if (canvas.height - y <= room * SQUEEZE) end = canvas.height;
        else if (end < canvas.height) {
          // the best kind of break that leaves the page at least 15% full. Rather than split a
          // block a little taller than the page, or leave the page half empty, shrink it slightly.
          for (const level of breaks) {
            const inRoom = level.filter((b) => b > y + room * 0.15 && b <= y + room);
            const squeezed = level.filter((b) => b > y + room && b <= y + room * SQUEEZE);
            const best = inRoom.length ? Math.max(...inRoom) : 0;
            if (squeezed.length && (!best || best - y < room * 0.5)) { end = Math.max(...squeezed); break; }
            if (best) { end = best; break; }
          }
        } else end = canvas.height;
        const slice = document.createElement('canvas');
        slice.width = canvas.width;
        slice.height = end - y;
        slice.getContext('2d')!.drawImage(canvas, 0, y, canvas.width, slice.height, 0, 0, canvas.width, slice.height);
        if (!first) pdf.addPage();
        first = false;
        const fit = Math.min(1, (slicePx - top) / slice.height);
        const w = pageW * fit;
        pdf.addImage(slice.toDataURL('image/jpeg', 0.92), 'JPEG', (pageW - w) / 2, (top * pageW) / canvas.width, w, (slice.height * w) / canvas.width);
        addLinks(y, end, (pageW - w) / 2, (top * pageW) / canvas.width, w / canvas.width);
        y = end;
      }
    }
    if (options.endMap) await addEndMap(pdf, options.endMap, first);
    return { url: saveBlob(pdf.output('blob'), filename), filename };
  } finally {
    root.unmount();
    host.remove();
  }
}

export const fileSafe = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, '-');
