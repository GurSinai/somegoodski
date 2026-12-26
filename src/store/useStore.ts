import { useMemo } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  Airport, AppData, Currency, DateRange, Expense, FlightOption, Friend, GearSlot, HotelOption, ISODate, Leg, LegChoice, LuggageItem, PricedTrip,
  RentalShop, Resort, Settings, SkiPassOption, TransferOption, Trip, Vacation, VacationGuest, VacationPerson, Winter, WinterFriend, WinterParticipant,
} from '../types';
import { createInitialData, defaultSeason } from '../data/seed';
import { freeForRange } from '../lib/availability';
import { convertTrip, makeConverter, type Converter } from '../lib/fx';
import { FRIEND_COLORS, uid } from '../lib/util';
import { CURRENT_VERSION, migrate } from './migrate';

export type OptionKind = 'flights' | 'transfers' | 'hotels' | 'skiPasses' | 'shops' | 'expenses';
type OptionMap = { flights: FlightOption; transfers: TransferOption; hotels: HotelOption; skiPasses: SkiPassOption; shops: RentalShop; expenses: Expense };
type OptionOf<K extends OptionKind> = OptionMap[K];

interface Actions {
  // friend profiles (shared across winters)
  addFriend: (f: Friend, joinWinterId?: string) => string;
  updateFriend: (id: string, patch: Partial<Friend>) => void;
  removeFriend: (id: string) => void;
  // winters
  createWinter: (year: number) => string;
  updateWinter: (id: string, patch: Partial<Pick<Winter, 'start' | 'end'>>) => void;
  removeWinter: (id: string) => void;
  setActiveWinter: (id: string | null) => void;
  setInWinter: (winterId: string, friendId: string, inWinter: boolean) => void;
  updateParticipant: (winterId: string, friendId: string, patch: Partial<Omit<WinterParticipant, 'friendId'>>) => void;
  setAvailability: (winterId: string, friendId: string, days: ISODate[], available: boolean) => void;
  // vacations
  createVacation: (winterId: string, dates?: DateRange | null) => string;
  updateVacation: (id: string, patch: Partial<Vacation>) => void;
  removeVacation: (id: string) => void;
  /** A copy of the vacation with all its resorts, options and choices; returns the copy's id. */
  duplicateVacation: (id: string) => string | null;
  setLuggage: (vacationId: string, luggage: LuggageItem[]) => void;
  // people in a vacation: your friends route to the roster, guests to the vacation
  addToVacation: (vacationId: string, friendIds: string[]) => void;
  removeFromVacation: (vacationId: string, personId: string) => void;
  updateVacationPerson: (vacationId: string, personId: string, patch: Partial<Omit<Friend, 'id'>>) => void;
  setVacationBudget: (vacationId: string, personId: string, budget: number, budgetCurrency: Currency) => void;
  setVacationAvailability: (vacationId: string, personId: string, days: ISODate[], available: boolean) => void;
  // trips (candidate resorts)
  /** Dates default to the vacation's. */
  createTrip: (vacationId: string, resortId: string, dates?: DateRange | null) => string;
  updateTrip: (id: string, patch: Partial<Trip>) => void;
  removeTrip: (id: string) => void;
  saveOption: <K extends OptionKind>(tripId: string, kind: K, option: OptionOf<K>) => void;
  removeOption: (tripId: string, kind: OptionKind, optionId: string) => void;
  /** null clears the override (back to the group default). */
  setFlightChoice: (tripId: string, friendId: string, leg: Leg, choice: LegChoice | null) => void;
  setHotelChoice: (tripId: string, friendId: string, hotelId: string | null) => void;
  /** Marks the hotel the group decided on (null = back to comparing every hotel). */
  selectHotel: (tripId: string, hotelId: string | null) => void;
  setPassChoice: (tripId: string, friendId: string, passId: string | null) => void;
  /** A store, 'split' (each item where it's cheapest) or null (the cheapest store). Forgets the items' own stores. */
  setShopChoice: (tripId: string, friendId: string, shopId: string | null) => void;
  /** Rents one item at a store, splitting the friend's rental; null = not picked yet. */
  setItemShop: (tripId: string, friendId: string, slot: GearSlot, shopId: string | null) => void;
  // resorts & airports
  addResort: (r: Omit<Resort, 'id'>) => string;
  updateResort: (id: string, patch: Partial<Resort>) => void;
  removeResort: (id: string) => void;
  upsertAirport: (a: Airport) => void;
  // misc
  updateSettings: (patch: Partial<Settings>) => void;
  importData: (d: AppData) => void;
  resetAll: () => void;
}

