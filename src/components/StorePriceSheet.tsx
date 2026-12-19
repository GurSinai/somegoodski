import { Shirt } from 'lucide-react';
import { gearLabel } from '../lib/labels';
import { sheetLevel, storeSheet } from '../lib/stores';
import { cx, money } from '../lib/util';
import type { RentalShop, Sport } from '../types';
import { COST_COLORS } from './CostBar';
import { Band, Dim } from './PdfTemplate';
import StoreLinks from './StoreLinks';

const PAD = 'py-1.5 [.pdf-render_&]:pb-2.5 [.pdf-render_&]:pt-0.5'; // exported text sits a little low
const SHORT: Record<string, string> = { basic: 'Basic', intermediate: 'Interm.', advanced: 'Advanced', offpiste: 'Off-piste' };

/** Every store against every item a rider can rent: its price for the whole rental, or a red cross. Stores renting the most come first. */
export default function StorePriceSheet({ shops, sport, skiDays, currency }: { shops: RentalShop[]; sport: Sport; skiDays: number; currency: string }) {
  const m = (v: number) => money(v, currency);
  const { keys, rows } = storeSheet(shops, sport, skiDays);
  const lowest = keys.map((_, i) => Math.min(...rows.flatMap((r) => r.prices[i] || [])));
  const levels = keys.filter((k) => k.includes(':')).length;
  const gear = sport === 'snowboard' ? 'Snowboard' : 'Skis';
  const head = 'px-1 py-1 text-right text-[8.5px] font-bold text-slate-400';
  return (
    <div data-pdf-block className="overflow-hidden rounded-lg border border-slate-200">
      <Band icon={Shirt} color={COST_COLORS.extras} title={`${gear} and clothing, by store`} note={`prices for ${skiDays} ski days`} />
      <table className="w-full table-fixed text-[10.5px]">
        <colgroup>
          <col style={{ width: 152 }} />
          {keys.map((k) => <col key={k} />)}
          <col style={{ width: 66 }} />
        </colgroup>
        <thead className="bg-slate-50">
          <tr>
            <th />
            <th colSpan={levels} className="px-1 pt-1.5 text-center text-[8.5px] font-bold uppercase tracking-wider text-slate-500">{gear}</th>
            <th colSpan={keys.length - levels + 1} />
          </tr>
          <tr>
            <th className="px-3 py-1 text-left text-[8.5px] font-bold uppercase tracking-wider text-slate-400">Store</th>
            {keys.map((k) => <th key={k} className={head}>{SHORT[k.split(':')[1]] ?? gearLabel(k).replace(/^(Ski|Snowboard) b/, 'B')}</th>)}
            <th className={cx(head, 'pr-3 uppercase tracking-wider')}>Total</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.shop.id} className="border-t border-slate-100">
              <td className={cx('px-3 text-[11px] font-semibold leading-tight', PAD)}>{r.shop.name}<StoreLinks shop={r.shop} className="block" /></td>
              {r.prices.map((p, i) => (
                <td key={keys[i]} className={cx('whitespace-nowrap px-1 text-right', PAD, p === lowest[i] && rows.length > 1 && 'font-extrabold text-emerald-600')}>
                  {p === null ? <span className="font-extrabold text-red-500">✕</span> : p === 0 ? <Dim>incl.</Dim> : m(p)}
                </td>
              ))}
              <td className={cx('whitespace-nowrap pl-1 pr-3 text-right text-[12px] font-extrabold', PAD)}>{m(r.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className={cx('border-t border-slate-200 px-3 text-[9.5px] text-slate-500', PAD)}>
        <b>Total</b>: one rider renting everything the store has, with {gear.toLowerCase()} at {sheetLevel} level. <b className="text-red-500">✕</b> not rented there. <b className="text-emerald-600">Green</b> is the lowest price for the item. “incl.” comes free with another item.
      </div>
    </div>
  );
}
