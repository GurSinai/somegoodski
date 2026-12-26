// ISO date string, e.g. "2027-01-14"
export type ISODate = string;

export type SkillLevel = 'never' | 'beginner' | 'intermediate' | 'advanced' | 'expert';
export type Sport = 'ski' | 'snowboard' | 'both';
export type LessonType = 'group' | 'private';
export type Currency = 'ILS' | 'USD' | 'EUR';

/** What a rider would like; actual lessons are assigned per ski store on each resort. */
export interface Lessons {
  wanted: boolean;
  type: LessonType;
  days: number;
}

export type GearTier = 'basic' | 'intermediate' | 'advanced' | 'offpiste';
/** Rentable items that have no tiers. */
export type GearPiece = 'boots' | 'helmet' | 'gloves' | 'jacket' | 'pants' | 'goggles';

/** What a friend needs to rent. `equipment: null` = brings their own skis / snowboard. */
export interface GearNeeds {
  equipment: GearTier | null; // skis or snowboard, whichever they ride
  pieces: GearPiece[];
  glasses?: boolean; // wears glasses: rented goggles must fit over them (OTG)
}

/** Choices you still need to ask a rider about. Until then the current choice is the guess used for prices. */
export type AskTopic = 'sport' | 'skill' | 'equipment' | 'pieces' | 'lessons';

/** A friend's profile, shared across winters. */
export interface Friend {
  id: string;
  name: string;
  color: string;
  skillLevel: SkillLevel;
  sport: Sport;
  gear: GearNeeds;
  lessons: Lessons;
  ask?: AskTopic[]; // marked “?”: need to ask
  defaultBudget: number; // pre-fills the budget when the friend joins a new winter
  defaultBudgetCurrency: Currency;
  notes: string;
}

export interface DateRange {
  start: ISODate;
  end: ISODate; // inclusive: departure day
}

/** A friend's data for one winter. Shared by every vacation in that winter. */
export interface WinterParticipant {
  friendId: string;
  availability: ISODate[];
  budget: number; // total per-vacation budget
  budgetCurrency: Currency;
}

export interface Winter {
  id: string;
  year: number; // the year the season ends, e.g. 2027 for Dec 2026 – Apr 2027
  start: ISODate;
  end: ISODate;
  participants: WinterParticipant[];
  createdAt: string;
}

export type VacationStatus = 'planning' | 'decided' | 'booked';

/** A trolley or checked bag. One owner = personal; several = shared, cost split between them. */
export interface LuggageItem {
  id: string;
  type: 'trolley' | 'checked';
  friendIds: string[];
  shared?: boolean; // created as a shared bag (kept in the shared list even with one owner)
}

/**
 * Someone a collaborator added to a shared vacation. They live only in that vacation: never in
 * your roster or the general Dates page. Either collaborator can edit them.
 */
export interface VacationGuest {
  id: string; // the friend id on the collaborator's side
  profile: Omit<Friend, 'id'>;
  availability: ISODate[];
  budget: number;
  budgetCurrency: Currency;
  addedBy: string; // the collaborator's planner id
  addedByName: string;
}

/**
 * A concrete getaway within a winter: people, comparing candidate trips. Each trip is a resort on
 * its own dates; `dates` are the ones the vacation was planned around, the default for new trips.
 */
export interface Vacation {
  id: string;
  winterId: string;
  name: string;
  dates: DateRange | null;
  attendeeIds: string[];
  status: VacationStatus;
  selectedTripId: string | null;
  luggage: LuggageItem[]; // anyone without an item travels with a backpack only
  guests: VacationGuest[]; // people a collaborator added (also listed in attendeeIds)
  plannerNote?: string; // the planner's summary, printed near the top of the PDFs
  showcase?: ShowcaseSettings; // the full-screen reveal of the chosen plan
  createdAt: string;
}

/**
 * How the vacation's Showcase looks. Images are links, or "local:<id>" for files uploaded on this
 * device (kept in the browser, not synced: videos and photos are too big for the account).
 */
export interface ShowcaseSettings {
  video: 'home' | 'file' | 'youtube'; // the site's own videos, an uploaded file, or a YouTube video
  youtube?: string; // link or id
  videoName?: string; // the uploaded file's name
  music?: 'epic' | 'file' | 'video' | 'none'; // the built-in score (default), an uploaded track, the video's own sound, or silence
  musicName?: string; // an older upload's name (kept on that device only)
  musicFile?: MusicFile; // the uploaded track
  slideSeconds?: number; // how long each slide stays before the show moves on (default 12)
  mapImage?: string; // instead of the resort's trail map
  hotelPin?: { x: number; y: number }; // where we sleep: % across and down the map
  hotelPhotos?: string[];
  logos?: Record<string, string>; // airline name → logo, when the automatic one is wrong
}

/** An uploaded music track: kept in the browser, and in the planner's account to reach their other devices. */
export interface MusicFile {
  id: string;
  name: string;
  size: number;
  pieces?: number; // set once it's saved to the account
}

