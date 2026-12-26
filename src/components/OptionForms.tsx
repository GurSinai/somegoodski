import { Fuel } from 'lucide-react';
import { useEffect, useState } from 'react';
import { forgetPhotos, syncHotelPhotos } from '../lib/hotelPhotos';
import { vehiclesNeeded, withBoardPrices } from '../lib/combinations';
import { GEAR_PRICE_GROUPS, STAY_TYPES, TRANSFER_ROUTES, TRANSFER_TYPES, transferRoute } from '../lib/labels';
import { nightsOf } from '../lib/dates';
import { cx, money, uid } from '../lib/util';
import { useConverter, useStore, type OptionKind } from '../store/useStore';
import type {
  Currency, Expense, FlightOption, GasEstimate, Range, GearPriceKey, HotelOption, HotelPhoto, Leg, PricedTrip, RentalShop, SkiPassOption, TransferOption, WinterFriend, ISODate } from '../types';
import CurrencyPicker from './CurrencyPicker';
import LessonEditor from './LessonEditor';
import { HotelPhotosField } from './HotelPhotos';
import TownField from './TownField';
import { Avatar, Button, Drawer, Field, NumberInput, Segmented, Toggle } from './ui';

export type { OptionKind };

export const blankFlight = (airport: string, direction: Leg, currency: Currency, homeCity = '', date?: ISODate): FlightOption => ({
  id: uid(), direction, airport, airline: '', homeCity, date, departTime: '', arriveTime: '', when: '', currency, pricePerPerson: 0, trolleyPrice: 0, checkedPrice: 0, link: '', notes: '',
});
export const blankTransfer = (airport: string, currency: Currency): TransferOption => ({
  id: uid(), airport, route: 'round', type: 'shuttle', provider: '', pricing: 'per-person', currency, price: 0, vehicleCapacity: 8, link: '', notes: '',
});

/** Older transfers had a "price is one way" switch and no route: open them as a round trip. */
const upgradeTransfer = (t: TransferOption): TransferOption =>
  t.route ? t : { ...t, route: 'round', price: t.oneWay ? t.price * 2 : t.price, oneWay: undefined };
export const blankHotel = (currency: Currency): HotelOption => ({
  id: uid(), name: '', currency, price: 0, per: 'night', pricing: 'per-room', roomCapacity: 2, type: 'hotel', rating: null, skiInOut: false, walkable: true, liftMin: 0, link: '', notes: '',
});
export const blankPass = (currency: Currency): SkiPassOption => ({ id: uid(), name: '', basis: 'whole-stay', currency, price: 0, notes: '' });
export const blankShop = (currency: Currency): RentalShop => ({
  id: uid(), name: '', basis: 'whole-stay', currency, prices: {}, boardPrices: true, lessons: [], link: '', notes: '',
});
export const blankExpense = (currency: Currency): Expense => ({
  id: uid(), name: '', split: 'shared', currency, amount: { min: 0, max: 0 }, per: 'trip', friendIds: null, notes: '',
});

export type AnyOption = FlightOption | TransferOption | HotelOption | SkiPassOption | RentalShop | Expense;

interface Props {
  trip: PricedTrip;
  kind: OptionKind;
  option: AnyOption;
  isNew: boolean;
  friends: WinterFriend[];
  onClose: () => void;
}

const TITLES: Record<OptionKind, string> = {
  flights: 'flight', transfers: 'transfer', hotels: 'hotel', skiPasses: 'ski pass', shops: 'ski store', expenses: 'expense',
};

