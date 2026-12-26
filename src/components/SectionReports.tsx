import { format } from 'date-fns';
import { BedDouble, Bus, LayoutList, MapPin, PlaneLanding, PlaneTakeoff, Receipt, Shirt, Ticket } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { buildCombos, coversBoth, gasPerVehicle, gearKeys, hotelPerPerson, lessonRiders, passFor, passPrice, quoteFor, rentsGear, transferCost, vacationDaysOf, vehiclesNeeded, type Combo } from '../lib/combinations';
import { formatRange, fromISO, nightsOf, skiDaysOf } from '../lib/dates';
import { liftLabel, stayLabel, transferLabel, transferRoute } from '../lib/labels';
import { officialSiteOf, siteLabel } from '../lib/resortLinks';
import { storeSheet } from '../lib/stores';
import { cx, money, moneyRange } from '../lib/util';
import type { Airport, FlightOption, HotelOption, Leg, LessonOffer, PricedTrip, RentalShop, Resort, ResortAirport, TransferOption, Vacation, WinterFriend } from '../types';
import { COST_COLORS } from './CostBar';
import { lessonTotalNote, shownPrice } from '../lib/lessons';
import { lessonDaysLabel, lessonFacts, lessonTitle } from './LessonEditor';
import { PdfButton, PdfStatus, usePdfExport } from './PdfExport';
import { Block, Dim, DocHeader, DocSheet, type Col, type Row } from './PdfTemplate';
import { PdfHotelPhotos } from './HotelPhotos';
import RentalByPerson from './RentalByPerson';
import StoreLinks from './StoreLinks';
import StorePriceSheet from './StorePriceSheet';
import { Button, Drawer, Segmented } from './ui';

/** Sections of a trip that can be exported; `airports` combines flights and transfers per airport. */
export type ExportSection = 'airports' | 'flights' | 'transfers' | 'hotels' | 'skiPasses' | 'shops' | 'expenses';

export const EXPORT_SECTIONS: { value: ExportSection; label: string; hint: string; combined?: boolean }[] = [
  { value: 'airports', label: 'Airports: flights + transfers', hint: 'Each airport with its flights and transfers, and the cheapest way through it', combined: true },
  { value: 'flights', label: 'Flights', hint: 'Every departure and return' },
  { value: 'transfers', label: 'Transfers', hint: 'By airport' },
  { value: 'hotels', label: 'Hotels', hint: 'Price per person for the stay' },
  { value: 'skiPasses', label: 'Ski passes', hint: 'Price for the ski days' },
  { value: 'shops', label: 'Ski stores', hint: 'Rental prices item by item, and lessons' },
  { value: 'expenses', label: 'Expenses', hint: 'Shared and personal costs' },
];

/** Everything entered for a section, or only what the group is going with. Expenses have no options to choose from. */
export type ExportMode = 'all' | 'chosen';
export interface ExportPick { section: ExportSection; mode: ExportMode }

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
const NOT_CHOSEN = 'Nothing chosen yet: select a combination in the Trip comparison';

/** The combination selected in the Trip comparison. */
const chosenCombo = (d: SectionData): Combo | null =>
  (d.trip.selectedComboId && buildCombos(d.trip, d.friends).find((c) => c.id === d.trip.selectedComboId)) || null;

/** Groups riders by what they take (null = nothing), keeping the order it's first seen in. */
function byChoice<T extends { id: string }>(riders: { id: string; pick: T | null }[]) {
  const groups = new Map<string, { x: T; ids: string[] }>();
  for (const r of riders) if (r.pick) {
    const g = groups.get(r.pick.id) ?? { x: r.pick, ids: [] };
    g.ids.push(r.id);
    groups.set(r.pick.id, g);
  }
  return { groups: [...groups.values()], none: riders.filter((r) => !r.pick).map((r) => r.id) };
}
const namesOf = (d: SectionData, ids: string[]) =>
  ids.length === d.friends.length ? 'Everyone' : ids.map((id) => d.friends.find((f) => f.id === id)?.name ?? '?').join(', ');

