import { useState, type ReactNode } from 'react';
import { gasPerVehicle, hotelPerPerson, lessonRiders, lessonShare, passPrice, shopQuote, transferCost, vacationDaysOf, vehiclesNeeded } from '../lib/combinations';
import { flightWhen, formatRange, nightsOf, skiDaysOf } from '../lib/dates';
import { gearLabel, liftLabel, stayLabel, transferLabel } from '../lib/labels';
import { cx, money, moneyRange } from '../lib/util';
import type { Airport, FlightOption, Leg, PricedTrip, Resort, ResortAirport, TransferOption, Vacation, WinterFriend } from '../types';
import { lessonTitle } from './LessonEditor';
import { PdfButton, PdfStatus, usePdfExport } from './PdfExport';
import { Sheet } from './Reports';
import { Button, Drawer } from './ui';

/** Sections of a trip that can be exported on their own; `airports` combines flights and transfers. */
export type ExportSection = 'airports' | 'flights' | 'transfers' | 'hotels' | 'skiPasses' | 'shops' | 'expenses';

export const EXPORT_SECTIONS: { value: ExportSection; label: string; hint: string; combined?: boolean }[] = [
  { value: 'airports', label: 'Airports: flights + transfers', hint: 'Each airport with its flights and transfers, and the cheapest way through it', combined: true },
  { value: 'flights', label: 'Flights', hint: 'Every departure and return, cheapest first' },
  { value: 'transfers', label: 'Transfers', hint: 'By airport, with the price per person' },
  { value: 'hotels', label: 'Hotels', hint: 'Price per person for the stay' },
  { value: 'skiPasses', label: 'Ski passes', hint: 'Price for the ski days' },
  { value: 'shops', label: 'Ski stores', hint: 'Rental for everyone going, and lessons' },
  { value: 'expenses', label: 'Expenses', hint: 'Shared and personal costs' },
];

export interface SectionData {
  trip: PricedTrip; // prices already in `currency`
  vacation: Vacation;
  resort: Resort | undefined;
  airports: Airport[];
  friends: WinterFriend[]; // everyone going
  currency: string;
}

const people = (d: SectionData) => Math.max(1, d.trip.attendeeIds.length);
const byPrice = <T,>(list: T[], price: (x: T) => number) => [...list].sort((a, b) => price(a) - price(b));
const route = (f: FlightOption) => (f.direction === 'outbound' ? `${f.homeCity || '?'} → ${f.airport}` : `${f.airport} → ${f.homeCity || '?'}`);
const drive = (min: number) => (min >= 60 ? `${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, '0') : ''}` : `${min} min`);
const dot = (...parts: (string | false | null | undefined | 0)[]) => parts.filter(Boolean).join(' · ');

/** One section on its own A4 sheet(s). */
export function SectionReport({ data, section }: { data: SectionData; section: ExportSection }) {
  const title = EXPORT_SECTIONS.find((s) => s.value === section)!.label;
  const n = data.trip.attendeeIds.length;
  return (
    <Sheet>
      <div className="border-b border-slate-200 px-12 pb-4 pt-9">
        <div className="text-[11px] text-slate-500">
          {dot(data.resort?.name.split(' – ')[0], formatRange(data.trip.dates), `${nightsOf(data.trip.dates)} nights`, `${n} ${n === 1 ? 'rider' : 'riders'}`)}
        </div>
        <div className="mt-0.5 flex items-baseline justify-between">
          <div className="text-2xl font-extrabold tracking-tight">{title}</div>
          <div className="text-[11px] text-slate-400">{section === 'expenses' || section === 'shops' ? 'Prices' : 'Prices per person'} in {data.currency}</div>
        </div>
      </div>
      <div className="space-y-6 px-12 pt-5">
        {section === 'airports' && <AirportsSection data={data} />}
        {section === 'flights' && <FlightsSection data={data} />}
        {section === 'transfers' && <TransfersSection data={data} />}
        {section === 'hotels' && <HotelsSection data={data} />}
        {section === 'skiPasses' && <PassesSection data={data} />}
        {section === 'shops' && <ShopsSection data={data} />}
        {section === 'expenses' && <ExpensesSection data={data} />}
      </div>
    </Sheet>
  );
}

/* ───────── building blocks ───────── */

interface Row { key: string; title: ReactNode; detail?: string; price: string; sub?: string }

