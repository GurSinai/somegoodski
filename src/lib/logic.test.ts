import { describe, expect, it } from 'vitest';
import { newFriend } from '../store/useStore';
import type { GearPiece, LessonOffer, PricedTrip, RentalShop, TransferOption, WinterFriend } from '../types';
import { bestWindows, freeForRange } from './availability';
import { buildCombos, cheaperLeftOut, comboTransferCost, comparedStores, gasPerVehicle, gearKeys, hotelPerPerson, itemOffers, itemPrice, lessonMax, lessonShare, missingFrom, needsStore, quoteFor, shopQuote, splitQuote, transferPairs, transferPerPerson } from './combinations';
import { daysBetween } from './dates';
import { convertTrip, makeConverter } from './fx';
import { findStores, storeSheet } from './stores';
import { mapsUrl } from './util';
import { homeTown, lessonTown, sameTown, townKey, tripTowns } from './towns';
import { copyLesson, filterLessons, lessonTotal, lessonTotalNote, NO_FILTER, sortLessons, type ShopLesson } from './lessons';

const friend = (id: string, days: string[], extra: Partial<WinterFriend> = {}): WinterFriend => ({ ...newFriend(0, { id, name: id }), availability: days, budget: 0, ...extra });

describe('availability', () => {
  const a = friend('a', daysBetween('2027-01-01', '2027-01-20'));
  const b = friend('b', daysBetween('2027-01-05', '2027-01-15'));
  const c = friend('c', daysBetween('2027-01-10', '2027-01-30'));

  it('finds who is free for a whole range', () => {
    expect(freeForRange([a, b, c], { start: '2027-01-10', end: '2027-01-15' })).toEqual(['a', 'b', 'c']);
    expect(freeForRange([a, b, c], { start: '2027-01-10', end: '2027-01-16' })).toEqual(['a', 'c']);
  });

  it('ranks windows by headcount and merges flexible starts', () => {
    const w = bestWindows([a, b, c], '2027-01-01', '2027-01-31', 5);
    expect(w[0]).toMatchObject({ start: '2027-01-10', end: '2027-01-15', attendeeIds: ['a', 'b', 'c'], flexDays: 1 });
    // a+b free for starts Jan 5..9, a+c for starts Jan 11..15; ties go to the earlier date
    expect(w[1]).toMatchObject({ start: '2027-01-05', attendeeIds: ['a', 'b'], flexDays: 5 });
    expect(w[2]).toMatchObject({ start: '2027-01-11', attendeeIds: ['a', 'c'], flexDays: 5 });
  });

  it('honours must-come people', () => {
    const w = bestWindows([a, b, c], '2027-01-01', '2027-01-31', 3, ['c']);
    expect(w.every((x) => x.attendeeIds.includes('c'))).toBe(true);
  });
});

