import type { LessonOffer, RentalShop } from '../types';
import { lessonEach, lessonMax } from './combinations';
import { uid } from './util';

export interface ShopLesson {
  shop: RentalShop;
  lesson: LessonOffer;
}

/** The same lesson again, to place on other days. It starts without riders, so nobody pays twice. */
export const copyLesson = (l: LessonOffer): LessonOffer => ({ ...l, id: uid(), dates: [...l.dates], tiers: l.tiers?.map((t) => ({ ...t })), friendIds: [] });

export type LessonSort = 'store' | 'days' | 'length' | 'price' | 'people';

export interface LessonFilter {
  shopId: string; // '' = any
  days: string; // '' = any, 'n:2' = lasts 2 days, 'd:2027-02-03' = on that day
  hours: string; // '' = any, one of LENGTHS
  maxPrice: number; // per person, 0 = any
  people: number; // how many of you would go, 0 = any
}

export const NO_FILTER: LessonFilter = { shopId: '', days: '', hours: '', maxPrice: 0, people: 0 };

/** Ranges include both ends, so a 3 h lesson is in 2–3 h and in 3–4 h; only "over 4 h" starts above its number. */
export const LENGTHS: { value: string; label: string; from: number; to: number }[] = [
  { value: '2', label: 'Up to 2 h', from: 0, to: 2 },
  { value: '3', label: '2–3 h', from: 2, to: 3 },
  { value: '4', label: '3–4 h', from: 3, to: 4 },
  { value: '5', label: 'Over 4 h (full day)', from: 4, to: Infinity },
];

/** The price a lesson card shows, per person: for its riders, else for `people`, else for one. Null = on request. */
export const shownPrice = (l: LessonOffer, riders: number, people = 0): number | null =>
  l.priceType === 'request' ? null : lessonEach(l, riders || people || 1) * (l.per === 'course' ? 1 : Math.max(1, l.dates.length));

/** What a whole lesson costs everyone together (all its days, or the course). Null = on request. */
export const lessonTotal = (l: LessonOffer, riders: number): number | null => {
  const each = shownPrice(l, riders);
  return each === null ? null : each * Math.max(1, riders);
};

/** The small print under a lesson's price: what the lesson costs in total, and how it's split. */
export function lessonTotalNote(l: LessonOffer, riders: number, m: (n: number) => string): string {
  const total = lessonTotal(l, riders);
  if (total === null) return 'price on request';
  const days = l.per === 'course' ? ' for the course' : l.dates.length > 1 ? ` for ${l.dates.length} days` : l.dates.length ? '' : ' a day';
  return `${l.priceType === 'from' ? 'from ' : ''}${m(total)} in total${days}${riders > 1 ? `, split ${riders} ways` : ''}`;
}

/**
 * The lessons that match the filters. A length or price filter drops lessons that don't state one;
 * lessons with no days picked yet, or no limit on people, could still fit and stay.
 */
export function filterLessons(list: ShopLesson[], f: LessonFilter, ridersOf: (l: LessonOffer) => number): ShopLesson[] {
  const length = LENGTHS.find((x) => x.value === f.hours);
  return list.filter(({ shop, lesson: l }) => {
    if (f.shopId && shop.id !== f.shopId) return false;
    if (f.days.startsWith('n:') && l.dates.length !== Number(f.days.slice(2))) return false;
    if (f.days.startsWith('d:') && l.dates.length && !l.dates.includes(f.days.slice(2))) return false;
    if (length && !(l.hours && (length.to === Infinity ? l.hours > length.from : l.hours >= length.from) && l.hours <= length.to)) return false;
    if (f.maxPrice) {
      const price = shownPrice(l, ridersOf(l), f.people);
      if (price === null || price > f.maxPrice) return false;
    }
    const max = lessonMax(l);
    return !(f.people && max !== null && max < f.people);
  });
}

/** Sorted by one value; lessons that don't state it go last either way, ties keep the stores' order. */
export function sortLessons(list: ShopLesson[], by: LessonSort, descending: boolean, ridersOf: (l: LessonOffer) => number, people = 0): ShopLesson[] {
  const value = ({ shop, lesson: l }: ShopLesson): string | number | null => {
    switch (by) {
      case 'store': return shop.name;
      case 'days': return l.dates.length || null;
      case 'length': return l.hours || null;
      case 'price': return shownPrice(l, ridersOf(l), people);
      case 'people': return lessonMax(l);
    }
  };
  return list
    .map((x) => ({ x, v: value(x) }))
    .sort((a, b) => {
      if (a.v === null || b.v === null) return Number(a.v === null) - Number(b.v === null);
      const d = typeof a.v === 'string' ? a.v.localeCompare(String(b.v)) : a.v - Number(b.v);
      return descending ? -d : d;
    })
    .map(({ x }) => x);
}
