import type { AskTopic, HotelOption, StayType, GearPiece, GearPriceKey, GearTier, SkillLevel, Sport, TransferRoute, TransferType, VacationStatus } from '../types';

export const SKILLS: { value: SkillLevel; label: string; color: string; dot: string }[] = [
  { value: 'never', label: 'First timer', color: 'slate', dot: '#94a3b8' },
  { value: 'beginner', label: 'Beginner', color: 'green', dot: '#10b981' },
  { value: 'intermediate', label: 'Intermediate', color: 'sky', dot: '#0ea5e9' },
  { value: 'advanced', label: 'Advanced', color: 'rose', dot: '#ef4444' },
  { value: 'expert', label: 'Expert', color: 'violet', dot: '#1e293b' },
];
export const skill = (v: SkillLevel) => SKILLS.find((s) => s.value === v)!;

export const ASK_TOPICS: { value: AskTopic; label: string }[] = [
  { value: 'sport', label: 'ski or board' },
  { value: 'skill', label: 'skill level' },
  { value: 'equipment', label: 'ski / board rental' },
  { value: 'pieces', label: 'other rental gear' },
  { value: 'lessons', label: 'lessons' },
];
/** What's still to ask a rider, in a fixed order: "skill level, lessons". */
export const askLabels = (f: { ask?: AskTopic[] }) => ASK_TOPICS.filter((t) => f.ask?.includes(t.value)).map((t) => t.label);

export const SPORTS: { value: Sport; label: string; emoji: string }[] = [
  { value: 'ski', label: 'Ski', emoji: '⛷️' },
  { value: 'snowboard', label: 'Snowboard', emoji: '🏂' },
  { value: 'both', label: 'Both', emoji: '⛷️🏂' },
];
export const sport = (v: Sport) => SPORTS.find((s) => s.value === v)!;

export const TRANSFER_TYPES: { value: TransferType; label: string }[] = [
  { value: 'shuttle', label: 'Shared shuttle' },
  { value: 'private', label: 'Private transfer' },
  { value: 'bus', label: 'Bus' },
  { value: 'train', label: 'Train' },
  { value: 'rental-car', label: 'Rental car' },
  { value: 'other', label: 'Other' },
];
export const transferLabel = (type: string) => TRANSFER_TYPES.find((t) => t.value === type)?.label ?? type;
type ComboTransfers = { airport: string; leaveAirport: string; transfer: { type: string } | null; transferBack: { type: string } | null };
/** "Shuttle" (both ways), "Shuttle (GVA) + Train (LYS)", or "Shuttle there + Taxi back". */
export function comboTransferLabel(c: ComboTransfers): string {
  if (!c.transferBack) return c.transfer ? transferLabel(c.transfer.type) : '';
  const same = c.leaveAirport === c.airport;
  const part = (t: { type: string } | null, where: string) => `${t ? transferLabel(t.type) : 'none'} ${where}`;
  return `${part(c.transfer, same ? 'there' : `(${c.airport})`)} + ${part(c.transferBack, same ? 'back' : `(${c.leaveAirport})`)}`;
}

export const TRANSFER_ROUTES: { value: TransferRoute; label: string }[] = [
  { value: 'round', label: 'Both ways' },
  { value: 'arrive', label: 'To the resort' },
  { value: 'depart', label: 'From the resort' },
];
/** "GVA ⇄ resort", "GVA → resort → LYS", "GVA → resort", "resort → GVA". */
export function transferRoute(t: { airport: string; route?: TransferRoute; returnAirport?: string }): string {
  if (t.route === 'arrive') return `${t.airport} → resort`;
  if (t.route === 'depart') return `resort → ${t.airport}`;
  if (t.returnAirport && t.returnAirport !== t.airport) return `${t.airport} → resort → ${t.returnAirport}`;
  return `${t.airport} ⇄ resort`;
}
/** "GVA", or "GVA → LYS" when flying home from another airport. */
export const comboVia = (c: { airport: string; leaveAirport: string }) => (c.leaveAirport === c.airport ? c.airport : `${c.airport} → ${c.leaveAirport}`);

export const STAY_TYPES: { value: StayType; label: string }[] = [
  { value: 'dorm', label: 'Dorms' },
  { value: 'apartment', label: 'Apartment' },
  { value: 'hotel', label: 'Hotel' },
];
export const stayLabel = (t: StayType) => STAY_TYPES.find((x) => x.value === t)?.label ?? t;