/* ───────────────────────── template ───────────────────────── */

/**
 * The trip as one itinerary-style document: a short header, an overview of the best option
 * in each section, then a compact table per section. Blocks are kept whole across pages.
 * A section set to "chosen" lists only what the group is going with, and who takes it.
 */
export function TripDocument({ data, sections }: { data: SectionData; sections: ExportPick[] }) {
  const combo = sections.some((s) => s.mode === 'chosen') ? chosenCombo(data) : null;
  const chosenOnly = sections.every((s) => s.mode === 'chosen');
  const storesOnly = sections.every((s) => s.section === 'shops');
  const n = data.trip.attendeeIds.length;
  const site = officialSiteOf(data.resort);
  const facts: [string, ReactNode][] = [
    ['Dates', formatRange(data.trip.dates)],
    ['Nights', String(nightsOf(data.trip.dates))],
    ['Riders', String(n)],
    ['Prices', `${data.currency}, per person`],
    ...(site ? [['Website', <a href={site} className="text-sky-600">{siteLabel(site)} ↗</a>] as [string, ReactNode]] : []),
  ];
  return (
    <DocSheet legend={chosenOnly || storesOnly ? '' : undefined}>
      <DocHeader kicker={data.vacation.name} title={data.resort?.name.split(' – ')[0] ?? 'Trip'} sub={data.resort?.country} facts={facts} />
      <div className="space-y-5">
        {/* one chosen section, or the stores' price sheet, says it all by itself */}
        {!(sections.length === 1 && (chosenOnly || storesOnly)) && <Overview data={data} sections={sections} combo={combo} />}
        {sections.map((s) => (s.mode === 'chosen' ? <ChosenSection key={s.section} data={data} section={s.section} combo={combo} /> : <Section key={s.section} data={data} section={s.section} />))}
      </div>
    </DocSheet>
  );
}

/** Sorts by price and marks the cheapest when there is more than one. */
const ranked = <T,>(list: T[], price: (x: T) => number) => {
  const sorted = byPrice(list, price);
  return sorted.map((x, i) => ({ x, best: i === 0 && sorted.length > 1 }));
};

/* ───────────────────────── overview ───────────────────────── */

function Overview({ data, sections: picks, combo }: { data: SectionData; sections: ExportPick[]; combo: Combo | null }) {
  const sections = picks.filter((s) => s.mode === 'all').map((s) => s.section);
  const chosen = picks.filter((s) => s.mode === 'chosen').map((s) => s.section);
  const m = (v: number) => money(v, data.currency);
  const n = people(data);
  const nights = nightsOf(data.trip.dates);
  const days = skiDaysOf(data.trip.dates);
  const { flights, transfers, hotels, skiPasses } = data.trip;
  const rows: Row[] = [];
  const add = (key: string, what: string, best: ReactNode, count: ReactNode, price: string) =>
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
    const picked = hotels.find((x) => x.id === data.trip.selectedHotelId);
    const h = picked ?? cheapest(hotels, (x) => hotelPerPerson(x, n, nights));
    if (h) add('hotel', 'Hotel', `${h.name || 'Hotel'}${picked ? ' · selected' : ''}`, hotels.length, m(hotelPerPerson(h, n, nights)));
  }
  if (sections.includes('skiPasses')) {
    const p = cheapest(skiPasses, (x) => passPrice(x, days));
    if (p) add('pass', 'Ski pass', p.name, skiPasses.length, m(passPrice(p, days)));
  }
  if (sections.includes('shops')) {
    const { keys, rows: stores } = storeSheet(data.trip.shops, sportsOf(data)[0], days);
    if (stores.length) add('shop', 'Rental', `${stores[0].shop.name} · rents the most (${stores[0].items} of ${keys.filter((k) => k !== 'goggles-otg').length} items)`, stores.length, m(stores[0].total));
  }
  if (sections.includes('expenses') && data.trip.expenses.length) {
    add('expenses', 'Expenses', 'all, for the trip', data.trip.expenses.length, moneyRange(expenseTotal(data), data.currency));
  }
  for (const r of chosenOverview(data, chosen, combo)) if (!rows.some((x) => x.key === r.key)) add(r.key, r.what, r.pick, sections.length ? 'chosen' : '', r.price);
  const order = ['airport', 'outbound', 'return', 'transfer', 'hotel', 'pass', 'shop', 'expenses'];
  rows.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  return (
    <Block icon={LayoutList} color={SLATE} title="At a glance" note={!chosen.length ? 'cheapest of each' : !sections.length ? 'what’s chosen' : 'cheapest, or what’s chosen'}
      cols={[{ label: '' }, { label: sections.length ? 'Best option' : 'Chosen' }, { label: sections.length ? 'Options' : '', right: true }, { label: 'Price', right: true }]} rows={rows} />
  );
}

