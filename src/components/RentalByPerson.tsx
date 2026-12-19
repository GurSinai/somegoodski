import { Shirt } from 'lucide-react';
import type { RentalQuote } from '../lib/combinations';
import { gearLabel } from '../lib/labels';
import { money } from '../lib/util';
import type { WinterFriend } from '../types';
import { COST_COLORS } from './CostBar';
import { Band, Dim, Dot } from './PdfTemplate';
import StoreLinks from './StoreLinks';

// exported text sits a little low, so there it gets less room above and more below
const PAD = 'py-2.5 [.pdf-render_&]:pb-4 [.pdf-render_&]:pt-1';
const STORE_COLORS = ['#0ea5e9', '#f59e0b', '#8b5cf6', '#10b981', '#f43f5e', '#64748b'];

/** Who rents what where: a strip per rider, with each of their stores apart, its items and what they pay there. */
export default function RentalByPerson({ title, riders, currency }: { title: string; riders: { f: WinterFriend; quote: RentalQuote }[]; currency: string }) {
  const m = (v: number) => money(v, currency);
  const stores = [...new Map(riders.flatMap((r) => r.quote.shops).map((s) => [s.id, s])).values()];
  const colorOf = (id: string) => STORE_COLORS[stores.findIndex((s) => s.id === id) % STORE_COLORS.length]; // one color per store throughout
  return (
    <div data-pdf-block className="overflow-hidden rounded-lg border border-slate-200">
      <Band icon={Shirt} color={COST_COLORS.extras} title={title} note={`${m(riders.reduce((s, r) => s + r.quote.rental, 0))} in total`} />
      {riders.map(({ f, quote }, i) => (
        <div key={f.id} data-pdf-row className={`flex text-[11.5px] ${i ? 'border-t-2 border-slate-200' : ''}`}>
          <div className={`w-[150px] shrink-0 bg-slate-50 px-3 ${PAD}`}>
            <div className="font-extrabold text-slate-800">{f.name}</div>
            {quote.items.length > 0 && <div className="mt-0.5 text-[15px] font-extrabold text-slate-900">{m(quote.rental)}</div>}
            {quote.shops.length > 1 && <div className="text-[10px] text-slate-400">{quote.shops.length} stores</div>}
          </div>
          <div className="min-w-0 flex-1 px-4">
            {quote.shops.map((s, j) => {
              const items = quote.items.filter((x) => x.shop.id === s.id);
              return (
                <div key={s.id} className={`${PAD} ${j ? 'border-t border-slate-200' : ''}`}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-bold"><Dot color={colorOf(s.id)} />{s.name}<StoreLinks shop={s} className="ml-2" /></span>
                    {quote.shops.length > 1 && <span className="font-extrabold">{m(items.reduce((sum, x) => sum + x.price, 0))}</span>}
                  </div>
                  {items.map((x) => (
                    <div key={x.key} className="mt-1 flex justify-between gap-3 pl-4 text-[11px] text-slate-600">
                      <span>{gearLabel(x.key)}</span>
                      <span>{x.price ? m(x.price) : <Dim>included</Dim>}</span>
                    </div>
                  ))}
                </div>
              );
            })}
            {quote.missing.length > 0 && (
              <div className={`${PAD} text-[11px] font-semibold text-amber-600 ${quote.shops.length ? 'border-t border-slate-200' : ''}`}>
                {quote.shops.length && !quote.split ? 'Not rented there' : 'No store picked yet'}: {quote.missing.map((k) => gearLabel(k).toLowerCase()).join(', ')}
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
