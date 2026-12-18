import { useState, type ReactNode } from 'react';
import { gasPerVehicle, hotelPerPerson, lessonRiders, lessonShare, passPrice, shopQuote, transferCost, vacationDaysOf, vehiclesNeeded } from '../lib/combinations';
import { flightWhen, formatRange, nightsOf, skiDaysOf } from '../lib/dates';
import { gearLabel, liftLabel, stayLabel, transferLabel } from '../lib/labels';
import { cx, money, moneyRange } from '../lib/util';
import type { Airport, FlightOption, Leg, PricedTrip, Resort, TransferOption, Vacation, WinterFriend } from '../types';
import { lessonTitle } from './LessonEditor';
import { PdfButton, PdfStatus, usePdfExport } from './PdfExport';
import { SectionTitle, Sheet } from './Reports';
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

const host = (link: string) => {
  try { return link ? new URL(link).hostname.replace(/^www\./, '') : ''; } catch { return ''; }
};
const byPrice = <T,>(list: T[], price: (x: T) => number) => [...list].sort((a, b) => price(a) - price(b));
const route = (f: FlightOption) => (f.direction === 'outbound' ? `${f.homeCity || '?'} → ${f.airport}` : `${f.airport} → ${f.homeCity || '?'}`);

/** One section on its own A4 sheet(s). */
export function SectionReport({ data, section }: { data: SectionData; section: ExportSection }) {
  const title = EXPORT_SECTIONS.find((s) => s.value === section)!.label;
  return (
    <Sheet>
      <div className="bg-gradient-to-br from-sky-400 via-blue-500 to-indigo-600 px-12 pb-8 pt-8 text-white">
        <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-white/80">❄ {data.vacation.name} · price comparison</div>
        <div className="mt-2 text-3xl font-extrabold leading-tight tracking-tight">{title}</div>
        <div className="mt-1.5 text-sm text-white/90">
          {data.resort ? `${data.resort.name}, ${data.resort.country}` : ''} · {formatRange(data.trip.dates)} · {nightsOf(data.trip.dates)} nights · {data.trip.attendeeIds.length === 1 ? '1 rider' : `${data.trip.attendeeIds.length} riders`}
        </div>
      </div>
      <div className="space-y-7 px-12 pt-7">
        {section === 'airports' && <AirportsSection data={data} />}
        {section === 'flights' && <FlightsSection data={data} />}
        {section === 'transfers' && <TransfersSection data={data} />}
        {section === 'hotels' && <HotelsSection data={data} />}
        {section === 'skiPasses' && <PassesSection data={data} />}
        {section === 'shops' && <ShopsSection data={data} />}
        {section === 'expenses' && <ExpensesSection data={data} />}
        <p className="text-[10px] text-slate-400">Prices in {data.currency}, converted from what was entered. Cheapest options are marked ★.</p>
      </div>
    </Sheet>
  );
}

const people = (d: SectionData) => Math.max(1, d.trip.attendeeIds.length);

/* ───────── tables ───────── */