/** The overview's lines for what's chosen: the picks, and what they cost a rider (rental: the group). */
function chosenOverview(d: SectionData, sections: ExportSection[], combo: Combo | null) {
  const rows: { key: string; what: string; pick: string; price: string }[] = [];
  const add = (key: string, what: string, picks: string[], prices: number[]) => {
    const paid = prices.filter((p) => p > 0);
    if (picks.length) rows.push({ key, what, pick: [...new Set(picks)].join(' + '), price: paid.length ? moneyRange({ min: Math.min(...paid), max: Math.max(...paid) }, d.currency) : '–' });
  };
  const has = (...s: ExportSection[]) => s.some((x) => sections.includes(x));
  const costs = combo?.costs ?? [];
  if (has('airports', 'flights')) for (const leg of ['outbound', 'return'] as Leg[]) {
    const list = costs.flatMap((c) => (leg === 'outbound' ? c.outbound : c.ret) ?? []);
    add(leg, leg === 'outbound' ? 'Departure' : 'Return', list.map((f) => `${route(f)} · ${f.airline || 'Flight'} · ${day(f.date)}`), list.map((f) => f.pricePerPerson));
  }
  if (has('airports', 'transfers') && combo) add('transfer', 'Transfer', [combo.transfer, combo.transferBack].flatMap((t) => (t ? `${transferLabel(t.type)}${t.provider ? ` · ${t.provider}` : ''}` : [])), costs.map((c) => c.transfer));
  if (has('hotels')) add('hotel', 'Hotel', costs.flatMap((c) => (c.stay ? c.stay.name || 'Hotel' : [])), costs.map((c) => c.hotel));
  if (has('skiPasses')) {
    const passes = d.friends.flatMap((f) => passFor(d.trip, f.id) ?? []);
    add('pass', 'Ski pass', passes.map((p) => p.name), passes.map((p) => passPrice(p, skiDaysOf(d.trip.dates))));
  }
  if (has('shops')) {
    const quotes = renters(d).map((r) => r.quote);
    add('shop', 'Rental, everyone', quotes.flatMap((q) => q.shops.map((s) => s.name)), [quotes.reduce((s, q) => s + q.rental, 0)]);
  }
  if (has('expenses') && d.trip.expenses.length) rows.push({ key: 'expenses', what: 'Expenses', pick: 'all, for the trip', price: moneyRange(expenseTotal(d), d.currency) });
  return rows;
}

/* ───────────────────────── sections: what's chosen ───────────────────────── */

function ChosenSection({ data, section, combo }: { data: SectionData; section: ExportSection; combo: Combo | null }) {
  switch (section) {
    case 'airports': return <><ChosenFlights data={data} combo={combo} /><ChosenTransfers data={data} combo={combo} /></>;
    case 'flights': return <ChosenFlights data={data} combo={combo} />;
    case 'transfers': return <ChosenTransfers data={data} combo={combo} />;
    case 'hotels': return <ChosenHotels data={data} combo={combo} />;
    case 'skiPasses': return <ChosenPasses data={data} />;
    case 'shops': return <ChosenShops data={data} />;
    case 'expenses': return <ExpensesSection data={data} />;
  }
}

