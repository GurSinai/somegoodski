import { AlertTriangle, Check, ChevronDown, ExternalLink, MapPin, PiggyBank, Plus, RotateCcw, Search, Table2, X } from 'lucide-react';
import { useState } from 'react';
import { cheaperLeftOut, comparedStores, gearKeys, isIncluded, itemOffers, needsStore, quoteFor, rentalPrice, rentsGear, shopQuote, slotOf, splitsRental, type RentalQuote, type RentedItem } from '../lib/combinations';
import { skiDaysOf } from '../lib/dates';
import { askLabels, comesWith, gearLabel } from '../lib/labels';
import { findStores, STORE_NEEDS, storeRents, type StoreNeed } from '../lib/stores';
import { homeTown, sameTown } from '../lib/towns';
import { cx, mapsUrl, money } from '../lib/util';
import { useStore } from '../store/useStore';
import type { GearPriceKey, PricedTrip, RentalShop, WinterFriend } from '../types';
import { blankShop } from './OptionForms';
import { Chip, LessonsSection, TownNote, type EditFn } from './TripTabs';
import { Avatar, Button, Segmented, ShowButton } from './ui';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const listOf = (keys: GearPriceKey[]) => keys.map((k) => gearLabel(k).toLowerCase()).join(', ');

/** Ski stores: the list of stores, who rents what where, and lessons. Long parts open when needed. */
export default function SkiStoresTab({ trip, friends, edit }: { trip: PricedTrip; friends: WinterFriend[]; edit: EditFn }) {
  const saveOption = useStore((s) => s.saveOption);
  // saved on the store as entered (the tab shows converted copies)
  const compare = (shopId: string, on: boolean) => {
    const shop = useStore.getState().trips.find((t) => t.id === trip.id)?.shops.find((s) => s.id === shopId);
    if (shop) saveOption(trip.id, 'shops', { ...shop, notCompared: on ? undefined : true });
  };
  const unsure = friends.filter((f) => f.ask?.some((t) => t === 'equipment' || t === 'pieces' || t === 'lessons'));

  return (
    <div className="space-y-6">
      {unsure.length > 0 && (
        <p className="rounded-2xl bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
          <b>Still to ask:</b> {unsure.map((f) => `${f.name} (${askLabels(f).filter((l) => /rental|lessons/.test(l)).join(', ')})`).join(' · ')}. Prices below use the current guess.
        </p>
      )}
      <StoreList trip={trip} edit={edit} compare={compare} />
      <GearRental trip={trip} friends={friends} compare={compare} />
      {trip.shops.some((s) => s.lessons.length) && <LessonsSection trip={trip} friends={friends} />}
    </div>
  );
}

/* ───────────────────────── The stores ───────────────────────── */

