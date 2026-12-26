import { format } from 'date-fns';
import { ArrowDownNarrowWide, ArrowDownWideNarrow, CalendarDays, Check, Copy, ExternalLink, GraduationCap, MapPin, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useCollab } from '../collab/useCollab';
import { syncHotelPhotos } from '../lib/hotelPhotos';
import { HotelCardPhotos } from './HotelPhotos';
import { expenseShare, gasPerVehicle, lessonMax, lessonRiders, hotelPerPerson, passFor, passPrice, transferCost, vacationDaysOf, vehiclesNeeded } from '../lib/combinations';
import { daysBetween, flightWhen, fromISO, nightsOf, skiDaysOf } from '../lib/dates';
import { liftLabel, stayLabel, transferLabel, transferRoute } from '../lib/labels';
import { homeTown, lessonTown, sameTown } from '../lib/towns';
import { copyLesson, filterLessons, LENGTHS, NO_FILTER, shownPrice, sortLessons, type LessonFilter, type LessonSort } from '../lib/lessons';
import { cx, money, moneyRange } from '../lib/util';
import { useResort, useStore } from '../store/useStore';
import { symbolOf } from '../lib/fx';
import type { Currency, Expense, Leg, LessonOffer, PricedTrip, WinterFriend } from '../types';
import { blankExpense, blankFlight, blankHotel, blankPass, blankTransfer, type AnyOption, type OptionKind } from './OptionForms';
import { lessonDaysLabel, lessonFacts, lessonTiersLabel, lessonTitle } from './LessonEditor';
import { Avatar, Badge, Button, NumberInput, ShowButton } from './ui';

export type EditFn = (kind: OptionKind, option: AnyOption, isNew: boolean) => void;
interface TabProps {
  trip: PricedTrip;
  friends: WinterFriend[]; // everyone going
  edit: EditFn;
}

const driveTime = (min: number) => (min >= 60 ? `${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, '0') : ''}` : `${min}m`);

/* ───────────────────────── Flights ───────────────────────── */