function ChosenFlights({ data, combo }: { data: SectionData; combo: Combo | null }) {
  const m = (v: number) => money(v, data.currency);
  return <>{(['outbound', 'return'] as Leg[]).map((leg) => {
    const { groups, none } = byChoice((combo?.costs ?? []).map((c) => ({ id: c.friendId, pick: leg === 'outbound' ? c.outbound : c.ret })));
    const who = new Map(groups.map((g) => [g.x.id, namesOf(data, g.ids)]));
    return (
      <Block key={leg} icon={leg === 'outbound' ? PlaneTakeoff : PlaneLanding} color={COST_COLORS.flight} title={leg === 'outbound' ? 'Flight there' : 'Flight back'} note="chosen"
        cols={FLIGHT_COLS} empty={NOT_CHOSEN}
        rows={[
          ...flightRows(groups.map((g) => g.x), m, (f) => who.get(f.id) ?? ''),
          ...(groups.length && none.length ? [{ key: 'own', cells: ['–', '–', '–', '–', <><span className="font-semibold">Own way</span><Who names={namesOf(data, none)} /></>, '–', '–'] }] : []),
        ]} />
    );
  })}</>;
}

const Who = ({ names }: { names: string }) => <span className="block text-[10px] font-normal text-slate-400">{names}</span>;

function ChosenTransfers({ data, combo }: { data: SectionData; combo: Combo | null }) {
  const list = combo ? [combo.transfer, combo.transferBack].flatMap((t) => t ?? []) : [];
  const both = combo?.transfer && !combo.transferBack && coversBoth(combo.transfer, combo.airport, combo.leaveAirport);
  return (
    <Block icon={Bus} color={COST_COLORS.transfer} title="Transfer" note="chosen" cols={TRANSFER_COLS} empty={combo ? 'No transfer in the chosen combination' : NOT_CHOSEN}
      rows={transferRows(list, data, both ? 2 : 1).map((r) => ({ ...r, best: false }))} />
  );
}

function ChosenHotels({ data, combo }: { data: SectionData; combo: Combo | null }) {
  const m = (v: number) => money(v, data.currency);
  const nights = nightsOf(data.trip.dates);
  const { groups, none } = byChoice((combo?.costs ?? []).map((c) => ({ id: c.friendId, pick: c.stay })));
  return (
    <>
    <Block icon={BedDouble} color={COST_COLORS.hotel} title={groups.length > 1 ? 'Hotels' : 'Hotel'} note={`chosen · ${nights} nights`} empty={combo ? 'No hotel in the chosen combination' : NOT_CHOSEN}
      cols={[{ label: 'Stay' }, { label: 'Type' }, { label: 'To the lift' }, { label: 'Who' }, { label: 'Quoted' }, { label: 'Per person', right: true }]}
      rows={[...groups.map(({ x: h, ids }) => ({
        key: h.id,
        cells: [...hotelCells(h, m).slice(0, 3), namesOf(data, ids), hotelCells(h, m)[3], m(hotelPerPerson(h, ids.length, nights))],
      })), ...(groups.length && none.length ? [{ key: 'none', cells: [<Dim>No hotel</Dim>, '–', '–', namesOf(data, none), '–', '–'] }] : [])]} />
    <PdfHotelPhotos hotels={groups.map((g) => g.x)} />
    </>
  );
}

