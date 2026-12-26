import type { HotelOption, LessonOffer, RentalShop, Trip } from '../types';

/** "Val-d'Isère " and "val d isere" are the same town. */
export const townKey = (town: string | undefined) =>
  (town ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export const sameTown = (a: string | undefined, b: string | undefined) => townKey(a) !== '' && townKey(a) === townKey(b);

/** Where a lesson takes place: its own town, else its store's. */
export const lessonTown = (lesson: LessonOffer, shop: RentalShop) => lesson.town?.trim() || shop.town?.trim() || '';

/**
 * The hotel whose town stores and lessons are measured against: the selected hotel, else the one in
 * the chosen combination. Null when neither is set or it has no town.
 */
export function homeTown(trip: Pick<Trip, 'hotels' | 'selectedHotelId' | 'selectedComboId'>): { town: string; hotel: HotelOption } | null {
  const id = trip.selectedHotelId ?? trip.selectedComboId?.split('|')[3];
  const hotel = trip.hotels.find((h) => h.id === id);
  return hotel?.town?.trim() ? { town: hotel.town.trim(), hotel } : null;
}

/** Every town typed in this trip, to offer as suggestions (first spelling wins). */
export function tripTowns(trip: Pick<Trip, 'hotels' | 'shops'>): string[] {
  const all = [
    ...trip.hotels.map((h) => h.town),
    ...trip.shops.flatMap((s) => [s.town, ...s.lessons.map((l) => l.town)]),
  ].map((t) => t?.trim() ?? '').filter(Boolean);
  const seen = new Map<string, string>();
  for (const t of all) if (!seen.has(townKey(t))) seen.set(townKey(t), t);
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}