describe('cost math', () => {
  it('splits per-vehicle transfers across the group', () => {
    const t = { pricing: 'per-vehicle', price: 400, vehicleCapacity: 4 } as never;
    expect(transferPerPerson(t, 4)).toBe(100);
    expect(transferPerPerson(t, 5)).toBe(160); // 2 vehicles
  });

  it('adds every rental car’s gas, split between the riders', () => {
    // 300 km × 7 L/100 km × 2 per litre = 42 per car
    const car = { pricing: 'per-vehicle', price: 400, vehicleCapacity: 5, gas: { km: 300, litersPer100: 7, pricePerLiter: 2 } } as never;
    expect(gasPerVehicle(car)).toBe(42);
    expect(transferPerPerson(car, 5)).toBeCloseTo((400 + 42) / 5); // one car
    expect(transferPerPerson(car, 6)).toBeCloseTo((2 * 400 + 2 * 42) / 6); // two cars
    expect(gasPerVehicle({ pricing: 'per-person', price: 50, vehicleCapacity: 1 } as never)).toBe(0);
  });

  it('prices per-room hotels by occupancy and nights', () => {
    const h = { pricing: 'per-room', price: 200, per: 'night', roomCapacity: 2 } as never;
    expect(hotelPerPerson(h, 4, 7)).toBe(700);
    expect(hotelPerPerson(h, 3, 7)).toBeCloseTo((2 * 200 * 7) / 3);
    expect(hotelPerPerson({ pricing: 'per-person', price: 90, per: 'night' } as never, 3, 7)).toBe(630);
    // a total for the whole stay isn't multiplied by nights
    expect(hotelPerPerson({ pricing: 'per-room', price: 2800, per: 'stay', roomCapacity: 2 } as never, 4, 7)).toBe(1400);
  });

  const flight = (id: string, direction: 'outbound' | 'return', airport: string, price: number, trolley: number, checked: number) => ({
    id, direction, airport, airline: id, homeCity: 'TLV', when: '', currency: 'EUR' as const, pricePerPerson: price, trolleyPrice: trolley, checkedPrice: checked, link: '', notes: '',
  });
  const shop = (id: string, basis: 'per-day' | 'whole-stay', prices: object, lessons: object[] = []) => ({
    id, name: id, basis, currency: 'EUR' as const, prices, lessons: lessons as never[], link: '', notes: '',
  });
  const lesson = (type: 'group' | 'private', days: number, pricePerPerson: number, friendIds: string[], people = 0) => ({
    id: type + days, type, dates: daysBetween('2027-01-10', '2027-01-15').slice(0, days), people, pricePerPerson, level: null, friendIds, notes: '',
  });

  // 4 riders, 7 nights → 6 ski days, 8 vacation days
  const trip: PricedTrip = {
    id: 't', name: 'VT', vacationId: 'v', resortId: 'val-thorens', createdAt: '', selectedComboId: null,
    dates: { start: '2027-01-09', end: '2027-01-16' },
    attendeeIds: ['a', 'b', 'c', 'd'],
    flights: [
      flight('o1', 'outbound', 'GVA', 150, 40, 60),
      flight('o2', 'outbound', 'LYS', 120, 30, 50),
      flight('r1', 'return', 'GVA', 170, 40, 60),
    ],
    transfers: [
      { id: 't1', airport: 'GVA', type: 'shuttle', provider: '', pricing: 'per-person', currency: 'EUR', price: 100, vehicleCapacity: 1, link: '', notes: '' },
      { id: 't2', airport: 'LYS', type: 'bus', provider: '', pricing: 'per-person', currency: 'EUR', price: 80, vehicleCapacity: 1, link: '', notes: '' },
    ],
    hotels: [{ id: 'h1', name: 'A', currency: 'EUR', price: 200, per: 'night', pricing: 'per-room', roomCapacity: 2, type: 'hotel', rating: 4, skiInOut: true, walkable: true, liftMin: 0, link: '', notes: '' }],
    skiPasses: [
      { id: 'p1', name: 'Local', basis: 'whole-stay', currency: 'EUR', price: 300, notes: '' },
      { id: 'p2', name: 'Full area', basis: 'per-day', currency: 'EUR', price: 70, notes: '' },
    ],
    shops: [
      shop('s1', 'per-day', { 'equipment:intermediate': 20, boots: 8, helmet: 5 }, [lesson('group', 3, 60, ['b'])]),
      shop('s2', 'whole-stay', { 'equipment:intermediate': 100, boots: 50 }), // no helmets
    ],
    expenses: [
      { id: 'gas', name: 'Gas', split: 'shared', currency: 'EUR', amount: { min: 400, max: 400 }, per: 'trip', friendIds: null, notes: '' },
      { id: 'food', name: 'Food', split: 'individual', currency: 'EUR', amount: { min: 30, max: 50 }, per: 'day', friendIds: null, notes: '' },
    ],
    flightChoice: { c: { outbound: 'none' } }, // c drives there
    passChoice: { c: 'none', d: 'p2' },
    shopChoice: {},
    luggage: [
      { id: 'bag1', type: 'checked', friendIds: ['a'] },
      { id: 'bag2', type: 'trolley', friendIds: ['b', 'c'] },
    ],
  };
  const riders = [
    friend('a', [], { budget: 2100, gear: { equipment: 'intermediate', pieces: ['boots', 'helmet'] } }),
    friend('b', [], { lessons: { wanted: true, type: 'group', days: 3 } }),
    friend('c', []),
    friend('d', []),
  ];

  it('quotes store rental per item and flags what a store does not rent', () => {
    expect(shopQuote(trip.shops[0], riders[0], 6)).toMatchObject({ rental: 198, missing: [] });
    expect(shopQuote(trip.shops[1], riders[0], 6)).toMatchObject({ rental: 150, missing: ['helmet'] });
  });

  it('rents goggles that fit over glasses, at the goggles price unless listed separately', () => {
    const goggles = (glasses: boolean) => friend('g', [], { gear: { equipment: null, pieces: ['goggles'], glasses } });
    const plain = { ...trip.shops[0], prices: { goggles: 6 } };
    expect(shopQuote(plain, goggles(false), 6)).toMatchObject({ rental: 36, missing: [] });
    expect(shopQuote(plain, goggles(true), 6)).toMatchObject({ rental: 36, missing: [] });
    const otg = { ...plain, prices: { goggles: 6, 'goggles-otg': 9 } };
    expect(shopQuote(otg, goggles(true), 6).rental).toBe(54);
    expect(shopQuote(otg, goggles(false), 6).rental).toBe(36);
    expect(shopQuote({ ...plain, prices: {} }, goggles(true), 6).missing).toEqual(['goggles-otg']);
  });

  it('prices group lessons per rider and splits private lessons between riders', () => {
    const group = lesson('group', 3, 60, []);
    expect(lessonShare(group, 1)).toBe(180);
    expect(lessonShare(group, 4)).toBe(180);
    // private lesson for 2 at 110 pp/day, 2 days: 440 in total
    const priv = lesson('private', 2, 110, [], 2);
    expect(lessonShare(priv, 2)).toBe(220); // shared: 220 each
    expect(lessonShare(priv, 1)).toBe(440); // alone: pays the whole lesson
    expect(lessonShare(priv, 4)).toBe(110); // the whole lesson is always split between its riders
    expect(lessonShare(priv, 0)).toBe(0);
    // newer private lessons are entered as one price for the whole lesson
    expect(lessonShare({ ...lesson('private', 2, 0, []), total: 300 }, 3)).toBe(200);
  });

  it('prices whole courses, group sizes and prices on request', () => {
    // a 3-day course for 374 per person is paid once, not per day
    expect(lessonShare({ ...lesson('group', 3, 374, []), per: 'course' }, 4)).toBe(374);
    expect(lessonShare({ ...lesson('private', 3, 0, []), total: 900, per: 'course' }, 3)).toBe(300);
    const tiered = { ...lesson('private', 1, 0, []), total: 374, tiers: [{ upTo: 4, price: 410 }, { upTo: 2, price: 374 }] };
    expect(lessonShare(tiered, 2)).toBe(187);
    expect(lessonShare(tiered, 4)).toBe(102.5);
    expect(lessonShare(tiered, 5)).toBe(82); // past the largest group: its price, and the limit is flagged
    expect(lessonMax(tiered)).toBe(4);
    expect(lessonMax({ ...tiered, maxPeople: 6 })).toBe(6);
    expect(lessonMax(lesson('private', 1, 0, []))).toBeNull();
    expect(lessonShare({ ...lesson('group', 2, 50, []), priceType: 'request' }, 2)).toBe(0);
    expect(lessonShare({ ...lesson('group', 2, 50, []), priceType: 'from' }, 2)).toBe(100);
  });

  it('duplicates a lesson without its riders', () => {
    const l = { id: 'l', type: 'private' as const, dates: ['2027-01-10'], people: 0, pricePerPerson: 0, total: 200, tiers: [{ upTo: 2, price: 200 }], time: '9:00', level: null, friendIds: ['a'], notes: 'n' };
    const copy = copyLesson(l);
    expect(copy).toEqual({ ...l, id: copy.id, friendIds: [] });
    expect(copy.id).not.toBe('l');
    expect(copy.tiers![0]).not.toBe(l.tiers[0]);
  });

  it('filters and sorts lessons', () => {
    const item = (id: string, name: string, days: number, extra: object): ShopLesson =>
      ({ shop: { ...shop(name, 'whole-stay', {}), name }, lesson: { ...lesson('private', days, 0, []), id, ...extra } }) as ShopLesson;
    const list = [
      item('full', 'Masters', 1, { total: 600, hours: 7.5, maxPeople: 6 }),
      item('ask', 'Summit', 0, { total: 0, priceType: 'request' }),
      item('short', 'Neva', 1, { total: 180, hours: 2, maxPeople: 4 }),
      item('course', 'BASS', 3, { type: 'group', pricePerPerson: 225, per: 'course', hours: 3, maxPeople: 3 }),
    ];
    const none = () => 0;
    const ids = (l: ShopLesson[]) => l.map((x) => x.lesson.id).join();
    const filter = (f: object) => ids(filterLessons(list, { ...NO_FILTER, ...f }, none));
    expect(filter({})).toBe('full,ask,short,course');
    expect(filter({ shopId: 'Neva' })).toBe('short');
    expect(filter({ days: 'n:1' })).toBe('full,short');
    expect(filter({ days: 'd:2027-01-12' })).toBe('ask,course'); // 'ask' has no days yet, so it could be then
    expect(filter({ hours: '2' })).toBe('short');
    expect(filter({ hours: '3' })).toBe('short,course'); // 2 h and 3 h lessons are both 2–3 h
    expect(filter({ hours: '4' })).toBe('course');
    expect(filter({ hours: '5' })).toBe('full');
    expect(filter({ people: 4 })).toBe('full,ask,short');
    expect(filter({ maxPrice: 200 })).toBe('short');
    expect(filter({ maxPrice: 200, people: 4 })).toBe('full,short'); // 600 between 4 is 150 each
    expect(ids(sortLessons(list, 'store', false, none))).toBe('course,full,short,ask');
    expect(ids(sortLessons(list, 'price', false, none))).toBe('short,course,full,ask');
    expect(ids(sortLessons(list, 'price', true, none))).toBe('full,course,short,ask'); // unknown stays last
    expect(ids(sortLessons(list, 'price', false, none, 4))).toBe('short,full,course,ask');
    expect(ids(sortLessons(list, 'length', false, none))).toBe('short,course,full,ask');
    expect(ids(sortLessons(list, 'people', true, none))).toBe('full,short,course,ask');
    expect(ids(sortLessons(list, 'days', false, none))).toBe('full,short,course,ask');
  });

  it('never rents gear from a store without rental prices', () => {
    const school = shop('school', 'whole-stay', {}, [lesson('group', 1, 60, [])]);
    const withSchool = { ...trip, shops: [school, ...trip.shops] };
    const needy = friend('n', [], { gear: { equipment: 'intermediate', pieces: ['boots', 'helmet'] } });
    expect(quoteFor(withSchool, needy)?.shops[0].id).toBe('s1');
    expect(quoteFor({ ...withSchool, shopChoice: { n: 'school' } }, needy)?.shops[0].id).toBe('s1'); // "everyone at one store" picked it before
    expect(quoteFor({ ...trip, shops: [school] }, needy)).toBeNull();
  });

  it('picks a store by itself only when one has everything, and never splits', () => {
    const skis = shop('skis', 'whole-stay', { 'equipment:intermediate': 80, boots: 20 });
    const clothes = shop('clothes', 'whole-stay', { jacket: 30, pants: 30 });
    const dear = shop('dear', 'whole-stay', { 'equipment:intermediate': 200, boots: 50, jacket: 90, pants: 90 });
    const f = friend('f', [], { gear: { equipment: 'intermediate', pieces: ['boots', 'jacket', 'pants'] } });
    const at = (shops: RentalShop[], shopChoice = {}) => quoteFor({ ...trip, shops, shopChoice }, f)!;
    // one store has it all: that one, even though splitting would cost less
    expect(at([skis, clothes, dear])).toMatchObject({ rental: 430, shops: [{ id: 'dear' }], missing: [] });
    // none does: nothing is picked or counted until someone chooses
    const none = at([skis, clothes]);
    expect(none).toMatchObject({ rental: 0, shops: [], items: [] });
    expect(none.missing).toHaveLength(4);
    expect(needsStore(none)).toBe(true);
    expect(buildCombos({ ...trip, shops: [skis, clothes], attendeeIds: ['f'] }, [f])[0].costs[0].rental).toBe(0);
    expect(at([skis, clothes], { f: 'skis' })).toMatchObject({ rental: 100, shops: [{ id: 'skis' }], missing: ['jacket', 'pants'] });
    // nothing to rent isn't a problem
    expect(needsStore(quoteFor({ ...trip, shops: [skis, clothes] }, friend('x', [], { gear: { equipment: null, pieces: [] } })))).toBe(false);
  });

  it('splits a rider between stores', () => {
    const skis = shop('skis', 'whole-stay', { 'equipment:intermediate': 80, boots: 20, helmet: 15 });
    const clothes = shop('clothes', 'per-day', { jacket: 5, pants: 5, helmet: 2.5 }); // 6 days: 30, 30, 15
    const full = shop('full', 'whole-stay', { 'equipment:intermediate': 100, boots: 20, helmet: 25, jacket: 50, pants: 50 });
    const f = friend('f', [], { gear: { equipment: 'intermediate', pieces: ['boots', 'helmet', 'jacket', 'pants'] } });
    const shops = [clothes, skis, full];
    const at = (q: ReturnType<typeof quoteFor>) => q!.items.map((i) => `${i.key}@${i.shop.id}`).join(' ');

    expect(quoteFor({ ...trip, shops }, f)).toMatchObject({ rental: 245, shops: [{ id: 'full' }], missing: [] });
    // splitting picks nothing by itself
    const split = (picks: object, list: RentalShop[] = shops) => quoteFor({ ...trip, shops: list, shopChoice: { f: 'split' }, shopSplit: { f: picks } }, f)!;
    expect(split({})).toMatchObject({ rental: 0, shops: [], items: [] });
    expect(split({}).missing).toHaveLength(5);
    expect(needsStore(split({}))).toBe(false); // that's for riders nobody chose anything for
    const some = split({ equipment: 'skis', boots: 'skis', jacket: 'clothes', pants: 'gone' });
    expect(at(some)).toBe('equipment:intermediate@skis boots@skis jacket@clothes');
    expect(some).toMatchObject({ rental: 130, missing: ['helmet', 'pants'], shops: [{ id: 'skis' }, { id: 'clothes' }] });
    expect(missingFrom(some)).toBe('No store picked for');
    // a picked store counts even when it's left out of the comparison
    expect(split({ equipment: 'full' }, [clothes, skis, { ...full, notCompared: true }]).rental).toBe(100);
    expect(splitQuote([skis, clothes], f, 6, { gloves: 'skis' }).items).toEqual([]);
    expect(buildCombos({ ...trip, shops, attendeeIds: ['f'], shopChoice: { f: 'split' }, shopSplit: { f: { equipment: 'skis' } } }, [f])[0].costs[0].rental).toBe(80);
  });

  it('treats a price of 0 as included with something else, never as free by itself', () => {
    const pack = shop('pack', 'whole-stay', { 'equipment:intermediate': 100, boots: 0, helmet: 10 });
    const outfit = shop('outfit', 'whole-stay', { jacket: 103, pants: 0 });
    const clothes = shop('clothes', 'whole-stay', { jacket: 60, pants: 50 });
    const rider = (equipment: 'intermediate' | null, pieces: GearPiece[]) => friend('f', [], { gear: { equipment, pieces } });
    const all = [pack, outfit, clothes];
    expect(shopQuote(pack, rider('intermediate', ['boots']), 6)).toMatchObject({ rental: 100, missing: [] });
    expect(shopQuote(pack, rider(null, ['boots', 'helmet']), 6)).toMatchObject({ rental: 10, missing: ['boots'] });
    expect(quoteFor({ ...trip, shops: all }, rider(null, ['pants']))).toMatchObject({ rental: 50, shops: [{ id: 'clothes' }] });
    const dressed = rider(null, ['jacket', 'pants']);
    expect(splitQuote(all, dressed, 6, { jacket: 'outfit', pants: 'outfit' })).toMatchObject({ rental: 103, missing: [] });
    expect(splitQuote(all, dressed, 6, { jacket: 'clothes', pants: 'outfit' })).toMatchObject({ rental: 60, missing: ['pants'] });
    expect(itemOffers(all, 'pants', 6).map((o) => o.shop.id)).toEqual(['clothes', 'outfit']);
    expect(findStores(all, '', ['pants'], 6).map((x) => x.shop.id)).toEqual(['clothes', 'outfit']);
  });

  it('lists every store’s prices, the ones renting most first and then the cheapest', () => {
    const skis = { 'equipment:basic': 40, 'equipment:intermediate': 50, boots: 0, helmet: 10 };
    const dear = { ...shop('dear', 'whole-stay', { ...skis, helmet: 30 }), boardPrices: true };
    const cheap = { ...shop('cheap', 'whole-stay', skis), boardPrices: true, notCompared: true };
    const clothes = { ...shop('clothes', 'per-day', { jacket: 2, pants: 1 }), boardPrices: true };
    const school = shop('school', 'whole-stay', {}, [lesson('group', 1, 60, [])]);
    const { keys, rows } = storeSheet([clothes, school, dear, cheap], 'ski', 6);
    expect(rows.map((r) => [r.shop.id, r.items, r.total])).toEqual([['cheap', 4, 60], ['dear', 4, 80], ['clothes', 2, 18]]); // one pair of skis, not two
    const at = (i: number, key: string) => rows[i].prices[keys.indexOf(key as never)];
    expect([at(0, 'boots'), at(0, 'jacket'), at(2, 'jacket'), at(2, 'boots')]).toEqual([0, null, 12, null]);
    expect(storeSheet([clothes, cheap], 'snowboard', 6).rows.map((r) => r.shop.id)).toEqual(['clothes', 'cheap']);
  });

  it('lists over-glasses goggles apart when a store prices them, without counting two pairs', () => {
    const plain = shop('plain', 'whole-stay', { goggles: 16 });
    const otg = shop('otg', 'whole-stay', { goggles: 17, 'goggles-otg': 21 });
    expect(storeSheet([plain], 'ski', 6).keys).not.toContain('goggles-otg');
    const { keys, rows } = storeSheet([plain, otg], 'ski', 6);
    const at = keys.indexOf('goggles-otg');
    expect(rows.map((r) => [r.shop.id, r.prices[at], r.items, r.total])).toEqual([['plain', 16, 1, 16], ['otg', 21, 1, 17]]);
  });

  it('finds stores by what they rent', () => {
    const skis = { ...shop('Alpine', 'whole-stay', { 'equipment:basic': 60, 'equipment:advanced': 90, boots: 20 }), boardPrices: true };
    const clothes = { ...shop('Clothes', 'per-day', { jacket: 5, pants: 4 }), notes: 'Next to the lift' };
    const both = shop('Both', 'whole-stay', { 'equipment:basic': 50, jacket: 70 }); // older store: snowboards cost the same
    const school = shop('A school', 'whole-stay', {}, [lesson('group', 1, 60, [])]);
    const shops = [school, skis, clothes, both];
    const find = (search: string, needs: Parameters<typeof findStores>[2] = []) => findStores(shops, search, needs, 6).map((x) => x.shop.name).join(',');
    expect(find('')).toBe('Alpine,Both,Clothes,A school');
    expect(find('LIFT')).toBe('Clothes');
    expect(find('', ['jacket'])).toBe('Clothes,Both');
    expect(find('', ['skis'])).toBe('Both,Alpine');
    expect(find('', ['snowboard'])).toBe('Both');
    expect(find('', ['skis', 'jacket'])).toBe('Both');
    expect(find('', ['gloves'])).toBe('');
    expect(find('', ['lessons'])).toBe('A school');
    expect(findStores(shops, '', ['jacket', 'pants'], 6)[0]).toMatchObject({ total: 54 });
    expect(findStores([skis], '', ['skis'], 6)[0].prices).toEqual([{ need: 'skis', price: 60, from: true }]);
  });

  it('leaves stores out of the comparison and flags the cheaper ones', () => {
    const gear = { 'equipment:intermediate': 100, boots: 20 };
    const a = shop('a', 'whole-stay', gear);
    const cheap = { ...shop('cheap', 'whole-stay', { ...gear, boots: 5 }), notCompared: true };
    const partial = { ...shop('partial', 'whole-stay', { 'equipment:intermediate': 10 }), notCompared: true }; // cheaper, but has no boots
    const dear = { ...shop('dear', 'whole-stay', { ...gear, boots: 90 }), notCompared: true };
    const full = friend('f', [], { gear: { equipment: 'intermediate', pieces: ['boots'] } });
    const skis = friend('k', [], { gear: { equipment: 'intermediate', pieces: [] } });
    const shops = [a, cheap, partial, dear];
    expect(comparedStores(shops).map((s) => s.id)).toEqual(['a']);
    expect(quoteFor({ ...trip, shops }, full)?.shops[0].id).toBe('a');
    expect(quoteFor({ ...trip, shops, shopChoice: { f: 'cheap' } }, full)?.shops[0].id).toBe('a');
    expect(cheaperLeftOut(shops, [full, skis], 6).map((x) => [x.shop.id, x.riderIds, x.saving])).toEqual([['partial', ['k'], 90], ['cheap', ['f'], 15]]);
    expect(cheaperLeftOut([a, dear], [full, skis], 6)).toEqual([]);
    // with every store taken out (two people each removing one), all of them count again
    expect(quoteFor({ ...trip, shops: [cheap, dear] }, full)?.shops[0].id).toBe('cheap');
  });

  it('pairs transfers by route: both ways, a different airport home, or one each way', () => {
    const t = (id: string, airport: string, price: number, extra: object) =>
      ({ id, airport, type: 'shuttle', provider: '', pricing: 'per-person', currency: 'EUR', price, vehicleCapacity: 8, link: '', notes: '', ...extra }) as TransferOption;
    const round = t('r', 'GVA', 100, { route: 'round', returnAirport: 'LYS' });
    const there = t('a', 'GVA', 40, { route: 'arrive' });
    const home = t('d', 'LYS', 30, { route: 'depart' });
    const pairs = transferPairs([round, there, home], 'GVA', 'LYS');
    expect(pairs.map(([a, b]) => `${a?.id ?? '-'}${b?.id ?? '-'}`)).toEqual(['r-', 'ad']);
    expect(comboTransferCost(round, null, 2, 'GVA', 'LYS')).toBe(100);
    expect(comboTransferCost(there, home, 2, 'GVA', 'LYS')).toBe(70);
    // only a way there: still shown, marked incomplete
    expect(transferPairs([there], 'GVA', 'GVA')).toEqual([[there, null]]);
  });

  it('prices snowboards apart from skis, except in stores entered before', () => {
    const board = friend('s', [], { sport: 'snowboard', gear: { equipment: 'basic', pieces: ['boots'] } });
    expect(gearKeys(board)).toEqual(['snowboard:basic', 'snowboard-boots']);
    const old = { prices: { 'equipment:basic': 20, boots: 8 } } as RentalShop;
    expect(itemPrice(old, 'snowboard:basic')).toBe(20);
    expect(itemPrice({ ...old, boardPrices: true }, 'snowboard:basic')).toBeUndefined();
  });

  it('combines legs, transfers by airport, and prices every friend individually', () => {
    const combos = buildCombos(trip, riders);
    // landing at LYS and flying home from GVA takes a transfer at each end
    expect(combos.map((c) => c.id)).toEqual(['o1|r1|t1|h1', 'o2|r1|t2|h1|t1']);
    const c = combos[0];
    const cost = (id: string) => c.costs.find((x) => x.friendId === id)!;

    // a: 320 flights + 120 checked bag both ways + 100 + 700 + 300 pass + 198 rental (s1: only shop with helmets)
    //    + 100 gas share + food 240–400
    expect(cost('a')).toMatchObject({ flights: 320, luggage: 120, rental: 198, total: { min: 2078, max: 2238 }, overBy: 0, mayExceed: true });
    expect(cost('a').quote?.shops[0].id).toBe('s1');
    // b: trolley alone outbound (40) + half the return trolley (20); assigned to s1's 3-day group lesson (180)
    expect(cost('b')).toMatchObject({ luggage: 60, lessons: 180, total: { min: 2000, max: 2160 } });
    expect(cost('b').lessonLines.map((l) => l.shop.id)).toEqual(['s1']);
    // c: return flight only, half a trolley, no pass
    expect(cost('c')).toMatchObject({ flights: 170, luggage: 20, skiPass: 0, total: { min: 1330, max: 1490 } });
    // d: full-area pass, 70 × 6 days
    expect(cost('d')).toMatchObject({ skiPass: 420, total: { min: 1880, max: 2040 } });
    expect(c.groupTotal).toEqual({ min: 7288, max: 7928 });
    expect(c.incomplete).toBe(false);
  });

  it('takes a transfer at each end when flying home from another airport, one-way prices counted once', () => {
    const solo = { ...trip, attendeeIds: ['c'], flightChoice: {}, luggage: [], passChoice: {}, shops: [], expenses: [], skiPasses: [], hotels: [] };
    const lys = { ...solo, flights: [trip.flights[1], trip.flights[2]] }; // land at LYS, fly home from GVA
    const [open] = buildCombos(lys, [riders[2]]);
    expect(open).toMatchObject({ airport: 'LYS', leaveAirport: 'GVA', transfer: { id: 't2' }, transferBack: { id: 't1' } });
    expect(open.costs[0].transfer).toBe(40 + 50); // half of each round-trip price
    const oneWay = { ...lys, transfers: lys.transfers.map((t) => (t.id === 't2' ? { ...t, oneWay: true } : t)) };
    expect(buildCombos(oneWay, [riders[2]])[0].costs[0].transfer).toBe(80 + 50);
    const [same] = buildCombos({ ...solo, flights: [trip.flights[0], trip.flights[2]] }, [riders[2]]);
    expect(same).toMatchObject({ transferBack: null }); expect(same.costs[0].transfer).toBe(100); // GVA both ways
  });

  it('combines only the selected hotel once the group picked one', () => {
    const h2 = { ...trip.hotels[0], id: 'h2', name: 'Other' };
    const two = { ...trip, hotels: [...trip.hotels, h2] };
    expect(buildCombos(two, riders).map((c) => c.hotel?.id)).toEqual(['h1', 'h2', 'h1', 'h2']);
    expect(buildCombos({ ...two, selectedHotelId: 'h2' }, riders).map((c) => c.id)).toEqual(['o1|r1|t1|h2', 'o2|r1|t2|h2|t1']);
    // a selected hotel that was deleted: back to every hotel
    expect(buildCombos({ ...two, selectedHotelId: 'gone' }, riders)).toHaveLength(4);
  });

  it('marks combos without transfers or hotels as incomplete', () => {
    const bare: PricedTrip = {
      ...trip, attendeeIds: ['c'], flights: [trip.flights[0]], transfers: [], hotels: [], skiPasses: [], shops: [], expenses: [],
      luggage: [], flightChoice: {}, passChoice: {},
    };
    const [c] = buildCombos(bare, [riders[2]]);
    expect(c.incomplete).toBe(true);
    expect(c.perPerson).toEqual({ min: 150, max: 150 });
  });
});