function ChosenPasses({ data }: { data: SectionData }) {
  const m = (v: number) => money(v, data.currency);
  const days = skiDaysOf(data.trip.dates);
  const { groups, none } = byChoice(data.friends.map((f) => ({ id: f.id, pick: passFor(data.trip, f.id) })));
  return (
    <Block icon={Ticket} color={COST_COLORS.liftPass} title="Ski passes" note={`chosen · ${days} ski days`}
      cols={[{ label: 'Pass' }, { label: 'Who' }, { label: 'Quoted' }, { label: 'Per person', right: true }]}
      rows={[...groups.map(({ x: p, ids }) => ({
        key: p.id,
        cells: [<span className="font-semibold">{p.name}</span>, namesOf(data, ids), <Dim>{p.basis === 'per-day' ? `${m(p.price)} / day` : 'whole stay'}</Dim>, m(passPrice(p, days))],
      })), ...(groups.length && none.length ? [{ key: 'none', cells: [<Dim>No pass</Dim>, namesOf(data, none), '–', '–'] }] : [])]} />
  );
}

/** Everyone who needs gear, with where they rent it. */
const renters = (d: SectionData) => d.friends.flatMap((f) => {
  const quote = gearKeys(f).length ? quoteFor(d.trip, f) : null;
  return quote ? [{ f, quote }] : [];
});

function ChosenShops({ data }: { data: SectionData }) {
  const riders = renters(data);
  const lessons = allLessons(data).filter(({ l }) => lessonRiders(l, data.trip.attendeeIds).length);
  return (
    <>
      {riders.length > 0
        ? <RentalByPerson title="Gear rental" riders={riders} currency={data.currency} />
        : <Block icon={Shirt} color={COST_COLORS.extras} title="Gear rental" cols={[]} rows={[]} empty="Nobody rents gear, or no store has prices yet" />}
      {lessons.length > 0 && <LessonsBlock data={data} lessons={lessons} />}
    </>
  );
}

/* ───────────────────────── sections: all options ───────────────────────── */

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

