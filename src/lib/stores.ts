import type { GearPriceKey, GearSlot, RentalShop } from '../types';
import { itemPrice, rentsGear, slotOf } from './combinations';
import { GEAR_PRICE_ROWS } from './labels';

/** Something to look for in a store. */
export type StoreNeed = 'skis' | 'snowboard' | Exclude<GearSlot, 'equipment'> | 'lessons';

export const STORE_NEEDS: { value: StoreNeed; label: string; icon: string }[] = [
  { value: 'skis', label: 'Skis', icon: '🎿' },
  { value: 'snowboard', label: 'Snowboard', icon: '🏂' },
  { value: 'boots', label: 'Boots', icon: '🥾' },
  { value: 'helmet', label: 'Helmet', icon: '⛑️' },
  { value: 'goggles', label: 'Goggles', icon: '🥽' },
  { value: 'gloves', label: 'Gloves', icon: '🧤' },
  { value: 'jacket', label: 'Jacket', icon: '🧥' },
  { value: 'pants', label: 'Pants', icon: '👖' },
  { value: 'lessons', label: 'Lessons', icon: '🎓' },
];

const keysFor = (need: StoreNeed): GearPriceKey[] =>
  GEAR_PRICE_ROWS.map((r) => r.key).filter((k) =>
    need === 'skis' ? k.startsWith('equipment:') : need === 'snowboard' ? k.startsWith('snowboard:') : slotOf(k) === need);

/** What a store asks for a kind of gear for the whole rental; `from` when its levels cost different amounts. */
export function needPrice(shop: RentalShop, need: StoreNeed, skiDays: number): { price: number; from: boolean } | null {
  const prices = keysFor(need).map((k) => itemPrice(shop, k)).filter((p): p is number => p !== undefined && p !== null);
  if (!prices.length) return null;
  const low = Math.min(...prices); // 0 = only included with something else
  return { price: low * (shop.basis === 'per-day' ? skiDays : 1), from: prices.some((p) => p !== low) };
}

/** The kinds of gear a store rents, in display order. */
export const storeRents = (shop: RentalShop) => STORE_NEEDS.filter((n) => n.value !== 'lessons' && needPrice(shop, n.value, 1));

export interface FoundStore {
  shop: RentalShop;
  prices: { need: StoreNeed; price: number; from: boolean }[]; // of the gear looked for
  total: number;
}

/**
 * The stores that have everything looked for, cheapest first. Without gear to look for,
 * the stores that rent gear come first, then by name.
 */
export function findStores(shops: RentalShop[], search: string, needs: StoreNeed[], skiDays: number): FoundStore[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const gear = needs.filter((n) => n !== 'lessons');
  return shops
    .filter((s) => {
      const text = `${s.name} ${s.notes}`.toLowerCase();
      return words.every((w) => text.includes(w)) && (!needs.includes('lessons') || s.lessons.length > 0);
    })
    .flatMap((shop) => {
      const prices = gear.flatMap((need) => {
        const p = needPrice(shop, need, skiDays);
        return p ? [{ need, ...p }] : [];
      });
      return prices.length === gear.length ? [{ shop, prices, total: prices.reduce((s, p) => s + p.price, 0) }] : [];
    })
    // the ones that only include it with something else come after real prices
    .sort((a, b) => Number(a.prices.some((p) => !p.price)) - Number(b.prices.some((p) => !p.price)) || a.total - b.total || Number(rentsGear(b.shop)) - Number(rentsGear(a.shop)) || a.shop.name.localeCompare(b.shop.name));
}
