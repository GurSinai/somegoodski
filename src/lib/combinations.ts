import type {
  Expense, FlightOption, GearPiece, GearPriceKey, GearSlot, HotelOption, Leg, LessonOffer, PricedTrip, Range, RentalShop, SkiPassOption, TransferOption, WinterFriend,
} from '../types';
import { nightsOf, skiDaysOf } from './dates';
import { addRange, range, scaleRange } from './util';

export interface ShopQuote {
  shop: RentalShop;
  rental: number;
  missing: GearPriceKey[]; // needed items this store doesn't rent
}

export interface RentedItem {
  key: GearPriceKey;
  shop: RentalShop;
  price: number; // for the whole rental
}

/** What a rider actually rents, from one store or split between several. */
export interface RentalQuote {
  rental: number;
  missing: GearPriceKey[]; // needed items they don't have from anywhere
  items: RentedItem[];
  /** Every store they rent from. Empty: no single store has everything they need, and nobody picked one yet. */
  shops: RentalShop[];
  split?: boolean; // a store picked per item; `missing` then also has the items nobody picked a store for
}

export interface FriendCost {
  friendId: string;
  outbound: FlightOption | null; // the flights this friend actually takes
  ret: FlightOption | null;
  flights: number; // both legs, backpack price
  luggage: number; // their share of trolleys / checked bags
  transfer: number;
  hotel: number;
  stay: HotelOption | null; // where this friend sleeps: their own pick, else the group's hotel
  pass: SkiPassOption | null;
  skiPass: number;
  quote: RentalQuote | null; // null = no stores entered yet
  rental: number;
  lessonLines: LessonLine[];
  lessons: number;
  expenseLines: { expense: Expense; amount: Range }[];
  expenses: Range;
  total: Range;
  budget: number;
  overBy: number; // > 0 when even the low estimate is over budget
  mayExceed: boolean; // the high estimate is over budget
}

export interface Combo {
  id: string;
  airport: string; // resort-side airport the group lands at
  leaveAirport: string; // and flies home from (another one = a transfer at each end)
  outbound: FlightOption | null;
  ret: FlightOption | null;
  transfer: TransferOption | null; // from the airport you land at (both ways when it also covers the way home)
  transferBack: TransferOption | null; // to the airport you fly home from, when `transfer` doesn't take you there
  hotel: HotelOption | null;
  costs: FriendCost[];
  groupTotal: Range;
  perPerson: Range; // average per person
  /** Average per-person split, for the stacked bar. */
  parts: { flight: number; transfer: number; hotel: number; liftPass: number; extras: number };
  /** Some category has no option entered yet. */
  incomplete: boolean;
}

export const comboId = (o: FlightOption | null, r: FlightOption | null, t: TransferOption | null, h: HotelOption | null, back: TransferOption | null = null) =>
  [o?.id ?? '-', r?.id ?? '-', t?.id ?? '-', h?.id ?? '-', ...(back ? [back.id] : [])].join('|');

/** Estimated fuel cost for one vehicle. */
export const gasPerVehicle = (t: TransferOption) => (t.gas ? (t.gas.km * t.gas.litersPer100 * t.gas.pricePerLiter) / 100 : 0);

export const vehiclesNeeded = (t: TransferOption, people: number) => Math.ceil(people / Math.max(1, t.vehicleCapacity));

export function transferPerPerson(t: TransferOption, people: number): number {
  const vehicles = vehiclesNeeded(t, people);
  const gas = (vehicles * gasPerVehicle(t)) / people; // every car's fuel, split between everyone
  if (t.pricing === 'per-person') return t.price + gas;
  return (vehicles * t.price) / people + gas;
}

/** A transfer's cost per person for `legs` directions (2 = there and back). */
export const transferCost = (t: TransferOption, people: number, legs: 1 | 2) =>
  t.route === 'arrive' || t.route === 'depart' ? transferPerPerson(t, people)
  : t.route === 'round' ? transferPerPerson(t, people) * (legs / 2)
  : transferPerPerson(t, people) * (t.oneWay ? legs : legs / 2);

/** The airport a transfer picks you up at on the way to the resort (null: it only goes home). */
export const transferThere = (t: TransferOption) => (t.route === 'depart' ? null : t.airport);
/** The airport a transfer drops you at on the way home (null: it only goes to the resort). */
export const transferHome = (t: TransferOption) => (t.route === 'arrive' ? null : t.route === 'round' ? t.returnAirport || t.airport : t.airport);
/** One transfer that takes the group there from `land` and home to `leave`. */
export const coversBoth = (t: TransferOption, land: string, leave: string) => t.route !== 'arrive' && t.route !== 'depart' && transferThere(t) === land && transferHome(t) === leave;

