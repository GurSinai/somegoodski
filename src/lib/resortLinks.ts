import { OFFICIAL_SITES } from '../data/officialSites';
import type { Resort } from '../types';

/** The resort's official website: the one typed on the resort, else the bundled one. */
export const officialSiteOf = (r?: Resort): string | undefined =>
  r ? r.info.officialSite?.trim() || OFFICIAL_SITES[r.indexSlug ?? r.id] || OFFICIAL_SITES[r.id] : undefined;

/** "tignes.net" for "https://www.tignes.net/…". */
export const siteLabel = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};
