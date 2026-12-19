import { isLink, mapsUrl } from '../lib/util';
import type { RentalShop } from '../types';

/** A store's website and its place on Google Maps, as links for the PDFs. */
export default function StoreLinks({ shop, className }: { shop: Pick<RentalShop, 'link' | 'map'>; className?: string }) {
  const links = [
    isLink(shop.link) && { label: 'Website', url: shop.link.trim() },
    shop.map?.trim() && { label: 'Map', url: mapsUrl(shop.map) },
  ].filter((l) => !!l);
  if (!links.length) return null;
  return (
    <span className={`whitespace-nowrap text-[9px] font-semibold text-sky-600 ${className ?? ''}`}>
      {links.map((l, i) => <span key={l.label}>{i > 0 && <span className="text-slate-300"> · </span>}<a href={l.url}>{l.label} ↗</a></span>)}
    </span>
  );
}