describe('currency conversion', () => {
  const fx = { rates: { EUR: 1, USD: 1.1, ILS: 4 }, date: '', fetchedAt: null };

  it('converts between any two currencies through EUR', () => {
    const toIls = makeConverter(fx, 'ILS');
    expect(toIls(100, 'EUR')).toBe(400);
    expect(toIls(110, 'USD')).toBeCloseTo(400);
    expect(toIls(50, 'ILS')).toBe(50);
    expect(makeConverter(fx, 'USD')(400, 'ILS')).toBeCloseTo(110);
  });

  it('converts every price in a trip from its own currency', () => {
    const t = convertTrip({
      flights: [{ currency: 'EUR', pricePerPerson: 100, trolleyPrice: 10, checkedPrice: 20 }],
      transfers: [{ currency: 'USD', price: 110 }],
      hotels: [{ currency: 'ILS', price: 500 }],
      skiPasses: [{ currency: 'EUR', price: 50 }],
      shops: [{ currency: 'EUR', prices: { helmet: 5 }, lessons: [{ pricePerPerson: 60, tiers: [{ upTo: 2, price: 100 }] }] }],
      expenses: [{ currency: 'EUR', amount: { min: 30, max: 50 } }],
    } as never, makeConverter(fx, 'ILS'));
    expect(t.flights[0]).toMatchObject({ pricePerPerson: 400, trolleyPrice: 40, checkedPrice: 80 });
    expect(t.transfers[0].price).toBeCloseTo(400);
    expect(t.hotels[0].price).toBe(500);
    expect(t.shops[0]).toMatchObject({ prices: { helmet: 20 }, lessons: [{ pricePerPerson: 240, tiers: [{ upTo: 2, price: 400 }] }] });
    expect(t.expenses[0].amount).toEqual({ min: 120, max: 200 });
  });
});

