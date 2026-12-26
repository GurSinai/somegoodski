import { addDays, eachDayOfInterval, endOfWeek, format, isSameDay, startOfWeek } from 'date-fns';
import { BedDouble, CalendarDays, Map as MapIcon, NotebookPen, ShoppingBag, StickyNote, Users, Wallet } from 'lucide-react';
import type { ReactNode } from 'react';
import { gasPerVehicle, itemPrice, missingFrom, needsStore, vehiclesNeeded } from '../lib/combinations';
import type { Combo, FriendCost } from '../lib/combinations';
import { flightWhen, formatRange, fromISO, nightsOf, skiDaysOf } from '../lib/dates';
import { gearLabel, liftLabel, stayLabel, transferLabel, transferRoute } from '../lib/labels';
import { officialSiteOf, siteLabel } from '../lib/resortLinks';
import { hdTrailMap, trailMapUrl } from '../lib/trailMaps';
import type { PdfOptions } from '../lib/pdf';
import { PdfHotelPhotos } from './HotelPhotos';
import { addRange, cx, isLink, linkSite, mapsUrl, money, moneyRange, range } from '../lib/util';
import type { Airport, DateRange, FlightOption, Range, Resort, Vacation, WinterFriend } from '../types';
import { COST_COLORS } from './CostBar';
import { lessonDaysLabel, lessonFacts, lessonTitle } from './LessonEditor';
import { lessonTotalNote } from '../lib/lessons';
import { Band, Block, Dim, DocHeader, DocSheet, Dot } from './PdfTemplate';

export interface ReportData {
  vacation: Vacation;
  year: number; // the winter's
  dates: DateRange | null; // the chosen trip's
  resort: Resort | undefined;
  airport: Airport | undefined;
  combo: Combo;
  costs: FriendCost[];
  friends: WinterFriend[];
  currency: string;
}

/*
 * The vacation as one document, for the group or for one rider:
 * title, trail map, calendar, the planner's summary, travel & stay prices with notes,
 * everything else with notes, the per-person breakdown, and closing notes (bags, budgets…).
 * The rider's version keeps only what applies to them.
 */

const resortName = (d: ReportData) => d.resort?.name.split(' – ')[0] ?? 'Ski trip';
const nameOf = (d: ReportData, id: string) => d.friends.find((f) => f.id === id)?.name ?? '?';
const route = (f: FlightOption) => (f.direction === 'outbound' ? `${f.homeCity || '?'} → ${f.airport}` : `${f.airport} → ${f.homeCity || '?'}`);
const span = (values: number[]): Range => (values.length ? { min: Math.min(...values), max: Math.max(...values) } : range(0));

/** A short, clickable "site.com ↗" for a pasted booking link. */
const LinkOut = ({ url }: { url?: string }) =>
  url && isLink(url) ? <a href={url.trim()} className="font-semibold text-sky-600">{linkSite(url)} ↗</a> : null;

/** Who an item is for, when it isn't everyone (in the group version). */
const forWhom = (d: ReportData, ids: string[], solo: boolean) =>
  solo || ids.length === d.costs.length ? null : <Dim>for {ids.map((id) => nameOf(d, id)).join(', ')}</Dim>;

interface Note { key: string; label: string; color: string; parts: ReactNode[]; memo?: string } // memo: the notes typed on the option

/** The details under a price table: one line per item, its facts joined by dots, link last. */
function Notes({ notes }: { notes: Note[] }) {
  if (!notes.length) return null;
  return (
    <div className="border-t border-slate-100 px-3 py-2 text-[11px] leading-relaxed">
      {notes.map((n) => (
        <div key={n.key} data-pdf-row className="flex gap-2 py-0.5">
          <span className="w-[84px] shrink-0 font-bold text-slate-700"><Dot color={n.color} />{n.label}</span>
          <span className="min-w-0 text-slate-600">
            {n.parts.filter((p) => p !== null && p !== undefined && p !== false && p !== '').map((p, i) => (
              <span key={i}>{i > 0 && <span className="text-slate-300"> · </span>}{p}</span>
            ))}
            {n.memo?.trim() && <span className="mt-0.5 block whitespace-pre-wrap rounded bg-amber-50 px-1.5 py-0.5 text-slate-700">📝 {n.memo.trim()}</span>}
          </span>
        </div>
      ))}
    </div>
  );
}