export type Store = AppData & Actions;

export const newFriend = (existingCount: number, patch: Partial<Friend> = {}): Friend => ({
  id: uid(),
  name: '',
  color: FRIEND_COLORS[existingCount % FRIEND_COLORS.length],
  skillLevel: 'intermediate',
  sport: 'ski',
  gear: { equipment: null, pieces: [] },
  lessons: { wanted: false, type: 'group', days: 0 },
  defaultBudget: 0,
  defaultBudgetCurrency: 'ILS',
  notes: '',
  ...patch,
});

const mapById = <T extends { id: string }>(list: T[], id: string, fn: (t: T) => T) => list.map((t) => (t.id === id ? fn(t) : t));

/** Sets or (with null) removes a key. */
function withKey(rec: Record<string, string>, key: string, value: string | null): Record<string, string> {
  const next = { ...rec };
  if (value === null) delete next[key];
  else next[key] = value;
  return next;
}

const isGuest = (vacations: Vacation[], vacationId: string, personId: string) =>
  Boolean(vacations.find((v) => v.id === vacationId)?.guests.some((g) => g.id === personId));
const mapGuest = (vacations: Vacation[], vacationId: string, guestId: string, fn: (g: VacationGuest) => VacationGuest) =>
  mapById(vacations, vacationId, (v) => ({ ...v, guests: v.guests.map((g) => (g.id === guestId ? fn(g) : g)) }));

const mapParticipant = (w: Winter, friendId: string, fn: (p: WinterParticipant) => WinterParticipant): Winter => ({
  ...w,
  participants: w.participants.map((p) => (p.friendId === friendId ? fn(p) : p)),
});

