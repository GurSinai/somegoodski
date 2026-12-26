import { AlertTriangle, ArrowDownUp, ArrowRight, Check, ClipboardList, Columns3, ExternalLink, LayoutGrid, Pin, Rows3, Trophy, X } from 'lucide-react';
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { buildCombos, gearKeys, missingFrom, needsStore, rentsGear, transfersComplete, withinEveryonesBudget, type Combo } from '../lib/combinations';
import { formatRange, nightsOf, flightWhen } from '../lib/dates';
import { STAY_TYPES, gearLabel, liftLabel, liftRank, stayLabel, transferLabel, transferRoute, comboTransferLabel, comboVia } from '../lib/labels';
import { cx, money, moneyRange } from '../lib/util';
import { useStore } from '../store/useStore';
import type { FlightOption, PricedTrip, Vacation, WinterFriend } from '../types';
import CostBar, { COST_COLORS, CostLegend } from './CostBar';
import { Avatar, Badge, Button, Empty, Segmented, Toggle } from './ui';

type SortKey = 'total' | 'flight' | 'hotel' | 'walk' | 'drive' | 'outDate' | 'retDate' | 'retLate';

/** A flight's take-off as a sortable number; flights without a date go last. */
const takeOff = (f: FlightOption | null) => (f?.date ? Date.parse(`${f.date}T${f.departTime || '00:00'}`) : Number.MAX_SAFE_INTEGER);
type View = 'table' | 'cards';

/** State kept on this device across reloads (e.g. pins), one copy per key. */
function useSaved<T>(key: string, initial: T): [T, (update: T | ((prev: T) => T)) => void] {
  const read = () => {
    try { const raw = localStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : initial; } catch { return initial; }
  };
  const [value, setValue] = useState<T>(read);
  // another trip shown in the same component: load its own copy
  useEffect(() => setValue(read()), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (update: T | ((prev: T) => T)) =>
    setValue((prev) => {
      const next = typeof update === 'function' ? (update as (p: T) => T)(prev) : update;
      try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* storage full or blocked: keep it for this visit */ }
      return next;
    });
  return [value, set];
}

/** Options the user pinned: only combinations that include them are shown. */
type Fixed = { outbound?: string; ret?: string; transfer?: string; hotel?: string };
type FixKey = keyof Fixed;

/** A small pin next to an option in a combination. */
function PinButton({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      title={on ? `Unpin this ${label}` : `Pin this ${label}: show only combinations with it`}
      className={cx('shrink-0 rounded-md p-1 transition', on ? 'bg-sky-100 text-sky-700' : 'text-slate-300 hover:bg-slate-100 hover:text-slate-600')}
    >
      <Pin size={13} className={on ? 'fill-current' : ''} />
    </button>
  );
}

const flightName = (f: FlightOption | null) => (f ? `${f.airline || 'Flight'} · ${f.airport}` : '—');