/* ───────────────────────── calendar ───────────────────────── */

/** The weeks of the trip, Sunday first: travel days filled, ski days tinted. */
function Calendar({ dates }: { dates: DateRange }) {
  const start = fromISO(dates.start);
  const end = fromISO(dates.end);
  const days = eachDayOfInterval({ start: startOfWeek(start, { weekStartsOn: 0 }), end: endOfWeek(end, { weekStartsOn: 0 }) });
  const month = format(start, 'MMMM yyyy') === format(end, 'MMMM yyyy') ? format(start, 'MMMM yyyy') : `${format(start, 'MMMM')} – ${format(end, 'MMMM yyyy')}`;
  const ski = skiDaysOf(dates);
  return (
    <div data-pdf-block className="overflow-hidden rounded-lg border border-slate-200">
      <Band icon={CalendarDays} color="#0ea5e9" title="Dates" note={`${nightsOf(dates)} nights · ${ski} ski days`} />
      <div className="flex flex-wrap items-center gap-x-8 gap-y-3 px-5 py-3">
        <div className="w-full max-w-[308px] shrink-0">
          <div className="mb-1 text-[12px] font-extrabold text-slate-700">{month}</div>
          <div className="grid grid-cols-7 text-center text-[9px] font-bold uppercase text-slate-400">
            {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <span key={i} className="py-1">{d}</span>)}
          </div>
          <div className="grid grid-cols-7 gap-y-1 text-center text-[12.5px]">
            {days.map((d) => {
              const travel = isSameDay(d, start) || isSameDay(d, end);
              const inTrip = d >= start && d <= end;
              return (
                <div key={d.toISOString()} className="flex flex-col items-center">
                  <span className={cx('flex h-8 w-8 items-center justify-center rounded-full', travel ? 'bg-sky-600 font-extrabold text-white' : inTrip ? 'bg-sky-100 font-bold text-sky-900' : 'text-slate-500')}>
                    {format(d, 'd')}
                  </span>
                  {format(d, 'd') === '1' && <span className="text-[8px] font-bold uppercase text-slate-400">{format(d, 'MMM')}</span>}
                </div>
              );
            })}
          </div>
        </div>
        <div className="space-y-2 text-[12px]">
          <div className="flex items-center gap-2"><span className="h-3 w-3 rounded-full bg-sky-600" /> <b>Fly out</b> {format(start, 'EEE d MMM')}</div>
          <div className="flex items-center gap-2"><span className="h-3 w-3 rounded-full bg-sky-100" /> <b>Ski</b> {format(addDays(start, 1), 'EEE d')} – {format(addDays(start, ski), 'EEE d MMM')}</div>
          <div className="flex items-center gap-2"><span className="h-3 w-3 rounded-full bg-sky-600" /> <b>Fly home</b> {format(end, 'EEE d MMM')}</div>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────── travel & stay ───────────────────────── */

/** Flights, transfer, hotel and ski pass: prices per person in a row, then a note for each. */
function TravelAndStay({ d, costs, solo }: { d: ReportData; costs: FriendCost[]; solo: boolean }) {
  const m = (n: number) => money(n, d.currency);
  const { combo } = d;
  const n = Math.max(1, d.costs.length);
  const vals = (fn: (c: FriendCost) => number) => costs.map(fn).filter((v) => v > 0);
  const col = (fn: (c: FriendCost) => number) => (vals(fn).length ? span(vals(fn)) : null);
  const cols: [string, string, Range | null][] = [
    ['Flights', COST_COLORS.flight, col((c) => c.flights)],
    ['Transfer', COST_COLORS.transfer, col((c) => c.transfer)],
    ['Hotel', COST_COLORS.hotel, col((c) => c.hotel)],
    ['Ski pass', COST_COLORS.liftPass, col((c) => c.skiPass)],
  ];
  const total = span(costs.map((c) => c.flights + c.transfer + c.hotel + c.skiPass));

  const notes: Note[] = [];
  const flights = new Map<string, { f: FlightOption; riders: string[] }>();
  for (const c of costs) for (const f of [c.outbound, c.ret]) if (f) {
    const e = flights.get(f.id) ?? { f, riders: [] };
    e.riders.push(c.friendId);
    flights.set(f.id, e);
  }
  const order = (f: FlightOption) => (f.direction === 'outbound' ? 0 : 1);
  for (const { f, riders } of [...flights.values()].sort((a, b) => order(a.f) - order(b.f))) {
    notes.push({
      key: f.id, label: f.direction === 'outbound' ? 'Flight out' : 'Flight back', color: COST_COLORS.flight,
      parts: [<b>{f.airline || 'Flight'} {route(f)}</b>, flightWhen(f), m(f.pricePerPerson), forWhom(d, riders, solo), <LinkOut url={f.link} />], memo: f.notes,
    });
  }
  for (const t of [combo.transfer, combo.transferBack]) {
    if (!t) continue;
    const where = transferRoute(t);
    const perVehicle = t.pricing === 'per-vehicle' || t.type === 'rental-car';
    notes.push({
      key: t.id + where, label: 'Transfer', color: COST_COLORS.transfer,
      parts: [
        <b>{transferLabel(t.type)}{t.provider ? ` · ${t.provider}` : ''}</b>, where,
        perVehicle ? `${m(t.price)} per vehicle × ${vehiclesNeeded(t, n)}` : `${m(t.price)} per person`,
        t.route === 'arrive' || t.route === 'depart' || t.oneWay ? 'one way' : 'round trip', gasPerVehicle(t) ? `+ gas ≈ ${m(gasPerVehicle(t))} per car` : '', <LinkOut url={t.link} />,
      ],
      memo: t.notes,
    });
  }
  // every hotel someone sleeps in (the group may be split between two)
  const stays = new Map<string, { h: NonNullable<FriendCost['stay']>; riders: string[] }>();
  for (const c of costs) if (c.stay) {
    const e = stays.get(c.stay.id) ?? { h: c.stay, riders: [] };
    e.riders.push(c.friendId);
    stays.set(c.stay.id, e);
  }
  for (const { h, riders } of stays.values()) {
    notes.push({
      key: h.id, label: 'Hotel', color: COST_COLORS.hotel,
      parts: [
        <b>{h.name || 'Hotel'}</b>, h.town?.trim(), `${stayLabel(h.type)}${h.rating ? ` ${'★'.repeat(h.rating)}` : ''}`, liftLabel(h),
        `${m(h.price)} per ${h.per === 'night' ? 'night' : 'stay'}${h.pricing === 'per-room' ? `, room of ${h.roomCapacity}` : ' per person'}`,
        stays.size > 1 ? forWhom(d, riders, solo) : '', <LinkOut url={h.link} />,
      ],
      memo: h.notes,
    });
  }
  const passes = new Map<string, { name: string; basis: string; riders: string[]; notes: string }>();
  for (const c of costs) if (c.pass) {
    const e = passes.get(c.pass.id) ?? { name: c.pass.name, basis: c.pass.basis === 'per-day' ? `${m(c.pass.price)} per day` : 'whole stay', riders: [], notes: c.pass.notes };
    e.riders.push(c.friendId);
    passes.set(c.pass.id, e);
  }
  for (const [id, p] of passes) notes.push({ key: id, label: 'Ski pass', color: COST_COLORS.liftPass, parts: [<b>{p.name}</b>, p.basis, forWhom(d, p.riders, solo)], memo: p.notes });

  return (
    <div data-pdf-block className="overflow-hidden rounded-lg border border-slate-200">
      <Band icon={BedDouble} color={COST_COLORS.hotel} title="Travel & stay" note={solo ? 'your price' : 'per person'} />
      <table className="w-full table-fixed text-center">
        <thead>
          <tr className="bg-slate-50 text-[9px] font-bold uppercase tracking-[0.08em] text-slate-400">
            {cols.map(([label, color]) => <th key={label} className="px-2 py-1.5"><Dot color={color} />{label}</th>)}
            <th className="px-2 py-1.5">Total</th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-t border-slate-100">
            {cols.map(([label, , r]) => <td key={label} className="px-1 py-2.5 text-[13px] font-extrabold sm:px-2 sm:text-[15px]">{r ? moneyRange(r, d.currency) : <Dim>–</Dim>}</td>)}
            <td className="bg-slate-50 px-1 py-2.5 text-[13px] font-extrabold sm:px-2 sm:text-[15px]">{moneyRange(total, d.currency)}</td>
          </tr>
        </tbody>
      </table>
      <Notes notes={notes} />
    </div>
  );
}

/* ───────────────────────── everything else ───────────────────────── */

/** Each store with what's rented and booked there, then bags and expenses: one row per item, its unit price, then notes. */
function Extras({ d, costs, solo }: { d: ReportData; costs: FriendCost[]; solo: boolean }) {
  const m = (n: number) => money(n, d.currency);
  const mr = (r: Range) => moneyRange(r, d.currency);
  interface Item { key: string; color: string; item: ReactNode; price: ReactNode }
  const rows: Item[] = []; // bags and expenses, which belong to no store
  const stores = new Map<string, { name: string; total: number; riders: Set<string>; items: Item[] }>();
  const storeOf = (s: { id: string; name: string }) => {
    const g = stores.get(s.id) ?? { name: s.name, total: 0, riders: new Set<string>(), items: [] };
    stores.set(s.id, g);
    return g;
  };
  const notes: Note[] = [];
  const ids = costs.map((c) => c.friendId);

  // rental, by store and item
  const rental = new Map<string, { label: string; shopId: string; price: string; riders: string[] }>();
  const shops = new Map<string, { name: string; basis: string; link: string; map?: string; notes: string; riders: string[] }>();
  for (const c of costs) {
    if (!c.quote || !c.rental) continue;
    if (!d.friends.some((x) => x.id === c.friendId)) continue;
    for (const s of c.quote.shops) {
      const shop = shops.get(s.id) ?? { name: s.name, basis: s.basis === 'per-day' ? 'prices per day' : 'prices for the whole stay', link: s.link, map: s.map, notes: s.notes, riders: [] };
      shop.riders.push(c.friendId);
      shops.set(s.id, shop);
    }
    for (const { shop: s, key: k, price } of c.quote.items) {
      const group = storeOf(s);
      group.total += price;
      group.riders.add(c.friendId);
      const e = rental.get(`${s.id}|${k}`) ?? { label: gearLabel(k), shopId: s.id, price: itemPrice(s, k) ? `${m(itemPrice(s, k)!)} / ${s.basis === 'per-day' ? 'day' : 'stay'}` : 'included', riders: [] };
      e.riders.push(c.friendId);
      rental.set(`${s.id}|${k}`, e);
    }
  }
  for (const [key, r] of rental) {
    stores.get(r.shopId)!.items.push({
      key, color: COST_COLORS.extras, price: r.price,
      item: <>{r.label}{stores.get(r.shopId)!.riders.size > 1 && <Dim> · {r.riders.length === 1 ? nameOf(d, r.riders[0]) : `× ${r.riders.length}`}</Dim>}</>,
    });
  }
  for (const [id, s] of shops) notes.push({ key: id, label: 'Rental', color: COST_COLORS.extras, parts: [<b>{s.name}</b>, s.basis, forWhom(d, s.riders, solo), <LinkOut url={s.link} />, s.map?.trim() ? <a href={mapsUrl(s.map)} className="font-semibold text-sky-600">Map ↗</a> : null], memo: s.notes });

  // lessons: each rider's share, whose lesson it is, and what the whole lesson costs in small print
  const lessons = new Map<string, { title: string; shopId: string; price: ReactNode; days: string; riders: string[]; notes: string }>();
  for (const c of costs) for (const l of c.lessonLines) {
    // everyone in the lesson, also in a rider's own PDF, so they see who they share it with
    const all = l.lesson.friendIds.filter((id) => d.costs.some((x) => x.friendId === id));
    const price = l.lesson.priceType === 'request' ? 'Price on request' : (
      <>
        {l.lesson.priceType === 'from' && 'from '}{m(l.amount)}{all.length > 1 && <span className="font-semibold text-slate-500"> each</span>}
        <span className="block text-[9.5px] font-normal text-slate-400">{lessonTotalNote(l.lesson, all.length, m)}</span>
      </>
    );
    const e = lessons.get(l.lesson.id) ?? { title: lessonTitle(l.lesson), shopId: l.shop.id, price, days: [lessonDaysLabel(l.lesson), lessonFacts(l.lesson)].filter(Boolean).join(' · '), riders: all, notes: l.lesson.notes };
    lessons.set(l.lesson.id, e);
    const group = storeOf(l.shop);
    group.total += l.amount;
    group.riders.add(c.friendId);
  }
  for (const [id, l] of lessons) {
    stores.get(l.shopId)!.items.push({ key: id, color: '#f43f5e', item: <>{l.title}<Dim> · {l.riders.map((r) => nameOf(d, r)).join(', ')}</Dim></>, price: l.price });
    notes.push({ key: id, label: 'Lesson', color: '#f43f5e', parts: [<b>{l.title}</b>, l.days, <Dim>for {l.riders.map((r) => nameOf(d, r)).join(', ')}</Dim>], memo: l.notes });
  }

  // bags, priced from the plan's flights
  const bags = d.vacation.luggage.filter((b) => b.friendIds.some((id) => ids.includes(id)));
  for (const type of ['trolley', 'checked'] as const) {
    if (!bags.some((b) => b.type === type)) continue;
    const price = (f: FlightOption | null) => (f ? (type === 'trolley' ? f.trolleyPrice : f.checkedPrice) : 0);
    rows.push({ key: type, color: '#38bdf8', item: type === 'trolley' ? 'Trolley, both ways' : 'Checked bag, both ways', price: `${m(price(d.combo.outbound) + price(d.combo.ret))} / bag` });
  }

  // expenses
  const expenses = new Map<string, FriendCost['expenseLines'][number]['expense']>();
  for (const c of costs) for (const l of c.expenseLines) expenses.set(l.expense.id, l.expense);
  for (const e of expenses.values()) {
    rows.push({ key: e.id, color: '#fb923c', item: e.name, price: `${mr(e.amount)} / ${e.per === 'day' ? 'day' : 'trip'}${e.split === 'shared' ? ', shared' : ''}` });
    if (e.notes.trim()) notes.push({ key: e.id, label: 'Expense', color: '#fb923c', parts: [<b>{e.name}</b>], memo: e.notes });
  }

  if (!rows.length && !stores.size) return null;
  const line = (r: Item) => (
    <tr key={r.key} className="border-t border-slate-100">
      <td className={cx('py-1.5 pr-3', stores.size ? 'pl-6' : 'pl-3')}><Dot color={r.color} />{r.item}</td>
      <td className="whitespace-nowrap px-3 py-1.5 text-right font-extrabold">{r.price}</td>
    </tr>
  );
  const heading = (key: string, title: ReactNode, right: ReactNode) => (
    <tr key={key} className="border-t-2 border-slate-200 bg-slate-50">
      <td className="px-3 py-2 text-[12px] font-extrabold text-slate-800">{title}</td>
      <td className="whitespace-nowrap px-3 py-2 text-right text-[11px] text-slate-500">{right}</td>
    </tr>
  );
  return (
    <div data-pdf-block className="overflow-hidden rounded-lg border border-slate-200">
      <Band icon={ShoppingBag} color={COST_COLORS.extras} title="Rental, lessons & extras" note="unit prices" />
      <table className="w-full text-[11.5px]">
        <thead>
          <tr className="bg-slate-50 text-[9px] font-bold uppercase tracking-[0.08em] text-slate-400">
            <th className="px-3 py-1.5 text-left">Item</th>
            <th className="px-3 py-1.5 text-right">Price</th>
          </tr>
        </thead>
        <tbody>
          {[...stores].map(([id, g]) => [
            heading(id, <>{g.name} <span className="font-normal">{forWhom(d, [...g.riders], solo)}</span></>, g.total > 0 && <><b className="text-[12.5px] text-slate-800">{m(g.total)}</b> in total</>),
            ...g.items.map(line),
          ])}
          {stores.size > 0 && rows.length > 0 && heading('other', 'Bags & expenses', null)}
          {rows.map(line)}
        </tbody>
      </table>
      <Notes notes={notes} />
    </div>
  );
}

/* ───────────────────────── closing notes ───────────────────────── */

/** Bags and who shares them, riders making their own way, store gaps, and (rider's PDF only) their budget. */
function ClosingNotes({ d, costs, solo }: { d: ReportData; costs: FriendCost[]; solo: boolean }) {
  const m = (n: number) => money(n, d.currency);
  const ids = costs.map((c) => c.friendId);
  const lines: { key: string; text: ReactNode }[] = [];
  const bags = d.vacation.luggage.filter((b) => b.friendIds.some((id) => ids.includes(id)));
  const count = (list: typeof bags, type: 'trolley' | 'checked') => list.filter((b) => b.type === type).length;
  const bagText = (list: typeof bags) => [
    count(list, 'checked') && `${count(list, 'checked')} checked bag${count(list, 'checked') > 1 ? 's' : ''}`,
    count(list, 'trolley') && `${count(list, 'trolley')} troll${count(list, 'trolley') > 1 ? 'eys' : 'ey'}`,
  ].filter(Boolean).join(', ');

  for (const id of ids) {
    const own = bags.filter((b) => !b.shared && b.friendIds[0] === id);
    if (own.length) lines.push({ key: `bags-${id}`, text: <>🧳 {solo ? 'Your bags' : <b>{nameOf(d, id)}</b>}: {bagText(own)}</> });
  }
  for (const b of bags.filter((x) => x.shared && x.friendIds.length)) {
    lines.push({ key: b.id, text: <>🤝 Shared {b.type === 'trolley' ? 'trolley' : 'checked bag'}: <b>{b.friendIds.map((id) => nameOf(d, id)).join(', ')}</b>, split {b.friendIds.length} ways</> });
  }
  const backpack = ids.filter((id) => !bags.some((b) => b.friendIds.includes(id)));
  if (backpack.length) lines.push({ key: 'backpack', text: <>🎒 {solo ? 'Backpack only, no bags' : <>Backpack only: <b>{backpack.map((id) => nameOf(d, id)).join(', ')}</b></>}</> });

  for (const c of costs) {
    const who = solo ? 'You make' : `${nameOf(d, c.friendId)} makes`;
    const own = !c.outbound && !c.ret ? 'there and back' : !c.outbound ? 'there' : !c.ret ? 'back' : '';
    if (own) lines.push({ key: `own-${c.friendId}`, text: <>🚗 {who} {solo ? 'your' : 'their'} own way {own}</> });
    if (needsStore(c.quote)) lines.push({ key: `miss-${c.friendId}`, text: <>⚠️ No rental store picked{solo ? '' : ` for ${nameOf(d, c.friendId)}`} yet: no single store has everything, so the gear isn’t in the total</> });
    else if (c.quote?.missing.length) lines.push({ key: `miss-${c.friendId}`, text: <>⚠️ {missingFrom(c.quote)} {c.quote.missing.map((k) => gearLabel(k).toLowerCase()).join(', ')}{solo ? '' : ` for ${nameOf(d, c.friendId)}`}</> });
    for (const l of c.lessonLines) {
      if (l.lesson.priceType !== 'request' && l.lesson.priceType !== 'from') continue;
      const key = `lesson-${l.lesson.id}`;
      if (lines.some((x) => x.key === key)) continue;
      lines.push({ key, text: l.lesson.priceType === 'request'
        ? <>🎓 {l.shop.name} quotes its lesson on request: it isn’t in the total</>
        : <>🎓 {l.shop.name}’s lesson is a “from” price: it may cost more</> });
    }
    if (solo && c.budget && (c.overBy || c.mayExceed)) { // budgets are private: only in the rider's own PDF
      lines.push({ key: `budget-${c.friendId}`, text: <>💸 {solo ? 'You are' : `${nameOf(d, c.friendId)} is`} {c.overBy ? <b className="text-rose-600">{m(c.overBy)} over budget</b> : <b className="text-amber-600">close to the budget ({m(c.budget)})</b>}</> });
    }
  }
  if (!lines.length) return null;
  return (
    <div data-pdf-block className="overflow-hidden rounded-lg border border-slate-200">
      <Band icon={StickyNote} color="#64748b" title="Notes" />
      <div className="space-y-1 px-3 py-2 text-[11.5px] text-slate-700">
        {lines.map((l) => <div key={l.key} data-pdf-row>{l.text}</div>)}
      </div>
    </div>
  );
}

/* ───────────────────────── the document ───────────────────────── */

/** The resort's official website, as a clickable line. */
const OfficialSite = ({ url }: { url: string }) => (
  <span>Official website: <a href={url} className="font-semibold text-sky-600">{siteLabel(url)} ↗</a></span>
);

function TripMap({ d }: { d: ReportData }) {
  const url = trailMapUrl(d.resort?.indexSlug);
  const site = officialSiteOf(d.resort);
  if (!url && !site) return null;
  if (!url) {
    return (
      <div data-pdf-block className="rounded-lg border border-slate-200 px-3 py-2 text-[11px] text-slate-600">
        <OfficialSite url={site!} />
      </div>
    );
  }
  return (
    <div data-pdf-block className="overflow-hidden rounded-lg border border-slate-200">
      <Band icon={MapIcon} color="#10b981" title="Trail map" note={d.resort?.country} />
      <img src={url} alt="" className="block max-h-[360px] w-full object-contain" />
      <div className="flex justify-between gap-3 border-t border-slate-100 px-3 py-1 text-[8.5px] text-slate-400">
        <span className="text-[10px] text-slate-600">{site && <OfficialSite url={site} />}</span>
        <span>Map: skiresort.com</span>
      </div>
    </div>
  );
}

function PlannerSummary({ d }: { d: ReportData }) {
  const text = d.vacation.plannerNote?.trim();
  if (!text) return null;
  return (
    <div data-pdf-block className="overflow-hidden rounded-lg border border-slate-200">
      <Band icon={NotebookPen} color="#6366f1" title="Planner’s summary" />
      <p className="whitespace-pre-wrap px-3 py-2.5 text-[12px] leading-relaxed text-slate-700">{text}</p>
    </div>
  );
}

/** The document's title line and key facts, shared by the PDF and the summary page. */
export function reportHeader(d: ReportData, riderId?: string): { kicker: string; title: string; facts: [string, ReactNode][] } {
  const c = riderId ? d.costs.find((x) => x.friendId === riderId) : undefined;
  const m = (n: number) => money(n, d.currency);
  const mr = (r: Range) => moneyRange(r, d.currency);
  const groupTotal = d.costs.reduce((s, x) => addRange(s, x.total), range(0));
  const budget = c?.budget
    ? <>{m(c.budget)} · {c.overBy ? <span className="text-rose-600">{m(c.overBy)} over</span> : c.mayExceed ? <span className="text-amber-600">may go over</span> : <span className="text-emerald-600">{m(c.budget - c.total.max)} left</span>}</>
    : null;
  const facts: [string, ReactNode][] = c
    ? [['Dates', formatRange(d.dates)], ['Nights', String(nightsOf(d.dates))], ['Your total', <span className="font-extrabold">{mr(c.total)}</span>], ...(budget ? [['Budget', budget] as [string, ReactNode]] : [])]
    : [['Dates', formatRange(d.dates)], ['Nights', String(nightsOf(d.dates))], ['Riders', String(d.costs.length)], ['Per person', <span className="font-extrabold">{mr(d.combo.perPerson)}</span>], ['Group', <span className="font-extrabold">{mr(groupTotal)}</span>]];
  return {
    kicker: c ? `${nameOf(d, c.friendId)}’s plan · ${d.vacation.name}` : d.vacation.name,
    title: `Ski ${d.year} – ${resortName(d)}`,
    facts,
  };
}

/** The table of what everyone pays. `extraCol` adds a column after the rider (the summary page puts bag counters there). */
export function PerPersonBlock({ d, extraCol, onRider }: { d: ReportData; extraCol?: { label: string; cell: (friendId: string) => ReactNode }; onRider?: (id: string) => void }) {
  const m = (n: number) => money(n, d.currency);
  const mr = (r: Range) => moneyRange(r, d.currency);
  const groupTotal = d.costs.reduce((s, x) => addRange(s, x.total), range(0));
  const cols = [{ label: 'Rider' }, ...(extraCol ? [{ label: extraCol.label }] : []), { label: 'Flights', right: true }, { label: 'Bags', right: true }, { label: 'Transfer', right: true }, { label: 'Hotel', right: true }, { label: 'Pass', right: true }, { label: 'Rental', right: true }, { label: 'Lessons', right: true }, { label: 'Extras', right: true }, { label: 'Total', right: true }];
  return (
    <Block dense icon={Users} color="#6366f1" title="Per person" note={`${d.costs.length} riders`} cols={cols}
      rows={d.costs.map((x) => {
        const f = d.friends.find((y) => y.id === x.friendId);
        const cell = (v: number) => (v ? m(v) : <Dim>–</Dim>);
        const name = <><Dot color={f?.color ?? '#94a3b8'} />{f?.name}</>;
        return {
          key: x.friendId,
          cells: [
            onRider ? <button className="whitespace-nowrap font-semibold hover:text-sky-700 hover:underline" onClick={() => onRider(x.friendId)}>{name}</button> : <span className="whitespace-nowrap font-semibold">{name}</span>,
            ...(extraCol ? [extraCol.cell(x.friendId)] : []),
            cell(x.flights), cell(x.luggage), cell(x.transfer), cell(x.hotel), cell(x.skiPass), cell(x.rental), cell(x.lessons), x.expenses.max ? mr(x.expenses) : <Dim>–</Dim>, mr(x.total),
          ],
        };
      })}
      foot={['Group total', ...cols.slice(2).map(() => ''), mr(groupTotal)]} />
  );
}

/**
 * The document's sections, for the group or one rider. The summary page renders these too,
 * swapping in an editable planner's summary and a per-person table with bag counters.
 */
export function ReportSections({ d, riderId, summary, perPerson }: { d: ReportData; riderId?: string; summary?: ReactNode; perPerson?: ReactNode }) {
  const solo = !!riderId;
  const costs = solo ? d.costs.filter((c) => c.friendId === riderId) : d.costs;
  const c = costs[0];
  const mr = (r: Range) => moneyRange(r, d.currency);
  const yours: [string, Range, string][] = c ? [
    ['Flights', range(c.flights), COST_COLORS.flight], ['Bags', range(c.luggage), '#38bdf8'], ['Transfer', range(c.transfer), COST_COLORS.transfer],
    ['Hotel', range(c.hotel), COST_COLORS.hotel], ['Ski pass', range(c.skiPass), COST_COLORS.liftPass], ['Rental', range(c.rental), COST_COLORS.extras],
    ['Lessons', range(c.lessons), '#f43f5e'], ...c.expenseLines.map((l): [string, Range, string] => [l.expense.name, l.amount, '#fb923c']),
  ] : [];
  return (
    <div className="space-y-4">
      <TripMap d={d} />
      {d.dates && <Calendar dates={d.dates} />}
      {summary ?? <PlannerSummary d={d} />}
      <TravelAndStay d={d} costs={costs} solo={solo} />
      <PdfHotelPhotos hotels={[...new Map(costs.flatMap((x) => (x.stay ? [[x.stay.id, x.stay] as const] : []))).values()]} />
      <Extras d={d} costs={costs} solo={solo} />
      {solo && c ? (
        <Block icon={Wallet} color="#0ea5e9" title="Your costs"
          cols={[{ label: 'What' }, { label: 'Price', right: true }]}
          rows={yours.filter(([, v]) => v.max > 0).map(([label, v, color]) => ({ key: label, cells: [<span><Dot color={color} />{label}</span>, mr(v)] }))}
          foot={['Total', mr(c.total)]} />
      ) : (perPerson ?? <PerPersonBlock d={d} />)}
      <ClosingNotes d={d} costs={costs} solo={solo} />
    </div>
  );
}

function Report({ d, riderId }: { d: ReportData; riderId?: string }) {
  const h = reportHeader(d, riderId);
  return (
    <DocSheet legend="">
      <DocHeader kicker={h.kicker} title={h.title} facts={h.facts} />
      <ReportSections d={d} riderId={riderId} />
    </DocSheet>
  );
}

/** The vacation PDFs end with the resort's trail map on a page of its own, as sharp as the saved map allows. */
export function reportPdfOptions(d: ReportData): PdfOptions {
  const slug = d.resort?.indexSlug;
  const hd = hdTrailMap(slug);
  const pdf = hd?.pdf;
  const image = hd?.image ?? trailMapUrl(slug);
  if (!pdf && !image) return {};
  const site = officialSiteOf(d.resort);
  return {
    endMap: {
      title: `Trail map – ${resortName(d)}`,
      pdf,
      page: hd?.page,
      image,
      link: site ? { label: siteLabel(site), url: site } : undefined,
      credit: hd ? 'Map: the resort’s trail map, via skimap.org' : 'Map: skiresort.com',
    },
  };
}

export const GroupReport = ({ data }: { data: ReportData }) => <Report d={data} />;
export const FriendReport = ({ data, friendId }: { data: ReportData; friendId: string }) => <Report d={data} riderId={friendId} />;