export const useStore = create<Store>()(
  persist(
    (set, get) => ({
      ...createInitialData(),

      addFriend: (f, joinWinterId) => {
        set((s) => ({
          friends: [...s.friends, f],
          winters: joinWinterId
            ? mapById(s.winters, joinWinterId, (w) => ({
                ...w,
                participants: [...w.participants, { friendId: f.id, availability: [], budget: f.defaultBudget, budgetCurrency: f.defaultBudgetCurrency }],
              }))
            : s.winters,
        }));
        return f.id;
      },
      updateFriend: (id, patch) => set((s) => ({ friends: mapById(s.friends, id, (f) => ({ ...f, ...patch })) })),
      removeFriend: (id) =>
        set((s) => ({
          friends: s.friends.filter((f) => f.id !== id),
          winters: s.winters.map((w) => ({ ...w, participants: w.participants.filter((p) => p.friendId !== id) })),
          vacations: s.vacations.map((v) => ({ ...v, attendeeIds: v.attendeeIds.filter((a) => a !== id) })),
        })),

      createWinter: (year) => {
        const existing = get().winters.find((w) => w.year === year);
        if (existing) {
          set((s) => ({ settings: { ...s.settings, activeWinterId: existing.id } }));
          return existing.id;
        }
        // carry over everyone from the most recent winter; they can be removed on the People page
        const prev = [...get().winters].sort((a, b) => b.year - a.year)[0];
        const friends = get().friends;
        const ids = prev ? prev.participants.map((p) => p.friendId) : friends.map((f) => f.id);
        const winter: Winter = {
          id: uid(),
          year,
          ...defaultSeason(year),
          participants: ids.map((friendId) => {
            const f = friends.find((x) => x.id === friendId);
            return { friendId, availability: [], budget: f?.defaultBudget ?? 0, budgetCurrency: f?.defaultBudgetCurrency ?? get().settings.currency };
          }),
          createdAt: new Date().toISOString(),
        };
        set((s) => ({ winters: [...s.winters, winter], settings: { ...s.settings, activeWinterId: winter.id } }));
        return winter.id;
      },
      updateWinter: (id, patch) => set((s) => ({ winters: mapById(s.winters, id, (w) => ({ ...w, ...patch })) })),
      removeWinter: (id) =>
        set((s) => {
          const vacationIds = new Set(s.vacations.filter((v) => v.winterId === id).map((v) => v.id));
          return {
            winters: s.winters.filter((w) => w.id !== id),
            vacations: s.vacations.filter((v) => !vacationIds.has(v.id)),
            trips: s.trips.filter((t) => !vacationIds.has(t.vacationId)),
            settings: { ...s.settings, activeWinterId: s.settings.activeWinterId === id ? null : s.settings.activeWinterId },
          };
        }),
      setActiveWinter: (id) => set((s) => ({ settings: { ...s.settings, activeWinterId: id } })),
      setInWinter: (winterId, friendId, inWinter) =>
        set((s) => ({
          winters: mapById(s.winters, winterId, (w) => {
            const has = w.participants.some((p) => p.friendId === friendId);
            if (inWinter && !has) {
              const f = s.friends.find((x) => x.id === friendId);
              const p = { friendId, availability: [], budget: f?.defaultBudget ?? 0, budgetCurrency: f?.defaultBudgetCurrency ?? s.settings.currency };
              return { ...w, participants: [...w.participants, p] };
            }
            if (!inWinter && has) return { ...w, participants: w.participants.filter((p) => p.friendId !== friendId) };
            return w;
          }),
          vacations: inWinter
            ? s.vacations
            : s.vacations.map((v) => (v.winterId === winterId ? { ...v, attendeeIds: v.attendeeIds.filter((a) => a !== friendId) } : v)),
        })),
      updateParticipant: (winterId, friendId, patch) =>
        set((s) => ({ winters: mapById(s.winters, winterId, (w) => mapParticipant(w, friendId, (p) => ({ ...p, ...patch }))) })),
      setAvailability: (winterId, friendId, days, available) =>
        set((s) => ({
          winters: mapById(s.winters, winterId, (w) =>
            mapParticipant(w, friendId, (p) => {
              const next = new Set(p.availability);
              days.forEach((d) => (available ? next.add(d) : next.delete(d)));
              return { ...p, availability: [...next].sort() };
            }),
          ),
        })),

      createVacation: (winterId, dates = null) => {
        const s = get();
        const winter = s.winters.find((w) => w.id === winterId);
        const people = winter ? winterFriends(s.friends, winter, (a) => a) : []; // budgets aren't needed here
        const count = s.vacations.filter((v) => v.winterId === winterId).length;
        const vacation: Vacation = {
          id: uid(),
          winterId,
          name: `Vacation ${count + 1}`,
          dates,
          attendeeIds: dates ? freeForRange(people, dates) : people.map((f) => f.id),
          status: 'planning',
          selectedTripId: null,
          luggage: [],
          guests: [],
          createdAt: new Date().toISOString(),
        };
        set((st) => ({ vacations: [...st.vacations, vacation] }));
        return vacation.id;
      },
      updateVacation: (id, patch) => set((s) => ({ vacations: mapById(s.vacations, id, (v) => ({ ...v, ...patch })) })),
      duplicateVacation: (id) => {
        const s = get();
        const v = s.vacations.find((x) => x.id === id);
        if (!v) return null;
        const now = new Date().toISOString();
        const copy: Vacation = structuredClone({ ...v, id: uid(), name: `${v.name} (copy)`, status: 'planning' as const, createdAt: now });
        // the resorts get new ids; options inside them keep theirs (they only mean something within their trip)
        const tripIds = new Map<string, string>();
        const trips = s.trips.filter((t) => t.vacationId === id).map((t) => {
          const tripId = uid();
          tripIds.set(t.id, tripId);
          return structuredClone({ ...t, id: tripId, vacationId: copy.id, createdAt: now });
        });
        copy.selectedTripId = v.selectedTripId ? tripIds.get(v.selectedTripId) ?? null : null;
        set((st) => {
          const at = st.vacations.findIndex((x) => x.id === id);
          const vacations = [...st.vacations];
          vacations.splice(at + 1, 0, copy); // right after the original
          return { vacations, trips: [...st.trips, ...trips] };
        });
        return copy.id;
      },
      removeVacation: (id) =>
        set((s) => ({ vacations: s.vacations.filter((v) => v.id !== id), trips: s.trips.filter((t) => t.vacationId !== id) })),
      setLuggage: (vacationId, luggage) => set((s) => ({ vacations: mapById(s.vacations, vacationId, (v) => ({ ...v, luggage })) })),

      addToVacation: (vacationId, friendIds) =>
        set((s) => ({ vacations: mapById(s.vacations, vacationId, (v) => ({ ...v, attendeeIds: [...new Set([...v.attendeeIds, ...friendIds])] })) })),
      removeFromVacation: (vacationId, personId) =>
        set((s) => ({
          vacations: mapById(s.vacations, vacationId, (v) => ({
            ...v,
            attendeeIds: v.attendeeIds.filter((a) => a !== personId),
            guests: v.guests.filter((g) => g.id !== personId),
          })),
        })),
      updateVacationPerson: (vacationId, personId, patch) => {
        if (!isGuest(get().vacations, vacationId, personId)) return get().updateFriend(personId, patch);
        set((s) => ({ vacations: mapGuest(s.vacations, vacationId, personId, (g) => ({ ...g, profile: { ...g.profile, ...patch } })) }));
      },
      setVacationBudget: (vacationId, personId, budget, budgetCurrency) => {
        const v = get().vacations.find((x) => x.id === vacationId);
        if (!v) return;
        if (!isGuest(get().vacations, vacationId, personId)) return get().updateParticipant(v.winterId, personId, { budget, budgetCurrency });
        set((s) => ({ vacations: mapGuest(s.vacations, vacationId, personId, (g) => ({ ...g, budget, budgetCurrency })) }));
      },
      setVacationAvailability: (vacationId, personId, days, available) => {
        const v = get().vacations.find((x) => x.id === vacationId);
        if (!v) return;
        if (!isGuest(get().vacations, vacationId, personId)) return get().setAvailability(v.winterId, personId, days, available);
        set((s) => ({
          vacations: mapGuest(s.vacations, vacationId, personId, (g) => {
            const next = new Set(g.availability);
            days.forEach((d) => (available ? next.add(d) : next.delete(d)));
            return { ...g, availability: [...next].sort() };
          }),
        }));
      },

      createTrip: (vacationId, resortId, dates) => {
        const resort = get().resorts.find((r) => r.id === resortId);
        const vacation = get().vacations.find((v) => v.id === vacationId);
        const trip: Trip = {
          id: uid(),
          vacationId,
          resortId,
          name: resort ? resort.name : 'New trip',
          dates: dates !== undefined ? dates : vacation?.dates ?? null,
          flights: [],
          transfers: [],
          hotels: [],
          skiPasses: [],
          shops: [],
          expenses: [],
          flightChoice: {},
          passChoice: {},
          shopChoice: {},
          selectedComboId: null,
          selectedHotelId: null,
          createdAt: new Date().toISOString(),
        };
        set((s) => ({ trips: [...s.trips, trip] }));
        return trip.id;
      },
      updateTrip: (id, patch) => set((s) => ({ trips: mapById(s.trips, id, (t) => ({ ...t, ...patch })) })),
      removeTrip: (id) =>
        set((s) => ({
          trips: s.trips.filter((t) => t.id !== id),
          vacations: s.vacations.map((v) => (v.selectedTripId === id ? { ...v, selectedTripId: null } : v)),
        })),
      saveOption: (tripId, kind, option) =>
        set((s) => ({
          trips: mapById(s.trips, tripId, (t) => {
            const list = t[kind] as OptionOf<typeof kind>[];
            const exists = list.some((o) => o.id === option.id);
            return { ...t, [kind]: exists ? list.map((o) => (o.id === option.id ? option : o)) : [...list, option] };
          }),
        })),
      removeOption: (tripId, kind, optionId) =>
        set((s) => ({
          trips: mapById(s.trips, tripId, (t) => ({
            ...t,
            [kind]: (t[kind] as { id: string }[]).filter((o) => o.id !== optionId),
            // a removed option invalidates the chosen combo if it was part of it
            selectedComboId: t.selectedComboId?.split('|').includes(optionId) ? null : t.selectedComboId,
            selectedHotelId: kind === 'hotels' && t.selectedHotelId === optionId ? null : t.selectedHotelId ?? null,
          })),
        })),
      setFlightChoice: (tripId, friendId, leg, choice) =>
        set((s) => ({
          trips: mapById(s.trips, tripId, (t) => {
            const mine = { ...t.flightChoice[friendId] };
            if (choice === null) delete mine[leg];
            else mine[leg] = choice;
            return { ...t, flightChoice: { ...t.flightChoice, [friendId]: mine } };
          }),
        })),
      setHotelChoice: (tripId, friendId, hotelId) =>
        set((s) => ({ trips: mapById(s.trips, tripId, (t) => ({ ...t, hotelChoice: withKey(t.hotelChoice ?? {}, friendId, hotelId) })) })),
      selectHotel: (tripId, hotelId) =>
        set((s) => ({
          trips: mapById(s.trips, tripId, (t) => {
            // the chosen combination moves to the selected hotel, keeping its flights and transfers
            const parts = t.selectedComboId?.split('|');
            if (hotelId && parts && parts.length >= 4) parts[3] = hotelId;
            return { ...t, selectedHotelId: hotelId, selectedComboId: parts ? parts.join('|') : t.selectedComboId };
          }),
        })),
      setPassChoice: (tripId, friendId, passId) =>
        set((s) => ({ trips: mapById(s.trips, tripId, (t) => ({ ...t, passChoice: withKey(t.passChoice, friendId, passId) })) })),
      setShopChoice: (tripId, friendId, shopId) =>
        set((s) => ({
          trips: mapById(s.trips, tripId, (t) => {
            const { [friendId]: _, ...shopSplit } = t.shopSplit ?? {};
            return { ...t, shopChoice: withKey(t.shopChoice, friendId, shopId), shopSplit };
          }),
        })),
      setItemShop: (tripId, friendId, slot, shopId) =>
        set((s) => ({
          trips: mapById(s.trips, tripId, (t) => ({
            ...t,
            shopChoice: withKey(t.shopChoice, friendId, 'split'),
            shopSplit: { ...t.shopSplit, [friendId]: withKey((t.shopSplit?.[friendId] ?? {}) as Record<string, string>, slot, shopId) },
          })),
        })),

      addResort: (r) => {
        const id = uid();
        set((s) => ({ resorts: [...s.resorts, { ...r, id }] }));
        return id;
      },
      updateResort: (id, patch) => set((s) => ({ resorts: mapById(s.resorts, id, (r) => ({ ...r, ...patch })) })),
      removeResort: (id) => set((s) => ({ resorts: s.resorts.filter((r) => r.id !== id) })),
      upsertAirport: (a) =>
        set((s) => ({
          airports: s.airports.some((x) => x.iata === a.iata)
            ? s.airports.map((x) => (x.iata === a.iata ? a : x))
            : [...s.airports, a],
        })),

      updateSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),
      importData: ({ accountUid: _, ...d }) => set(d),
      resetAll: () => set(createInitialData()),
    }),
    {
      name: 'ski-planner',
      version: CURRENT_VERSION,
      migrate: (persisted, version) => migrate(persisted, version) as Store,
      partialize: ({ version, settings, friends, winters, vacations, airports, resorts, trips, accountUid }) =>
        ({ version, settings, friends, winters, vacations, airports, resorts, trips, accountUid }) as AppData,
    },
  ),
);