describe('migration', () => {
  it('upgrades v1 data all the way to the current version', async () => {
    const { migrate } = await import('../store/migrate');
    const d = migrate({
      settings: { currency: 'USD' },
      season: { start: '2026-12-01', end: '2027-04-18', chosenDates: { start: '2027-01-09', end: '2027-01-16' } },
      friends: [{ id: 'a', name: 'A', sport: 'ski', availability: ['2027-01-09'], budget: 1500, needsRental: true, rentalPerDay: 30, lessons: { wanted: true, type: 'group', days: 2, budgetPerDay: 50 } }],
      trips: [{
        id: 't', resortId: 'val-thorens', attendeeIds: ['a'], dates: null, status: 'draft', liftPassPerPerson: 350,
        flights: [{ id: 'f', airport: 'GVA', airline: 'X', fromCity: 'TLV', pricePerPerson: 300, outbound: 'Sat 06:10', inbound: 'Sat 18:00' }],
        transfers: [{ id: 'x' }], hotels: [{ id: 'h', distanceToLiftM: 400 }], selectedComboId: 'f|x|h',
      }],
    }, 1);
    expect(d.friends[0]).toMatchObject({
      id: 'a', defaultBudget: 1500, defaultBudgetCurrency: 'USD',
      gear: { equipment: 'intermediate', pieces: ['boots', 'helmet'] },
      lessons: { wanted: true, type: 'group', days: 2 },
    });
    expect(d.friends[0]).not.toHaveProperty('availability');
    expect(d.friends[0].lessons).not.toHaveProperty('budgetPerDay');
    expect(d.winters[0]).toMatchObject({ year: 2027, participants: [{ friendId: 'a', availability: ['2027-01-09'], budget: 1500, budgetCurrency: 'USD' }] });
    expect(d.vacations[0]).toMatchObject({ attendeeIds: ['a'], dates: { start: '2027-01-09' }, selectedTripId: 't', luggage: [] });
    const t = d.trips[0];
    expect(t.flights.map((f) => [f.id, f.direction, f.pricePerPerson, f.when, f.currency])).toEqual([
      ['f-o', 'outbound', 150, 'Sat 06:10', 'USD'],
      ['f-r', 'return', 150, 'Sat 18:00', 'USD'],
    ]);
    expect(t.hotels[0]).toMatchObject({ liftMin: 5, walkable: true, type: 'hotel', rating: null, currency: 'USD', per: 'night' });
    expect(t.skiPasses).toMatchObject([{ basis: 'whole-stay', price: 350, currency: 'USD' }]);
    expect(t.selectedComboId).toBe('f-o|f-r|x|h');
    // existing prices keep their currency; the app now shows everything in ILS
    expect(d.settings).toMatchObject({ currency: 'ILS', entryCurrency: 'USD', activeWinterId: d.winters[0].id });
  });

  it('merges ski and snowboard prices and turns old lesson rates into lesson offers', async () => {
    const { migrate } = await import('../store/migrate');
    const d = migrate({
      version: 3, settings: { currency: 'EUR' }, friends: [], winters: [], vacations: [],
      trips: [{ id: 't', flights: [], transfers: [], hotels: [], skiPasses: [], expenses: [],
        shops: [{ id: 's', prices: { 'skis:sport': 22, 'snowboard:sport': 20, 'skis:premium': 40, skiBoots: 9, boardBoots: 8, helmet: 4 }, groupLessonPerDay: 65, privateLessonPerDay: 0 }] }],
    }, 3);
    expect(d.trips[0].shops[0].prices).toEqual({ 'equipment:intermediate': 22, 'equipment:offpiste': 40, boots: 9, helmet: 4 });
    expect(d.trips[0].shops[0].lessons).toMatchObject([{ type: 'group', pricePerPerson: 65, dates: [], friendIds: [] }]);
    expect(d.trips[0].shops[0]).not.toHaveProperty('groupLessonPerDay');
  });
});