function StoreList({ trip, edit, compare }: { trip: PricedTrip; edit: EditFn; compare: (shopId: string, on: boolean) => void }) {
  const currency = useStore((s) => s.settings.currency);
  const ec = useStore((s) => s.settings.entryCurrency);
  const m = (n: number) => money(n, currency);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [needs, setNeeds] = useState<StoreNeed[]>([]);
  const days = skiDaysOf(trip.dates);
  const { shops } = trip;
  const renting = shops.filter(rentsGear);
  const compared = comparedStores(shops);
  const teaching = shops.filter((s) => s.lessons.length).length;
  const found = findStores(shops, search, needs, days);
  const filtering = needs.length > 0 || search.trim() !== '';
  const label = (need: StoreNeed) => STORE_NEEDS.find((n) => n.value === need)!.label;
  const home = homeTown(trip);

  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 p-6">
        <div>
          <h3 className="text-lg font-bold">Stores</h3>
          <p className="text-sm text-slate-500">
            {shops.length
              ? [plural(shops.length, 'store'), renting.length && `${renting.length} with rental prices`, teaching && `${teaching} with lessons`].filter(Boolean).join(' · ')
              : 'Add the ski stores near this resort to compare rental prices and set up lessons.'}
          </p>
        </div>
        <div className="flex gap-2">
          {shops.length > 0 && <ShowButton open={open} onClick={() => setOpen(!open)}>{open ? 'Hide stores' : 'Show stores'}</ShowButton>}
          <Button size="sm" variant={shops.length ? 'ghost' : 'primary'} onClick={() => edit('shops', blankShop(ec), true)}><Plus size={14} /> Add store</Button>
        </div>
      </div>

      {open && shops.length > 0 && (
        <div className="border-t border-slate-100">
          <div className="space-y-3 px-6 py-4">
            <TownNote trip={trip} what="stores" />
            <label className="relative block max-w-md">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input className="input pl-10" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name or notes" aria-label="Search stores" />
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              {STORE_NEEDS.map((n) => (
                <Chip key={n.value} active={needs.includes(n.value)} onClick={() => setNeeds((x) => (x.includes(n.value) ? x.filter((y) => y !== n.value) : [...x, n.value]))}>
                  {n.icon} {n.label}
                </Chip>
              ))}
            </div>
            {filtering && (
              <p className="text-xs text-slate-500">
                {found.length} of {shops.length} stores
                {needs.some((n) => n !== 'lessons') && found.length > 0 && `, cheapest first, for ${plural(days, 'ski day')}`}
                <button type="button" className="ml-3 font-semibold text-sky-600" onClick={() => { setSearch(''); setNeeds([]); }}>Clear</button>
              </p>
            )}
          </div>
          {found.length === 0 && (
            <p className="px-6 pb-6 text-sm text-slate-500">{needs.length > 1 ? 'No store has all of that. Pick fewer, and split the rental between stores.' : 'No store matches.'}</p>
          )}
          <ul className="divide-y divide-slate-100 border-t border-slate-100">
            {found.map(({ shop: s, prices, total }) => {
              const rents = storeRents(s);
              const on = compared.includes(s);
              const near = home ? sameTown(s.town, home.town) : null; // null: nothing to compare with
              return (
                <li key={s.id} className={cx('flex items-center gap-2 pr-4 transition hover:bg-slate-50/70', near && 'bg-emerald-50/60 shadow-[inset_3px_0_0_#10b981]', near === false && 'opacity-50 grayscale hover:opacity-90')}>
                  <button type="button" onClick={() => edit('shops', s, false)} title={`Open ${s.name}`} className="min-w-0 flex-1 py-3 pl-6 text-left">
                    <span className="flex flex-wrap items-center gap-x-2 font-semibold">
                      {s.name}
                      {s.town?.trim()
                        ? <span className={cx('inline-flex items-center gap-0.5 text-xs font-semibold', near ? 'text-emerald-700' : 'text-slate-400')}><MapPin size={11} /> {s.town.trim()}</span>
                        : home && <span className="text-xs font-normal text-slate-400">town not set</span>}
                    </span>
                    <span className="block text-xs text-slate-500">
                      {prices.length
                        ? prices.map((p) => (p.price ? `${label(p.need)} ${p.from ? 'from ' : ''}${m(p.price)}` : `${label(p.need)} included with other gear`)).join(' · ')
                        : [rents.map((r) => r.label).join(', '), s.lessons.length && plural(s.lessons.length, 'lesson')].filter(Boolean).join(' · ') || 'No prices yet'}
                    </span>
                  </button>
                  {prices.length > 1 && <span className="shrink-0 font-bold">{m(total)}</span>}
                  {rents.length > 0 && renting.length > 1 && (
                    <button type="button" aria-pressed={on} disabled={on && compared.length === 1} onClick={() => compare(s.id, !on)}
                      title={on ? 'Used for the gear rental prices. Click to leave it out.' : 'Left out of the gear rental prices. Click to use it.'}
                      className={cx('inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition disabled:cursor-default', on ? 'border-sky-200 bg-sky-50 text-sky-700' : 'border-slate-200 text-slate-500 hover:border-slate-300')}>
                      {on ? <Check size={12} /> : <Plus size={12} />} Compare
                    </button>
                  )}
                  <span className="flex min-w-[27px] shrink-0 flex-col sm:flex-row sm:gap-1">
                    {s.map?.trim()
                      ? <a href={mapsUrl(s.map)} target="_blank" rel="noreferrer" title="Open in Google Maps" aria-label={`${s.name} on Google Maps`} className="shrink-0 rounded-full p-1.5 text-slate-400 hover:bg-white hover:text-sky-600"><MapPin size={15} /></a>
                      : <span className="hidden w-[27px] shrink-0 sm:block" />}
                    {s.link
                      ? <a href={s.link} target="_blank" rel="noreferrer" title="Open the website" aria-label={`${s.name} website`} className="shrink-0 rounded-full p-1.5 text-slate-400 hover:bg-white hover:text-sky-600"><ExternalLink size={15} /></a>
                      : <span className="hidden w-[27px] shrink-0 sm:block" />}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

/* ───────────────────────── Gear rental ───────────────────────── */

/** Why nobody picked a store for this rider: what no store prices at all, or else the store that comes closest. */
function whyNoStore(f: WinterFriend, stores: RentalShop[], leftOut: RentalShop[], days: number): string {
  const unpriced = gearKeys(f).filter((k) => !itemOffers([...stores, ...leftOut], k, days).length);
  if (unpriced.length) return `No store has a price for ${listOf(unpriced)}.`;
  const closest = stores.map((s) => shopQuote(s, f, days)).sort((a, b) => a.missing.length - b.missing.length || a.rental - b.rental)[0];
  return `Closest is ${closest.shop.name}, without ${listOf(closest.missing)}.`;
}

function GearRental({ trip, friends, compare }: { trip: PricedTrip; friends: WinterFriend[]; compare: (shopId: string, on: boolean) => void }) {
  const currency = useStore((s) => s.settings.currency);
  const setShopChoice = useStore((s) => s.setShopChoice);
  const m = (n: number) => money(n, currency);
  const [openId, setOpenId] = useState('');
  const [table, setTable] = useState(false);
  const days = skiDaysOf(trip.dates);
  const renters = friends.filter((f) => gearKeys(f).length > 0);
  const stores = comparedStores(trip.shops); // ski schools without rental prices stay out
  if (!stores.length || !renters.length) return null;

  const leftOut = trip.shops.filter((s) => rentsGear(s) && !stores.includes(s));
  const rows = renters.map((f) => ({ f, quote: quoteFor(trip, f)! }));
  const unplaced = rows.filter((r) => needsStore(r.quote)).map((r) => r.f);
  const counted = rows.filter((r) => r.quote.items.length).length;
  // not for riders who split (their list shows those stores), nor where no store has everything:
  // choosing how someone rents must never bring up a new notice
  const cheaper = cheaperLeftOut(trip.shops, renters.filter((f) => !splitsRental(trip, f.id) && stores.some((s) => !shopQuote(s, f, days).missing.length)), days);
  // a store taken out of the comparison that has everything for someone without a store
  const complete = leftOut.map((shop) => ({ shop, riders: unplaced.filter((f) => !shopQuote(shop, f, days).missing.length) })).filter((x) => x.riders.length);
  const total = rows.reduce((s, r) => s + r.quote.rental, 0);
  const names = (ids: string[]) => {
    const all = ids.map((id) => renters.find((f) => f.id === id)?.name ?? '?');
    return all.length === renters.length && all.length > 1 ? 'everyone' : all.length > 3 ? `${all.slice(0, 2).join(', ')} and ${all.length - 2} others` : all.join(', ').replace(/, ([^,]*)$/, ' and $1');
  };
  const setAll = (choice: string | null) => renters.forEach((f) => setShopChoice(trip.id, f.id, choice));

  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 p-6 pb-4">
        <div>
          <h3 className="text-lg font-bold">Gear rental</h3>
          <p className="text-sm text-slate-500"><b className="text-slate-900">{m(total)}</b> for {counted < renters.length ? `${counted} of ` : ''}{plural(renters.length, 'rider')}, {plural(days, 'ski day')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {renters.some((f) => trip.shopChoice[f.id]) && (
            <Button size="sm" variant="ghost" title="Everyone back to the cheapest single store that has everything they need" onClick={() => setAll(null)}><RotateCcw size={12} /> Reset</Button>
          )}
        </div>
      </div>

      {unplaced.length > 0 && (
        <div role="status" className="mx-6 mb-4 flex gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600" />
          <div className="min-w-0 flex-1 space-y-2">
            <p>No single store has everything <b>{names(unplaced.map((f) => f.id))}</b> {unplaced.length > 1 ? 'need' : 'needs'}, so {unplaced.length > 1 ? 'their gear isn’t' : 'this gear isn’t'} in the total. Pick a store below, or split between stores.</p>
            {complete.map(({ shop, riders }) => (
              <div key={shop.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="min-w-0 flex-1"><b>{shop.name}</b> has everything for {names(riders.map((f) => f.id))}, but it isn’t in the comparison.</span>
                <button type="button" onClick={() => compare(shop.id, true)} className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-amber-900 shadow-sm hover:bg-amber-100">Put it back</button>
              </div>
            ))}
          </div>
        </div>
      )}

      {cheaper.length > 0 && (
        <div role="status" className="mx-6 mb-4 space-y-2 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {cheaper.map(({ shop, riderIds, saving: less }) => (
            <div key={shop.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <PiggyBank size={16} className="shrink-0 text-emerald-600" />
              <span className="min-w-0 flex-1"><b>{shop.name}</b> isn’t in the comparison, but it’s cheaper for {names(riderIds)}: <b>{m(less)} less</b>{riderIds.length > 1 ? ' in total' : ''}.</span>
              <button type="button" onClick={() => compare(shop.id, true)} className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-emerald-800 shadow-sm hover:bg-emerald-100">Put it back</button>
            </div>
          ))}
        </div>
      )}

      <ul className="divide-y divide-slate-100 border-t border-slate-100">
        {rows.map(({ f, quote }) => {
          const open = openId === f.id;
          const noStore = needsStore(quote);
          const nothing = noStore || (!!quote.split && !quote.items.length); // no store at all yet
          return (
            <li key={f.id}>
              <button type="button" aria-expanded={open} onClick={() => setOpenId(open ? '' : f.id)} className="flex w-full items-center gap-3 px-6 py-3 text-left transition hover:bg-slate-50/70">
                <Avatar name={f.name} color={f.color} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{f.name}</span>
                  {quote.shops.map((s) => (
                    <span key={s.id} className="block text-xs text-slate-500">
                      {s.name}{quote.shops.length > 1 && `: ${listOf(quote.items.filter((i) => i.shop === s).map((i) => i.key))}`}
                    </span>
                  ))}
                  {noStore
                    ? <span className="block text-xs text-amber-700">{whyNoStore(f, stores, leftOut, days)}</span>
                    : quote.missing.length > 0 && <span className="block text-xs text-amber-600">{quote.split ? 'Still to pick:' : 'Still missing'} {listOf(quote.missing)}</span>}
                </span>
                {nothing
                  ? <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800"><AlertTriangle size={12} /> {noStore ? 'Pick a store' : 'Pick stores'}</span>
                  : <span className="font-extrabold">{m(quote.rental)}</span>}
                <ChevronDown size={16} className={cx('shrink-0 text-slate-300 transition-transform', open && 'rotate-180')} />
              </button>
              {open && <RiderRental trip={trip} f={f} quote={quote} stores={stores} leftOut={leftOut} days={days} m={m} />}
            </li>
          );
        })}
      </ul>

      {stores.length + leftOut.length > 1 && (
        <div className="border-t border-slate-100 px-6 py-3">
          <ShowButton open={table} onClick={() => setTable(!table)}><Table2 size={13} /> {table ? 'Hide the comparison' : 'Compare stores side by side'}</ShowButton>
        </div>
      )}
      {table && <CompareTable trip={trip} renters={renters} stores={stores} leftOut={leftOut} days={days} m={m} compare={compare} setAll={setAll} />}
    </section>
  );
}

interface PickProps {
  trip: PricedTrip;
  stores: RentalShop[]; // in the comparison
  leftOut: RentalShop[];
  days: number;
  m: (n: number) => string;
  compare: (shopId: string, on: boolean) => void;
}

/** One rider's choice: everything at one store, or a store per item. */
function RiderRental({ trip, f, quote, stores, leftOut, days, m }: Omit<PickProps, 'compare'> & { f: WinterFriend; quote: RentalQuote }) {
  const setShopChoice = useStore((s) => s.setShopChoice);
  const setItemShop = useStore((s) => s.setItemShop);
  const updateVacationPerson = useStore((s) => s.updateVacationPerson);
  const split = splitsRental(trip, f.id);
  // a store with none of their gear isn't an option
  const quotes = stores.map((s) => shopQuote(s, f, days)).filter((q) => q.missing.length < gearKeys(f).length || quote.shops.includes(q.shop)).sort((a, b) => a.missing.length - b.missing.length || a.rental - b.rental);

  return (
    <div className="space-y-3 bg-slate-50/60 px-6 py-4 sm:pl-[4.25rem]">
      <Segmented size="sm" value={split ? 'split' : 'one'} onChange={(v) => (v === 'split') !== split && setShopChoice(trip.id, f.id, v === 'split' ? 'split' : null)}
        options={[{ value: 'one', label: 'One store' }, { value: 'split', label: 'Split between stores' }]} />
      {f.gear.pieces.includes('goggles') && (
        <label className="flex w-fit cursor-pointer items-center gap-2 text-xs font-semibold text-slate-600">
          <input type="checkbox" className="h-4 w-4 accent-sky-600" checked={Boolean(f.gear.glasses)}
            onChange={(e) => updateVacationPerson(trip.vacationId, f.id, { gear: { ...f.gear, glasses: e.target.checked || undefined } })} />
          👓 Wears glasses: goggles that fit over them
        </label>
      )}
      {split ? (
        <div className="space-y-3 sm:space-y-2">
          {gearKeys(f).map((key) => {
            const slot = slotOf(key);
            const offers = itemOffers(stores, key, days);
            const others = itemOffers(leftOut, key, days);
            const now = quote.items.find((i) => i.key === key);
            // something a store only includes with another item can be picked once that item comes from there
            const option = (o: RentedItem) => {
              const free = isIncluded(o.shop, key);
              const ready = rentalPrice(o.shop, key, quote.items.filter((i) => i.shop === o.shop).map((i) => i.key)) !== undefined;
              return <option key={o.shop.id} value={o.shop.id} disabled={!ready}>{o.shop.name} · {!free ? m(o.price) : ready ? `included with ${comesWith(key)}` : `only with ${comesWith(key)}`}</option>;
            };
            return (
              <label key={key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-sm sm:grid-cols-[10rem_minmax(0,22rem)_5rem]">
                <span className="text-slate-600">{gearLabel(key)}</span>
                {offers.length + others.length > 0 ? (
                  <select className="input order-last col-span-2 py-2 sm:order-none sm:col-span-1" value={now?.shop.id ?? ''} onChange={(e) => setItemShop(trip.id, f.id, slot, e.target.value || null)}>
                    <option value="">Pick a store</option>
                    {offers.map(option)}
                    {others.length > 0 && <optgroup label="Not compared">{others.map(option)}</optgroup>}
                  </select>
                ) : <span className="order-last col-span-2 text-xs text-amber-600 sm:order-none sm:col-span-1">No store has a price for this yet</span>}
                <span className="text-right font-semibold">{!now ? '–' : now.price ? m(now.price) : 'included'}</span>
              </label>
            );
          })}
        </div>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {quotes.map((q, i) => {
            const on = quote.shops.includes(q.shop);
            return (
              <button key={q.shop.id} type="button" aria-pressed={on} onClick={() => setShopChoice(trip.id, f.id, q.shop.id)}
                className={cx('flex items-start justify-between gap-2 rounded-xl border bg-white px-3 py-2 text-left text-sm transition', on ? 'border-sky-400 ring-2 ring-sky-100' : 'border-slate-200 hover:border-slate-300')}>
                <span className="min-w-0">
                  <span className="block font-semibold">{q.shop.name}</span>
                  {q.missing.length > 0 && <span className="block text-[11px] text-amber-600">no {listOf(q.missing)}</span>}
                </span>
                <span className={cx('shrink-0 font-bold', i === 0 && !q.missing.length && 'text-emerald-600')}>{m(q.rental)}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Every rider against every store. */
function CompareTable({ trip, renters, stores, leftOut, days, m, compare, setAll }: PickProps & { renters: WinterFriend[]; setAll: (shopId: string) => void }) {
  const setShopChoice = useStore((s) => s.setShopChoice);
  return (
    <div className="border-t border-slate-100">
      {leftOut.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 px-6 py-3 text-xs text-slate-500">
          Not compared:
          {leftOut.map((s) => (
            <button key={s.id} type="button" onClick={() => compare(s.id, true)} title={`Put ${s.name} back in the comparison`}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-2.5 py-1 font-semibold text-slate-600 hover:border-sky-300 hover:text-sky-700">
              <Plus size={12} /> {s.name}
            </button>
          ))}
          {leftOut.length > 1 && <button type="button" onClick={() => leftOut.forEach((s) => compare(s.id, true))} className="px-1 font-semibold text-sky-600">Put all back</button>}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="bg-slate-50/80 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            <tr>
              <th className="px-6 py-2.5">Rider needs</th>
              {stores.map((s) => (
                <th key={s.id} className="px-3 py-2.5 text-right align-top">
                  <div className="flex items-start justify-end gap-1">
                    <span>{s.name}</span>
                    {stores.length > 1 && (
                      <button type="button" onClick={() => compare(s.id, false)} title="Remove from the comparison" aria-label={`Remove ${s.name} from the comparison`}
                        className="-mr-1 -mt-1 shrink-0 rounded-full p-1.5 text-slate-300 hover:bg-white hover:text-rose-500"><X size={13} /></button>
                    )}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {renters.map((f) => {
              const quotes = stores.map((s) => shopQuote(s, f, days));
              const best = Math.min(...quotes.filter((q) => !q.missing.length).map((q) => q.rental));
              const mine = quoteFor(trip, f);
              const split = splitsRental(trip, f.id);
              return (
                <tr key={f.id}>
                  <td className="px-6 py-3">
                    <div className="flex items-center gap-2 font-semibold"><Avatar name={f.name} color={f.color} size={24} /> {f.name}</div>
                    <div className="mt-0.5 text-xs text-slate-400">{gearKeys(f).map(gearLabel).join(' · ')}</div>
                    {split && mine && <div className="mt-0.5 text-xs font-semibold text-sky-700">Split between stores: {m(mine.rental)}</div>}
                    {needsStore(mine) && <div className="mt-0.5 text-xs font-semibold text-amber-700">No store picked yet</div>}
                  </td>
                  {quotes.map((q) => {
                    const isChosen = !split && Boolean(mine?.shops.includes(q.shop));
                    if (q.missing.length === gearKeys(f).length && !isChosen) return <td key={q.shop.id} className="px-5 py-2 text-right text-slate-300" title={`${q.shop.name} has nothing ${f.name} needs`}>–</td>;
                    return (
                      <td key={q.shop.id} className="px-2 py-2 text-right">
                        <button
                          onClick={() => setShopChoice(trip.id, f.id, q.shop.id)}
                          className={cx('w-full rounded-xl px-3 py-2 text-right transition', isChosen ? 'bg-sky-50 ring-2 ring-sky-300' : 'hover:bg-slate-50')}
                        >
                          <div className={cx('font-bold', q.rental === best && !q.missing.length && 'text-emerald-600')}>
                            {isChosen && <Check size={13} className="mr-1 inline text-sky-600" />}{m(q.rental)}
                          </div>
                          {q.missing.length > 0 && <div className="text-[10px] text-amber-600">no {q.missing.map(gearLabel).join(', ')}</div>}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
          <tfoot className="border-t border-slate-200 bg-slate-50/50">
            <tr>
              <td className="px-6 py-3 text-xs font-semibold text-slate-500">Everyone at one store</td>
              {stores.map((s) => (
                <td key={s.id} className="px-3 py-3 text-right">
                  <button onClick={() => setAll(s.id)} className="rounded-full px-2 py-1 text-xs font-bold text-slate-700 hover:bg-white hover:shadow-sm" title="Send everyone to this store">
                    {m(renters.reduce((sum, f) => sum + shopQuote(s, f, days).rental, 0))} →
                  </button>
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