/** `who` names the riders on each flight (what's chosen) instead of marking the cheapest. */
function flightRows(list: FlightOption[], m: (v: number) => string, who?: (f: FlightOption) => string): Row[] {
  return ranked(list, (f) => f.pricePerPerson).map(({ x: f, best }) => ({
    key: f.id,
    best: best && !who,
    cells: [
      day(f.date),
      f.departTime || (f.date ? '–' : <Dim>{f.when || '–'}</Dim>),
      f.arriveTime ? <>{f.arriveTime}{f.departTime && f.arriveTime < f.departTime && <Dim> +1</Dim>}</> : '–',
      f.airline || 'Flight',
      <><span className="font-semibold">{route(f)}</span>{who && <Who names={who(f)} />}</>,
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

const TRANSFER_COLS: Col[] = [{ label: 'Transfer', w: '30%' }, { label: 'Provider', w: '18%' }, { label: 'Quoted', w: '32%' }, { label: 'Per person', right: true, w: '20%' }];

function transferRows(list: TransferOption[], d: SectionData, legs: 1 | 2 = 2): Row[] {
  const m = (v: number) => money(v, d.currency);
  const n = people(d);
  return ranked(list, (t) => transferCost(t, n, legs)).map(({ x: t, best }) => ({
    key: t.id,
    best,
    cells: [
      <span><span className="font-semibold">{transferLabel(t.type)}</span> <Dim>{transferRoute(t)}</Dim></span>,
      t.provider || '–',
      <Dim>{m(t.price)} {t.pricing === 'per-vehicle' ? `/ vehicle × ${vehiclesNeeded(t, n)}` : '/ person'}{t.route === 'arrive' || t.route === 'depart' || t.oneWay ? ', one way' : ', round trip'}{gasPerVehicle(t) > 0 ? ' + gas' : ''}</Dim>,
      m(transferCost(t, n, legs)),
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

const hotelCells = (h: HotelOption, m: (v: number) => string, selected = false): ReactNode[] => [
  <span>
    <span className="font-semibold">{h.name || 'Hotel'}</span>
    {selected && <span className="ml-1.5 rounded bg-emerald-100 px-1 py-px text-[9px] font-bold uppercase tracking-wider text-emerald-700">Selected</span>}
    {h.town?.trim() && <span className="block text-[10px] text-slate-400">{h.town.trim()}</span>}
  </span>,
  <>{stayLabel(h.type)}{h.rating ? <span className="text-amber-500"> {'★'.repeat(h.rating)}</span> : ''}</>,
  liftLabel(h) || '–',
  <Dim>{m(h.price)} / {h.per === 'night' ? 'night' : 'stay'}{h.pricing === 'per-room' ? `, room of ${h.roomCapacity}` : ''}</Dim>,
];

function HotelsSection({ data }: { data: SectionData }) {
  const m = (v: number) => money(v, data.currency);
  const n = people(data);
  const nights = nightsOf(data.trip.dates);
  const selected = data.trip.selectedHotelId;
  // the selected hotel first, then the rest by price
  const rows = ranked(data.trip.hotels, (h) => hotelPerPerson(h, n, nights)).sort((a, b) => Number(b.x.id === selected) - Number(a.x.id === selected));
  return (
    <>
    <Block icon={BedDouble} color={COST_COLORS.hotel} title="Hotels" note={`${nights} nights`}
      cols={[{ label: 'Stay' }, { label: 'Type' }, { label: 'To the lift' }, { label: 'Quoted' }, { label: 'Price', right: true }]}
      rows={rows.map(({ x: h, best }) => ({
        key: h.id,
        best,
        cells: [...hotelCells(h, m, h.id === selected), m(hotelPerPerson(h, n, nights))],
      }))} />
    <PdfHotelPhotos hotels={rows.map((r) => r.x)} />
    </>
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

/** The kinds of gear the group goes on (skis when nobody has said). */
const sportsOf = (d: SectionData) => {
  const sports = (['ski', 'snowboard'] as const).filter((x) => d.friends.some((f) => f.sport === x));
  return sports.length ? sports : (['ski'] as const);
};

/** Every store's prices, item by item, then its lessons. */
function ShopsSection({ data }: { data: SectionData }) {
  const lessons = allLessons(data);
  const { shops } = data.trip;
  const unpriced = shops.filter((s) => !rentsGear(s) && !s.lessons.length);
  return (
    <>
      {shops.some(rentsGear)
        ? sportsOf(data).map((sport) => <StorePriceSheet key={sport} shops={shops} sport={sport} skiDays={skiDaysOf(data.trip.dates)} currency={data.currency} />)
        : <Block icon={Shirt} color={COST_COLORS.extras} title="Ski stores" cols={[]} rows={[]} empty="No store has rental prices yet" />}
      {unpriced.length > 0 && <p className="text-[10.5px] text-slate-500">No prices entered yet: {unpriced.map((s) => s.name).join(', ')}</p>}
      {lessons.length > 0 && <LessonsBlock data={data} lessons={lessons} />}
    </>
  );
}

interface StoreLesson { s: RentalShop; l: LessonOffer }
const allLessons = (d: SectionData): StoreLesson[] => d.trip.shops.flatMap((s) => s.lessons.map((l) => ({ s, l })));

function LessonsBlock({ data, lessons }: { data: SectionData; lessons: StoreLesson[] }) {
  const m = (v: number) => money(v, data.currency);
  return (
        <Block icon={Shirt} color={COST_COLORS.extras} title="Lessons"
          cols={[{ label: 'Lesson' }, { label: 'Store' }, { label: 'Riders' }, { label: 'Per rider', right: true }]}
          rows={lessons.map(({ s, l }) => {
            const riders = lessonRiders(l, data.trip.attendeeIds);
            const each = shownPrice(l, riders.length);
            return {
              key: `${s.id}-${l.id}`,
              cells: [<><span className="font-semibold">{lessonTitle(l)}</span><Dim> · {[lessonDaysLabel(l), lessonFacts(l)].filter(Boolean).join(' · ')}</Dim></>, <>{s.name}<StoreLinks shop={s} className="block" /></>, riders.map((id) => data.friends.find((f) => f.id === id)?.name).filter(Boolean).join(', ') || '–', each === null ? 'on request' : <>
                {`${l.priceType === 'from' ? 'from ' : ''}${m(each)}${l.type === 'private' && !riders.length ? ' whole lesson' : ''}${l.per !== 'course' && !l.dates.length ? ' / day' : ''}`}
                {riders.length > 1 && <span className="block text-[9.5px] font-normal text-slate-400">{lessonTotalNote(l, riders.length, m)}</span>}
              </>],
            };
          })} />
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

/** Pick sections of a trip, each with all its options or just what's chosen, and save them as one PDF. */
export function SectionExportDrawer({ data, initial, onClose }: { data: SectionData; initial: ExportSection; onClose: () => void }) {
  const [picked, setPicked] = useState<ExportSection[]>([initial]);
  const [modes, setModes] = useState<Partial<Record<ExportSection, ExportMode>>>({});
  // expenses have nothing to choose between: they go along with the other sections
  const modeOf = (s: ExportSection): ExportMode => {
    const others = picked.filter((x) => x !== 'expenses');
    if (s === 'expenses') return others.length && others.every((x) => modes[x] === 'chosen') ? 'chosen' : 'all';
    return modes[s] ?? 'all';
  };
  const exporter = usePdfExport();
  const toggle = (s: ExportSection) => setPicked((p) => (p.includes(s) ? p.filter((x) => x !== s) : [...p, s]));
  const ordered = EXPORT_SECTIONS.filter((s) => picked.includes(s.value)).map((s) => s.value);
  const name = `${data.resort?.name.split(/[ –/]/)[0] ?? 'trip'}-${ordered.length === 1 ? ordered[0] : 'prices'}${ordered.length && ordered.every((s) => modeOf(s) === 'chosen') ? '-chosen' : ''}`.toLowerCase().replace(/[^a-z0-9-]+/g, '-');
  const option = (s: (typeof EXPORT_SECTIONS)[number]) => (
    <div key={s.value} className={cx('rounded-2xl border transition', picked.includes(s.value) ? 'border-sky-300 bg-sky-50/60' : 'border-slate-200 hover:border-slate-300')}>
    <label className="flex cursor-pointer items-start gap-3 p-3">
      <input type="checkbox" className="mt-0.5 h-4 w-4 accent-sky-600" checked={picked.includes(s.value)} onChange={() => toggle(s.value)} />
      <span><span className="block text-sm font-semibold text-slate-800">{s.label}</span><span className="block text-xs text-slate-500">{s.hint}</span></span>
    </label>
      {picked.includes(s.value) && s.value !== 'expenses' && (
        <div className="whitespace-nowrap px-3 pb-3">
          <Segmented size="sm" value={modeOf(s.value)} onChange={(mode) => setModes((x) => ({ ...x, [s.value]: mode }))}
            options={[{ value: 'all', label: 'All options' }, { value: 'chosen', label: 'Chosen only' }]} />
        </div>
      )}
    </div>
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
            if (ordered.length) exporter.run('sections', [<TripDocument key="doc" data={data} sections={ordered.map((section) => ({ section, mode: modeOf(section) }))} />], `${name}.pdf`);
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
        {!data.trip.selectedComboId && ordered.some((s) => modeOf(s) === 'chosen' && s !== 'skiPasses' && s !== 'shops') && (
          <p className="rounded-xl bg-amber-50 p-2.5 text-xs text-amber-800">No combination is selected in the Trip comparison yet, so there are no chosen flights, transfer or hotel to print.</p>
        )}
        <p className="text-xs text-slate-500">One document: an overview first, then a table for each section. Prices in {data.currency}.</p>
        <PdfStatus exporter={exporter} />
      </div>
    </Drawer>
  );
}