type LiftFields = Pick<HotelOption, 'skiInOut' | 'walkable' | 'liftMin'>;
/** "Ski-in / ski-out", "5 min walk to the lift", "15 min drive to the lift"… */
export function liftLabel(h: LiftFields): string {
  if (h.skiInOut) return 'Ski-in / ski-out';
  if (h.liftMin) return `${h.liftMin} min ${h.walkable ? 'walk' : 'drive'} to the lift`;
  return h.walkable ? 'Walking distance to the lift' : '';
}
/** Sort key: ski-in/out first, then walks, then drives. */
export const liftRank = (h: LiftFields) => (h.skiInOut ? 0 : h.walkable ? h.liftMin || 30 : 100 + (h.liftMin || 60));

export const STATUSES: { value: VacationStatus; label: string; color: string }[] = [
  { value: 'planning', label: 'Planning', color: 'sky' },
  { value: 'decided', label: 'Decided', color: 'amber' },
  { value: 'booked', label: 'Booked', color: 'green' },
];
export const statusOf = (v: VacationStatus) => STATUSES.find((s) => s.value === v)!;

export const GEAR_TIERS: { value: GearTier; label: string; hint: string }[] = [
  { value: 'basic', label: 'Basic', hint: 'first timers, beginners' },
  { value: 'intermediate', label: 'Intermediate', hint: 'confident on blues and reds' },
  { value: 'advanced', label: 'Advanced', hint: 'blacks, performance models' },
  { value: 'offpiste', label: 'Off-piste', hint: 'freeride, powder' },
];

export const GEAR_PIECES: { value: GearPiece; label: string; emoji: string }[] = [
  { value: 'boots', label: 'Boots', emoji: '🥾' },
  { value: 'helmet', label: 'Helmet', emoji: '⛑️' },
  { value: 'goggles', label: 'Goggles', emoji: '🥽' },
  { value: 'gloves', label: 'Gloves', emoji: '🧤' },
  { value: 'jacket', label: 'Jacket', emoji: '🧥' },
  { value: 'pants', label: 'Pants', emoji: '👖' },
];

/** Piste-style marks for each gear level. */
export const TIER_ICON: Record<GearTier, string> = { basic: '🟪', intermediate: '🟥', advanced: '⬛', offpiste: '⬛⬛' };

/** Every price a shop can list, grouped for the store form and in display order. */
export const GEAR_PRICE_GROUPS: { title: string; rows: { key: GearPriceKey; label: string; icon?: string }[] }[] = [
  { title: '⛷️ Ski', rows: [
    ...GEAR_TIERS.map((t) => ({ key: `equipment:${t.value}` as GearPriceKey, label: `Skis · ${t.label}`, icon: TIER_ICON[t.value] })),
    { key: 'boots', label: 'Ski boots', icon: '🥾' },
  ] },
  { title: '🏂 Snowboard', rows: [
    ...GEAR_TIERS.map((t) => ({ key: `snowboard:${t.value}` as GearPriceKey, label: `Snowboard · ${t.label}`, icon: TIER_ICON[t.value] })),
    { key: 'snowboard-boots', label: 'Snowboard boots', icon: '🥾' },
  ] },
  { title: 'Everyone', rows: GEAR_PIECES.filter((p) => p.value !== 'boots').flatMap((p) => [
    { key: p.value as GearPriceKey, label: p.label, icon: p.emoji },
    ...(p.value === 'goggles' ? [{ key: 'goggles-otg' as GearPriceKey, label: 'Goggles over glasses', icon: '👓' }] : []),
  ]) },
];
/** What an item a store prices at 0 comes with. */
export const comesWith = (key: GearPriceKey) =>
  key === 'snowboard-boots' ? 'the snowboard' : key === 'boots' || key === 'helmet' ? 'the skis' : key === 'pants' ? 'the jacket' : key === 'jacket' ? 'the pants' : 'other gear';

export const GEAR_PRICE_ROWS = GEAR_PRICE_GROUPS.flatMap((g) => g.rows);
export const gearLabel = (key: GearPriceKey | 'lessons') => (key === 'lessons' ? 'lessons' : GEAR_PRICE_ROWS.find((r) => r.key === key)?.label ?? key);