export function FlightsTab({ trip, friends, edit }: TabProps) {
  const resort = useResort(trip.resortId);
  const currency = useStore((s) => s.settings.currency);
  const ec = useStore((s) => s.settings.entryCurrency);
  const airports = useStore((s) => s.airports);
  const setFlightChoice = useStore((s) => s.setFlightChoice);
  const m = (n: number) => money(n, currency);
  const resortAirports = resort?.airports ?? [];

  // new flights start from the home airport used last
  const home = [...trip.flights].reverse().find((f) => f.homeCity)?.homeCity ?? '';
  const addFlight = () => edit('flights', blankFlight('', 'outbound', ec, home, trip.dates?.start), true);

  const legName = (leg: Leg) => (leg === 'outbound' ? '🛫 Departure' : '🛬 Return');
  const count = (leg: Leg) => trip.flights.filter((f) => f.direction === leg).length;
  // one row per airport, departures and returns side by side, so each airport starts at the same height
  const used = resortAirports.filter((ra) => trip.flights.some((f) => f.airport === ra.iata));
  const legList = (leg: Leg, iata: string) => {
    const list = trip.flights.filter((f) => f.direction === leg && f.airport === iata);
    return (
      <div>
        <div className="mb-1.5 text-xs font-semibold text-slate-400 lg:hidden">{legName(leg)}</div>
        <div className="space-y-2">
          {!list.length && <p className="rounded-2xl border border-dashed border-slate-200 px-4 py-3 text-sm text-slate-400">No {leg === 'outbound' ? `departures to ${iata}` : `returns from ${iata}`} yet.</p>}
          {list.map((f) => (
            <OptionCard key={f.id} origin={f.currency} onClick={() => edit('flights', f, false)} link={f.link} notes={f.notes}
              title={`${f.airline || 'Flight'} · ${leg === 'outbound' ? `${f.homeCity || '?'} → ${f.airport}` : `${f.airport} → ${f.homeCity || '?'}`}`}
              detail={flightWhen(f)}
              price={m(f.pricePerPerson)}
              priceSub={`🎒 one way${f.trolleyPrice ? ` · 🧳 +${m(f.trolleyPrice)}` : ''}${f.checkedPrice ? ` · 🛄 +${m(f.checkedPrice)}` : ''}`}
            />
          ))}
        </div>
      </div>
    );
  };

  const choiceSelect = (f: WinterFriend, leg: Leg) => {
    const value = trip.flightChoice[f.id]?.[leg] ?? '';
    return (
      <select
        className={cx('input py-1.5 text-xs', value && 'border-sky-300 bg-sky-50/60 font-semibold text-sky-800')}
        value={value}
        onChange={(e) => setFlightChoice(trip.id, f.id, leg, e.target.value || null)}
      >
        <option value="">Group’s flight</option>
        {trip.flights.filter((x) => x.direction === leg).map((x) => (
          <option key={x.id} value={x.id}>{x.airline || 'Flight'} · {x.airport} · {m(x.pricePerPerson)}</option>
        ))}
        <option value="none">Not flying with us</option>
      </select>
    );
  };

  return (
    <div className="space-y-8">
      {resortAirports.length === 0 && <div className="card p-6 text-center text-sm text-slate-500">This resort has no airports yet. Add them on the resort page.</div>}
      {resortAirports.length > 0 && <AddTile compact onClick={addFlight} label="Add flight" />}
      {used.length === 0 ? (
        resortAirports.length > 0 && <p className="rounded-2xl border border-dashed border-slate-200 px-4 py-3 text-sm text-slate-400">No flights yet.</p>
      ) : (
        <div className="space-y-7">
          <div className="hidden gap-8 lg:grid lg:grid-cols-2">
            {(['outbound', 'return'] as Leg[]).map((leg) => (
              <h3 key={leg} className="flex items-center gap-2 text-lg font-bold">{legName(leg)} <span className="text-sm font-medium text-slate-400">{count(leg)}</span></h3>
            ))}
          </div>
          {used.map((ra) => (
            <div key={ra.iata}>
              <div className="mb-2 flex flex-wrap items-center gap-2 border-b border-slate-100 pb-2 text-sm">
                <span className="rounded-lg bg-slate-900 px-2 py-0.5 text-xs font-bold text-white">{ra.iata}</span>
                <span className="font-semibold text-slate-600">{airports.find((a) => a.iata === ra.iata)?.city}</span>
                <span className="text-xs text-slate-400">{driveTime(ra.driveTimeMin)} to resort</span>
              </div>
              <div className="grid gap-4 lg:grid-cols-2 lg:gap-8">
                {legList('outbound', ra.iata)}
                {legList('return', ra.iata)}
              </div>
            </div>
          ))}
        </div>
      )}

      <section className="card p-6">
        <h3 className="text-lg font-bold">Who flies what</h3>
        <p className="mb-4 text-sm text-slate-500">
          By default everyone takes the group’s flights, which the Trip comparison varies. Pick a specific flight for someone, or mark them as not flying with the group (driving, already there, one-way).
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead className="text-left text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <tr><th className="pb-2">Rider</th><th className="pb-2 pl-3">🛫 Departure</th><th className="pb-2 pl-3">🛬 Return</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {friends.map((f) => (
                <tr key={f.id}>
                  <td className="py-2"><span className="flex items-center gap-2 font-semibold"><Avatar name={f.name} color={f.color} size={26} /> {f.name}</span></td>
                  <td className="py-2 pl-3">{choiceSelect(f, 'outbound')}</td>
                  <td className="py-2 pl-3">{choiceSelect(f, 'return')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

/* ───────────────────────── Transfers & hotels ───────────────────────── */

export function TransfersTab({ trip, edit }: TabProps) {
  const resort = useResort(trip.resortId);
  const airports = useStore((s) => s.airports);
  const currency = useStore((s) => s.settings.currency);
  const ec = useStore((s) => s.settings.entryCurrency);
  const m = (n: number) => money(n, currency);
  const people = Math.max(1, trip.attendeeIds.length);
  const resortAirports = resort?.airports ?? [];
  // landing at one airport and flying home from another: a transfer that returns elsewhere, or one each way
  const landAt = [...new Set(trip.flights.filter((f) => f.direction === 'outbound').map((f) => f.airport))];
  const leaveFrom = [...new Set(trip.flights.filter((f) => f.direction === 'return').map((f) => f.airport))];
  const openJaw = landAt.length > 0 && leaveFrom.length > 0 && (landAt.length > 1 || leaveFrom.length > 1 || landAt[0] !== leaveFrom[0]);
  const used = resortAirports.filter((ra) => trip.transfers.some((t) => t.airport === ra.iata));
  const add = () => edit('transfers', blankTransfer(landAt[0] ?? resortAirports[0]?.iata ?? '', ec), true);
  const oneWay = (t: PricedTrip['transfers'][number]) => t.route === 'arrive' || t.route === 'depart' || (!t.route && t.oneWay);
  return (
    <div className="space-y-7">
      {resortAirports.length === 0
        ? <div className="card p-6 text-center text-sm text-slate-500">This resort has no airports yet. Add them on the resort page.</div>
        : <AddTile compact onClick={add} label="Add transfer" />}
      {openJaw && (
        <p className="rounded-2xl bg-sky-50 px-4 py-2.5 text-xs text-sky-800">
          Your flights land at <b>{landAt.join(', ')}</b> and leave from <b>{leaveFrom.join(', ')}</b>. Add a transfer that <b>returns to a different airport</b>, or one <b>to the resort</b> and one <b>from the resort</b>.
        </p>
      )}
      {used.length === 0 && resortAirports.length > 0 && <p className="rounded-2xl border border-dashed border-slate-200 px-4 py-3 text-sm text-slate-400">No transfers yet.</p>}
      {used.map((ra) => (
        <div key={ra.iata}>
          <div className="mb-3 flex flex-wrap items-center gap-2 border-b border-slate-100 pb-2">
            <span className="rounded-lg bg-slate-900 px-2 py-0.5 text-xs font-bold text-white">{ra.iata}</span>
            <span className="text-sm font-semibold text-slate-600">{airports.find((a) => a.iata === ra.iata)?.city}</span>
            <span className="text-xs text-slate-400">{ra.distanceKm} km · {driveTime(ra.driveTimeMin)} to resort</span>
          </div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {trip.transfers.filter((t) => t.airport === ra.iata).map((t) => (
              <OptionCard key={t.id} origin={t.currency} onClick={() => edit('transfers', t, false)} link={t.link} notes={t.notes}
                title={transferLabel(t.type)}
                tags={<>
                  <Badge color="sky">{transferRoute(t)}</Badge>
                  {t.provider && <Badge>{t.provider}</Badge>}
                  {gasPerVehicle(t) > 0 && <Badge color="amber">⛽ {m(gasPerVehicle(t))} gas / car</Badge>}
                </>}
                price={m(transferCost(t, people, 2))}
                unit={gasPerVehicle(t) > 0 ? 'per person incl. gas' : 'per person'}
                priceSub={`${t.pricing === 'per-vehicle' ? `${m(t.price)} per vehicle` : `${m(t.price)} per person`}${oneWay(t) ? ' one way' : ' round trip'}${t.pricing === 'per-vehicle' || gasPerVehicle(t) > 0 ? ` · ${vehiclesNeeded(t, people)} × ${t.vehicleCapacity}-seat for ${people}` : ''}${!t.route && t.oneWay ? ' · ×2 when used both ways' : ''}`}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function HotelsTab({ trip, friends, edit }: TabProps) {
  const currency = useStore((s) => s.settings.currency);
  const ec = useStore((s) => s.settings.entryCurrency);
  const setHotelChoice = useStore((s) => s.setHotelChoice);
  const selectHotel = useStore((s) => s.selectHotel);
  const user = useCollab((s) => s.user?.uid);
  const m = (n: number) => money(n, currency);
  const people = Math.max(1, trip.attendeeIds.length);
  const nights = nightsOf(trip.dates);
  const picks = trip.hotelChoice ?? {};
  const selected = trip.hotels.find((h) => h.id === trip.selectedHotelId);
  // photos added while signed out (or on a slow connection) go to the account once they can
  const unsynced = trip.hotels.some((h) => h.photos?.some((p) => !p.pieces));
  useEffect(() => { if (user && unsynced) syncHotelPhotos(trip.id); }, [user, unsynced, trip.id]);
  // the selected hotel first
  const hotels = selected ? [selected, ...trip.hotels.filter((h) => h !== selected)] : trip.hotels;
  return (
    <div className="space-y-8">
    {trip.hotels.length > 1 && (
      <p className={cx('rounded-2xl px-4 py-2.5 text-xs', selected ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-50 text-slate-500')}>
        {selected
          ? <>You selected <b>{selected.name || 'a hotel'}</b>: the Trip comparison only uses it now. The others stay here, so you can switch back any time.</>
          : 'Decided where to stay? Select that hotel, and the Trip comparison will only use it.'}
      </p>
    )}
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {hotels.map((h) => {
        const isSelected = h.id === trip.selectedHotelId;
        return (
        <div key={h.id} className="flex flex-col">
        <OptionCard origin={h.currency} onClick={() => edit('hotels', h, false)} link={h.link} notes={h.notes}
          className={cx('flex-1 rounded-b-none', selected && !isSelected && 'opacity-60 hover:opacity-100')}
          selected={isSelected}
          media={<HotelCardPhotos photos={h.photos ?? []} />}
          title={h.name || 'Unnamed hotel'}
          tags={<>
            {isSelected && <Badge color="green"><Check size={11} /> Selected</Badge>}
            {h.town?.trim() && <Badge><MapPin size={11} /> {h.town.trim()}</Badge>}
            <Badge color="violet">{stayLabel(h.type)}</Badge>
            {h.rating ? <Badge color="amber">{'★'.repeat(h.rating)}</Badge> : null}
            {h.skiInOut ? <Badge color="green">Ski-in/out</Badge> : liftLabel(h) ? <Badge>{h.walkable ? '🚶' : '🚗'} {liftLabel(h)}</Badge> : null}
          </>}
          price={m(hotelPerPerson(h, people, nights))}
          unit="total per person"
          priceSub={`${m(h.price)} ${h.per === 'stay' ? 'for the stay' : 'per night'} ${h.pricing === 'per-room' ? `per room (${h.roomCapacity} ppl)` : 'per person'}${h.per === 'night' ? ` × ${nights} nights` : ''}`}
        />
        <button type="button" onClick={() => selectHotel(trip.id, isSelected ? null : h.id)}
          className={cx('flex items-center justify-center gap-1.5 rounded-b-3xl border border-t-0 px-3 py-2 text-xs font-bold transition',
            isSelected ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100' : 'border-slate-100 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800')}>
          {isSelected ? <><X size={13} /> Unselect</> : <><Check size={13} /> Select this hotel</>}
        </button>
        </div>
        );
      })}
      <AddTile onClick={() => edit('hotels', blankHotel(ec), true)} label="Add hotel" />
    </div>

    {trip.hotels.length > 0 && (
      <section className="card p-6">
        <h3 className="text-lg font-bold">Who stays where</h3>
        <p className="mb-4 text-sm text-slate-500">
          By default everyone stays at the group’s hotel: the selected one, or the one the Trip comparison picks. Splitting the group between two places to save money? Pick a hotel for some riders: per-room prices are split between whoever stays there.
        </p>
        <div className="space-y-2">
          {friends.map((f) => {
            const value = picks[f.id] ?? '';
            return (
              <div key={f.id} className="flex flex-wrap items-center gap-3">
                <span className="flex w-40 items-center gap-2 text-sm font-semibold"><Avatar name={f.name} color={f.color} size={26} /> {f.name}</span>
                <select className={cx('input w-auto min-w-[14rem] py-1.5 text-xs', value && 'border-sky-300 bg-sky-50/60 font-semibold text-sky-800')}
                  value={value} onChange={(e) => setHotelChoice(trip.id, f.id, e.target.value || null)}>
                  <option value="">Group’s hotel</option>
                  {trip.hotels.map((h) => <option key={h.id} value={h.id}>{h.name || 'Hotel'} · {stayLabel(h.type)}</option>)}
                  <option value="none">Not staying with us</option>
                </select>
              </div>
            );
          })}
        </div>
      </section>
    )}
    </div>
  );
}

/* ───────────────────────── Ski passes ───────────────────────── */

export function PassesTab({ trip, friends, edit }: TabProps) {
  const currency = useStore((s) => s.settings.currency);
  const ec = useStore((s) => s.settings.entryCurrency);
  const setPassChoice = useStore((s) => s.setPassChoice);
  const m = (n: number) => money(n, currency);
  const days = skiDaysOf(trip.dates);
  const cheapest = [...trip.skiPasses].sort((a, b) => passPrice(a, days) - passPrice(b, days))[0];

  return (
    <div className="space-y-8">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {trip.skiPasses.map((p) => (
          <OptionCard key={p.id} origin={p.currency} onClick={() => edit('skiPasses', p, false)} notes={p.notes}
            title={p.name}
            tags={<>{p.id === cheapest?.id && <Badge color="green">cheapest</Badge>}<Badge>{trip.skiPasses.length > 1 ? `${friends.filter((f) => passFor(trip, f.id)?.id === p.id).length} riders` : 'everyone'}</Badge></>}
            price={m(passPrice(p, days))}
            priceSub={p.basis === 'per-day' ? `${m(p.price)} × ${days} ski days` : 'per person, whole stay'}
          />
        ))}
        <AddTile onClick={() => edit('skiPasses', blankPass(ec), true)} label="Add ski pass option" />
      </div>

      {trip.skiPasses.length > 0 && (
        <section className="card p-6">
          <h3 className="text-lg font-bold">Who gets which pass</h3>
          <p className="mb-4 text-sm text-slate-500">Everyone gets the cheapest pass unless you pick another, e.g. the full area with expert zones for the strong skiers.</p>
          <div className="space-y-2">
            {friends.map((f) => {
              const current = trip.passChoice[f.id];
              const effective = passFor(trip, f.id);
              return (
                <div key={f.id} className="flex flex-wrap items-center gap-3">
                  <span className="flex w-40 items-center gap-2 text-sm font-semibold"><Avatar name={f.name} color={f.color} size={26} /> {f.name}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {trip.skiPasses.map((p) => (
                      <Chip key={p.id} active={effective?.id === p.id} onClick={() => setPassChoice(trip.id, f.id, p.id === cheapest?.id ? null : p.id)}>
                        {p.name} · {m(passPrice(p, days))}
                      </Chip>
                    ))}
                    <Chip active={current === 'none'} onClick={() => setPassChoice(trip.id, f.id, 'none')}>No pass</Chip>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

/* ───────────────────────── Lessons (shown on the ski stores tab, see SkiStores) ───────────────────────── */

function Pick({ label, value, onChange, className, children }: { label: string; value: string; onChange: (v: string) => void; className?: string; children: ReactNode }) {
  return (
    <label className={cx('block', className)}>
      <span className="label">{label}</span>
      <select className="input px-3 py-2" value={value} onChange={(e) => onChange(e.target.value)}>{children}</select>
    </label>
  );
}

/** Every lesson offered by the trip's stores, to sort, filter and assign riders to. */
export function LessonsSection({ trip, friends }: Omit<TabProps, 'edit'>) {
  const currency = useStore((s) => s.settings.currency);
  const saveOption = useStore((s) => s.saveOption);
  const m = (n: number) => money(n, currency);
  const lessons = trip.shops.flatMap((shop) => shop.lessons.map((lesson) => ({ shop, lesson })));
  const assigned = new Set(lessons.flatMap(({ lesson }) => lessonRiders(lesson, trip.attendeeIds)));
  const waiting = friends.filter((f) => f.lessons.wanted && !assigned.has(f.id));
  const [filter, setFilter] = useState<LessonFilter>(NO_FILTER);
  const [sort, setSort] = useState<LessonSort>('store');
  const [descending, setDescending] = useState(false);
  const [open, setOpen] = useState(lessons.length <= 4); // a long list starts with only the lessons someone is in
  const set = (patch: Partial<LessonFilter>) => setFilter((x) => ({ ...x, ...patch }));
  const home = homeTown(trip);
  const ridersOf = (l: LessonOffer) => lessonRiders(l, trip.attendeeIds).length;
  const [placing, setPlacing] = useState(''); // the lesson whose days are being picked
  const matching = new Set(filterLessons(lessons, filter, ridersOf));
  // the one being placed stays in view, even if its new days don't match the filters
  const shown = sortLessons(lessons.filter((x) => (open ? matching.has(x) : ridersOf(x.lesson) > 0) || x.lesson.id === placing), sort, descending, ridersOf, filter.people);
  const filtering = Object.values(filter).some(Boolean);
  const dayCounts = [...new Set(lessons.map(({ lesson }) => lesson.dates.length).filter(Boolean))].sort((a, b) => a - b);
  const tripDays = trip.dates ? daysBetween(trip.dates.start, trip.dates.end) : [];

  // changes are saved on the store as entered (the tab shows converted copies)
  const changeLessons = (shopId: string, change: (lessons: LessonOffer[]) => LessonOffer[]) => {
    // read the latest store state so quick successive taps don't overwrite each other
    const shop = useStore.getState().trips.find((t) => t.id === trip.id)?.shops.find((s) => s.id === shopId);
    if (!shop) return;
    saveOption(trip.id, 'shops', { ...shop, lessons: change(shop.lessons) });
  };
  const changeLesson = (shopId: string, lessonId: string, change: (l: LessonOffer) => LessonOffer) =>
    changeLessons(shopId, (list) => list.map((l) => (l.id === lessonId ? change(l) : l)));
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const toggleRider = (shopId: string, lessonId: string, friendId: string) =>
    changeLesson(shopId, lessonId, (l) => ({ ...l, friendIds: toggle(l.friendIds, friendId) }));
  const toggleDay = (shopId: string, lessonId: string, day: string) =>
    changeLesson(shopId, lessonId, (l) => ({ ...l, dates: toggle(l.dates, day).sort() }));
  const duplicate = (shopId: string, lessonId: string) =>
    changeLessons(shopId, (list) => list.flatMap((l) => {
      if (l.id !== lessonId) return [l];
      const copy = copyLesson(l);
      setPlacing(copy.id);
      setOpen(true); // the copy has no riders yet
      return [l, copy];
    }));

  return (
    <section className="card p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold">Lessons</h3>
          <p className="text-sm text-slate-500">
            {lessons.length} lesson{lessons.length > 1 ? 's' : ''} · {assigned.size ? `${assigned.size} rider${assigned.size > 1 ? 's' : ''} signed up` : 'nobody signed up yet'}
          </p>
          {waiting.length > 0 && <p className="text-xs text-amber-600">Want lessons but not assigned: {waiting.map((f) => `${f.name} (${f.lessons.type})`).join(', ')}</p>}
        </div>
        {lessons.length > 4 && <ShowButton open={open} onClick={() => setOpen(!open)}>{open ? 'Hide lessons' : 'Show lessons'}</ShowButton>}
      </div>
      {open && <div className="mt-3"><TownNote trip={trip} what="lessons" /></div>}
      {open && <p className="mb-4 mt-3 text-sm text-slate-500">Tap riders to assign them. A private lesson’s full price is split between the riders sharing it. To take the same lesson more than once, duplicate it and pick other days.</p>}
        {open && lessons.length > 1 && (
          <div className="mb-4 rounded-2xl bg-slate-50/80 p-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-[repeat(5,minmax(0,1fr))_minmax(0,1.5fr)]">
              <Pick label="Store" value={filter.shopId} onChange={(shopId) => set({ shopId })} className="col-span-2 sm:col-span-1">
                <option value="">Any store</option>
                {[...new Map(lessons.map(({ shop }) => [shop.id, shop.name]))].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </Pick>
              <Pick label="Days" value={filter.days} onChange={(d) => set({ days: d })}>
                <option value="">Any days</option>
                <optgroup label="How many">{dayCounts.map((n) => <option key={n} value={`n:${n}`}>{n} day{n > 1 ? 's' : ''}</option>)}</optgroup>
                <optgroup label="On">{tripDays.map((d) => <option key={d} value={`d:${d}`}>{format(fromISO(d), 'EEE d MMM')}</option>)}</optgroup>
              </Pick>
              <Pick label="Length" value={filter.hours} onChange={(hours) => set({ hours })}>
                <option value="">Any length</option>
                {LENGTHS.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
              </Pick>
              <label className="block">
                <span className="label">Max price each ({symbolOf(currency)})</span>
                <NumberInput className="input px-3 py-2" value={filter.maxPrice} min={0} placeholder="Any" onChange={(maxPrice) => set({ maxPrice })} />
              </label>
              <label className="block">
                <span className="label">People</span>
                <NumberInput className="input px-3 py-2" value={filter.people} min={0} placeholder="Any" onChange={(n) => set({ people: Math.floor(n) })} />
              </label>
              <div className="col-span-2 flex items-end gap-1 sm:col-span-1">
                <Pick label="Sort by" value={sort} onChange={(v) => setSort(v as LessonSort)} className="min-w-0 flex-1">
                  <option value="store">Store name</option>
                  <option value="days">Days</option>
                  <option value="length">Length</option>
                  <option value="price">Price each</option>
                  <option value="people">People</option>
                </Pick>
                <button type="button" onClick={() => setDescending((x) => !x)} className="rounded-xl border border-slate-200 bg-white p-2.5 text-slate-500 hover:border-slate-300"
                  title={descending ? 'Highest first' : 'Lowest first'} aria-label={descending ? 'Sorted highest first' : 'Sorted lowest first'}>
                  {descending ? <ArrowDownWideNarrow size={15} /> : <ArrowDownNarrowWide size={15} />}
                </button>
              </div>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
              <span>{filtering ? `${shown.length} of ${lessons.length} lessons` : `${lessons.length} lessons`}</span>
              {filter.people > 0 && <span>Private lessons without riders show the price each if {filter.people} share.</span>}
              {filtering && <button type="button" className="font-semibold text-sky-600" onClick={() => setFilter(NO_FILTER)}>Clear filters</button>}
            </div>
          </div>
        )}
        {open && shown.length === 0 && <div className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-500">No lessons match these filters.</div>}
        <div className={cx('grid gap-3 md:grid-cols-2', !open && shown.length > 0 && 'mt-4')}>
          {shown.map(({ shop, lesson }) => {
            const riders = lessonRiders(lesson, trip.attendeeIds);
            const sharing = riders.length || filter.people;
            const each = shownPrice(lesson, riders.length, filter.people);
            const max = lessonMax(lesson);
            const facts = lessonFacts(lesson);
            const tiers = lesson.priceType === 'request' ? '' : lessonTiersLabel(lesson, m);
            const unit = [
              lesson.type === 'group' ? 'per rider' : riders.length ? (riders.length > 1 ? `each, ${riders.length} sharing` : 'for 1 rider') : sharing > 1 ? `each, if ${sharing} share` : 'whole lesson, nobody yet',
              lesson.per === 'course' ? 'whole course' : lesson.dates.length > 1 ? `${lesson.dates.length} days` : lesson.dates.length ? '' : 'per day',
            ].filter(Boolean).join(' · ');
            const near = home ? sameTown(lessonTown(lesson, shop), home.town) : null; // null: nothing to compare with
            return (
              <div key={lesson.id} className={cx('rounded-2xl border p-4 transition', placing === lesson.id ? 'border-sky-300 ring-2 ring-sky-100' : near ? 'border-emerald-200 bg-emerald-50/50' : 'border-slate-100',
                near === false && placing !== lesson.id && 'opacity-50 grayscale hover:opacity-90 hover:grayscale-0')}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 font-bold"><GraduationCap size={15} className="text-amber-500" /> {lessonTitle(lesson)}</div>
                    <div className="text-xs text-slate-500">
                      {shop.name}
                      {lessonTown(lesson, shop) && <span className={cx('font-semibold', near && 'text-emerald-700')}> · <MapPin size={10} className="inline" /> {lessonTown(lesson, shop)}</span>}
                      {' · '}{lessonDaysLabel(lesson)}
                    </div>
                    {facts && <div className="text-xs text-slate-500">{facts}</div>}
                    {tiers && <div className="text-xs text-slate-500">{tiers}</div>}
                  </div>
                  <div className="text-right">
                    <div className="font-extrabold">{each === null ? 'On request' : <>{lesson.priceType === 'from' && <span className="text-xs font-semibold text-slate-400">from </span>}{m(each)}</>}</div>
                    <div className="text-[10px] text-slate-400">{each === null ? 'not in the totals' : unit}</div>
                  </div>
                </div>
                {placing === lesson.id && (
                  <div className="mt-3 space-y-3 rounded-xl bg-slate-50/80 p-3">
                    <div>
                      <span className="label">Days</span>
                      {tripDays.length ? (
                        <div className="flex flex-wrap gap-1.5">
                          {tripDays.map((d) => <Chip key={d} active={lesson.dates.includes(d)} onClick={() => toggleDay(shop.id, lesson.id, d)}>{format(fromISO(d), 'EEE d')}</Chip>)}
                        </div>
                      ) : <p className="text-xs text-amber-600">Set this trip’s dates first to pick lesson days.</p>}
                    </div>
                    <div className="flex flex-wrap items-end justify-between gap-3">
                      <label className="block w-36 shrink-0">
                        <span className="label">Time</span>
                        <input className="input px-3 py-2" defaultValue={lesson.time ?? ''} placeholder="9:00–12:00"
                          onBlur={(e) => { const time = e.target.value.trim() || undefined; if (time !== lesson.time) changeLesson(shop.id, lesson.id, (l) => ({ ...l, time })); }} />
                      </label>
                      <div className="ml-auto flex gap-2">
                        <Button size="sm" variant="ghost" title="Remove lesson"
                          onClick={() => confirm(`Remove this lesson from ${shop.name}?`) && changeLessons(shop.id, (list) => list.filter((l) => l.id !== lesson.id))}>
                          <Trash2 size={13} /> Remove
                        </Button>
                        <Button size="sm" variant="primary" onClick={() => setPlacing('')}>Done</Button>
                      </div>
                    </div>
                  </div>
                )}
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {friends.map((f) => {
                    const on = lesson.friendIds.includes(f.id);
                    return (
                      <button key={f.id} onClick={() => toggleRider(shop.id, lesson.id, f.id)}
                        className={cx('flex items-center gap-1 rounded-full border py-0.5 pl-0.5 pr-2 text-xs font-semibold transition', on ? 'border-sky-300 bg-sky-50 text-sky-800' : 'border-slate-200 text-slate-400 hover:text-slate-600')}>
                        <Avatar name={f.name} color={f.color} size={18} /> {f.name}
                      </button>
                    );
                  })}
                </div>
                {max !== null && riders.length > max && <div className="mt-2 text-xs font-semibold text-amber-600">{riders.length} riders, but it takes up to {max}.</div>}
                {lesson.notes && <div className="mt-2 text-xs text-slate-400">{lesson.notes}</div>}
                {placing !== lesson.id && (
                  <div className="mt-3 flex gap-4 text-xs font-semibold text-sky-600">
                    <button type="button" className="flex items-center gap-1 hover:text-sky-800" onClick={() => duplicate(shop.id, lesson.id)}><Copy size={12} /> Duplicate</button>
                    <button type="button" className="flex items-center gap-1 hover:text-sky-800" onClick={() => setPlacing(lesson.id)}><CalendarDays size={12} /> Change days</button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
    </section>
  );
}

/* ───────────────────────── Expenses ───────────────────────── */

export function ExpensesTab({ trip, friends, edit }: TabProps) {
  const currency = useStore((s) => s.settings.currency);
  const ec = useStore((s) => s.settings.entryCurrency);
  const days = vacationDaysOf(trip);
  const describe = (e: Expense) => {
    const who = e.friendIds ? `${e.friendIds.filter((id) => trip.attendeeIds.includes(id)).length} people` : 'everyone';
    return `${e.split === 'shared' ? 'Shared by' : 'Each of'} ${who}${e.per === 'day' ? ` · per day × ${days}` : ''}`;
  };
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500">Anything else this resort costs: gas, car rental, parking, food, après… Use a price range when it’s an estimate.</p>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {trip.expenses.map((e) => {
          const shares = friends.map((f) => expenseShare(e, f.id, trip.attendeeIds, days)).filter((r) => r.max > 0);
          const perPerson = shares[0];
          return (
            <OptionCard key={e.id} origin={e.currency} onClick={() => edit('expenses', e, false)} notes={e.notes}
              title={e.name}
              tags={<><Badge color={e.split === 'shared' ? 'sky' : 'violet'}>{e.split}</Badge>{e.amount.max !== e.amount.min && <Badge color="amber">estimate</Badge>}</>}
              detail={describe(e)}
              price={perPerson ? moneyRange(perPerson, currency) : '–'}
              priceSub={`per person · ${moneyRange(e.amount, currency)}${e.per === 'day' ? '/day' : ' total'}`}
            />
          );
        })}
        <AddTile onClick={() => edit('expenses', blankExpense(ec), true)} label="Add expense" />
      </div>
    </div>
  );
}

/* ───────────────────────── Shared bits ───────────────────────── */

export function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button onClick={onClick} className={cx('rounded-full border px-3 py-1 text-xs font-semibold transition', active ? 'border-sky-400 bg-sky-50 text-sky-800' : 'border-slate-200 text-slate-500 hover:border-slate-300')}>
      {children}
    </button>
  );
}

export function OptionCard({ title, tags, detail, price, unit, priceSub, link, notes, origin, onClick, media, selected, className }: {
  title: string; tags?: ReactNode; detail?: string; price: string; unit?: string; priceSub: string; link?: string; notes?: string;
  origin?: Currency; // currency the prices were entered in; flagged when it differs from the display currency
  onClick: () => void;
  media?: ReactNode; // photos above the title
  selected?: boolean; // the option the group decided on
  className?: string;
}) {
  const display = useStore((s) => s.settings.currency);
  return (
    <button onClick={onClick} className={cx('card group flex w-full flex-col p-5 text-left transition hover:-translate-y-0.5 hover:shadow-lift', selected && 'ring-2 ring-emerald-400', className)}>
      {media}
      <div className="flex items-start justify-between gap-2">
        <div className="text-base font-bold">{title}</div>
        <span className="flex shrink-0 items-center gap-1.5">
          {origin && origin !== display && <span className="rounded-full bg-slate-100 px-1.5 text-[10px] font-bold text-slate-500" title={`Entered in ${origin}, shown converted`}>{symbolOf(origin)} {origin}</span>}
          <Pencil size={14} className="text-slate-200 group-hover:text-slate-500" />
        </span>
      </div>
      {tags && <div className="mt-1.5 flex flex-wrap gap-1.5">{tags}</div>}
      {detail && <div className="mt-2 text-xs text-slate-500">{detail}</div>}
      {notes && <div className="mt-1 line-clamp-2 text-xs text-slate-400">{notes}</div>}
      <div className="mt-auto flex items-end justify-between pt-4">
        <div>
          <div className="text-xl font-extrabold">
            {price}
            {unit && <span className="ml-1.5 text-xs font-semibold text-slate-400">{unit}</span>}
          </div>
          <div className="text-xs text-slate-400">{priceSub}</div>
        </div>
        {link && (
          <a href={link} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="rounded-full p-1.5 text-sky-600 hover:bg-sky-50">
            <ExternalLink size={15} />
          </a>
        )}
      </div>
    </button>
  );
}

export function AddTile({ onClick, label, compact }: { onClick: () => void; label: string; compact?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={cx(
        'flex w-full items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-slate-200 text-sm font-semibold text-slate-400 transition hover:border-sky-300 hover:bg-sky-50/40 hover:text-sky-600',
        compact ? 'py-3' : 'min-h-32',
      )}
    >
      <Plus size={16} /> {label}
    </button>
  );
}


/** Says which town stores and lessons are highlighted for, or how to get the highlighting. */
export function TownNote({ trip, what }: { trip: PricedTrip; what: 'stores' | 'lessons' }) {
  const home = homeTown(trip);
  const chosen = trip.hotels.find((h) => h.id === (trip.selectedHotelId ?? trip.selectedComboId?.split('|')[3]));
  return (
    <p className={cx('flex items-start gap-1.5 rounded-xl px-3 py-2 text-xs', home ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-50 text-slate-500')}>
      <MapPin size={13} className="mt-px shrink-0" />
      <span>
        {home
          ? <>Highlighted: {what} in <b>{home.town}</b>, where {home.hotel.name || 'your hotel'} is. The rest are greyed out.</>
          : chosen
            ? <>Add a town to {chosen.name || 'your hotel'} on the Hotels tab to highlight the {what} in its town.</>
            : <>Select a hotel on the Hotels tab, with its town, to highlight the {what} in that town.</>}
      </span>
    </p>
  );
}