/** Profiles of the friends in a winter, merged with that winter's availability and budget (converted). */
export function winterFriends(friends: Friend[], winter: Winter, cv: Converter): WinterFriend[] {
  return winter.participants.flatMap((p) => {
    const f = friends.find((x) => x.id === p.friendId);
    return f ? [{ ...f, availability: p.availability, budget: cv(p.budget, p.budgetCurrency) }] : [];
  });
}

/**
 * Everyone going on a vacation: your friends (profile + that winter's availability and budget)
 * followed by guests a collaborator added. Budgets are converted to the display currency.
 */
export function vacationPeople(friends: Friend[], winter: Winter | undefined, vacation: Vacation, cv: Converter): VacationPerson[] {
  const going = new Set(vacation.attendeeIds);
  const guestIds = new Set(vacation.guests.map((g) => g.id));
  const mine = winter ? winterFriends(friends, winter, cv).filter((f) => going.has(f.id) && !guestIds.has(f.id)) : [];
  const guests: VacationPerson[] = vacation.guests.map((g) => ({
    ...g.profile,
    id: g.id,
    availability: g.availability,
    budget: cv(g.budget, g.budgetCurrency),
    guest: { addedBy: g.addedBy, addedByName: g.addedByName },
  }));
  return [...mine, ...guests];
}