/** Transfer choices for landing at `land` and flying home from `leave`: one that covers both ways, or one each way. */
export function transferPairs(transfers: TransferOption[], land: string, leave: string): [TransferOption | null, TransferOption | null][] {
  const both = transfers.filter((t) => coversBoth(t, land, leave));
  const there = transfers.filter((t) => transferThere(t) === land && !coversBoth(t, land, leave));
  const home = transfers.filter((t) => transferHome(t) === leave && !coversBoth(t, land, leave));
  const complete: [TransferOption | null, TransferOption | null][] = [
    ...both.map((t): [TransferOption, null] => [t, null]),
    ...there.flatMap((a) => home.filter((b) => b.id !== a.id).map((b): [TransferOption, TransferOption] => [a, b])),
  ];
  if (complete.length) return complete;
  // nothing gets you both ways yet: show what there is
  const partial: [TransferOption | null, TransferOption | null][] = [...there.map((a): [TransferOption, null] => [a, null]), ...home.map((b): [null, TransferOption] => [null, b])];
  return partial.length ? partial : [[null, null]];
}

/** What a combination's transfers cost each person. */
export function comboTransferCost(transfer: TransferOption | null, back: TransferOption | null, people: number, land: string, leave: string): number {
  if (transfer && coversBoth(transfer, land, leave) && !back) return transferCost(transfer, people, 2);
  return (transfer ? transferCost(transfer, people, 1) : 0) + (back ? transferCost(back, people, 1) : 0);
}

/** The combination has a way to the resort and a way home. */
export const transfersComplete = (c: Pick<Combo, 'transfer' | 'transferBack' | 'airport' | 'leaveAirport'>) =>
  Boolean(c.transfer && (c.transferBack || coversBoth(c.transfer, c.airport, c.leaveAirport)));

export function hotelPerPerson(h: HotelOption, people: number, nights: number): number {
  const stay = h.per === 'stay' ? h.price : h.price * nights; // per room or per person, for the whole stay
  if (h.pricing === 'per-person') return stay;
  const rooms = Math.ceil(people / Math.max(1, h.roomCapacity));
  return (rooms * stay) / people;
}

/** Vacation days for per-day expenses: arrival and departure days both count. */
export const vacationDaysOf = (trip: PricedTrip) => (trip.dates ? nightsOf(trip.dates) + 1 : 1);

export const passPrice = (p: SkiPassOption, skiDays: number) => (p.basis === 'per-day' ? p.price * skiDays : p.price);

/** The friend's chosen pass; by default the cheapest option. */
export function passFor(trip: PricedTrip, friendId: string): SkiPassOption | null {
  const choice = trip.passChoice[friendId];
  if (choice === 'none') return null;
  const chosen = trip.skiPasses.find((p) => p.id === choice);
  if (chosen) return chosen;
  const days = skiDaysOf(trip.dates);
  return [...trip.skiPasses].sort((a, b) => passPrice(a, days) - passPrice(b, days))[0] ?? null;
}

/** Price keys of everything a friend needs to rent. Snowboarders rent a board and snowboard boots. */
export function gearKeys(f: WinterFriend): GearPriceKey[] {
  const board = f.sport === 'snowboard';
  return [
    ...(f.gear.equipment ? [(board ? `snowboard:${f.gear.equipment}` : `equipment:${f.gear.equipment}`) as GearPriceKey] : []),
    ...f.gear.pieces.map((p): GearPriceKey => (p === 'goggles' && f.gear.glasses ? 'goggles-otg' : p === 'boots' && board ? 'snowboard-boots' : p)),
  ];
}

/** The ski key a snowboard key had one price with, in stores entered before they were priced apart. */
export const skiKeyOf = (key: GearPriceKey): GearPriceKey | undefined =>
  key === 'snowboard-boots' ? 'boots' : key.startsWith('snowboard:') ? (key.replace('snowboard:', 'equipment:') as GearPriceKey) : undefined;

/** A store's price for an item. Over-glasses goggles default to the goggles price; older stores price snowboards like skis. */
export const itemPrice = (shop: RentalShop, key: GearPriceKey) => {
  if (shop.prices[key] !== undefined) return shop.prices[key];
  if (key === 'goggles-otg') return shop.prices.goggles;
  const ski = skiKeyOf(key);
  return ski && !shop.boardPrices ? shop.prices[ski] : undefined;
};

