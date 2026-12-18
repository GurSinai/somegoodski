import { format } from 'date-fns';
import { BedDouble, Bus, LayoutList, MapPin, PlaneLanding, PlaneTakeoff, Receipt, Shirt, Ticket, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { gasPerVehicle, hotelPerPerson, lessonRiders, lessonShare, passPrice, shopQuote, transferCost, vacationDaysOf, vehiclesNeeded } from '../lib/combinations';
import { formatRange, fromISO, nightsOf, skiDaysOf } from '../lib/dates';
import { gearLabel, liftLabel, stayLabel, transferLabel } from '../lib/labels';
import { cx, money, moneyRange } from '../lib/util';
import type { Airport, FlightOption, Leg, PricedTrip, Resort, ResortAirport, TransferOption, Vacation, WinterFriend } from '../types';
import { COST_COLORS } from './CostBar';
import { lessonTitle } from './LessonEditor';
import { PdfButton, PdfStatus, usePdfExport } from './PdfExport';
import { Button, Drawer } from './ui';

/** Sections of a trip that can be exported; `airports` combines flights and transfers per airport. */
export type ExportSection = 'airports' | 'flights' | 'transfers' | 'hotels' | 'skiPasses' | 'shops' | 'expenses';

export const EXPORT_SECTIONS: { value: ExportSection; label: string; hint: string; combined?: boolean }[] = [
  { value: 'airports', label: 'Airports: flights + transfers', hint: 'Each airport with its flights and transfers, and the cheapest way through it', combined: true },
  { value: 'flights', label: 'Flights', hint: 'Every departure and return' },
  { value: 'transfers', label: 'Transfers', hint: 'By airport' },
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
const drive = (min: number) => (min >= 60 ? `${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, '0') : ''}` : `${min}m`);
const day = (iso?: string) => (iso ? format(fromISO(iso), 'EEE d MMM') : '–');
const city = (d: SectionData, iata: string) => d.airports.find((a) => a.iata === iata)?.city ?? '';
const SLATE = '#64748b';

/* ───────────────────────── template ───────────────────────── */

/**
 * The trip as one itinerary-style document: a short header, an overview of the best option
 * in each section, then a compact table per section. Blocks are kept whole across pages.
 */
export function TripDocument({ data, sections }: { data: SectionData; sections: ExportSection[] }) {
  const n = data.trip.attendeeIds.length;
  const facts: [string, string][] = [
    ['Dates', formatRange(data.trip.dates)],
    ['Nights', String(nightsOf(data.trip.dates))],
    ['Riders', String(n)],
    ['Prices', `${data.currency}, per person`],
  ];
  return (
    <div style={{ width: 794, minHeight: 1123, fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif' }} className="flex flex-col bg-white px-10 pt-10 text-slate-800">
      <div className="mb-6 flex items-start justify-between gap-6 border-b-2 border-slate-800 pb-4">
        <div className="min-w-0">
          <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-sky-600">{data.vacation.name}</div>
          <div className="mt-1 text-[26px] font-extrabold leading-tight tracking-tight text-slate-900">{data.resort?.name.split(' – ')[0] ?? 'Trip'}</div>
          {data.resort && <div className="text-[12px] text-slate-500">{data.resort.country}</div>}
        </div>
        <div className="grid shrink-0 grid-cols-[auto_auto] gap-x-3 gap-y-0.5 text-[11px]">
          {facts.map(([k, v]) => (
            <div key={k} className="contents">
              <span className="text-right font-semibold uppercase tracking-wider text-slate-400">{k}</span>
              <span className="font-semibold text-slate-800">{v}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-5">
        <Overview data={data} sections={sections} />
        {sections.map((s) => <Section key={s} data={data} section={s} />)}
      </div>

      <div className="mt-auto flex justify-between pb-6 pt-8 text-[9px] text-slate-400">
        <span>SomeGoodSki · {format(new Date(), 'd MMM yyyy')}</span>
        <span>★ cheapest option</span>
      </div>
    </div>
  );
}

interface Col { label: string; right?: boolean; className?: string; w?: string } // w: width, so similar tables line up
interface Row { key: string; cells: ReactNode[]; best?: boolean }

/** A titled band and a compact table under it, kept on one page when it fits. */
function Block({ icon: Icon, color, title, note, cols, rows, empty = 'Nothing entered yet' }: {
  icon: LucideIcon; color: string; title: ReactNode; note?: string; cols: Col[]; rows: Row[]; empty?: string;
}) {
  return (
    <div data-pdf-block className="overflow-hidden rounded-lg border border-slate-200">
      <div className="flex items-center gap-2.5 px-3 py-2" style={{ background: `${color}1f` }}>
        <Icon size={16} color={color} strokeWidth={2.4} />
        <span className="text-[11.5px] font-extrabold uppercase tracking-[0.12em] text-slate-700">{title}</span>
        {note && <span className="ml-auto text-[10px] font-semibold text-slate-500">{note}</span>}
      </div>
      {rows.length === 0 ? (
        <div className="px-3 py-2.5 text-[11px] text-slate-400">{empty}</div>
      ) : (
        <table className={cx('w-full text-[11.5px]', cols.some((c) => c.w) && 'table-fixed')}>
          {cols.some((c) => c.w) && <colgroup>{cols.map((c, i) => <col key={i} style={{ width: c.w }} />)}</colgroup>}
          <thead>
            <tr className="bg-slate-50 text-[9px] font-bold uppercase tracking-[0.08em] text-slate-400">
              {cols.map((c, i) => <th key={i} className={cx('px-3 py-1.5 text-left font-bold', c.right && 'text-right', c.className)}>{c.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className={cx('border-t border-slate-100', r.best && 'bg-emerald-50/70')}>
                {r.cells.map((c, i) => {
                  const last = i === r.cells.length - 1;
                  return (
                    <td key={i} className={cx('px-3 py-1.5 align-middle', cols[i]?.right && 'text-right', last && 'whitespace-nowrap text-[12.5px] font-extrabold', last && r.best && 'text-emerald-700')}>
                      {last && r.best && '★ '}{c}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

const Dim = ({ children }: { children: ReactNode }) => <span className="text-slate-400">{children}</span>;
/** Sorts by price and marks the cheapest when there is more than one. */
const ranked = <T,>(list: T[], price: (x: T) => number) => {
  const sorted = byPrice(list, price);
  return sorted.map((x, i) => ({ x, best: i === 0 && sorted.length > 1 }));
};

/* ───────────────────────── overview ───────────────────────── */

function Overview({ data, sections }: { data: SectionData; sections: ExportSection[] }) {
  const m = (v: number) => money(v, data.currency);
  const n = people(data);
  const nights = nightsOf(data.trip.dates);
  const days = skiDaysOf(data.trip.dates);
  const { flights, transfers, hotels, skiPasses } = data.trip;
  const rows: Row[] = [];
  const add = (key: string, what: string, best: ReactNode, count: number, price: string) =>
    rows.push({ key, cells: [<span className="font-bold">{what}</span>, best, <Dim>{count}</Dim>, price] });
  const cheapest = <T,>(list: T[], price: (x: T) => number) => byPrice(list, price)[0];

  if (sections.includes('airports')) {
    const all = airportTotals(data);
    const a = all.find((r) => r.complete);
    if (a) add('airport', 'Airport', `${a.ra.iata} ${city(data, a.ra.iata)} · flights + transfer`, all.length, m(a.total));
  }
  if (sections.includes('airports') || sections.includes('flights')) {
    for (const leg of ['outbound', 'return'] as Leg[]) {
      const list = flights.filter((f) => f.direction === leg);
      const f = cheapest(list, (x) => x.pricePerPerson);
      if (f) add(leg, leg === 'outbound' ? 'Departure' : 'Return', `${route(f)} · ${f.airline || 'Flight'} · ${day(f.date)}`, list.length, m(f.pricePerPerson));
    }
  }
  if (sections.includes('airports') || sections.includes('transfers')) {
    const t = cheapest(transfers, (x) => transferCost(x, n, 2));
    if (t) add('transfer', 'Transfer', `${transferLabel(t.type)} from ${t.airport}`, transfers.length, m(transferCost(t, n, 2)));
  }
  if (sections.includes('hotels')) {
    const h = cheapest(hotels, (x) => hotelPerPerson(x, n, nights));
    if (h) add('hotel', 'Hotel', h.name || 'Hotel', hotels.length, m(hotelPerPerson(h, n, nights)));
  }
  if (sections.includes('skiPasses')) {
    const p = cheapest(skiPasses, (x) => passPrice(x, days));
    if (p) add('pass', 'Ski pass', p.name, skiPasses.length, m(passPrice(p, days)));
  }
  if (sections.includes('shops')) {
    const q = shopTotals(data)[0];
    if (q) add('shop', 'Rental', `${q.s.name} · for everyone renting`, data.trip.shops.length, m(q.total));
  }
  if (sections.includes('expenses') && data.trip.expenses.length) {
    add('expenses', 'Expenses', 'all, for the trip', data.trip.expenses.length, moneyRange(expenseTotal(data), data.currency));
  }
  return (
    <Block icon={LayoutList} color={SLATE} title="At a glance" note="cheapest of each"
      cols={[{ label: '' }, { label: 'Best option' }, { label: 'Options', right: true }, { label: 'Price', right: true }]} rows={rows} />
  );
}

/* ───────────────────────── sections ───────────────────────── */

function Section({ data, section }: { data: SectionData; section: ExportSection }) {
  switch (section) {
    case 'airports': return <AirportsSection data={data} />;
    case 'flights': return <><FlightTable data={data} leg="outbound" list={data.trip.flights} /><FlightTable data={data} leg="return" list={data.trip.flights} /></>;
    case 'transfers': return <TransfersSection data={data} />;
    case 'hotels': return <HotelsSection data={data} />;
    case 'skiPasses': return <PassesSection data={data} />;
    case 'shops': return <ShopsSection data={data} />;
    case 'expenses': return <ExpensesSection data={data} />;
  }
}

const FLIGHT_COLS: Col[] = [{ label: 'Date', w: '14%' }, { label: 'Departs', w: '10%' }, { label: 'Arrives', w: '10%' }, { label: 'Airline', w: '15%' }, { label: 'Route', w: '16%' }, { label: 'Trolley / checked', right: true, w: '20%' }, { label: 'Price', right: true, w: '15%' }];

function flightRows(list: FlightOption[], m: (v: number) => string): Row[] {
  return ranked(list, (f) => f.pricePerPerson).map(({ x: f, best }) => ({
    key: f.id,
    best,
    cells: [
      day(f.date),
      f.departTime || (f.date ? '–' : <Dim>{f.when || '–'}</Dim>),
      f.arriveTime ? <>{f.arriveTime}{f.departTime && f.arriveTime < f.departTime && <Dim> +1</Dim>}</> : '–',
      f.airline || 'Flight',
      <span className="font-semibold">{route(f)}</span>,
      <Dim>{f.trolleyPrice || f.checkedPrice ? `+${m(f.trolleyPrice)} / +${m(f.checkedPrice)}` : '–'}</Dim>,
      m(f.pricePerPerson),
    ],
  }));
}

function FlightTable({ data, leg, list, title }: { data: SectionData; leg: Leg; list: FlightOption[]; title?: string }) {
  const m = (v: number) => money(v, data.currency);
  const legs = list.filter((f) => f.direction === leg);
  return (
    <Block icon={leg === 'outbound' ? PlaneTakeoff : PlaneLanding} color={COST_COLORS.flight}
      title={title ?? (leg === 'outbound' ? 'Departing flights' : 'Returning flights')} note={`${legs.length}`}
      cols={FLIGHT_COLS} rows={flightRows(legs, m)} />
  );
}

const TRANSFER_COLS: Col[] = [{ label: 'Transfer', w: '24%' }, { label: 'Provider', w: '20%' }, { label: 'Quoted', w: '34%' }, { label: 'Both ways', right: true, w: '22%' }];

function transferRows(list: TransferOption[], d: SectionData): Row[] {
  const m = (v: number) => money(v, d.currency);
  const n = people(d);
  return ranked(list, (t) => transferCost(t, n, 2)).map(({ x: t, best }) => ({
    key: t.id,
    best,
    cells: [
      <span className="font-semibold">{transferLabel(t.type)}</span>,
      t.provider || '–',
      <Dim>{m(t.price)} {t.pricing === 'per-vehicle' ? `/ vehicle × ${vehiclesNeeded(t, n)}` : '/ person'}{t.oneWay ? ', one way' : ''}{gasPerVehicle(t) > 0 ? ' + gas' : ''}</Dim>,
      m(transferCost(t, n, 2)),
    ],
  }));
}

const airportTitle = (d: SectionData, ra: ResortAirport, what: string) => `${what} · ${ra.iata} ${city(d, ra.iata)} · ${drive(ra.driveTimeMin)} drive`;

function TransfersSection({ data }: { data: SectionData }) {
  const list = (data.resort?.airports ?? []).filter((ra) => data.trip.transfers.some((t) => t.airport === ra.iata));
  if (!list.length) return <Block icon={Bus} color={COST_COLORS.transfer} title="Transfers" cols={TRANSFER_COLS} rows={[]} />;
  return <>{list.map((ra) => (
    <Block key={ra.iata} icon={Bus} color={COST_COLORS.transfer} title={airportTitle(data, ra, 'Transfers')}
      cols={TRANSFER_COLS} rows={transferRows(data.trip.transfers.filter((t) => t.airport === ra.iata), data)} />
  ))}</>;
}

function airportTotals(d: SectionData) {
  const n = people(d);
  const { flights, transfers } = d.trip;
  const cheapest = <T,>(list: T[], price: (x: T) => number) => (list.length ? byPrice(list, price)[0] : null);
  const rows = (d.resort?.airports ?? []).map((ra) => {
    const out = cheapest(flights.filter((f) => f.direction === 'outbound' && f.airport === ra.iata), (f) => f.pricePerPerson);
    const ret = cheapest(flights.filter((f) => f.direction === 'return' && f.airport === ra.iata), (f) => f.pricePerPerson);
    const tr = cheapest(transfers.filter((t) => t.airport === ra.iata), (t) => transferCost(t, n, 2));
    const used = flights.some((f) => f.airport === ra.iata) || transfers.some((t) => t.airport === ra.iata);
    const total = (out?.pricePerPerson ?? 0) + (ret?.pricePerPerson ?? 0) + (tr ? transferCost(tr, n, 2) : 0);
    return { ra, out, ret, tr, used, total, complete: !!(out && ret && tr) };
  });
  return byPrice(rows.filter((r) => r.used), (r) => (r.complete ? r.total : Infinity));
}

function AirportsSection({ data }: { data: SectionData }) {
  const m = (v: number) => money(v, data.currency);
  const n = people(data);
  const totals = airportTotals(data);
  const missing = <span className="font-semibold text-amber-600">none</span>;
  return (
    <>
      <Block icon={MapPin} color={COST_COLORS.flight} title="Airports compared" note="cheapest through each"
        cols={[{ label: 'Airport' }, { label: 'Drive' }, { label: 'There', right: true }, { label: 'Back', right: true }, { label: 'Transfer', right: true }, { label: 'Total', right: true }]}
        rows={totals.map((r, i) => ({
          key: r.ra.iata,
          best: i === 0 && r.complete && totals.length > 1,
          cells: [
            <><span className="font-bold">{r.ra.iata}</span> <Dim>{city(data, r.ra.iata)}</Dim></>,
            drive(r.ra.driveTimeMin),
            r.out ? m(r.out.pricePerPerson) : missing,
            r.ret ? m(r.ret.pricePerPerson) : missing,
            r.tr ? m(transferCost(r.tr, n, 2)) : missing,
            r.complete ? m(r.total) : <span className="text-[10px] font-semibold text-slate-400">incomplete</span>,
          ],
        }))} />
      {totals.map(({ ra }) => (
        <div key={ra.iata} data-pdf-block className="space-y-2">
          <div className="flex items-baseline gap-2 pt-1">
            <span className="text-[16px] font-extrabold">{ra.iata}</span>
            <span className="text-[12px] font-semibold text-slate-500">{data.airports.find((a) => a.iata === ra.iata)?.name ?? city(data, ra.iata)}</span>
            <span className="ml-auto text-[11px] text-slate-500">{ra.distanceKm} km · {drive(ra.driveTimeMin)} to the resort</span>
          </div>
          <FlightTable data={data} leg="outbound" title="There" list={data.trip.flights.filter((f) => f.airport === ra.iata)} />
          <FlightTable data={data} leg="return" title="Back" list={data.trip.flights.filter((f) => f.airport === ra.iata)} />
          <Block icon={Bus} color={COST_COLORS.transfer} title="Transfer to the resort" cols={TRANSFER_COLS}
            rows={transferRows(data.trip.transfers.filter((t) => t.airport === ra.iata), data)} />
        </div>
      ))}
    </>
  );
}

function HotelsSection({ data }: { data: SectionData }) {
  const m = (v: number) => money(v, data.currency);
  const n = people(data);
  const nights = nightsOf(data.trip.dates);
  return (
    <Block icon={BedDouble} color={COST_COLORS.hotel} title="Hotels" note={`${nights} nights`}
      cols={[{ label: 'Stay' }, { label: 'Type' }, { label: 'To the lift' }, { label: 'Quoted' }, { label: 'Price', right: true }]}
      rows={ranked(data.trip.hotels, (h) => hotelPerPerson(h, n, nights)).map(({ x: h, best }) => ({
        key: h.id,
        best,
        cells: [
          <span className="font-semibold">{h.name || 'Hotel'}</span>,
          <>{stayLabel(h.type)}{h.rating ? <span className="text-amber-500"> {'★'.repeat(h.rating)}</span> : ''}</>,
          liftLabel(h) || '–',
          <Dim>{m(h.price)} / {h.per === 'night' ? 'night' : 'stay'}{h.pricing === 'per-room' ? `, room of ${h.roomCapacity}` : ''}</Dim>,
          m(hotelPerPerson(h, n, nights)),
        ],
      }))} />
  );
}

function PassesSection({ data }: { data: SectionData }) {
  const m = (v: number) => money(v, data.currency);
  const days = skiDaysOf(data.trip.dates);
  return (
    <Block icon={Ticket} color={COST_COLORS.liftPass} title="Ski passes" note={`${days} ski days`}
      cols={[{ label: 'Pass' }, { label: 'Quoted' }, { label: 'Price', right: true }]}
      rows={ranked(data.trip.skiPasses, (p) => passPrice(p, days)).map(({ x: p, best }) => ({
        key: p.id,
        best,
        cells: [<span className="font-semibold">{p.name}</span>, <Dim>{p.basis === 'per-day' ? `${m(p.price)} / day` : 'whole stay'}</Dim>, m(passPrice(p, days))],
      }))} />
  );
}

function shopTotals(d: SectionData) {
  const days = skiDaysOf(d.trip.dates);
  const renting = d.friends.filter((f) => f.gear.equipment || f.gear.pieces.length);
  return byPrice(d.trip.shops.map((s) => {
    const q = renting.map((f) => shopQuote(s, f, days));
    return { s, total: q.reduce((sum, x) => sum + x.rental, 0), missing: [...new Set(q.flatMap((x) => x.missing))] };
  }), (x) => x.total).sort((a, b) => Number(a.missing.length > 0) - Number(b.missing.length > 0)); // stores with everything first
}

function ShopsSection({ data }: { data: SectionData }) {
  const m = (v: number) => money(v, data.currency);
  const renting = data.friends.filter((f) => f.gear.equipment || f.gear.pieces.length).length;
  const totals = shopTotals(data);
  const lessons = data.trip.shops.flatMap((s) => s.lessons.map((l) => ({ s, l })));
  return (
    <>
      <Block icon={Shirt} color={COST_COLORS.extras} title="Ski stores" note={`${renting} renting`}
        cols={[{ label: 'Store' }, { label: 'Not offered' }, { label: 'Group total', right: true }]}
        rows={totals.map((x, i) => ({
          key: x.s.id,
          best: i === 0 && totals.length > 1 && !x.missing.length,
          cells: [<span className="font-semibold">{x.s.name}</span>, x.missing.length ? <span className="text-amber-600">{x.missing.map((k) => gearLabel(k).toLowerCase()).join(', ')}</span> : <Dim>–</Dim>, m(x.total)],
        }))} />
      {lessons.length > 0 && (
        <Block icon={Shirt} color={COST_COLORS.extras} title="Lessons"
          cols={[{ label: 'Lesson' }, { label: 'Store' }, { label: 'Riders' }, { label: 'Per rider', right: true }]}
          rows={lessons.map(({ s, l }) => {
            const riders = lessonRiders(l, data.trip.attendeeIds);
            return {
              key: `${s.id}-${l.id}`,
              cells: [<span className="font-semibold">{lessonTitle(l)}</span>, s.name, riders.map((id) => data.friends.find((f) => f.id === id)?.name).filter(Boolean).join(', ') || '–', m(lessonShare(l, riders.length || 1))],
            };
          })} />
      )}
    </>
  );
}

/** An expense per person for the trip: × days when daily, split between everyone when shared. */
const expenseEach = (d: SectionData, e: SectionData['trip']['expenses'][number]) => {
  const k = (e.per === 'day' ? vacationDaysOf(d.trip) : 1) / (e.split === 'shared' ? people(d) : 1);
  return { min: e.amount.min * k, max: e.amount.max * k };
};
const expenseTotal = (d: SectionData) =>
  d.trip.expenses.reduce((s, e) => { const x = expenseEach(d, e); return { min: s.min + x.min, max: s.max + x.max }; }, { min: 0, max: 0 });

function ExpensesSection({ data }: { data: SectionData }) {
  const mr = (min: number, max: number) => moneyRange({ min, max }, data.currency);
  return (
    <Block icon={Receipt} color="#fb923c" title="Expenses" note={`${vacationDaysOf(data.trip)} days`}
      cols={[{ label: 'Expense' }, { label: 'Split' }, { label: 'Quoted' }, { label: 'Price', right: true }]}
      rows={data.trip.expenses.map((e) => {
        const each = expenseEach(data, e);
        return {
          key: e.id,
          cells: [<span className="font-semibold">{e.name}</span>, e.split === 'shared' ? 'Shared' : 'Each', <Dim>{mr(e.amount.min, e.amount.max)} / {e.per === 'day' ? 'day' : 'trip'}{e.split === 'shared' ? ', whole group' : ''}</Dim>, mr(each.min, each.max)],
        };
      })} />
  );
}

/* ───────────────────────── export drawer ───────────────────────── */

/** Pick sections of a trip and save them as one PDF: an overview, then each section. */
export function SectionExportDrawer({ data, initial, onClose }: { data: SectionData; initial: ExportSection; onClose: () => void }) {
  const [picked, setPicked] = useState<ExportSection[]>([initial]);
  const exporter = usePdfExport();
  const toggle = (s: ExportSection) => setPicked((p) => (p.includes(s) ? p.filter((x) => x !== s) : [...p, s]));
  const ordered = EXPORT_SECTIONS.filter((s) => picked.includes(s.value)).map((s) => s.value);
  const name = `${data.resort?.name.split(/[ –/]/)[0] ?? 'trip'}-${ordered.length === 1 ? ordered[0] : 'prices'}`.toLowerCase().replace(/[^a-z0-9-]+/g, '-');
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
            if (ordered.length) exporter.run('sections', [<TripDocument key="doc" data={data} sections={ordered} />], `${name}.pdf`);
          }}>
            Save PDF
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
        <p className="text-xs text-slate-500">One document: an overview of the cheapest options first, then a table for each section. Prices in {data.currency}.</p>
        <PdfStatus exporter={exporter} />
      </div>
    </Drawer>
  );
}