describe('resort index', () => {
  it('replaces starter resorts that belong to an indexed area and moves their trips', async () => {
    const { migrate } = await import('../store/migrate');
    const d = migrate({
      version: 5, settings: { currency: 'ILS' }, friends: [], winters: [], vacations: [],
      airports: [{ iata: 'GVA', name: 'Geneva Airport', city: 'Geneva', country: 'Switzerland' }],
      resorts: [
        { id: 'val-thorens', name: 'Val Thorens', country: 'France', region: '', info: {}, airports: [] },
        { id: 'chamonix', name: 'Chamonix', country: 'France', region: '', info: {}, airports: [] },
      ],
      trips: [{ id: 't', resortId: 'val-thorens', flights: [], transfers: [], hotels: [], skiPasses: [], shops: [], expenses: [] }],
    }, 5);
    const ids = d.resorts.map((r) => r.id);
    expect(ids).toContain('chamonix');
    expect(ids).not.toContain('val-thorens');
    expect(ids).toContain('les-3-vallees-val-thorens-les-menuires-meribel-courchevel');
    expect(d.resorts.filter((r) => r.indexSlug).length).toBe(39);
    expect(d.trips[0].resortId).toBe('les-3-vallees-val-thorens-les-menuires-meribel-courchevel');
    expect(d.airports.filter((a) => a.iata === 'GVA')).toHaveLength(1); // no duplicates
    expect(d.airports.some((a) => a.iata === 'BZO')).toBe(true); // airports new from the index
  });

  it('indexes 3★+ resorts over 140 km with maps and airports', async () => {
    const { RESORT_INDEX, indexAirports } = await import('../data/resortIndex');
    const all = Object.values(RESORT_INDEX);
    expect(all.length).toBeGreaterThan(30);
    for (const r of all) {
      expect(r.rating ?? 0).toBeGreaterThanOrEqual(3);
      expect(r.km.total ?? 0).toBeGreaterThan(140);
      expect(r.map).not.toBeNull();
      expect(indexAirports(r).length).toBeGreaterThan(0);
      expect(r.research?.arrival).toBeDefined();
    }
  });
});