/** An older store as the store form opens it: snowboard prices copied from the skis, ready to change. */
export function withBoardPrices(shop: RentalShop): RentalShop {
  if (shop.boardPrices) return shop;
  const prices = { ...shop.prices };
  for (const key of Object.keys(prices) as GearPriceKey[]) {
    const board = key === 'boots' ? 'snowboard-boots' : key.startsWith('equipment:') ? (key.replace('equipment:', 'snowboard:') as GearPriceKey) : null;
    if (board && prices[board] === undefined) prices[board] = prices[key];
  }
  return { ...shop, prices, boardPrices: true };
}

/** What an item priced 0 comes with: boots and helmets with a ski pack, an outfit's pants with its jacket. Empty = with any other item. */
const INCLUDED_WITH: Record<GearSlot, GearSlot[]> = { equipment: ['boots'], boots: ['equipment'], helmet: ['equipment'], jacket: ['pants'], pants: ['jacket'], goggles: [], gloves: [] };

/** Whether a store only gives an item along with something else (its price is 0). */
export const isIncluded = (shop: RentalShop, key: GearPriceKey) => itemPrice(shop, key) === 0;

/**
 * What an item costs at a store next to the other items rented there (undefined = they can't get it).
 * A price of 0 means it's included with something else, so it isn't on offer by itself.
 */
export function rentalPrice(shop: RentalShop, key: GearPriceKey, rented: GearPriceKey[]): number | undefined {
  const price = itemPrice(shop, key) ?? undefined;
  if (price !== 0) return price;
  const withSlots = INCLUDED_WITH[slotOf(key)];
  return rented.some((k) => k !== key && (!withSlots.length || withSlots.includes(slotOf(k))) && (itemPrice(shop, k) ?? 0) > 0) ? 0 : undefined;
}

/** Gear rental at one store. */
export function shopQuote(shop: RentalShop, f: WinterFriend, skiDays: number): ShopQuote {
  const mult = shop.basis === 'per-day' ? skiDays : 1;
  const missing: GearPriceKey[] = [];
  let rental = 0;
  const keys = gearKeys(f);
  for (const key of keys) {
    const p = rentalPrice(shop, key, keys);
    if (p === undefined) missing.push(key);
    else rental += p * mult;
  }
  return { shop, rental, missing };
}

/** Which of a rider's items a price key is for. */
export const slotOf = (key: GearPriceKey): GearSlot =>
  key.startsWith('equipment:') || key.startsWith('snowboard:') ? 'equipment'
  : key === 'snowboard-boots' ? 'boots' : key === 'goggles-otg' ? 'goggles' : (key as GearPiece);

/** A rider's items from one store, as a rental. */
function oneStore(q: ShopQuote, f: WinterFriend, skiDays: number): RentalQuote {
  const items = gearKeys(f).filter((k) => !q.missing.includes(k)).map((key) => ({ key, shop: q.shop, price: itemPrice(q.shop, key)! * (q.shop.basis === 'per-day' ? skiDays : 1) }));
  return { rental: q.rental, missing: q.missing, items, shops: [q.shop] };
}

/** A rider's items, each from the store picked for it. Items without a pick are missing: nothing is picked for them. */
export function splitQuote(stores: RentalShop[], f: WinterFriend, skiDays: number, picks: Partial<Record<GearSlot, string>> = {}): RentalQuote {
  const keys = gearKeys(f);
  const at = (key: GearPriceKey) => stores.find((s) => s.id === picks[slotOf(key)]);
  const items = keys.flatMap((key): RentedItem[] => {
    const shop = at(key);
    const price = shop && rentalPrice(shop, key, keys.filter((k) => at(k) === shop));
    return shop && price !== undefined ? [{ key, shop, price: price * (shop.basis === 'per-day' ? skiDays : 1) }] : [];
  });
  const count = (s: RentalShop) => items.filter((i) => i.shop === s).length;
  const shops = [...new Set(items.map((i) => i.shop))].sort((a, b) => count(b) - count(a)); // the main store first
  return { split: true, shops, items, missing: keys.filter((k) => !items.some((i) => i.key === k)), rental: items.reduce((sum, i) => sum + i.price, 0) };
}