/** A price list: what it is on the left, the price large on the right, cheapest highlighted. */
function PriceList({ rows, label, best = true }: { rows: Row[]; label?: ReactNode; best?: boolean }) {
  return (
    <div data-pdf-block>
      {label && <div className="mb-1 text-[10px] font-bold uppercase tracking-[0.12em] text-sky-600">{label}</div>}
      {!rows.length && <div data-pdf-row className="py-1.5 text-[12px] text-slate-400">None yet</div>}
      {rows.map((r, i) => {
        const top = best && i === 0 && rows.length > 1;
        return (
          <div key={r.key} data-pdf-row className={cx('flex items-center justify-between gap-4 border-b border-slate-100 px-2 py-2', top && 'rounded-lg border-transparent bg-emerald-50')}>
            <div className="min-w-0">
              <div className="text-[13px] font-bold text-slate-800">{r.title}</div>
              {r.detail && <div className="text-[11px] text-slate-500">{r.detail}</div>}
            </div>
            <div className="shrink-0 text-right">
              <div className={cx('text-[15px] font-extrabold', top ? 'text-emerald-700' : 'text-slate-900')}>{r.price}</div>
              {(top || r.sub) && <div className="text-[10px] text-slate-400">{dot(top && 'cheapest', r.sub)}</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const airportLabel = (d: SectionData, ra: ResortAirport) =>
  <>{ra.iata} <span className="font-semibold normal-case tracking-normal text-slate-400">{d.airports.find((a) => a.iata === ra.iata)?.city} · {drive(ra.driveTimeMin)} drive</span></>;

/* ───────── flights & transfers ───────── */

function flightRows(list: FlightOption[], m: (n: number) => string): Row[] {
  return byPrice(list, (f) => f.pricePerPerson).map((f) => ({
    key: f.id,
    title: route(f),
    detail: dot(f.airline, flightWhen(f)),
    price: m(f.pricePerPerson),
    sub: dot(f.trolleyPrice > 0 && `trolley +${m(f.trolleyPrice)}`, f.checkedPrice > 0 && `checked +${m(f.checkedPrice)}`),
  }));
}

function transferRows(list: TransferOption[], d: SectionData, m: (n: number) => string): Row[] {
  const n = people(d);
  return byPrice(list, (t) => transferCost(t, n, 2)).map((t) => ({
    key: t.id,
    title: transferLabel(t.type),
    detail: t.provider || undefined,
    price: m(transferCost(t, n, 2)),
    sub: dot(
      t.pricing === 'per-vehicle' && `${m(t.price)}/vehicle × ${vehiclesNeeded(t, n)}`,
      gasPerVehicle(t) > 0 && 'incl. gas',
      t.oneWay && 'both ways',
    ),
  }));
}

function FlightsSection({ data }: { data: SectionData }) {
  const m = (n: number) => money(n, data.currency);
  return (
    <>
      {(['outbound', 'return'] as Leg[]).map((leg) => (
        <PriceList key={leg} label={leg === 'outbound' ? '🛫 Departures' : '🛬 Returns'} rows={flightRows(data.trip.flights.filter((f) => f.direction === leg), m)} />
      ))}
    </>
  );
}

function TransfersSection({ data }: { data: SectionData }) {
  const m = (n: number) => money(n, data.currency);
  const list = (data.resort?.airports ?? []).filter((ra) => data.trip.transfers.some((t) => t.airport === ra.iata));
  if (!list.length) return <PriceList rows={[]} />;
  return <>{list.map((ra) => <PriceList key={ra.iata} label={airportLabel(data, ra)} rows={transferRows(data.trip.transfers.filter((t) => t.airport === ra.iata), data, m)} />)}</>;
}

function AirportsSection({ data }: { data: SectionData }) {
  const m = (n: number) => money(n, data.currency);
  const n = people(data);
  const { flights, transfers } = data.trip;
  const cheapest = <T,>(list: T[], price: (x: T) => number) => (list.length ? byPrice(list, price)[0] : null);
  const rows = (data.resort?.airports ?? [])
    .map((ra) => {
      const outs = flights.filter((f) => f.direction === 'outbound' && f.airport === ra.iata);
      const rets = flights.filter((f) => f.direction === 'return' && f.airport === ra.iata);
      const trs = transfers.filter((t) => t.airport === ra.iata);
      const out = cheapest(outs, (f) => f.pricePerPerson);
      const ret = cheapest(rets, (f) => f.pricePerPerson);
      const tr = cheapest(trs, (t) => transferCost(t, n, 2));
      const total = (out?.pricePerPerson ?? 0) + (ret?.pricePerPerson ?? 0) + (tr ? transferCost(tr, n, 2) : 0);
      return { ra, outs, rets, trs, out, ret, tr, total, complete: !!(out && ret && tr) };
    })
    .filter((r) => r.outs.length || r.rets.length || r.trs.length);
  const ranked = byPrice(rows, (r) => (r.complete ? r.total : Infinity));
  const missing = <span className="font-semibold text-amber-600">—</span>;

  return (
    <>
      <div data-pdf-block className="space-y-1.5">
      <table className="w-full text-[12px]">
        <thead>
          <tr className="border-b border-slate-200 text-left text-[9px] font-bold uppercase tracking-[0.1em] text-slate-400">
            <th className="py-1.5">Airport</th><th className="py-1.5 text-right">There</th><th className="py-1.5 text-right">Back</th>
            <th className="py-1.5 text-right">Transfer</th><th className="py-1.5 text-right">Total</th>
          </tr>
        </thead>
        <tbody>
          {ranked.map((r, i) => {
            const top = i === 0 && r.complete && ranked.length > 1;
            return (
              <tr key={r.ra.iata} className={cx('border-b border-slate-100', top && 'bg-emerald-50')}>
                <td className="py-2 pl-1"><span className="text-[13px] font-bold">{r.ra.iata}</span> <span className="text-[11px] text-slate-500">{data.airports.find((a) => a.iata === r.ra.iata)?.city} · {drive(r.ra.driveTimeMin)}</span></td>
                <td className="py-2 text-right">{r.out ? m(r.out.pricePerPerson) : missing}</td>
                <td className="py-2 text-right">{r.ret ? m(r.ret.pricePerPerson) : missing}</td>
                <td className="py-2 text-right">{r.tr ? m(transferCost(r.tr, n, 2)) : missing}</td>
                <td className={cx('py-2 pr-1 text-right text-[15px] font-extrabold', top && 'text-emerald-700')}>{r.complete ? m(r.total) : <span className="text-[11px] font-semibold text-slate-400">incomplete</span>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="text-[10px] text-slate-400">Cheapest flights (backpack only) and transfer through each airport.</div>
      </div>
      {ranked.map((r) => (
        <div key={r.ra.iata} data-pdf-block className="space-y-3 rounded-2xl border border-slate-200 p-4">
          <div className="text-[15px] font-extrabold">{r.ra.iata} <span className="text-[12px] font-semibold text-slate-400">{data.airports.find((a) => a.iata === r.ra.iata)?.city} · {drive(r.ra.driveTimeMin)} drive</span></div>
          <PriceList label="🛫 There" rows={flightRows(r.outs, m)} />
          <PriceList label="🛬 Back" rows={flightRows(r.rets, m)} />
          <PriceList label="🚐 Transfer" rows={transferRows(r.trs, data, m)} />
        </div>
      ))}
    </>
  );
}

/* ───────── hotels, passes, stores, expenses ───────── */

function HotelsSection({ data }: { data: SectionData }) {
  const m = (n: number) => money(n, data.currency);
  const n = people(data);
  const nights = nightsOf(data.trip.dates);
  return (
    <PriceList rows={byPrice(data.trip.hotels, (h) => hotelPerPerson(h, n, nights)).map((h) => ({
      key: h.id,
      title: h.name || 'Hotel',
      detail: dot(`${stayLabel(h.type)}${h.rating ? ` ${'★'.repeat(h.rating)}` : ''}`, liftLabel(h)),
      price: m(hotelPerPerson(h, n, nights)),
      sub: `${m(h.price)}/${h.per === 'night' ? 'night' : 'stay'}${h.pricing === 'per-room' ? ` per room of ${h.roomCapacity}` : ''}`,
    }))} />
  );
}

function PassesSection({ data }: { data: SectionData }) {
  const m = (n: number) => money(n, data.currency);
  const days = skiDaysOf(data.trip.dates);
  return (
    <PriceList rows={byPrice(data.trip.skiPasses, (p) => passPrice(p, days)).map((p) => ({
      key: p.id,
      title: p.name,
      price: m(passPrice(p, days)),
      sub: p.basis === 'per-day' ? `${m(p.price)}/day × ${days}` : 'whole stay',
    }))} />
  );
}

function ShopsSection({ data }: { data: SectionData }) {
  const m = (n: number) => money(n, data.currency);
  const days = skiDaysOf(data.trip.dates);
  const renting = data.friends.filter((f) => f.gear.equipment || f.gear.pieces.length);
  const quotes = data.trip.shops.map((s) => {
    const q = renting.map((f) => shopQuote(s, f, days));
    return { s, total: q.reduce((sum, x) => sum + x.rental, 0), missing: [...new Set(q.flatMap((x) => x.missing))] };
  });
  const lessons = data.trip.shops.flatMap((s) => s.lessons.map((l) => ({ s, l })));
  return (
    <>
      <PriceList label={`🎿 Rental · ${renting.length} renting`} rows={byPrice(quotes, (x) => x.total).map((x) => ({
        key: x.s.id,
        title: x.s.name,
        detail: x.missing.length ? `No ${x.missing.map((k) => gearLabel(k).toLowerCase()).join(', ')}` : undefined,
        price: m(x.total),
        sub: 'group total',
      }))} />
      {lessons.length > 0 && (
        <PriceList label="🎓 Lessons" best={false} rows={lessons.map(({ s, l }) => {
          const riders = lessonRiders(l, data.trip.attendeeIds);
          return {
            key: `${s.id}-${l.id}`,
            title: lessonTitle(l),
            detail: dot(s.name, riders.map((id) => data.friends.find((f) => f.id === id)?.name).filter(Boolean).join(', ')),
            price: m(lessonShare(l, riders.length || 1)),
            sub: 'per rider',
          };
        })} />
      )}
    </>
  );
}

function ExpensesSection({ data }: { data: SectionData }) {
  const mr = (min: number, max: number) => moneyRange({ min, max }, data.currency);
  const days = vacationDaysOf(data.trip);
  return (
    <PriceList best={false} rows={data.trip.expenses.map((e) => {
      const k = e.per === 'day' ? days : 1;
      return {
        key: e.id,
        title: e.name,
        detail: e.split === 'shared' ? 'Shared by the group' : 'Each person',
        price: mr(e.amount.min * k, e.amount.max * k),
        sub: e.per === 'day' ? `${mr(e.amount.min, e.amount.max)}/day` : undefined,
      };
    })} />
  );
}

/** Pick sections of a trip and save them as one PDF, one section per page. */
export function SectionExportDrawer({ data, initial, onClose }: { data: SectionData; initial: ExportSection; onClose: () => void }) {
  const [picked, setPicked] = useState<ExportSection[]>([initial]);
  const exporter = usePdfExport();
  const toggle = (s: ExportSection) => setPicked((p) => (p.includes(s) ? p.filter((x) => x !== s) : [...p, s]));
  const ordered = EXPORT_SECTIONS.filter((s) => picked.includes(s.value));
  const name = `${data.resort?.name.split(/[ –/]/)[0] ?? 'trip'}-${ordered.length === 1 ? ordered[0].value : 'prices'}`.toLowerCase().replace(/[^a-z0-9-]+/g, '-');
  const option = (s: (typeof EXPORT_SECTIONS)[number]) => (
    <label key={s.value} className={cx('flex cursor-pointer items-start gap-3 rounded-2xl border p-3 transition', picked.includes(s.value) ? 'border-sky-300 bg-sky-50/60' : 'border-slate-200 hover:border-slate-300')}>
      <input type="checkbox" className="mt-0.5 h-4 w-4 accent-sky-600" checked={picked.includes(s.value)} onChange={() => toggle(s.value)} />
      <span><span className="block text-sm font-semibold text-slate-800">{s.label}</span><span className="block text-xs text-slate-500">{s.hint}</span></span>
    </label>
  );
  return (
    <Drawer
      open
      onClose={onClose}
      title="Export to PDF"
      footer={
        <div className="flex w-full flex-wrap items-center justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Close</Button>
          <PdfButton id="sections" exporter={exporter} variant="primary" onClick={() => {
            if (ordered.length) exporter.run('sections', ordered.map((s) => <SectionReport key={s.value} data={data} section={s.value} />), `${name}.pdf`);
          }}>
            Save PDF{ordered.length > 1 ? ` (${ordered.length} sections)` : ''}
          </PdfButton>
        </div>
      }
    >
      <div className="space-y-5">
        <div>
          <span className="label">Related items together</span>
          <div className="space-y-2">{EXPORT_SECTIONS.filter((s) => s.combined).map(option)}</div>
        </div>
        <div>
          <span className="label">Sections</span>
          <div className="grid gap-2 sm:grid-cols-2">{EXPORT_SECTIONS.filter((s) => !s.combined).map(option)}</div>
        </div>
        <p className="text-xs text-slate-500">Each section starts on a new page, cheapest options first, in {data.currency}.</p>
        <PdfStatus exporter={exporter} />
      </div>
    </Drawer>
  );
}