describe('duplicating a vacation', () => {
  it('copies the vacation and its resorts with new ids, keeping the choices linked', async () => {
    const { useStore } = await import('../store/useStore');
    const st = useStore.getState();
    const w = st.createWinter(2031);
    const vid = useStore.getState().createVacation(w, { start: '2031-01-04', end: '2031-01-11' });
    useStore.getState().updateVacation(vid, { name: 'Jan', status: 'booked', plannerNote: 'Bring snacks' });
    const tA = useStore.getState().createTrip(vid, useStore.getState().resorts[0].id);
    const tB = useStore.getState().createTrip(vid, useStore.getState().resorts[1].id);
    useStore.getState().updateTrip(tB, { selectedComboId: 'f1|f2|t1|h1', passChoice: { x: 'none' } });
    useStore.getState().updateVacation(vid, { selectedTripId: tB });

    const copyId = useStore.getState().duplicateVacation(vid)!;
    const s = useStore.getState();
    const copy = s.vacations.find((v) => v.id === copyId)!;
    const copyTrips = s.trips.filter((t) => t.vacationId === copyId);
    expect(copy).toMatchObject({ name: 'Jan (copy)', status: 'planning', plannerNote: 'Bring snacks', winterId: w, dates: { start: '2031-01-04', end: '2031-01-11' } });
    expect(copyTrips).toHaveLength(2);
    expect(copyTrips.map((t) => t.id)).not.toContain(tA);
    const chosen = copyTrips.find((t) => t.id === copy.selectedTripId)!;
    expect(chosen.selectedComboId).toBe('f1|f2|t1|h1');
    // a deep copy: changing the copy leaves the original alone
    useStore.getState().updateTrip(chosen.id, { passChoice: { x: 'p1' } });
    expect(useStore.getState().trips.find((t) => t.id === tB)!.passChoice).toEqual({ x: 'none' });
    expect(s.vacations.findIndex((v) => v.id === copyId)).toBe(s.vacations.findIndex((v) => v.id === vid) + 1);
  });
});