export default function OptionDrawer({ trip, kind, option, isNew, friends, onClose }: Props) {
  const saveOption = useStore((s) => s.saveOption);
  const removeOption = useStore((s) => s.removeOption);
  const updateSettings = useStore((s) => s.updateSettings);
  const resort = useStore((s) => s.resorts.find((r) => r.id === trip.resortId));
  const airports = useStore((s) => s.airports);
  const upgrade = (o: AnyOption) => (kind === 'transfers' ? upgradeTransfer(o as TransferOption) : kind === 'shops' ? withBoardPrices(o as RentalShop) : o);
  const [draft, setDraft] = useState<AnyOption>(() => upgrade(option));
  const endsOf = (o: AnyOption) => {
    const f = o as FlightOption;
    return f.direction === 'return' ? { from: f.airport, to: f.homeCity } : { from: f.homeCity, to: f.airport };
  };
  const [ends, setEndsState] = useState(() => endsOf(option));
  const [lastEnd, setLastEnd] = useState<'from' | 'to'>('to');
  const resortCodes = (resort?.airports ?? []).map((a) => a.iata);
  const clean = (v: string) => v.trim().toUpperCase();

  useEffect(() => { setDraft(upgrade(option)); setEndsState(endsOf(option)); }, [option]); // eslint-disable-line react-hooks/exhaustive-deps

  /** A flight to one of the resort's airports is a departure; from one, a return. */
  const setEnds = (next: { from: string; to: string }) => {
    setEndsState(next);
    const from = clean(next.from), to = clean(next.to);
    const direction: Leg = resortCodes.includes(to) ? 'outbound' : resortCodes.includes(from) ? 'return' : (draft as FlightOption).direction;
    const airport = direction === 'outbound' ? (resortCodes.includes(to) ? to : '') : (resortCodes.includes(from) ? from : '');
    const homeCity = direction === 'outbound' ? from : to;
    const f = draft as FlightOption;
    // move the default date along with the direction
    const date = f.date === trip.dates?.start && direction === 'return' ? trip.dates?.end
      : f.date === trip.dates?.end && direction === 'outbound' ? trip.dates?.start : f.date;
    set({ direction, airport, homeCity, date } as Partial<FlightOption>);
  };

  const set = (patch: Partial<AnyOption>) => setDraft((d) => ({ ...d, ...patch }) as AnyOption);
  const currency = draft.currency; // prices in this form are entered in the option's own currency
  const needsAirport = kind === 'flights' || kind === 'transfers';
  const needsName = kind === 'skiPasses' || kind === 'shops' || kind === 'expenses';
  const valid = (!needsAirport || !!(draft as FlightOption).airport) && (!needsName || !!(draft as SkiPassOption).name.trim());

  const airportPicker = (value: string, label = 'Airport', pick: (iata: string) => void = (airport) => set({ airport } as Partial<FlightOption>)) => (
    <Field label={label}>
      <div className="flex flex-wrap gap-1.5">
        {(resort?.airports ?? []).map((a) => (
          <button
            key={a.iata}
            type="button"
            onClick={() => pick(a.iata)}
            className={cx(
              'rounded-full border px-3 py-1.5 text-sm font-semibold transition',
              value === a.iata ? 'border-sky-400 bg-sky-50 text-sky-800' : 'border-slate-200 text-slate-600 hover:border-slate-300',
            )}
          >
            {a.iata}
            <span className="ml-1 text-xs font-normal text-slate-400">{airports.find((x) => x.iata === a.iata)?.city}</span>
          </button>
        ))}
        {!resort?.airports.length && <span className="text-sm text-slate-500">Add airports on the resort page first.</span>}
      </div>
    </Field>
  );

  // closing without saving drops the photos added meanwhile
  const cancel = () => {
    forgetPhotos(photosOf(draft).filter((p) => !photosOf(option).some((x) => x.id === p.id)));
    onClose();
  };

  return (
    <Drawer
      open
      onClose={cancel}
      title={`${isNew ? 'Add' : 'Edit'} ${kind === 'flights' ? (!(draft as FlightOption).airport ? 'flight' : (draft as FlightOption).direction === 'outbound' ? 'departure flight' : 'return flight') : TITLES[kind]}`}
      footer={
        <>
          {!isNew && (
            <Button variant="danger" className="mr-auto" onClick={() => { removeOption(trip.id, kind, draft.id); forgetPhotos(photosOf(option)); forgetPhotos(photosOf(draft)); onClose(); }}>
              Delete
            </Button>
          )}
          <Button onClick={cancel}>Cancel</Button>
          <Button
            variant="primary"
            disabled={!valid}
            onClick={() => {
              // a range typed high-to-low is still a range
              const amount = kind === 'expenses' ? (draft as Expense).amount : null;
              const toSave = amount && amount.max < amount.min ? { ...draft, amount: { min: amount.max, max: amount.min } } : draft;
              saveOption(trip.id, kind, toSave as never);
              updateSettings({ entryCurrency: draft.currency }); // next new price starts in the same currency
              // photos taken off the hotel are deleted; new ones go to the account
              forgetPhotos(photosOf(option).filter((p) => !photosOf(draft).some((x) => x.id === p.id)));
              if (kind === 'hotels') syncHotelPhotos(trip.id);
              onClose();
            }}
          >
            Save
          </Button>
        </>
      }
    >
      <div className="-mt-2 flex items-center justify-between rounded-2xl bg-sky-50/60 px-3 py-2">
        <span className="text-xs font-semibold text-slate-500">Prices entered in</span>
        <CurrencyPicker value={draft.currency} onChange={(c) => set({ currency: c })} />
      </div>
      {kind === 'flights' && (() => {
        const f = draft as FlightOption;
        const out = f.direction === 'outbound';
        return (
          <>
            <Field label="Airline"><input className="input" autoFocus={!isNew} value={f.airline} onChange={(e) => set({ airline: e.target.value })} placeholder="e.g. EasyJet" /></Field>
            {(() => {
              const field = (end: 'from' | 'to') => (
                <Field label={end === 'from' ? 'From' : 'To'}>
                  <input
                    className="input uppercase"
                    list="flight-airports"
                    autoFocus={isNew && end === (ends.from ? 'to' : 'from')}
                    value={ends[end]}
                    onFocus={() => setLastEnd(end)}
                    onChange={(e) => setEnds({ ...ends, [end]: e.target.value })}
                    placeholder={end === 'from' ? 'e.g. TLV' : 'e.g. GVA'}
                  />
                </Field>
              );
              const known = resortCodes.includes(clean(ends.from)) || resortCodes.includes(clean(ends.to));
              return (
                <>
                  <div className="grid grid-cols-2 gap-3">{field('from')}{field('to')}</div>
                  <datalist id="flight-airports">
                    {(resort?.airports ?? []).map((a) => <option key={a.iata} value={a.iata}>{airports.find((x) => x.iata === a.iata)?.city}</option>)}
                  </datalist>
                  <div className="-mt-1">
                    <div className="flex flex-wrap gap-1.5">
                      {(resort?.airports ?? []).map((a) => (
                        <button key={a.iata} type="button" onClick={() => setEnds({ ...ends, [lastEnd]: a.iata })}
                          className={cx('rounded-full border px-2.5 py-1 text-xs font-semibold transition', f.airport === a.iata ? 'border-sky-400 bg-sky-50 text-sky-800' : 'border-slate-200 text-slate-500 hover:border-slate-300')}>
                          {a.iata} <span className="font-normal text-slate-400">{airports.find((x) => x.iata === a.iata)?.city}</span>
                        </button>
                      ))}
                    </div>
                    <p className={cx('mt-2 text-xs', f.airport ? 'font-semibold text-sky-700' : 'text-slate-400')}>
                      {f.airport
                        ? `${out ? '🛫 Departure: lands at' : '🛬 Return: leaves from'} ${f.airport}${airports.find((x) => x.iata === f.airport) ? `, ${airports.find((x) => x.iata === f.airport)!.city}` : ''}`
                        : ends.from && ends.to && !known
                          ? 'One end has to be one of this resort’s airports (tap one above). Add others on the resort page.'
                          : 'Tap one of this resort’s airports, or type a code. Flying to it is a departure; from it, a return.'}
                    </p>
                  </div>
                </>
              );
            })()}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1.4fr_1fr_1fr]">
              <div className="col-span-2 sm:col-span-1"><Field label="Date"><input type="date" className="input px-2.5" value={f.date ?? ''} onChange={(e) => set({ date: e.target.value || undefined })} /></Field></div>
              <Field label="Takes off"><input type="time" className="input px-2.5" value={f.departTime ?? ''} onChange={(e) => set({ departTime: e.target.value })} /></Field>
              <Field label="Lands"><input type="time" className="input px-2.5" value={f.arriveTime ?? ''} onChange={(e) => set({ arriveTime: e.target.value })} /></Field>
            </div>
            {f.arriveTime && f.departTime && f.arriveTime < f.departTime && <p className="-mt-2 text-xs text-slate-500">Lands the next day.</p>}
            {f.when && !f.date && !f.departTime && <p className="-mt-2 text-xs text-slate-500">Entered before: “{f.when}”. Pick the date and times above to replace it.</p>}
            <div className="rounded-2xl bg-slate-50/80 p-4">
              <span className="label">Price per person, one way ({currency})</span>
              <div className="grid grid-cols-3 gap-3">
                <Field label="🎒 Backpack only"><NumberInput value={f.pricePerPerson} onChange={(pricePerPerson) => set({ pricePerPerson })} min={0} /></Field>
                <Field label="🧳 + per trolley"><NumberInput value={f.trolleyPrice} onChange={(trolleyPrice) => set({ trolleyPrice })} min={0} /></Field>
                <Field label="🛄 + per checked"><NumberInput value={f.checkedPrice} onChange={(checkedPrice) => set({ checkedPrice })} min={0} /></Field>
              </div>
              <p className="mt-2 text-xs text-slate-400">Who carries which bags is set on the vacation page. Ski / board bags count as checked luggage.</p>
            </div>
          </>
        );
      })()}

      {kind === 'transfers' && (() => {
        const t = draft as TransferOption;
        const roundTripKm = 2 * (resort?.airports.find((a) => a.iata === t.airport)?.distanceKm ?? 0);
        const setType = (type: TransferOption['type']) =>
          set(type === 'rental-car'
            ? { type, pricing: 'per-vehicle', vehicleCapacity: t.type === 'rental-car' ? t.vehicleCapacity : 5, gas: t.gas ?? defaultGas(roundTripKm, t.currency) }
            : { type, gas: undefined });
        const route = t.route ?? 'round';
        const otherHome = Boolean(t.returnAirport && t.returnAirport !== t.airport);
        return (
          <>
            <div>
              <span className="label">Goes</span>
              <Segmented value={route} onChange={(r) => set({ route: r, returnAirport: r === 'round' ? t.returnAirport : undefined })} options={TRANSFER_ROUTES} />
            </div>
            {airportPicker(t.airport, route === 'depart' ? 'Drops you at (flying home)' : 'Picks you up at (landing)')}
            {route === 'round' && (
              <div className="-mt-1 space-y-2">
                <Toggle checked={otherHome} onChange={(on) => set({ returnAirport: on ? (resort?.airports.find((a) => a.iata !== t.airport)?.iata ?? t.airport) : undefined })} label="Returns to a different airport" />
                {otherHome && airportPicker(t.returnAirport!, 'Drops you at (flying home)', (returnAirport) => set({ returnAirport }))}
              </div>
            )}
            {t.airport && <p className="-mt-1 text-xs font-semibold text-sky-700">🚐 {transferRoute(t)}</p>}
            <div className="grid grid-cols-2 gap-3">
              <Field label="Type">
                <select className="input" value={t.type} onChange={(e) => setType(e.target.value as TransferOption['type'])}>
                  {TRANSFER_TYPES.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
                </select>
              </Field>
              <Field label="Provider"><input className="input" value={t.provider} onChange={(e) => set({ provider: e.target.value })} placeholder="e.g. Ben's Bus" /></Field>
            </div>
            <div>
              <span className="label">Pricing</span>
              <Segmented value={t.pricing} onChange={(pricing) => set({ pricing })} options={[{ value: 'per-person', label: 'Per person' }, { value: 'per-vehicle', label: 'Per vehicle / group' }]} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label={`${route === 'round' ? 'Round trip' : 'One way'} ${t.pricing === 'per-person' ? 'per person' : 'per vehicle'} (${currency})`}
                hint={route === 'round' ? 'Used for only one way in a plan? Half of it is counted.' : undefined}>
                <NumberInput value={t.price} onChange={(price) => set({ price })} min={0} />
              </Field>
              {(t.pricing === 'per-vehicle' || t.type === 'rental-car') && (
                <Field label="Seats per vehicle"><NumberInput value={t.vehicleCapacity} onChange={(vehicleCapacity) => set({ vehicleCapacity })} min={1} /></Field>
              )}
            </div>
            {t.type === 'rental-car' && (
              <GasEstimator
                gas={t.gas}
                onChange={(gas) => set({ gas })}
                currency={currency}
                roundTripKm={roundTripKm}
                vehicles={vehiclesNeeded(t, Math.max(1, trip.attendeeIds.length))}
                people={Math.max(1, trip.attendeeIds.length)}
              />
            )}
          </>
        );
      })()}

      {kind === 'hotels' && (() => {
        const h = draft as HotelOption;
        const nights = nightsOf(trip.dates);
        const unit = h.pricing === 'per-room' ? 'per room' : 'per person';
        return (
          <>
            <Field label="Name"><input className="input" autoFocus value={h.name} onChange={(e) => set({ name: e.target.value })} placeholder="Hotel / chalet / apartment" /></Field>
            <TownField value={h.town} onChange={(town) => set({ town })} trip={trip} hint="Stores and lessons in this town are highlighted once you select this hotel." />
            <div className="flex flex-wrap gap-x-6 gap-y-3">
              <div>
                <span className="label">Priced</span>
                <Segmented value={h.pricing} onChange={(pricing) => set({ pricing })} options={[{ value: 'per-room', label: 'Per room / unit' }, { value: 'per-person', label: 'Per person' }]} />
              </div>
              <div>
                <span className="label">For</span>
                <Segmented value={h.per} onChange={(per) => set({ per })} options={[{ value: 'night', label: 'One night' }, { value: 'stay', label: 'The whole stay' }]} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field
                label={`${h.per === 'stay' ? 'Total for the stay' : 'Per night'} ${unit} (${currency})`}
                hint={nights && h.price ? (h.per === 'stay' ? `= ${money(h.price / nights, currency)} per night over ${nights} nights` : `= ${money(h.price * nights, currency)} for ${nights} nights`) : undefined}
              >
                <NumberInput value={h.price} onChange={(price) => set({ price })} min={0} />
              </Field>
              {h.pricing === 'per-room' && (
                <Field label="People per room / unit"><NumberInput value={h.roomCapacity} onChange={(roomCapacity) => set({ roomCapacity })} min={1} /></Field>
              )}
            </div>
            <HotelSummary hotel={h} people={Math.max(1, trip.attendeeIds.length)} nights={nights} />
            <div className="flex flex-wrap gap-x-6 gap-y-3">
              <div>
                <span className="label">Type</span>
                <Segmented value={h.type} onChange={(type) => set({ type })} options={STAY_TYPES} />
              </div>
              <div>
                <span className="label">Rating</span>
                <RatingInput value={h.rating} onChange={(rating) => set({ rating })} />
              </div>
            </div>
            <div className="space-y-3 rounded-2xl bg-slate-50/80 p-3">
              <Toggle checked={h.skiInOut} onChange={(skiInOut) => set({ skiInOut, liftMin: skiInOut ? 0 : h.liftMin, walkable: skiInOut || h.walkable })} label="Ski-in / ski-out" />
              {!h.skiInOut && (
                <>
                  <Toggle checked={h.walkable} onChange={(walkable) => set({ walkable })} label="Is walking distance from a lift?" />
                  <Field label={h.walkable ? 'Walk to the lift (minutes)' : 'Drive to the lift (minutes)'} hint={h.walkable ? undefined : 'Staying outside the resort: driving or ski-bus time to the nearest lift.'}>
                    <NumberInput value={h.liftMin} onChange={(liftMin) => set({ liftMin })} min={0} />
                  </Field>
                </>
              )}
            </div>
            <HotelPhotosField photos={h.photos ?? []} onChange={(photos) => set({ photos: photos.length ? photos : undefined })} />
          </>
        );
      })()}

      {kind === 'skiPasses' && (() => {
        const p = draft as SkiPassOption;
        return (
          <>
            <Field label="Pass name"><input className="input" autoFocus value={p.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Val Thorens only / 3 Vallées incl. glacier" /></Field>
            <div>
              <span className="label">Priced</span>
              <Segmented value={p.basis} onChange={(basis) => set({ basis })} options={[{ value: 'whole-stay', label: 'For the whole stay' }, { value: 'per-day', label: 'Per ski day' }]} />
            </div>
            <Field label={`Price per person ${p.basis === 'per-day' ? 'per day' : 'for the stay'} (${currency})`}>
              <NumberInput value={p.price} onChange={(price) => set({ price })} min={0} />
            </Field>
          </>
        );
      })()}

      {kind === 'shops' && (() => {
        const s = draft as RentalShop;
        const setPrice = (key: GearPriceKey, value: string) => {
          const prices = { ...s.prices };
          if (value === '') delete prices[key];
          else prices[key] = Number(value);
          set({ prices });
        };
        return (
          <>
            <Field label="Store name"><input className="input" autoFocus value={s.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Intersport Val Thorens" /></Field>
            <div>
              <span className="label">Rental prices are</span>
              <Segmented value={s.basis} onChange={(basis) => set({ basis })} options={[{ value: 'whole-stay', label: 'For the whole rental' }, { value: 'per-day', label: 'Per day' }]} />
            </div>
            <div className="rounded-2xl bg-slate-50/80 p-4">
              <span className="label">Item prices ({currency}{s.basis === 'per-day' ? ' / day' : ', whole rental'}) · leave empty if not offered</span>
              <p className="-mt-1 mb-3 text-xs text-slate-400">For a ski school that doesn’t rent, leave them all empty: it stays out of the rental comparison. Enter 0 only for something that comes with another item, like boots in a ski pack or an outfit’s pants.</p>
              <div className="space-y-4">
                {GEAR_PRICE_GROUPS.map((g) => (
                  <div key={g.title}>
                    <div className="mb-1.5 text-xs font-bold text-slate-700">{g.title}</div>
                    <div className="divide-y divide-slate-200/70 rounded-xl border border-slate-200/70 bg-white">
                      {g.rows.map((row) => {
                        const inherited = row.key === 'goggles-otg' && s.prices['goggles-otg'] === undefined ? s.prices.goggles : undefined;
                        return (
                          <label key={row.key} className="flex items-center gap-3 px-3 py-1.5 text-sm">
                            <span className="w-7 shrink-0 text-center text-xs tracking-tighter">{row.icon}</span>
                            <span className="min-w-0 flex-1 text-slate-700">{row.label}</span>
                            {row.key === 'goggles-otg' && <span className="hidden text-[11px] text-slate-400 sm:inline">empty = same as goggles</span>}
                            <input
                              type="number"
                              min={0}
                              className="input w-24 shrink-0 py-1.5 text-right"
                              value={s.prices[row.key] ?? ''}
                              placeholder={inherited !== undefined ? String(inherited) : '–'}
                              onChange={(e) => setPrice(row.key, e.target.value)}
                            />
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <LessonEditor lessons={s.lessons} onChange={(lessons) => set({ lessons })} currency={currency} trip={trip} friends={friends} shopTown={s.town} />
          </>
        );
      })()}

      {kind === 'expenses' && (() => {
        const e = draft as Expense;
        const going = friends.filter((f) => trip.attendeeIds.includes(f.id));
        const who = e.friendIds ?? going.map((f) => f.id);
        const toggleWho = (id: string) => {
          const next = who.includes(id) ? who.filter((x) => x !== id) : [...who, id];
          set({ friendIds: next.length === going.length ? null : next });
        };
        return (
          <>
            <Field label="What"><input className="input" autoFocus value={e.name} onChange={(ev) => set({ name: ev.target.value })} placeholder="e.g. Gas, Food, Car rental, Parking" /></Field>
            <div>
              <span className="label">Paid how</span>
              <Segmented value={e.split} onChange={(split) => set({ split })} options={[{ value: 'shared', label: 'Shared, split evenly' }, { value: 'individual', label: 'Each person pays' }]} />
            </div>
            <div>
              <span className="label">Amount</span>
              <AmountInput
                value={e.amount}
                onChange={(amount) => set({ amount })}
                unit={
                  <select className="input w-auto" value={e.per} onChange={(ev) => set({ per: ev.target.value as Expense['per'] })}>
                    <option value="trip">{currency} total</option>
                    <option value="day">{currency} per day</option>
                  </select>
                }
              />
              <p className="mt-1.5 text-xs text-slate-400">
                {e.split === 'shared' ? 'The total is split between the people below.' : 'Each person below pays this amount.'}
                {e.per === 'day' && ' Per day = every day of the vacation, arrival and departure included.'}
              </p>
            </div>
            <div>
              <span className="label">Who’s in ({who.length}/{going.length})</span>
              <div className="flex flex-wrap gap-1.5">
                {going.map((f) => (
                  <button key={f.id} type="button" onClick={() => toggleWho(f.id)}
                    className={cx('flex items-center gap-1.5 rounded-full border py-0.5 pl-0.5 pr-2.5 text-xs font-semibold transition', who.includes(f.id) ? 'border-sky-300 bg-sky-50 text-sky-800' : 'border-slate-200 text-slate-400')}>
                    <Avatar name={f.name} color={f.color} size={20} /> {f.name}
                  </button>
                ))}
              </div>
            </div>
          </>
        );
      })()}

      {'link' in draft && <Field label={kind === 'shops' ? 'Website' : 'Link'}><input className="input" value={draft.link} onChange={(e) => set({ link: e.target.value } as Partial<FlightOption>)} placeholder="https://…" /></Field>}
      {kind === 'shops' && (
        <>
          <TownField value={(draft as RentalShop).town} onChange={(town) => set({ town } as Partial<RentalShop>)} trip={trip} hint="Highlighted when it’s the selected hotel’s town." />
          <Field label="Location on Google Maps" hint="Paste the link from Share in Google Maps, or type the address.">
            <input className="input" value={(draft as RentalShop).map ?? ''} onChange={(e) => set({ map: e.target.value || undefined })} placeholder="https://maps.app.goo.gl/… or an address" />
          </Field>
        </>
      )}
      <Field label="Notes"><textarea className="input min-h-20" value={draft.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
    </Drawer>
  );
}

/** What a hotel works out to for this group: nightly room rate, rooms needed, totals. */
function HotelSummary({ hotel: h, people, nights }: { hotel: HotelOption; people: number; nights: number }) {
  const display = useStore((s) => s.settings.currency);
  const cv = useConverter();
  if (!h.price) return null;
  if (!nights) return <p className="rounded-2xl bg-slate-50 p-3 text-xs text-slate-500">Set this trip’s dates to see the totals.</p>;

  const perNight = h.per === 'stay' ? h.price / nights : h.price; // per room or per person
  const perRoom = h.pricing === 'per-room';
  const rooms = perRoom ? Math.ceil(people / Math.max(1, h.roomCapacity)) : 0;
  const total = perRoom ? rooms * perNight * nights : perNight * nights * people;
  // amounts in the hotel's own currency, with the display currency alongside when they differ
  const show = (n: number) => (h.currency === display ? money(n, h.currency) : `${money(n, h.currency)} · ${money(cv(n, h.currency), display)}`);

  const rows: [string, string][] = [
    [perRoom ? 'Per room per night' : 'Per person per night', show(perNight)],
    ...(perRoom ? [['Rooms needed', `${rooms} × ${h.roomCapacity}-person room${rooms > 1 ? 's' : ''} for ${people} riders`] as [string, string]] : []),
    [`Total payment, ${nights} nights`, show(total)],
    ['Total per person', show(total / people)],
  ];
  return (
    <div className="rounded-2xl border border-sky-100 bg-sky-50/50 p-4">
      <span className="label">For this group</span>
      <dl className="space-y-1.5 text-sm">
        {rows.map(([k, v], i) => (
          <div key={k} className={cx('flex justify-between gap-3', i === rows.length - 1 && 'border-t border-sky-100 pt-1.5 font-bold')}>
            <dt className="text-slate-500">{k}</dt>
            <dd className="text-right font-semibold text-slate-800">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** A fixed amount, or a min–max estimate. The range switch is its own state, so typing never flips it. */
function AmountInput({ value, onChange, unit }: { value: Range; onChange: (r: Range) => void; unit: React.ReactNode }) {
  const [ranged, setRanged] = useState(value.max !== value.min);
  return (
    <>
      <div className="mb-2">
        <Toggle checked={ranged} onChange={(on) => { setRanged(on); if (!on) onChange({ min: value.min, max: value.min }); }} label="Price range (estimate)" />
      </div>
      <div className="flex items-center gap-2">
        <NumberInput value={value.min} onChange={(min) => onChange({ min, max: ranged ? value.max : min })} min={0} placeholder={ranged ? 'From' : '0'} />
        {ranged && (
          <>
            <span className="text-slate-300">–</span>
            <NumberInput value={value.max} onChange={(max) => onChange({ ...value, max })} min={0} placeholder="To" />
          </>
        )}
        {unit}
      </div>
      {ranged && value.max > 0 && value.max < value.min && <p className="mt-1 text-xs text-amber-600">The “to” amount is lower than “from”; they’ll be swapped when you save.</p>}
    </>
  );
}

/** Rough pump prices per litre, as a starting point for the estimate. */
const FUEL_PRICE: Record<Currency, number> = { EUR: 1.85, USD: 2.0, ILS: 7.3 };

const defaultGas = (km: number, currency: Currency): GasEstimate => ({ km, litersPer100: 7, pricePerLiter: FUEL_PRICE[currency] });

/** Fuel estimate for a rental car: distance × consumption × price, per car, split over everyone. */
function GasEstimator({ gas, onChange, currency, roundTripKm, vehicles, people }: {
  gas: GasEstimate | undefined;
  onChange: (g: GasEstimate | undefined) => void;
  currency: Currency;
  roundTripKm: number;
  vehicles: number;
  people: number;
}) {
  if (!gas) {
    return (
      <Button size="sm" onClick={() => onChange(defaultGas(roundTripKm, currency))}>
        <Fuel size={14} /> Add gas estimate
      </Button>
    );
  }
  const set = (patch: Partial<GasEstimate>) => onChange({ ...gas, ...patch });
  const liters = (gas.km * gas.litersPer100) / 100;
  const perCar = liters * gas.pricePerLiter;
  const m = (n: number) => money(n, currency);

  return (
    <div className="rounded-2xl border border-amber-100 bg-amber-50/50 p-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="label mb-0 flex items-center gap-1.5"><Fuel size={12} /> Gas estimate, per vehicle</span>
        <button type="button" className="text-xs font-semibold text-slate-400 hover:text-rose-500" onClick={() => onChange(undefined)}>Remove</button>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Field label="Driving (km)" hint={roundTripKm && gas.km !== roundTripKm ? `Airport round trip: ${roundTripKm} km` : 'Include drives to other resorts'}>
          <NumberInput value={gas.km} onChange={(km) => set({ km })} min={0} />
        </Field>
        <Field label="Litres / 100 km">
          <NumberInput value={gas.litersPer100} onChange={(litersPer100) => set({ litersPer100 })} min={0} step={0.1} />
        </Field>
        <Field label={`Fuel / litre (${currency})`}>
          <NumberInput value={gas.pricePerLiter} onChange={(pricePerLiter) => set({ pricePerLiter })} min={0} step={0.01} />
        </Field>
      </div>
      {perCar > 0 && (
        <p className="mt-3 text-sm text-slate-600">
          ≈ {Math.round(liters)} L = <b>{m(perCar)}</b> per car
          {' · '}{vehicles} car{vehicles > 1 ? 's' : ''} for {people} rider{people > 1 ? 's' : ''}
          {' → '}<b>{m((perCar * vehicles) / people)}</b> each
        </p>
      )}
    </div>
  );
}

/** 1–5 stars; clicking the current rating clears it. */
function RatingInput({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  return (
    <div className="flex items-center gap-0.5 text-2xl leading-none">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" title={`${n} star${n > 1 ? 's' : ''}`} onClick={() => onChange(value === n ? null : n)}
          className={cx('transition hover:scale-110', value && n <= value ? 'text-amber-400' : 'text-slate-200 hover:text-amber-200')}>
          ★
        </button>
      ))}
      {!value && <span className="ml-1.5 text-xs text-slate-400">not rated</span>}
    </div>
  );
}

const photosOf = (o: AnyOption): HotelPhoto[] => ('photos' in o && o.photos) || [];