/** The stores that rent an item, cheapest first, then the ones that only include it with something else. */
export const itemOffers = (stores: RentalShop[], key: GearPriceKey, skiDays: number): RentedItem[] =>
  stores.flatMap((shop) => {
    const p = itemPrice(shop, key);
    return p === undefined || p === null ? [] : [{ key, shop, price: p * (shop.basis === 'per-day' ? skiDays : 1) }];
  }).sort((a, b) => Number(a.price === 0) - Number(b.price === 0) || a.price - b.price);

/** Whether a rider rents from more than one store by choice. */
export const splitsRental = (trip: PricedTrip, friendId: string) => trip.shopChoice[friendId] === 'split';

/** Whether a store lists any rental prices. Ski schools that only teach don't. */
export const rentsGear = (shop: RentalShop) => Object.values(shop.prices).some((p) => p !== undefined && p !== null);

/** The stores in the rental comparison: all that rent gear, minus those taken out (never all of them). */
export function comparedStores(shops: RentalShop[]): RentalShop[] {
  const renting = shops.filter(rentsGear);
  const compared = renting.filter((s) => !s.notCompared);
  return compared.length ? compared : renting;
}

const betterQuote = (a: ShopQuote, b: ShopQuote) => a.missing.length - b.missing.length || a.rental - b.rental;

/**
 * Stores left out of the comparison that would rent a rider the same items (or more) for less than
 * the best store in it, biggest saving first.
 */
export function cheaperLeftOut(shops: RentalShop[], riders: WinterFriend[], skiDays: number): { shop: RentalShop; riderIds: string[]; saving: number }[] {
  const compared = comparedStores(shops);
  const best = new Map(riders.map((f) => [f.id, compared.map((s) => shopQuote(s, f, skiDays)).sort(betterQuote)[0]]));
  return shops
    .filter((s) => rentsGear(s) && !compared.includes(s))
    .map((shop) => {
      const wins = riders.flatMap((f) => {
        const b = best.get(f.id)!;
        const q = shopQuote(shop, f, skiDays);
        // under half a unit would show as "0 less"
        return q.missing.length <= b.missing.length && b.rental - q.rental >= 0.5 ? [{ id: f.id, saving: b.rental - q.rental }] : [];
      });
      return { shop, riderIds: wins.map((w) => w.id), saving: wins.reduce((s, w) => s + w.saving, 0) };
    })
    .filter((x) => x.riderIds.length)
    .sort((a, b) => b.saving - a.saving);
}

/**
 * What the friend rents and where: at their chosen store, or split between stores when that was chosen.
 * Without a choice it's the cheapest single store that has everything they need. When no store does,
 * nothing is picked for them: `shops` is empty and nothing is counted until someone chooses.
 * Only stores in the comparison count, except for a store picked for one item. Null when no store lists rental prices.
 */
export function quoteFor(trip: PricedTrip, f: WinterFriend): RentalQuote | null {
  const days = skiDaysOf(trip.dates);
  if (splitsRental(trip, f.id)) return trip.shops.some(rentsGear) ? splitQuote(trip.shops, f, days, trip.shopSplit?.[f.id]) : null;
  const quotes = comparedStores(trip.shops).map((s) => shopQuote(s, f, days));
  if (!quotes.length) return null;
  const pick = quotes.find((q) => q.shop.id === trip.shopChoice[f.id]) ?? quotes.sort(betterQuote).find((q) => !q.missing.length);
  return pick ? oneStore(pick, f, days) : { rental: 0, missing: gearKeys(f), items: [], shops: [] };
}

/** No store picked for a rider: none has everything they need, so it's up to the group. */
export const needsStore = (q: RentalQuote | null | undefined): boolean => Boolean(q && !q.split && !q.shops.length);

/** "Alpha doesn’t rent", for a rider's missing items; "No store picked for" when they split. */
export const missingFrom = (q: RentalQuote) => (q.split ? 'No store picked for' : `${q.shops[0]?.name} doesn’t rent`);

/** Riders who attend a lesson (assigned and going on the vacation). */
export const lessonRiders = (l: LessonOffer, attendeeIds: string[]) => l.friendIds.filter((id) => attendeeIds.includes(id));

/** A private lesson's price for the whole lesson (per day, or for the course) with this many riders. */
export function privateTotal(l: LessonOffer, riders = 1): number {
  if (l.tiers?.length) {
    const tiers = [...l.tiers].sort((a, b) => a.upTo - b.upTo);
    return (tiers.find((t) => riders <= t.upTo) ?? tiers[tiers.length - 1]).price;
  }
  return l.total ?? l.pricePerPerson * Math.max(1, l.people);
}