/** The dates a vacation happens on: its chosen trip's, else the ones it was planned around. */
export const vacationDates = (vacation: Vacation, trips: Trip[]): DateRange | null =>
  trips.find((t) => t.id === vacation.selectedTripId && t.vacationId === vacation.id)?.dates ?? vacation.dates;

/** The trip with its vacation's people and luggage, and all prices in the display currency. */
export const pricedTrip = (trip: Trip, vacation: Vacation | undefined, cv: Converter): PricedTrip => ({
  ...convertTrip(trip, cv),
  attendeeIds: vacation?.attendeeIds ?? [],
  luggage: vacation?.luggage ?? [],
});

export const useWinter = (id: string | undefined) => useStore((s) => s.winters.find((w) => w.id === id));
export const useVacation = (id: string | undefined) => useStore((s) => s.vacations.find((v) => v.id === id));
export const useResort = (id: string | undefined) => useStore((s) => s.resorts.find((r) => r.id === id));
export const useTrip = (id: string | undefined) => useStore((s) => s.trips.find((t) => t.id === id));
export const useActiveWinter = () => useStore((s) => s.winters.find((w) => w.id === s.settings.activeWinterId));

/** Converts an amount in any currency to the display currency, at the latest rates. */
export function useConverter(): Converter {
  const currency = useStore((s) => s.settings.currency);
  const fx = useStore((s) => s.settings.fx);
  return useMemo(() => makeConverter(fx, currency), [fx, currency]);
}

export function useWinterFriends(winter: Winter | undefined): WinterFriend[] {
  const friends = useStore((s) => s.friends);
  const cv = useConverter();
  return useMemo(() => (winter ? winterFriends(friends, winter, cv) : []), [friends, winter, cv]);
}

export function useVacationPeople(vacation: Vacation | undefined): VacationPerson[] {
  const friends = useStore((s) => s.friends);
  const winter = useStore((s) => s.winters.find((w) => w.id === vacation?.winterId));
  const cv = useConverter();
  return useMemo(() => (vacation ? vacationPeople(friends, winter, vacation, cv) : []), [friends, winter, vacation, cv]);
}

export function useVacationsOf(winterId: string | undefined): Vacation[] {
  const vacations = useStore((s) => s.vacations);
  return useMemo(() => vacations.filter((v) => v.winterId === winterId), [vacations, winterId]);
}

export function useTripsOf(vacationId: string | undefined): Trip[] {
  const trips = useStore((s) => s.trips);
  return useMemo(() => trips.filter((t) => t.vacationId === vacationId), [trips, vacationId]);
}
