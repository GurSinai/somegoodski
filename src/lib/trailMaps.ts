// Small trail maps saved by scripts/fetch-trail-maps.mjs (skiresort.com images can't be drawn into a PDF from their server).
const MAPS = import.meta.glob('../assets/trailmaps/*.jpg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

/** The saved trail map of an indexed resort, if there is one. */
export const trailMapUrl = (indexSlug?: string): string | undefined => (indexSlug ? MAPS[`../assets/trailmaps/${indexSlug}.jpg`] : undefined);