export interface Airport {
  iata: string;
  name: string;
  city: string;
  country: string;
}

export interface ResortAirport {
  iata: string;
  distanceKm: number;
  driveTimeMin: number;
}

export interface ResortInfo {
  altitudeBase?: number;
  altitudeTop?: number;
  pisteKm?: number;
  lifts?: number;
  levels?: { beginner?: number; intermediate?: number; advanced?: number }; // % of pistes
  skiArea?: string;
  website?: string; // where the facts come from (skiresort.com for indexed resorts)
  officialSite?: string; // the resort's own website; empty = the bundled one (src/data/officialSites.ts)
  notes?: string;
}

export interface Resort {
  id: string;
  indexSlug?: string; // key into the bundled skiresort.com index (src/data/resortIndex.ts)
  name: string;
  country: string;
  region: string;
  info: ResortInfo;
  airports: ResortAirport[];
}

export type Leg = 'outbound' | 'return';

export interface FlightOption {
  id: string;
  direction: Leg;
  airport: string; // IATA of the resort-side airport (arrival for outbound, departure for return)
  airline: string;
  homeCity: string; // the other end, e.g. "TLV"
  date?: ISODate; // take-off day
  departTime?: string; // "06:10" local time
  arriveTime?: string; // "09:45"; earlier than take-off = the next day
  when: string; // older flights: free text, e.g. "Sat 9 Jan 06:10 → 09:45"
  currency: Currency; // of every price on this option (same for all options below)
  pricePerPerson: number; // with a backpack only
  trolleyPrice: number; // per trolley
  checkedPrice: number; // per checked bag
  link: string;
  notes: string;
}

export type TransferType = 'shuttle' | 'private' | 'train' | 'rental-car' | 'bus' | 'other';

/**
 * Which way a transfer goes. `round`: airport → resort and back (to `returnAirport` when set);
 * `arrive`: airport → resort only; `depart`: resort → airport only.
 */
export type TransferRoute = 'round' | 'arrive' | 'depart';

export interface TransferOption {
  id: string;
  airport: string; // IATA: where it picks you up (round, arrive) or drops you off (depart)
  type: TransferType;
  provider: string;
  pricing: 'per-person' | 'per-vehicle';
  currency: Currency;
  price: number; // round trip for `round`, one way for `arrive` / `depart`
  route?: TransferRoute; // missing = an older transfer: both ways at `airport`, one-way price when `oneWay`
  returnAirport?: string; // round trips that drop you at another airport on the way home
  oneWay?: boolean; // older transfers only
  vehicleCapacity: number; // seats per vehicle: splits per-vehicle prices and gas
  gas?: GasEstimate; // rental cars: fuel on top of the rental price
  link: string;
  notes: string;
}

/** Fuel for one car: km × litres/100 km × price per litre (in the transfer's currency). */
export interface GasEstimate {
  km: number; // total driving, e.g. airport ↔ resort round trip
  litersPer100: number;
  pricePerLiter: number;
}

export type StayType = 'dorm' | 'apartment' | 'hotel';

/**
 * A photo of a hotel. The image itself is kept in this browser and, when you're signed in, in your
 * account (see lib/hotelPhotos), so the vacation data only carries its id.
 */
export interface HotelPhoto {
  id: string;
  pieces?: number; // set once it's saved to the account
}

export interface HotelOption {
  id: string;
  name: string;
  town?: string; // where it is, e.g. "Val d'Isère": stores and lessons in the same town are highlighted
  currency: Currency;
  price: number;
  per: 'night' | 'stay'; // a nightly rate, or the total for the whole stay
  pricing: 'per-room' | 'per-person';
  roomCapacity: number; // used when pricing is per-room
  type: StayType;
  rating: number | null; // stars, 1–5
  skiInOut: boolean;
  walkable: boolean; // within walking distance of a lift; otherwise you drive (or take the ski bus)
  liftMin: number; // minutes to the lift: on foot when walkable, by car otherwise
  link: string;
  notes: string;
  photos?: HotelPhoto[];
}

export type PriceBasis = 'whole-stay' | 'per-day'; // per-day = × ski days

/** e.g. "Local area" vs "Full area incl. expert zones". */
export interface SkiPassOption {
  id: string;
  name: string;
  basis: PriceBasis;
  currency: Currency;
  price: number; // per person
  notes: string;
}

/** Price keys a shop can list: "equipment:intermediate", "boots", "helmet", … */
export type GearPriceKey =
  | `equipment:${GearTier}` // skis (older stores: skis or snowboard)
  | `snowboard:${GearTier}`
  | GearPiece // 'boots' = ski boots
  | 'snowboard-boots'
  | 'goggles-otg'; // goggles that fit over glasses

/** One kind of gear a rider rents, whatever their level, sport or goggles: `equipment` = skis or snowboard. */
export type GearSlot = 'equipment' | GearPiece;

/** A private lesson's price when up to this many riders share it. */
export interface LessonTier {
  upTo: number;
  price: number;
}