describe('store location', () => {
  it('opens the link pasted, alone or with the name phones add, and searches for an address', () => {
    expect(mapsUrl('https://maps.app.goo.gl/abc')).toBe('https://maps.app.goo.gl/abc');
    expect(mapsUrl('Killy Sport https://maps.app.goo.gl/abc')).toBe('https://maps.app.goo.gl/abc');
    expect(mapsUrl(' 26 Place des Dolomites, Val & Co ')).toBe('https://www.google.com/maps/search/?api=1&query=26%20Place%20des%20Dolomites%2C%20Val%20%26%20Co');
  });
});

describe('towns', () => {
  it('matches towns however they are typed', () => {
    expect(townKey("  Val-d'Isère ")).toBe('val d isere');
    expect(sameTown("Val d'Isère", 'val d isere')).toBe(true);
    expect(sameTown('Tignes le Lac', 'Tignes')).toBe(false);
    expect(sameTown('', '')).toBe(false); // no town is never a match
  });

  it('measures against the selected hotel, else the chosen combination’s', () => {
    const hotels = [{ id: 'h1', name: 'A', town: 'Tignes' }, { id: 'h2', name: 'B', town: "Val d'Isère" }, { id: 'h3', name: 'C' }] as PricedTrip['hotels'];
    expect(homeTown({ hotels, selectedHotelId: 'h2', selectedComboId: 'o|r|t|h1' })?.town).toBe("Val d'Isère");
    expect(homeTown({ hotels, selectedHotelId: null, selectedComboId: 'o|r|t|h1' })?.town).toBe('Tignes');
    expect(homeTown({ hotels, selectedHotelId: 'h3', selectedComboId: null })).toBeNull(); // no town on it
    expect(homeTown({ hotels, selectedHotelId: null, selectedComboId: null })).toBeNull();
  });

  it('places lessons in their store’s town unless they meet elsewhere, and suggests each town once', () => {
    const shop = { id: 's', town: 'Tignes', lessons: [{ id: 'l1' }, { id: 'l2', town: 'Val Claret' }] } as unknown as RentalShop;
    expect(shop.lessons.map((l) => lessonTown(l, shop))).toEqual(['Tignes', 'Val Claret']);
    expect(tripTowns({ hotels: [{ town: 'tignes' }] as PricedTrip['hotels'], shops: [shop] })).toEqual(['tignes', 'Val Claret']);
  });
});

describe('lesson totals in the PDFs', () => {
  const m = (n: number) => `€${n}`;
  const base: LessonOffer = { id: 'l', type: 'private', dates: ['2027-02-03', '2027-02-04'], people: 1, pricePerPerson: 0, level: null, friendIds: [], notes: '' };
  it('gives the whole lesson’s price and how it is split', () => {
    const course = { ...base, total: 600, per: 'course' as const };
    expect(lessonTotal(course, 3)).toBe(600);
    expect(lessonTotalNote(course, 3, m)).toBe('€600 in total for the course, split 3 ways');
    const daily = { ...base, total: 300 };
    expect(lessonTotalNote(daily, 2, m)).toBe('€600 in total for 2 days, split 2 ways');
    const group = { ...base, type: 'group' as const, pricePerPerson: 50 };
    expect(lessonTotal(group, 4)).toBe(400);
    expect(lessonTotalNote({ ...daily, priceType: 'request' as const }, 2, m)).toBe('price on request');
  });
});