/** The most riders a lesson takes: its own limit, else its largest priced group. Null = no limit given. */
export const lessonMax = (l: LessonOffer): number | null =>
  l.maxPeople || (l.type === 'private' && l.tiers?.length ? Math.max(...l.tiers.map((t) => t.upTo)) : null);

/** How many times a lesson's price is paid: once for a course, else once per day. */
export const lessonTimes = (l: LessonOffer) => (l.per === 'course' ? 1 : l.dates.length);

/** One rider's price for a lesson, per day or for the course. */
export const lessonEach = (l: LessonOffer, riders: number) => (l.type === 'group' ? l.pricePerPerson : privateTotal(l, riders) / riders);

/**
 * What each attending rider pays for a lesson. Group: the per-person price.
 * Private: the whole lesson's price, split between whoever attends.
 * Prices on request are unknown, so they count as zero and are flagged where totals show.
 */
export const lessonShare = (l: LessonOffer, riders: number): number =>
  !riders || l.priceType === 'request' ? 0 : lessonEach(l, riders) * lessonTimes(l);

export interface LessonLine {
  lesson: LessonOffer;
  shop: RentalShop;
  amount: number;
}

/** Every rider's lessons across all of the trip's stores. */
export function lessonLines(trip: PricedTrip): Map<string, LessonLine[]> {
  const lines = new Map<string, LessonLine[]>();
  for (const shop of trip.shops) {
    for (const lesson of shop.lessons) {
      const riders = lessonRiders(lesson, trip.attendeeIds);
      const amount = lessonShare(lesson, riders.length);
      for (const id of riders) lines.set(id, [...(lines.get(id) ?? []), { lesson, shop, amount }]);
    }
  }
  return lines;
}

/** What one friend pays for an expense (zero if they're not part of it). */
export function expenseShare(e: Expense, friendId: string, attendeeIds: string[], days: number): Range {
  const people = (e.friendIds ?? attendeeIds).filter((id) => attendeeIds.includes(id));
  if (!people.includes(friendId)) return range(0);
  const amount = scaleRange(e.amount, e.per === 'day' ? days : 1);
  return e.split === 'shared' ? scaleRange(amount, 1 / people.length) : amount;
}

/** The flight a friend takes on a leg: their own choice, else the group's default. */
function legFlight(trip: PricedTrip, friendId: string, leg: Leg, groupDefault: FlightOption | null): FlightOption | null {
  const choice = trip.flightChoice[friendId]?.[leg];
  if (choice === 'none') return null;
  return trip.flights.find((f) => f.id === choice && f.direction === leg) ?? groupDefault;
}

/**
 * Splits each bag's price between its owners, per leg. A shared bag is priced on the flight of
 * the first owner taking that leg and split between the owners on that leg.
 */
function luggageShares(trip: PricedTrip, legs: Map<string, Record<Leg, FlightOption | null>>): Map<string, number> {
  const shares = new Map<string, number>();
  for (const bag of trip.luggage) {
    for (const leg of ['outbound', 'return'] as Leg[]) {
      const flying = bag.friendIds.filter((id) => legs.get(id)?.[leg]);
      if (!flying.length) continue;
      const flight = legs.get(flying[0])![leg]!;
      const price = bag.type === 'trolley' ? flight.trolleyPrice : flight.checkedPrice;
      for (const id of flying) shares.set(id, (shares.get(id) ?? 0) + price / flying.length);
    }
  }
  return shares;
}

/**
 * Every combination of the group's default departure × return flight × transfer × hotel.
 * Transfers must serve the airport the group lands at. Personal flight choices, luggage,
 * ski passes, rental shops and expenses are applied per friend on top. A category with
 * no options yet still produces combos (marked incomplete) so partial data is visible.
 */