/**
 * A lesson a ski store offers. Group lessons cost each rider the per-person price.
 * A private lesson has one price for the whole lesson, split between whoever is
 * assigned, so friends can share one. Fields marked optional are missing on older lessons.
 */
export interface LessonOffer {
  id: string;
  type: LessonType;
  dates: ISODate[]; // lesson days
  people: number; // private only: how many riders the price is for
  pricePerPerson: number; // group: per rider, in the store's currency
  total?: number; // private: the whole lesson, split between its riders (older lessons: pricePerPerson × people)
  tiers?: LessonTier[]; // private: prices by group size, used instead of `total`
  per?: 'day' | 'course'; // course = one price for all its days (missing = day)
  priceType?: 'exact' | 'from' | 'request'; // from = "from €…", request = the school quotes it (missing = exact)
  hours?: number; // length of a session
  time?: string; // e.g. "9:00–12:00"
  maxPeople?: number; // most riders the school takes
  level: SkillLevel | null;
  town?: string; // where the lesson meets, when it isn't the store's town
  friendIds: string[]; // riders attending
  notes: string;
}

/** A ski store: gear rental prices plus the lessons it offers. */
export interface RentalShop {
  id: string;
  name: string;
  basis: PriceBasis;
  currency: Currency;
  prices: Partial<Record<GearPriceKey, number>>; // missing = not offered, 0 = only included with something else (boots in a ski pack)
  boardPrices?: boolean; // snowboards are priced apart (older stores had one price for skis or snowboard)
  notCompared?: boolean; // taken out of the rental comparison, so nobody is sent there by default
  lessons: LessonOffer[];
  link: string; // the store's website
  map?: string; // where it is: a Google Maps link, or an address to look up there
  town?: string; // the town it's in, e.g. "Tignes le Lac": compared with the hotel's town
  notes: string;
}

/** A price that may be a range, e.g. food €30–50 a day. */
export interface Range {
  min: number;
  max: number;
}

export interface Expense {
  id: string;
  name: string;
  split: 'shared' | 'individual'; // shared = total split between people; individual = each pays the amount
  currency: Currency;
  amount: Range;
  per: 'trip' | 'day'; // day = × vacation days (nights + 1)
  friendIds: string[] | null; // null = everyone going
  notes: string;
}

/** A friend's own choice for one leg: a specific flight, or 'none' (not flying with the group). */
export type LegChoice = string | 'none';

/** A candidate resort for a vacation, with its price options. */
export interface Trip {
  id: string;
  vacationId: string;
  resortId: string;
  name: string;
  dates: DateRange | null; // prices change with the dates, so every trip has its own
  flights: FlightOption[];
  transfers: TransferOption[];
  hotels: HotelOption[];
  /** The hotel the group decided on: the comparison then only uses it. null = still comparing. */
  selectedHotelId?: string | null;
  skiPasses: SkiPassOption[];
  shops: RentalShop[];
  expenses: Expense[];
  /** Per-friend overrides of the group's default flights. */
  flightChoice: Record<string, Partial<Record<Leg, LegChoice>>>;
  /** Per-friend ski pass (option id or 'none'); missing = cheapest option. */
  passChoice: Record<string, string>;
  /** Per-friend hotel (option id or 'none'); missing = the group's hotel. */
  hotelChoice?: Record<string, string>;
  /** Per-friend rental shop, or 'split' to rent from several; missing = the cheapest shop that has everything they need, if there is one. */
  shopChoice: Record<string, string>;
  /** For friends who split: the shop picked for an item (missing = not picked yet). */
  shopSplit?: Record<string, Partial<Record<GearSlot, string>>>;
  selectedComboId: string | null;
  createdAt: string;
}

/** A friend as seen in a winter: profile + that winter's availability and budget (in the display currency). */
export type WinterFriend = Friend & { availability: ISODate[]; budget: number };

/** Someone going on a vacation: one of your friends, or a collaborator's guest (`guest` set). */
export type VacationPerson = WinterFriend & { guest?: { addedBy: string; addedByName: string } };

/**
 * A trip with its vacation's attendees and luggage resolved and every price
 * converted to the display currency, ready for pricing.
 */
export type PricedTrip = Trip & { attendeeIds: string[]; luggage: LuggageItem[] };

/** Units of each currency per 1 EUR. */
export interface FxRates {
  rates: Record<Currency, number>;
  date: string; // as published by the rate source
  fetchedAt: string | null; // null = built-in fallback rates
}

export interface Settings {
  currency: Currency; // everything is shown converted to this
  entryCurrency: Currency; // default for newly entered prices (the last one used)
  fx: FxRates;
  activeWinterId: string | null;
}

export interface AppData {
  version: 10;
  settings: Settings;
  friends: Friend[];
  winters: Winter[];
  vacations: Vacation[];
  airports: Airport[];
  resorts: Resort[];
  trips: Trip[];
  accountUid?: string; // the account this device's copy belongs to (never exported)
}
