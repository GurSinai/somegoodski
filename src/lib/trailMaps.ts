// Small trail maps saved by scripts/fetch-trail-maps.mjs (skiresort.com images can't be drawn into a PDF from their server).
const MAPS = import.meta.glob('../assets/trailmaps/*.jpg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
// High-resolution trail maps saved by scripts/fetch-hd-maps.mjs (a PDF, or a large image where the
// resort has no PDF), for the last page of the vacation PDFs.
const HD_MAPS = import.meta.glob('../assets/trailmaps-hd/*.{pdf,jpg,png}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

/** The saved trail map of an indexed resort, if there is one. */
export const trailMapUrl = (indexSlug?: string): string | undefined => (indexSlug ? MAPS[`../assets/trailmaps/${indexSlug}.jpg`] : undefined);

/** HD map PDFs whose piste map isn't on the first page (the first is the resort's info). */
const HD_MAP_PAGE: Record<string, number> = {
  'alpe-dhuez': 2,
  'st-anton-st-christoph-stuben-lech-zuers-warth-schroecken-ski-arlberg': 2,
  'st-moritz-corviglia': 2,
  'via-lattea-sestriere-sauze-doulx-san-sicario-claviere-montgenevre': 2,
};

/** The high-resolution trail map of an indexed resort, if there is one (page: the PDF's page with the map). */
export function hdTrailMap(indexSlug?: string): { pdf?: string; page?: number; image?: string } | undefined {
  if (!indexSlug) return undefined;
  const pdf = HD_MAPS[`../assets/trailmaps-hd/${indexSlug}.pdf`];
  const image = HD_MAPS[`../assets/trailmaps-hd/${indexSlug}.jpg`] ?? HD_MAPS[`../assets/trailmaps-hd/${indexSlug}.png`];
  return pdf || image ? { pdf, page: HD_MAP_PAGE[indexSlug] ?? 1, image } : undefined;
}