export function buildCombos(trip: PricedTrip, friends: WinterFriend[]): Combo[] {
  const going = friends.filter((f) => trip.attendeeIds.includes(f.id));
  const people = Math.max(1, going.length);
  const nights = nightsOf(trip.dates);
  const skiDays = skiDaysOf(trip.dates);
  const days = vacationDaysOf(trip);

  // once the group has selected a hotel, it's the only one combined (riders can still pick another)
  const selectedHotel = trip.hotels.find((h) => h.id === trip.selectedHotelId);
  const hotels = selectedHotel ? [selectedHotel] : trip.hotels;
  const outs = trip.flights.filter((f) => f.direction === 'outbound');
  const rets = trip.flights.filter((f) => f.direction === 'return');
  if (!outs.length && !rets.length) return [];

  // per-friend costs that don't depend on the combination
  const lessonsByFriend = lessonLines(trip);
  const fixed = new Map(
    going.map((f) => {
      const pass = passFor(trip, f.id);
      const quote = quoteFor(trip, f);
      const lessons = lessonsByFriend.get(f.id) ?? [];
      const expenseLines = trip.expenses
        .map((expense) => ({ expense, amount: expenseShare(expense, f.id, trip.attendeeIds, days) }))
        .filter((l) => l.amount.max > 0);
      return [f.id, {
        pass,
        skiPass: pass ? passPrice(pass, skiDays) : 0,
        quote,
        rental: quote?.rental ?? 0,
        lessonLines: lessons,
        lessons: lessons.reduce((s, l) => s + l.amount, 0),
        expenseLines,
        expenses: expenseLines.reduce((s, l) => addRange(s, l.amount), range(0)),
      }];
    }),
  );

  const combos: Combo[] = [];
  for (const outbound of outs.length ? outs : [null]) {
    for (const ret of rets.length ? rets : [null]) {
      const airport = (outbound ?? ret)!.airport;
      const leaveAirport = ret?.airport ?? airport;
      for (const [transfer, transferBack] of transferPairs(trip.transfers, airport, leaveAirport)) {
        for (const hotel of hotels.length ? hotels : [null]) {
          const legs = new Map(going.map((f) => [f.id, {
            outbound: legFlight(trip, f.id, 'outbound', outbound),
            return: legFlight(trip, f.id, 'return', ret),
          }]));
          const bags = luggageShares(trip, legs);
          const transferPP = comboTransferCost(transfer, transferBack, people, airport, leaveAirport);
          // everyone sleeps at the group's hotel unless they picked another (or none)
          const stays = new Map(going.map((f) => {
            const pick = trip.hotelChoice?.[f.id];
            return [f.id, pick === 'none' ? null : trip.hotels.find((h) => h.id === pick) ?? hotel] as const;
          }));
          const guests = (h: HotelOption) => Math.max(1, [...stays.values()].filter((s) => s?.id === h.id).length);

          const costs: FriendCost[] = going.map((f) => {
            const l = legs.get(f.id)!;
            const x = fixed.get(f.id)!;
            const flights = (l.outbound?.pricePerPerson ?? 0) + (l.return?.pricePerPerson ?? 0);
            const luggage = bags.get(f.id) ?? 0;
            const stay = stays.get(f.id) ?? null;
            const hotelPP = stay ? hotelPerPerson(stay, guests(stay), nights) : 0;
            const certain = flights + luggage + transferPP + hotelPP + x.skiPass + x.rental + x.lessons;
            const total = addRange(range(certain), x.expenses);
            return {
              friendId: f.id,
              outbound: l.outbound,
              ret: l.return,
              flights,
              luggage,
              transfer: transferPP,
              hotel: hotelPP,
              stay,
              pass: x.pass,
              skiPass: x.skiPass,
              quote: x.quote,
              rental: x.rental,
              lessonLines: x.lessonLines,
              lessons: x.lessons,
              expenseLines: x.expenseLines,
              expenses: x.expenses,
              total,
              budget: f.budget,
              overBy: f.budget > 0 ? Math.max(0, total.min - f.budget) : 0,
              mayExceed: f.budget > 0 && total.max > f.budget,
            };
          });

          const groupTotal = costs.reduce((s, c) => addRange(s, c.total), range(0));
          const avg = (fn: (c: FriendCost) => number) => costs.reduce((s, c) => s + fn(c), 0) / people;
          combos.push({
            id: comboId(outbound, ret, transfer, hotel, transferBack),
            airport,
            leaveAirport,
            outbound,
            ret,
            transfer,
            transferBack,
            hotel,
            costs,
            groupTotal,
            perPerson: scaleRange(groupTotal, 1 / people),
            parts: {
              flight: avg((c) => c.flights + c.luggage),
              transfer: avg((c) => c.transfer),
              hotel: avg((c) => c.hotel),
              liftPass: avg((c) => c.skiPass),
              extras: avg((c) => c.rental + c.lessons + (c.expenses.min + c.expenses.max) / 2),
            },
            incomplete: !outbound || !ret || !transfersComplete({ transfer, transferBack, airport, leaveAirport }) || !hotel,
          });
        }
      }
    }
  }
  return combos;
}

export const withinEveryonesBudget = (combo: Combo) => combo.costs.every((c) => c.overBy === 0);