export default function TripComparison({ trip, vacation, friends, onSummary }: { trip: PricedTrip; vacation: Vacation; friends: WinterFriend[]; onSummary?: () => void }) {
  const currency = useStore((s) => s.settings.currency);
  const resort = useStore((s) => s.resorts.find((r) => r.id === trip.resortId));
  const updateTrip = useStore((s) => s.updateTrip);
  const updateVacation = useStore((s) => s.updateVacation);

  const [view, setView] = useState<View>('table');
  const [sort, setSort] = useState<SortKey>('total');
  const [airport, setAirport] = useState(''); // landing at
  const [leaveAirport, setLeaveAirport] = useState(''); // flying home from
  const [maxPP, setMaxPP] = useState(0);
  const [stayType, setStayType] = useState('');
  const [skiInOut, setSkiInOut] = useState(false);
  const [inBudget, setInBudget] = useState(false);
  const [hideIncomplete, setHideIncomplete] = useState(false);
  const [pinned, setPinned] = useSaved<string[]>(`somegoodski-compare-${trip.id}`, []); // whole combinations, side by side
  const [savedFixed, setFixed] = useSaved<Fixed>(`somegoodski-pins-${trip.id}`, {});
  // ignore pins on options that have since been deleted
  const fixed = useMemo<Fixed>(() => {
    const ids = new Set([...trip.flights, ...trip.transfers, ...trip.hotels].map((o) => o.id));
    return Object.fromEntries(Object.entries(savedFixed).filter(([, id]) => id && ids.has(id)));
  }, [savedFixed, trip]);
  const [focusId, setFocusId] = useState<string | null>(trip.selectedComboId);
  const [openId, setOpenId] = useState<string | null>(null); // the combination showing its price breakdown
  const pick = (id: string) => { setFocusId(id); setOpenId((o) => (o === id ? null : id)); };

  const m = (n: number) => money(n, currency);
  const mr = (r: { min: number; max: number }) => moneyRange(r, currency);
  const all = useMemo(() => buildCombos(trip, friends), [trip, friends]);
  const selectedHotel = trip.hotels.find((h) => h.id === trip.selectedHotelId); // the only hotel combined
  const drive = (iata: string) => resort?.airports.find((a) => a.iata === iata)?.driveTimeMin ?? 0;

  const combos = useMemo(() => {
    const list = all
      .filter((c) => (!airport || c.airport === airport) && (!leaveAirport || c.leaveAirport === leaveAirport))
      .filter((c) => (!fixed.outbound || c.outbound?.id === fixed.outbound) && (!fixed.ret || c.ret?.id === fixed.ret)
        && (!fixed.transfer || c.transfer?.id === fixed.transfer || c.transferBack?.id === fixed.transfer) && (!fixed.hotel || !!trip.selectedHotelId || c.hotel?.id === fixed.hotel))
      .filter((c) => !maxPP || c.perPerson.min <= maxPP)
      .filter((c) => !stayType || c.hotel?.type === stayType)
      .filter((c) => !skiInOut || c.hotel?.skiInOut)
      .filter((c) => !hideIncomplete || !c.incomplete)
      .filter((c) => !inBudget || withinEveryonesBudget(c));
    const key = (c: Combo) =>
      sort === 'outDate' ? takeOff(c.outbound)
      : sort === 'retDate' ? takeOff(c.ret)
      : sort === 'retLate' ? (c.ret?.date ? -takeOff(c.ret) : Number.MAX_SAFE_INTEGER)
      : sort === 'drive' ? drive(c.airport)
        : sort === 'walk' ? (c.hotel ? liftRank(c.hotel) : 999)
          : sort === 'flight' ? c.parts.flight
            : sort === 'hotel' ? c.parts.hotel
              : c.perPerson.min;
    return list.sort((a, b) => key(a) - key(b) || a.perPerson.min - b.perPerson.min);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, airport, leaveAirport, fixed, maxPP, stayType, skiInOut, hideIncomplete, inBudget, sort]);

  if (all.length === 0) {
    return (
      <Empty icon={<ArrowDownUp size={24} />} title="Nothing to compare yet">
        Add at least one departure or return flight on the Flights tab. The group’s flights are combined with transfers from the landing airport and every hotel.
      </Empty>
    );
  }

  const cheapestId = [...all].filter((c) => !c.incomplete).sort((a, b) => a.groupTotal.min - b.groupTotal.min)[0]?.id;
  const maxTotal = Math.max(...combos.map((c) => Object.values(c.parts).reduce((a, b) => a + b, 0)), 1);
  const focus = all.find((c) => c.id === focusId) ?? null;
  const pinnedCombos = pinned.map((id) => all.find((c) => c.id === id)).filter(Boolean) as Combo[];
  const togglePin = (id: string) => setPinned((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= 3 ? p : [...p, id]));
  const landings = [...new Set(all.map((c) => c.airport))];
  const leavings = [...new Set(all.map((c) => c.leaveAirport))];
  const hasRanges = all.some((c) => c.groupTotal.max !== c.groupTotal.min);
  const fix = (k: FixKey, id: string | undefined) => setFixed((f) => ({ ...f, [k]: f[k] === id ? undefined : id }));
  const pinOf = (k: FixKey, id: string | undefined, label: string) => (id ? <PinButton on={fixed[k] === id} onClick={() => fix(k, id)} label={label} /> : null);
  const anyFixed = Object.values(fixed).some(Boolean);
  const active = 'border-sky-300 bg-sky-50/60 font-semibold text-sky-800';
  const fixSelect = (k: FixKey, label: string, options: { id: string; text: string }[]) => (
    <select
      className={cx('input w-full py-1.5 text-xs', fixed[k] && active)}
      value={fixed[k] ?? ''}
      onChange={(e) => setFixed((f) => ({ ...f, [k]: e.target.value || undefined }))}
      aria-label={label}
    >
      <option value="">{label}: any</option>
      {options.map((o) => <option key={o.id} value={o.id}>📌 {o.text}</option>)}
    </select>
  );
  const flightText = (f: FlightOption) => [f.airline || 'Flight', f.direction === 'outbound' ? `→ ${f.airport}` : `${f.airport} →`, flightWhen(f), m(f.pricePerPerson)].filter(Boolean).join(' · ');
  /** One dropdown per leg: any flight, any flight at an airport, or one specific flight. */
  const legSelect = (k: 'outbound' | 'ret') => {
    const out = k === 'outbound';
    const ap = out ? airport : leaveAirport;
    const setAp = out ? setAirport : setLeaveAirport;
    const value = fixed[k] ?? (ap ? `ap:${ap}` : '');
    return (
      <select
        className={cx('input w-full py-1.5 text-xs', value && active)}
        value={value}
        aria-label={out ? 'Departure' : 'Return'}
        onChange={(e) => {
          const v = e.target.value;
          setAp(v.startsWith('ap:') ? v.slice(3) : '');
          setFixed((f) => ({ ...f, [k]: v && !v.startsWith('ap:') ? v : undefined }));
        }}
      >
        <option value="">{out ? '🛫 Departure: any' : '🛬 Return: any'}</option>
        <optgroup label="Airport">
          {(out ? landings : leavings).map((a) => <option key={a} value={`ap:${a}`}>{out ? `🛫 Land at ${a}` : `🛬 Fly home from ${a}`}</option>)}
        </optgroup>
        <optgroup label="Flight">
          {trip.flights.filter((f) => f.direction === (out ? 'outbound' : 'return')).map((f) => <option key={f.id} value={f.id}>📌 {flightText(f)}</option>)}
        </optgroup>
      </select>
    );
  };
  const anyFilter = anyFixed || Boolean(airport || leaveAirport);
  const target = focus ?? all.find((c) => c.id === trip.selectedComboId) ?? combos[0] ?? null;

  return (
    <div className="space-y-5">
      {/* Filters: each dropdown takes an airport or one specific option */}
      <div className={cx('card space-y-3 p-3', anyFilter && 'border-sky-200')}>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {legSelect('outbound')}
          {legSelect('ret')}
          {fixSelect('transfer', '🚐 Transfer', trip.transfers.map((t) => ({ id: t.id, text: [transferLabel(t.type), t.provider, transferRoute(t)].filter(Boolean).join(' · ') })))}
          {selectedHotel
            ? <div className="flex items-center rounded-2xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800" title="Unselect it on the Hotels tab to compare every hotel again">🏨 {selectedHotel.name || 'Hotel'} · selected</div>
            : fixSelect('hotel', '🏨 Hotel', trip.hotels.map((h) => ({ id: h.id, text: h.name || 'Hotel' })))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
        <select className="input w-auto py-1.5" value={stayType} onChange={(e) => setStayType(e.target.value)}>
          <option value="">Any stay</option>
          {STAY_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-slate-500">Max / person</span>
          <input type="number" className="input w-24 py-1.5" value={maxPP || ''} placeholder="any" onChange={(e) => setMaxPP(Number(e.target.value))} />
        </div>
        <Toggle checked={skiInOut} onChange={setSkiInOut} label="Ski-in/out" />
        <Toggle checked={inBudget} onChange={setInBudget} label="Within budgets" />
        <Toggle checked={hideIncomplete} onChange={setHideIncomplete} label="Hide incomplete" />
        {anyFilter && <button onClick={() => { setFixed({}); setAirport(''); setLeaveAirport(''); }} className="text-xs font-semibold text-sky-700 hover:underline">Clear picks</button>}
        <div className="ml-auto flex items-center gap-2">
          <select className="input w-auto py-1.5" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
            <option value="total">Sort: total / person</option>
            <option value="flight">Sort: flights</option>
            <option value="hotel">Sort: hotel price</option>
            <option value="walk">Sort: closest to lift</option>
            <option value="drive">Sort: drive time</option>
            <option value="outDate">Sort: departure, earliest</option>
            <option value="retDate">Sort: return, earliest</option>
            <option value="retLate">Sort: return, latest</option>
          </select>
          <Segmented size="sm" value={view} onChange={setView} options={[{ value: 'table', label: <Rows3 size={15} /> }, { value: 'cards', label: <LayoutGrid size={15} /> }]} />
        </div>
        </div>
      </div>

      {/* Pinned side-by-side */}
      {pinnedCombos.length > 0 && (
        <div className="card overflow-x-auto p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-2 font-bold"><Columns3 size={16} /> Side by side</h3>
            <Button size="sm" variant="ghost" onClick={() => setPinned([])}>Clear</Button>
          </div>
          <table className="w-full min-w-[520px] text-sm">
            <thead>
              <tr>
                <th />
                {pinnedCombos.map((c) => (
                  <th key={c.id} className="px-3 pb-2 text-left align-top">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-bold">{c.hotel?.name || 'No hotel'}</span>
                      <button onClick={() => togglePin(c.id)} className="text-slate-400 hover:text-slate-700"><X size={14} /></button>
                    </div>
                    <div className="text-xs font-normal text-slate-500">via {comboVia(c)}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {([
                ['Departure', (c: Combo) => `${flightName(c.outbound)}${c.outbound ? ` · ${m(c.outbound.pricePerPerson)}` : ''}`],
                ['Return', (c: Combo) => `${flightName(c.ret)}${c.ret ? ` · ${m(c.ret.pricePerPerson)}` : ''}`],
                ['Transfer', (c: Combo) => (c.transfer || c.transferBack ? `${comboTransferLabel(c)} · ${m(c.parts.transfer)}` : '—')],
                ['Drive time', (c: Combo) => `${drive(c.airport)} min`],
                ['Hotel', (c: Combo) => (c.hotel ? m(c.parts.hotel) : '—')],
                ['Stay', (c: Combo) => (c.hotel ? `${stayLabel(c.hotel.type)}${c.hotel.rating ? ` ${'★'.repeat(c.hotel.rating)}` : ''}` : '—')],
                ['To the lift', (c: Combo) => (c.hotel ? liftLabel(c.hotel) || '?' : '—')],
                ['Per person (avg)', (c: Combo) => <b className="text-base">{mr(c.perPerson)}</b>],
                ['Group total', (c: Combo) => mr(c.groupTotal)],
                ['Over budget', (c: Combo) => {
                  const over = c.costs.filter((x) => x.overBy > 0).length;
                  return over ? <span className="text-rose-600">{over} people</span> : <span className="text-emerald-600">No one</span>;
                }],
              ] as [string, (c: Combo) => ReactNode][]).map(([l, fn]) => (
                <tr key={l}>
                  <td className="whitespace-nowrap py-2 pr-3 text-xs font-semibold uppercase tracking-wide text-slate-400">{l}</td>
                  {pinnedCombos.map((c) => <td key={c.id} className="px-3 py-2">{fn(c)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm text-slate-500">
          {combos.length} of {all.length} combinations · average per person{hasRanges ? ', ranges include estimated expenses' : ''}
        </div>
        <CostLegend />
      </div>

      {combos.length === 0 ? (
        <div className="card p-8 text-center text-sm text-slate-500">No combinations match these filters.</div>
      ) : view === 'table' ? (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[980px] text-sm">
            <thead className="border-b border-slate-100 bg-slate-50/80 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-3">🛫 Departure</th>
                <th className="px-3 py-3">🛬 Return</th>
                <th className="px-3 py-3">Transfer</th>
                <th className="px-3 py-3">Hotel</th>
                <th className="w-44 px-3 py-3">Breakdown</th>
                <th className="px-3 py-3 text-right">Per person</th>
                <th className="px-3 py-3 text-right">Group</th>
                <th className="px-3 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {combos.map((c) => {
                const selected = trip.selectedComboId === c.id;
                return (
                  <Fragment key={c.id}>
                  <tr onClick={() => pick(c.id)}
                    className={cx('cursor-pointer transition', focusId === c.id ? 'bg-sky-50/70' : 'hover:bg-slate-50/70', selected && 'bg-emerald-50/70')}>
                    <td className="px-4 py-3"><div className="flex items-start gap-1"><div className="min-w-0 flex-1"><LegCell f={c.outbound} m={m} /></div>{pinOf('outbound', c.outbound?.id, 'departure')}</div></td>
                    <td className="px-3 py-3"><div className="flex items-start gap-1"><div className="min-w-0 flex-1"><LegCell f={c.ret} m={m} /></div>{pinOf('ret', c.ret?.id, 'return')}</div></td>
                    <td className="px-3 py-3">
                      <div className="flex items-start gap-1"><div className="min-w-0 flex-1">
                      {transfersComplete(c) ? (
                        <><div>{comboTransferLabel(c)}</div><div className="text-xs text-slate-500">{m(c.parts.transfer)} · {drive(c.airport)} min</div></>
                      ) : <Badge color="amber"><AlertTriangle size={11} /> none {c.transfer ? `to ${c.leaveAirport}` : `from ${c.airport}`}</Badge>}
                      </div>{!c.transferBack && pinOf('transfer', c.transfer?.id, 'transfer')}</div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-start gap-1"><div className="min-w-0 flex-1">
                      {c.hotel ? (
                        <>
                          <div className="flex items-center gap-1.5">{c.hotel.name || 'Hotel'}{c.hotel.skiInOut && <Badge color="green">ski-in/out</Badge>}</div>
                          <div className="text-xs text-slate-500">{m(c.parts.hotel)} · {stayLabel(c.hotel.type)}{!c.hotel.skiInOut && c.hotel.liftMin ? ` · ${c.hotel.walkable ? '🚶' : '🚗'}${c.hotel.liftMin}′` : ''}</div>
                        </>
                      ) : <Badge color="amber"><AlertTriangle size={11} /> no hotel</Badge>}
                      </div>{pinOf('hotel', c.hotel?.id, 'hotel')}</div>
                    </td>
                    <td className="px-3 py-3"><CostBar parts={c.parts} max={maxTotal} /></td>
                    <td className="px-3 py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5 text-base font-extrabold">
                        {c.id === cheapestId && <span title="Cheapest complete option"><Trophy size={15} className="text-amber-500" /></span>}
                        {mr(c.perPerson)}
                      </div>
                      {!withinEveryonesBudget(c) && <div className="text-xs text-rose-500">over someone’s budget</div>}
                    </td>
                    <td className="px-3 py-3 text-right text-slate-600">{mr(c.groupTotal)}</td>
                    <td className="px-3 py-3">
                      <button onClick={(e) => { e.stopPropagation(); togglePin(c.id); }}
                        className={cx('rounded p-1.5 transition', pinned.includes(c.id) ? 'text-sky-600' : 'text-slate-300 hover:text-slate-600')}
                        title={pinned.includes(c.id) ? 'Remove from side by side' : 'Compare side by side (max 3)'}>
                        <Columns3 size={15} />
                      </button>
                    </td>
                  </tr>
                  {openId === c.id && (
                    <tr className="bg-sky-50/40"><td colSpan={8} className="px-4 pb-4 pt-1"><Breakdown c={c} m={m} mr={mr} /></td></tr>
                  )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {combos.map((c) => (
            <div key={c.id} onClick={() => pick(c.id)}
              className={cx('card cursor-pointer p-5 transition hover:shadow-lift', focusId === c.id && 'ring-2 ring-sky-300', trip.selectedComboId === c.id && 'border-emerald-200 bg-emerald-50/50')}>
              <div className="flex items-start justify-between">
                <div>
                  <div className="font-bold">{c.hotel?.name || 'No hotel yet'}</div>
                  <div className="text-xs text-slate-500">via {comboVia(c)} · {drive(c.airport)} min drive</div>
                </div>
                <button onClick={(e) => { e.stopPropagation(); togglePin(c.id); }} title="Compare side by side (max 3)" className={pinned.includes(c.id) ? 'text-sky-600' : 'text-slate-300 hover:text-slate-600'}><Columns3 size={15} /></button>
              </div>
              <div className="mt-3 flex flex-wrap items-baseline gap-2">
                <span className="text-2xl font-extrabold">{mr(c.perPerson)}</span>
                <span className="text-xs text-slate-500">avg / person</span>
                {c.id === cheapestId && <Badge color="amber"><Trophy size={11} /> Cheapest</Badge>}
              </div>
              <div className="mt-2"><CostBar parts={c.parts} max={maxTotal} height={8} /></div>
              <div className="mt-3 space-y-1 text-xs text-slate-600">
                <Line k="🛫 Departure" v={c.outbound ? `${flightName(c.outbound)} · ${m(c.outbound.pricePerPerson)}` : 'missing'} warn={!c.outbound} pin={pinOf('outbound', c.outbound?.id, 'departure')} />
                <Line k="🛬 Return" v={c.ret ? `${flightName(c.ret)} · ${m(c.ret.pricePerPerson)}` : 'missing'} warn={!c.ret} pin={pinOf('ret', c.ret?.id, 'return')} />
                <Line k="🚐 Transfer" v={c.transfer || c.transferBack ? `${comboTransferLabel(c)} · ${m(c.parts.transfer)}` : 'missing'} warn={!transfersComplete(c)} pin={!c.transferBack ? pinOf('transfer', c.transfer?.id, 'transfer') : null} />
                <Line k="🏨 Hotel" v={c.hotel ? `${stayLabel(c.hotel.type)}${c.hotel.skiInOut ? ' · ski-in/out' : ''} · ${m(c.parts.hotel)}` : 'missing'} warn={!c.hotel} pin={pinOf('hotel', c.hotel?.id, 'hotel')} />
              </div>
              {openId === c.id && <div className="mt-3 border-t border-slate-100 pt-3"><Breakdown c={c} m={m} mr={mr} /></div>}
            </div>
          ))}
        </div>
      )}

      {/* Focused combo: per-friend breakdown */}
      {focus && (
        <div className="card p-6">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="label mb-1">Per-rider breakdown</div>
              <div className="text-lg font-bold">
                {flightName(focus.outbound)} → {focus.transfer ? transferLabel(focus.transfer.type) : '?'} → {focus.hotel?.name || '?'}{focus.leaveAirport !== focus.airport ? ` → ${focus.transferBack ? transferLabel(focus.transferBack.type) : '?'}` : ''} → {flightName(focus.ret)}
              </div>
              <div className="mt-1 flex gap-3 text-xs">
                {([['Departure', focus.outbound?.link], ['Return', focus.ret?.link], ['Transfer', focus.transfer?.link], ['Transfer home', focus.transferBack?.link], ['Hotel', focus.hotel?.link]] as const)
                  .filter(([, l]) => l)
                  .map(([name, l]) => (
                    <a key={name} href={l} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sky-600 hover:underline">{name} <ExternalLink size={11} /></a>
                  ))}
              </div>
            </div>
            {trip.selectedComboId === focus.id ? (
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => updateTrip(trip.id, { selectedComboId: null })}>
                  <Check size={16} className="text-emerald-600" /> Selected plan (click to unselect)
                </Button>
                {vacation.selectedTripId === trip.id && (onSummary ? (
                  <Button variant="accent" onClick={onSummary}><ClipboardList size={16} /> Vacation summary →</Button>
                ) : (
                  <Link to={`/w/${vacation.winterId}/v/${vacation.id}/summary`}>
                    <Button variant="accent"><ClipboardList size={16} /> Vacation summary →</Button>
                  </Link>
                ))}
              </div>
            ) : (
              <Button variant="accent" onClick={() => {
                updateTrip(trip.id, { selectedComboId: focus.id });
                // the first resort with a chosen combination becomes the vacation's pick
                if (!vacation.selectedTripId) updateVacation(vacation.id, { selectedTripId: trip.id });
              }}>
                <Trophy size={16} /> Select this combination
              </Button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead className="text-left text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="py-2">Rider</th>
                  <th className="py-2 text-right">Flights</th>
                  <th className="py-2 text-right">Bags</th>
                  <th className="py-2 text-right">Transfer + hotel</th>
                  <th className="py-2 text-right">Ski pass</th>
                  <th className="py-2 text-right">Rental + lessons</th>
                  <th className="py-2 text-right">Extras</th>
                  <th className="py-2 text-right">Total</th>
                  <th className="w-40 py-2 pl-4">vs budget</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {focus.costs.map((fc) => {
                  const f = friends.find((x) => x.id === fc.friendId)!;
                  const pct = fc.budget ? Math.min(100, (fc.total.max / fc.budget) * 100) : 0;
                  const ownFlight = (leg: 'outbound' | 'return', taken: FlightOption | null, groupF: FlightOption | null) =>
                    taken?.id !== groupF?.id ? (taken ? `${leg === 'outbound' ? '🛫' : '🛬'} ${taken.airline || 'own'}` : `no ${leg === 'outbound' ? 'departure' : 'return'}`) : null;
                  const notes = [ownFlight('outbound', fc.outbound, focus.outbound), ownFlight('return', fc.ret, focus.ret)].filter(Boolean);
                  return (
                    <tr key={fc.friendId}>
                      <td className="py-2.5">
                        <span className="flex items-center gap-2 font-semibold"><Avatar name={f.name} color={f.color} size={26} /> {f.name}</span>
                        {notes.length > 0 && <div className="ml-8 text-[11px] text-sky-600">{notes.join(' · ')}</div>}
                      </td>
                      <td className="py-2.5 text-right">{m(fc.flights)}</td>
                      <td className="py-2.5 text-right text-slate-500">{fc.luggage ? m(fc.luggage) : '🎒'}</td>
                      <td className="py-2.5 text-right">{m(fc.transfer + fc.hotel)}</td>
                      <td className="py-2.5 text-right text-slate-500" title={fc.pass?.name}>{fc.skiPass ? m(fc.skiPass) : '—'}</td>
                      <td className="py-2.5 text-right text-slate-500" title={fc.quote?.shops.map((s) => s.name).join(', ')}>{fc.rental + fc.lessons ? m(fc.rental + fc.lessons) : '—'}</td>
                      <td className="py-2.5 text-right text-slate-500" title={fc.expenseLines.map((l) => `${l.expense.name}: ${mr(l.amount)}`).join('\n')}>{fc.expenses.max ? mr(fc.expenses) : '—'}</td>
                      <td className="py-2.5 text-right font-bold">{mr(fc.total)}</td>
                      <td className="py-2.5 pl-4">
                        {fc.budget ? (
                          <div>
                            <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                              <div className={cx('h-full rounded-full', fc.overBy ? 'bg-rose-500' : fc.mayExceed ? 'bg-amber-400' : 'bg-emerald-500')} style={{ width: `${pct}%` }} />
                            </div>
                            <div className={cx('mt-0.5 text-xs', fc.overBy ? 'text-rose-600' : fc.mayExceed ? 'text-amber-600' : 'text-emerald-600')}>
                              {fc.overBy ? `${m(fc.overBy)} over` : fc.mayExceed ? 'may go over' : `${m(fc.budget - fc.total.max)} left`}
                            </div>
                          </div>
                        ) : <span className="text-xs text-slate-400">no budget</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {target && <MissingOrItinerary c={target} trip={trip} friends={friends} m={m} />}
    </div>
  );
}

/** The average price per person, part by part, adding up to the plan's total. */
function Breakdown({ c, m, mr }: { c: Combo; m: (n: number) => string; mr: (r: { min: number; max: number }) => string }) {
  const n = Math.max(1, c.costs.length);
  const avg = (fn: (x: Combo['costs'][number]) => number) => c.costs.reduce((s, x) => s + fn(x), 0) / n;
  const extras = { min: avg((x) => x.expenses.min), max: avg((x) => x.expenses.max) };
  const parts: [string, string, string][] = [
    ['🛫 Flights', m(avg((x) => x.flights)), COST_COLORS.flight],
    ['🧳 Bags', m(avg((x) => x.luggage)), COST_COLORS.flight],
    ['🚐 Transfer', m(avg((x) => x.transfer)), COST_COLORS.transfer],
    ['🏨 Hotel', m(avg((x) => x.hotel)), COST_COLORS.hotel],
    ['🎫 Ski pass', m(avg((x) => x.skiPass)), COST_COLORS.liftPass],
    ['🎿 Rental', m(avg((x) => x.rental)), COST_COLORS.extras],
    ['🎓 Lessons', m(avg((x) => x.lessons)), COST_COLORS.extras],
    ['🧾 Extras', mr(extras), COST_COLORS.extras],
  ];
  return (
    <div onClick={(e) => e.stopPropagation()} className="cursor-default">
      <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Average per person</div>
      <div className="flex flex-wrap items-center gap-1.5 text-sm">
        {parts.map(([label, value, color], i) => (
          <Fragment key={label}>
            {i > 0 && <span className="text-slate-300">+</span>}
            <span className="rounded-lg border border-slate-100 bg-white px-2 py-1" style={{ borderLeft: `3px solid ${color}` }}>
              <span className="block text-[10px] text-slate-400">{label}</span>
              <span className="font-semibold">{value}</span>
            </span>
          </Fragment>
        ))}
        <span className="text-slate-300">=</span>
        <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-white">
          <span className="block text-[10px] text-white/60">Per person</span>
          <span className="font-extrabold">{mr(c.perPerson)}</span>
        </span>
      </div>
    </div>
  );
}

/** What the plan still lacks; once nothing is missing, the trip in order from flight out to flight home. */
function MissingOrItinerary({ c, trip, friends, m }: { c: Combo; trip: PricedTrip; friends: WinterFriend[]; m: (n: number) => string }) {
  const name = (id: string) => friends.find((f) => f.id === id)?.name ?? '?';
  const missing: string[] = [];
  if (!trip.dates) missing.push('Trip dates');
  if (!c.outbound) missing.push('🛫 A departure flight');
  if (!c.ret) missing.push('🛬 A return flight');
  if (!c.transfer && !c.transferBack) missing.push(`🚐 A transfer from ${c.airport}`);
  else if (!transfersComplete(c)) missing.push(c.transfer ? `🚐 A transfer home to ${c.leaveAirport}` : `🚐 A transfer from ${c.airport}`);
  if (!c.hotel && !c.costs.some((x) => x.stay)) missing.push('🏨 A hotel');
  if (!trip.skiPasses.length) missing.push('🎫 Ski pass prices');
  const renters = friends.filter((f) => gearKeys(f).length);
  if (renters.length && !trip.shops.some(rentsGear)) missing.push(`🎿 Gear rental for ${renters.map((f) => f.name).join(', ')}`);
  for (const x of c.costs) {
    if (needsStore(x.quote)) missing.push(`🎿 A rental store for ${name(x.friendId)}: no single store has everything`);
    else if (x.quote?.missing.length) missing.push(`🎿 ${name(x.friendId)}: ${missingFrom(x.quote)} ${x.quote.missing.map(gearLabel).join(', ').toLowerCase()}`);
  }
  const noLesson = friends.filter((f) => f.lessons.wanted && !c.costs.find((x) => x.friendId === f.id)?.lessonLines.length);
  if (noLesson.length) missing.push(`🎓 Lessons for ${noLesson.map((f) => f.name).join(', ')}`);
  for (const s of new Set(c.costs.flatMap((x) => x.lessonLines.filter((l) => l.lesson.priceType === 'request').map((l) => l.shop.name)))) missing.push(`🎓 The lesson price from ${s} (on request)`);

  if (missing.length) {
    return (
      <div className="card border-amber-200 bg-amber-50/50 p-5">
        <h3 className="flex items-center gap-2 font-bold text-amber-900"><AlertTriangle size={16} /> Still missing for this plan</h3>
        <p className="mb-3 text-xs text-amber-800/80">Add these to see the full price and the trip’s itinerary.</p>
        <ul className="grid gap-1.5 text-sm text-slate-700 sm:grid-cols-2">
          {missing.map((x) => <li key={x} className="rounded-xl bg-white px-3 py-2 shadow-sm">{x}</li>)}
        </ul>
      </div>
    );
  }

  const day = (f: FlightOption | null) => (f ? flightWhen(f) : '');
  const stays = [...new Map(c.costs.filter((x) => x.stay).map((x) => [x.stay!.id, x.stay!])).values()];
  const shops = [...new Map(c.costs.filter((x) => x.rental).flatMap((x) => x.quote!.shops.map((s) => [s.id, s.name] as const))).values()];
  const passes = [...new Set(c.costs.map((x) => x.pass?.name).filter(Boolean))];
  const lessons = [...new Set(c.costs.flatMap((x) => x.lessonLines.map((l) => l.shop.name)))];
  const back = c.transferBack ?? c.transfer;
  const steps: { icon: string; title: string; sub: string; color: string }[] = [
    { icon: '🛫', title: `${c.outbound!.airline || 'Flight'} ${c.outbound!.homeCity || ''} → ${c.outbound!.airport}`, sub: day(c.outbound), color: COST_COLORS.flight },
    { icon: '🚐', title: transferLabel(c.transfer!.type), sub: `${c.airport} → resort${c.transfer!.provider ? ` · ${c.transfer!.provider}` : ''}`, color: COST_COLORS.transfer },
    { icon: '🏨', title: stays.map((h) => h.name || 'Hotel').join(' + '), sub: `${nightsOf(trip.dates)} nights · ${formatRange(trip.dates)}`, color: COST_COLORS.hotel },
    ...(shops.length ? [{ icon: '🎿', title: 'Gear rental', sub: shops.join(', '), color: COST_COLORS.extras }] : []),
    ...(passes.length ? [{ icon: '🎫', title: 'Ski pass', sub: passes.join(', '), color: COST_COLORS.liftPass }] : []),
    ...(lessons.length ? [{ icon: '🎓', title: 'Lessons', sub: lessons.join(', '), color: COST_COLORS.extras }] : []),
    { icon: '🚐', title: transferLabel(back!.type), sub: `resort → ${c.leaveAirport}${back!.provider ? ` · ${back!.provider}` : ''}`, color: COST_COLORS.transfer },
    { icon: '🛬', title: `${c.ret!.airline || 'Flight'} ${c.ret!.airport} → ${c.ret!.homeCity || ''}`, sub: day(c.ret), color: COST_COLORS.flight },
  ];
  return (
    <div className="card p-5">
      <h3 className="mb-3 flex items-center gap-2 font-bold"><Check size={16} className="text-emerald-600" /> Itinerary <span className="text-xs font-normal text-slate-400">{m(c.perPerson.min)}{c.perPerson.max !== c.perPerson.min ? '+' : ''} per person</span></h3>
      <div className="flex flex-wrap items-stretch gap-1.5">
        {steps.map((s, i) => (
          <Fragment key={i}>
            {i > 0 && <ArrowRight size={14} className="self-center text-slate-300" />}
            <div className="min-w-[7.5rem] max-w-[14rem] rounded-xl border border-slate-100 bg-white px-3 py-2" style={{ borderTop: `3px solid ${s.color}` }}>
              <div className="text-sm font-semibold">{s.icon} {s.title}</div>
              {s.sub && <div className="text-[11px] text-slate-500">{s.sub}</div>}
            </div>
          </Fragment>
        ))}
      </div>
    </div>
  );
}

function LegCell({ f, m }: { f: FlightOption | null; m: (n: number) => string }) {
  if (!f) return <Badge color="amber"><AlertTriangle size={11} /> none</Badge>;
  return (
    <>
      <div className="font-semibold">{f.airline || 'Flight'} <span className="font-normal text-slate-400">{f.airport}</span></div>
      <div className="text-xs text-slate-500">{m(f.pricePerPerson)}{flightWhen(f) ? ` · ${flightWhen(f)}` : ''}</div>
    </>
  );
}

function Line({ k, v, warn, pin }: { k: string; v: string; warn?: boolean; pin?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="shrink-0 text-slate-500">{k}</span>
      <span className="flex items-center gap-1 text-right"><span className={warn ? 'text-amber-600' : ''}>{v}</span>{pin}</span>
    </div>
  );
}