function Table({ head, rows, right = [] }: { head: string[]; rows: ReactNode[][]; right?: number[] }) {
  if (!rows.length) return <p className="rounded-xl bg-slate-50 px-4 py-3 text-xs text-slate-400">Nothing entered yet.</p>;
  return (
    <table className="w-full text-[12px]">
      <thead>
        <tr className="border-b border-slate-200 text-left text-[9px] font-bold uppercase tracking-[0.1em] text-slate-400">
          {head.map((h, i) => <th key={h} className={`py-1.5 pr-2 ${right.includes(i) ? 'text-right' : ''}`}>{h}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className="border-b border-slate-100 align-top">
            {r.map((c, j) => <td key={j} className={`py-2 pr-2 ${right.includes(j) ? 'text-right' : ''}`}>{c}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const Best = ({ on, children }: { on: boolean; children: ReactNode }) =>
  <span className={on ? 'font-extrabold text-emerald-700' : 'font-semibold'}>{on && '★ '}{children}</span>;
const Sub = ({ children }: { children: ReactNode }) => (children ? <div className="text-[10px] text-slate-400">{children}</div> : null);

/* ───────── flights ───────── */

function flightRows(list: FlightOption[], m: (n: number) => string) {
  const sorted = byPrice(list, (f) => f.pricePerPerson);
  return sorted.map((f, i) => [
    <><div className="font-semibold">{f.airline || 'Flight'}</div><Sub>{host(f.link)}</Sub></>,
    <span className="font-semibold">{route(f)}</span>,
    flightWhen(f) || '–',
    <Best on={i === 0 && sorted.length > 1}>{m(f.pricePerPerson)}</Best>,
    f.trolleyPrice ? `+${m(f.trolleyPrice)}` : '–',
    f.checkedPrice ? `+${m(f.checkedPrice)}` : '–',
  ]);
}

function FlightsSection({ data }: { data: SectionData }) {
  const m = (n: number) => money(n, data.currency);
  return (
    <>
      {(['outbound', 'return'] as Leg[]).map((leg) => (
        <section key={leg}>
          <SectionTitle>{leg === 'outbound' ? '🛫 Departures' : '🛬 Returns'}</SectionTitle>
          <Table head={['Airline', 'Route', 'When', 'Backpack', 'Trolley', 'Checked']} right={[3, 4, 5]}
            rows={flightRows(data.trip.flights.filter((f) => f.direction === leg), m)} />
        </section>
      ))}
      <p className="text-[10px] text-slate-400">Prices are per person, one way. Trolley and checked bags are added per bag.</p>
    </>
  );
}

/* ───────── transfers ───────── */

function transferRows(list: TransferOption[], d: SectionData, m: (n: number) => string) {
  const n = people(d);
  const sorted = byPrice(list, (t) => transferCost(t, n, 2));
  return sorted.map((t, i) => [
    <><div className="font-semibold">{transferLabel(t.type)}</div><Sub>{[t.provider, host(t.link)].filter(Boolean).join(' · ')}</Sub></>,
    <>{m(t.price)} {t.pricing === 'per-vehicle' ? 'per vehicle' : 'per person'}<Sub>{t.oneWay ? 'one way' : 'round trip'}{gasPerVehicle(t) ? ` · + ${m(gasPerVehicle(t))} gas per car` : ''}</Sub></>,
    t.pricing === 'per-vehicle' || t.type === 'rental-car' ? `${vehiclesNeeded(t, n)} × ${t.vehicleCapacity} seats` : '–',
    <Best on={i === 0 && sorted.length > 1}>{m(transferCost(t, n, 2))}</Best>,
  ]);
}

const TRANSFER_HEAD = ['Transfer', 'Price as quoted', 'Vehicles', 'Per person, both ways'];

function TransfersSection({ data }: { data: SectionData }) {
  const m = (n: number) => money(n, data.currency);
  const list = (data.resort?.airports ?? []).filter((ra) => data.trip.transfers.some((t) => t.airport === ra.iata));
  if (!list.length) return <Table head={TRANSFER_HEAD} rows={[]} />;
  return (
    <>
      {list.map((ra) => (
        <section key={ra.iata}>
          <SectionTitle>{ra.iata} · {data.airports.find((a) => a.iata === ra.iata)?.city} · {ra.distanceKm} km, {drive(ra.driveTimeMin)} to the resort</SectionTitle>
          <Table head={TRANSFER_HEAD} right={[3]} rows={transferRows(data.trip.transfers.filter((t) => t.airport === ra.iata), data, m)} />
        </section>
      ))}
    </>
  );
}

const drive = (min: number) => (min >= 60 ? `${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, '0') : ''}` : `${min} min`);

/* ───────── airports: flights + transfers ───────── */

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
  const best = byPrice(rows.filter((r) => r.complete), (r) => r.total)[0];

  return (
    <>
      <section>
        <SectionTitle>Cheapest way through each airport · per person</SectionTitle>
        <Table
          head={['Airport', 'Drive', 'Cheapest there', 'Cheapest back', 'Cheapest transfer', 'Total']}
          right={[2, 3, 4, 5]}
          rows={byPrice(rows, (r) => (r.complete ? r.total : Infinity)).map((r) => [
            <><div className="font-semibold">{r.ra.iata}</div><Sub>{data.airports.find((a) => a.iata === r.ra.iata)?.city}</Sub></>,
            drive(r.ra.driveTimeMin),
            r.out ? m(r.out.pricePerPerson) : <span className="text-amber-600">none</span>,
            r.ret ? m(r.ret.pricePerPerson) : <span className="text-amber-600">none</span>,
            r.tr ? <>{m(transferCost(r.tr, n, 2))}<Sub>{transferLabel(r.tr.type)}</Sub></> : <span className="text-amber-600">none</span>,
            r.complete ? <Best on={r === best && rows.length > 1}>{m(r.total)}</Best> : <span className="text-slate-400">incomplete</span>,
          ])}
        />
        <p className="mt-2 text-[10px] text-slate-400">Flights with a backpack only. Landing at one airport and flying home from another is compared in the Trip comparison.</p>
      </section>
      {rows.map((r) => (
        <section key={r.ra.iata} className="rounded-2xl border border-slate-100 p-4">
          <div className="mb-3 flex items-baseline justify-between">
            <div className="text-base font-extrabold">{r.ra.iata} <span className="font-semibold text-slate-500">{data.airports.find((a) => a.iata === r.ra.iata)?.name}</span></div>
            <div className="text-xs text-slate-500">{r.ra.distanceKm} km · {drive(r.ra.driveTimeMin)} to the resort</div>
          </div>
          <div className="space-y-4">
            <div><div className="mb-1 text-[10px] font-bold uppercase tracking-[0.1em] text-sky-600">🛫 Landing here</div>
              <Table head={['Airline', 'Route', 'When', 'Backpack', 'Trolley', 'Checked']} right={[3, 4, 5]} rows={flightRows(r.outs, m)} /></div>
            <div><div className="mb-1 text-[10px] font-bold uppercase tracking-[0.1em] text-sky-600">🛬 Flying home from here</div>
              <Table head={['Airline', 'Route', 'When', 'Backpack', 'Trolley', 'Checked']} right={[3, 4, 5]} rows={flightRows(r.rets, m)} /></div>
            <div><div className="mb-1 text-[10px] font-bold uppercase tracking-[0.1em] text-sky-600">🚐 Transfers to the resort</div>
              <Table head={TRANSFER_HEAD} right={[3]} rows={transferRows(r.trs, data, m)} /></div>
          </div>
        </section>
      ))}
    </>
  );
}

/* ───────── hotels, passes, stores, expenses ───────── */

function HotelsSection({ data }: { data: SectionData }) {
  const m = (n: number) => money(n, data.currency);
  const n = people(data);
  const nights = nightsOf(data.trip.dates);
  const sorted = byPrice(data.trip.hotels, (h) => hotelPerPerson(h, n, nights));
  return (
    <section>
      <Table head={['Stay', 'Type', 'To the lift', 'Price as quoted', 'Per person']} right={[4]}
        rows={sorted.map((h, i) => [
          <><div className="font-semibold">{h.name || 'Hotel'}</div><Sub>{host(h.link)}</Sub></>,
          <>{stayLabel(h.type)}{h.rating ? ` ${'★'.repeat(h.rating)}` : ''}</>,
          liftLabel(h) || '–',
          <>{m(h.price)} {h.per === 'night' ? 'a night' : 'for the stay'}<Sub>{h.pricing === 'per-room' ? `per room of ${h.roomCapacity}` : 'per person'}</Sub></>,
          <Best on={i === 0 && sorted.length > 1}>{m(hotelPerPerson(h, n, nights))}</Best>,
        ])} />
      <p className="mt-2 text-[10px] text-slate-400">Per person for {nights} nights, {n} riders.</p>
    </section>
  );
}

function PassesSection({ data }: { data: SectionData }) {
  const m = (n: number) => money(n, data.currency);
  const days = skiDaysOf(data.trip.dates);
  const sorted = byPrice(data.trip.skiPasses, (p) => passPrice(p, days));
  return (
    <section>
      <Table head={['Pass', 'Price as quoted', `For ${days} ski days`]} right={[2]}
        rows={sorted.map((p, i) => [
          <><div className="font-semibold">{p.name}</div><Sub>{p.notes}</Sub></>,
          `${m(p.price)} ${p.basis === 'per-day' ? 'a day' : 'for the stay'}`,
          <Best on={i === 0 && sorted.length > 1}>{m(passPrice(p, days))}</Best>,
        ])} />
    </section>
  );
}

function ShopsSection({ data }: { data: SectionData }) {
  const m = (n: number) => money(n, data.currency);
  const days = skiDaysOf(data.trip.dates);
  const renting = data.friends.filter((f) => f.gear.equipment || f.gear.pieces.length);
  const quotes = data.trip.shops.map((s) => ({ s, q: renting.map((f) => ({ f, q: shopQuote(s, f, days) })) }));
  const total = (x: (typeof quotes)[number]) => x.q.reduce((sum, r) => sum + r.q.rental, 0);
  const sorted = byPrice(quotes, total);
  const lessons = data.trip.shops.flatMap((s) => s.lessons.map((l) => ({ s, l })));
  return (
    <>
      <section>
        <SectionTitle>Rental for everyone renting ({renting.length})</SectionTitle>
        <Table head={['Store', 'Prices', 'Not offered', 'Group total']} right={[3]}
          rows={sorted.map((x, i) => [
            <><div className="font-semibold">{x.s.name}</div><Sub>{host(x.s.link)}</Sub></>,
            <span className="text-[11px]">{Object.entries(x.s.prices).map(([k, v]) => `${gearLabel(k as never)} ${m(v ?? 0)}`).join(' · ')}<Sub>{x.s.basis === 'per-day' ? 'a day' : 'for the stay'}</Sub></span>,
            [...new Set(x.q.flatMap((r) => r.q.missing))].map((k) => gearLabel(k)).join(', ') || '–',
            <Best on={i === 0 && sorted.length > 1}>{m(total(x))}</Best>,
          ])} />
      </section>
      {lessons.length > 0 && (
        <section>
          <SectionTitle>Lessons</SectionTitle>
          <Table head={['Lesson', 'Store', 'Riders', 'Per rider']} right={[3]}
            rows={lessons.map(({ s, l }) => {
              const riders = lessonRiders(l, data.trip.attendeeIds);
              return [lessonTitle(l), s.name, riders.map((id) => data.friends.find((f) => f.id === id)?.name).filter(Boolean).join(', ') || '–', m(lessonShare(l, riders.length || 1))];
            })} />
        </section>
      )}
    </>
  );
}

function ExpensesSection({ data }: { data: SectionData }) {
  const mr = (min: number, max: number) => moneyRange({ min, max }, data.currency);
  const days = vacationDaysOf(data.trip);
  return (
    <section>
      <Table head={['Expense', 'Split', 'Amount', 'For the trip']} right={[3]}
        rows={data.trip.expenses.map((e) => {
          const k = e.per === 'day' ? days : 1;
          return [
            <><div className="font-semibold">{e.name}</div><Sub>{e.notes}</Sub></>,
            e.split === 'shared' ? 'Shared by the group' : 'Each person',
            `${mr(e.amount.min, e.amount.max)} ${e.per === 'day' ? 'a day' : 'per trip'}`,
            mr(e.amount.min * k, e.amount.max * k),
          ];
        })} />
    </section>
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
