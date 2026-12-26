import { format } from 'date-fns';
import { Copy, GraduationCap, Pencil, Plus, Trash2, Users, X } from 'lucide-react';
import { useState } from 'react';
import { lessonMax, lessonRiders, lessonShare, lessonTimes, privateTotal } from '../lib/combinations';
import { daysBetween, fromISO } from '../lib/dates';
import { SKILLS } from '../lib/labels';
import { copyLesson } from '../lib/lessons';
import { cx, money, uid } from '../lib/util';
import type { Currency, LessonOffer, LessonTier, LessonType, PricedTrip, WinterFriend } from '../types';
import TownField from './TownField';
import { Avatar, Badge, Button, Field, NumberInput, Segmented, Toggle } from './ui';

const blankLesson = (type: LessonType): LessonOffer => ({
  id: uid(), type, dates: [], people: 0, pricePerPerson: 0, total: type === 'private' ? 0 : undefined, level: null, friendIds: [], notes: '',
});

/** Prices by group size, smallest first: "1–2 people €374 · 3–4 people €410". */
export const lessonTiersLabel = (l: LessonOffer, m: (n: number) => string) => {
  const tiers = l.type === 'private' ? [...(l.tiers ?? [])].sort((a, b) => a.upTo - b.upTo) : [];
  return tiers.map((t, i) => {
    const from = i ? tiers[i - 1].upTo + 1 : 1;
    return `${from < t.upTo ? `${from}–${t.upTo} people` : t.upTo === 1 ? '1 person' : `${t.upTo} people`} ${m(t.price)}`;
  }).join(' · ');
};

/** The price as the school quotes it: "€60 per person / day", "from €180 per day", "€374 for the course". */
export const lessonPriceLabel = (l: LessonOffer, m: (n: number) => string, riders = 1) => {
  if (l.priceType === 'request') return 'Price on request';
  const price = l.type === 'group' ? `${m(l.pricePerPerson)} per person` : m(privateTotal(l, riders));
  return `${l.priceType === 'from' ? 'from ' : ''}${price}${l.per === 'course' ? ' for the course' : l.type === 'group' ? ' / day' : ' per day'}`;
};

/** "3 h · 9:00–12:00 · max 4 people", as far as it's known. */
export const lessonFacts = (l: LessonOffer) => {
  const max = lessonMax(l);
  return [l.hours ? `${l.hours} h` : '', l.time, max ? `max ${max} ${max === 1 ? 'person' : 'people'}` : ''].filter(Boolean).join(' · ');
};

export const lessonTitle = (l: LessonOffer) =>
  `${l.type === 'group' ? 'Group lesson' : 'Private lesson'}${l.level ? ` · ${SKILLS.find((s) => s.value === l.level)?.label}` : ''}`;

export const lessonDaysLabel = (l: LessonOffer) =>
  l.dates.length ? `${l.dates.length} day${l.dates.length > 1 ? 's' : ''}: ${l.dates.map((d) => format(fromISO(d), 'EEE d')).join(', ')}` : 'No days picked';

/** The lessons a ski store offers, edited inside the store form. Prices are in the store's currency. */
export default function LessonEditor({ lessons, onChange, currency, trip, friends, shopTown }: {
  shopTown?: string; // where the store is: a lesson's own town defaults to it
  lessons: LessonOffer[];
  onChange: (lessons: LessonOffer[]) => void;
  currency: Currency;
  trip: PricedTrip;
  friends: WinterFriend[];
}) {
  const [editing, setEditing] = useState<LessonOffer | null>(null);
  const m = (n: number) => money(n, currency);
  const save = (l: LessonOffer) => {
    onChange(lessons.some((x) => x.id === l.id) ? lessons.map((x) => (x.id === l.id ? l : x)) : [...lessons, l]);
    setEditing(null);
  };

  return (
    <div className="rounded-2xl bg-slate-50/80 p-4">
      <div className="mb-2 flex items-center justify-between">
        <span className="label mb-0">Lessons</span>
        {!editing && (
          <Button size="sm" onClick={() => setEditing(blankLesson('group'))}>
            <Plus size={13} /> Add lesson
          </Button>
        )}
      </div>

      {lessons.length === 0 && !editing && <p className="text-xs text-slate-400">No lessons yet. Add group or private lessons this store offers.</p>}

      <div className="space-y-2">
        {lessons.map((l) =>
          editing?.id === l.id ? null : (
            <div key={l.id} className="flex items-start gap-3 rounded-xl bg-white p-3 shadow-sm">
              <GraduationCap size={16} className="mt-0.5 shrink-0 text-amber-500" />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold">{lessonTitle(l)}</div>
                <div className="text-xs text-slate-500">{[lessonDaysLabel(l), lessonFacts(l), lessonTiersLabel(l, m) || lessonPriceLabel(l, m)].filter(Boolean).join(' · ')}</div>
                <div className="mt-1 flex -space-x-1">
                  {friends.filter((f) => l.friendIds.includes(f.id)).map((f) => <Avatar key={f.id} name={f.name} color={f.color} size={20} ring />)}
                  {!l.friendIds.length && <span className="text-xs text-amber-600">No riders assigned</span>}
                </div>
              </div>
              {!editing && (
                <>
                  <button type="button" className="rounded-full p-1 text-slate-300 hover:text-slate-600" onClick={() => setEditing(copyLesson(l))} title="Duplicate lesson"><Copy size={14} /></button>
                  <button type="button" className="rounded-full p-1 text-slate-300 hover:text-slate-600" onClick={() => setEditing(l)} title="Edit lesson"><Pencil size={14} /></button>
                </>
              )}
              <button type="button" className="rounded-full p-1 text-slate-300 hover:text-rose-500" onClick={() => onChange(lessons.filter((x) => x.id !== l.id))} title="Remove lesson"><Trash2 size={14} /></button>
            </div>
          ),
        )}
      </div>

      {editing && <LessonForm lesson={editing} isNew={!lessons.some((x) => x.id === editing.id)} currency={currency} trip={trip} friends={friends} shopTown={shopTown} onSave={save} onCancel={() => setEditing(null)} />}
    </div>
  );
}

function LessonForm({ lesson, isNew, currency, trip, friends, shopTown, onSave, onCancel }: {
  shopTown?: string;
  lesson: LessonOffer;
  isNew: boolean;
  currency: Currency;
  trip: PricedTrip;
  friends: WinterFriend[];
  onSave: (l: LessonOffer) => void;
  onCancel: () => void;
}) {
  // private lessons are priced as a whole: older ones open with their full price
  const [l, setL] = useState<LessonOffer>(() => (lesson.type === 'private' && lesson.total === undefined ? { ...lesson, total: privateTotal(lesson) } : lesson));
  const set = (patch: Partial<LessonOffer>) => setL((x) => ({ ...x, ...patch }));
  const m = (n: number) => money(n, currency);
  const days = trip.dates ? daysBetween(trip.dates.start, trip.dates.end) : [];
  const going = friends.filter((f) => trip.attendeeIds.includes(f.id));
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const riders = lessonRiders(l, trip.attendeeIds).length;
  const share = lessonShare(l, riders);
  const request = l.priceType === 'request';
  const course = l.per === 'course';
  const max = lessonMax(l);
  const price = l.type === 'group' ? l.pricePerPerson : privateTotal(l, riders || 1);
  // `total` follows the smallest group, so the lesson still has a price if the group prices are turned off
  const setTiers = (tiers: LessonTier[] | undefined) => set({ tiers, ...(tiers?.length ? { total: [...tiers].sort((a, b) => a.upTo - b.upTo)[0].price } : {}) });
  const chip = (on: boolean) => cx('rounded-full border px-2.5 py-1 text-xs font-semibold transition', on ? 'border-sky-400 bg-sky-50 text-sky-800' : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300');

  return (
    <div className="mt-3 space-y-4 rounded-xl border border-sky-100 bg-white p-4">
      <Segmented
        value={l.type}
        onChange={(type) => set({ type, total: type === 'private' ? l.total ?? l.pricePerPerson : l.total })}
        options={[{ value: 'group', label: '👥 Group lesson' }, { value: 'private', label: '🎓 Private lesson' }]}
      />

      <div>
        <span className="label">Dates</span>
        {days.length ? (
          <div className="flex flex-wrap gap-1.5">
            {days.map((d) => (
              <button key={d} type="button" className={chip(l.dates.includes(d))} onClick={() => setL((x) => ({ ...x, dates: toggle(x.dates, d).sort() }))}>
                {format(fromISO(d), 'EEE d MMM')}
              </button>
            ))}
          </div>
        ) : (
          <p className="text-xs text-amber-600">Set this trip’s dates first to pick lesson days.</p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Field label="Length (hours)">
          <NumberInput value={l.hours ?? 0} onChange={(hours) => set({ hours: hours || undefined })} min={0} step={0.25} placeholder="–" />
        </Field>
        <Field label="Time">
          <input className="input" value={l.time ?? ''} onChange={(e) => set({ time: e.target.value || undefined })} placeholder="9:00–12:00" />
        </Field>
        <Field label="Most people">
          <NumberInput value={l.maxPeople ?? 0} onChange={(maxPeople) => set({ maxPeople: maxPeople || undefined })} min={0} placeholder={max ? String(max) : 'No limit'} />
        </Field>
      </div>

      <TownField label="Town (if not the store’s)" value={l.town} onChange={(town) => set({ town })} trip={trip}
        placeholder={shopTown?.trim() ? `${shopTown.trim()}, like the store` : 'Same as the store'}
        hint="Where the lesson meets, when the school teaches in another town than this store." />

      <div className="space-y-3 rounded-xl bg-slate-50/80 p-3">
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          <div>
            <span className="label">Price is</span>
            <Segmented size="sm" value={l.priceType ?? 'exact'} onChange={(v) => set({ priceType: v === 'exact' ? undefined : v })}
              options={[{ value: 'exact', label: 'Exact' }, { value: 'from', label: 'From' }, { value: 'request', label: 'On request' }]} />
          </div>
          {!request && (
            <div>
              <span className="label">It covers</span>
              <Segmented size="sm" value={l.per ?? 'day'} onChange={(v) => set({ per: v === 'day' ? undefined : v })}
                options={[{ value: 'day', label: 'One day' }, { value: 'course', label: 'All the days' }]} />
            </div>
          )}
        </div>
        {request ? (
          <p className="text-xs text-slate-500">The school quotes this one, so it isn’t in the totals yet.</p>
        ) : l.type === 'group' ? (
          <Field label={`Price per person, ${course ? 'whole course' : 'per day'} (${currency})`}>
            <NumberInput value={l.pricePerPerson} onChange={(pricePerPerson) => set({ pricePerPerson })} min={0} />
          </Field>
        ) : (
          <>
            <Toggle checked={Boolean(l.tiers)} label="Price depends on how many people"
              onChange={(on) => setTiers(on ? [{ upTo: 2, price: l.total ?? 0 }, { upTo: 4, price: l.total ?? 0 }] : undefined)} />
            {l.tiers ? (
              <div className="space-y-2">
                {l.tiers.map((t, i) => (
                  <div key={i} className="flex items-center gap-2 text-sm text-slate-600">
                    <span className="shrink-0">Up to</span>
                    <NumberInput className="input w-16 text-right" aria-label="People" value={t.upTo} min={1} onChange={(upTo) => setTiers(l.tiers!.map((x, j) => (j === i ? { ...x, upTo } : x)))} />
                    <span className="shrink-0">people</span>
                    <NumberInput className="input min-w-0 flex-1 text-right" aria-label={`Price (${currency})`} value={t.price} min={0} onChange={(p) => setTiers(l.tiers!.map((x, j) => (j === i ? { ...x, price: p } : x)))} />
                    <span className="shrink-0 text-xs text-slate-400">{currency}</span>
                    <button type="button" title="Remove" className="rounded-full p-1 text-slate-300 hover:text-rose-500 disabled:invisible" disabled={l.tiers!.length === 1} onClick={() => setTiers(l.tiers!.filter((_, j) => j !== i))}><X size={14} /></button>
                  </div>
                ))}
                <button type="button" className="text-xs font-semibold text-sky-600" onClick={() => setTiers([...l.tiers!, { upTo: Math.max(...l.tiers!.map((t) => t.upTo)) + 2, price: l.tiers![l.tiers!.length - 1].price }])}>+ Add a group size</button>
                <p className="text-xs text-slate-400">Whole lesson, {course ? 'all the days' : 'per day'}. Split evenly between the riders below.</p>
              </div>
            ) : (
              <Field label={`Whole lesson, ${course ? 'all the days' : 'per day'} (${currency})`} hint="Split evenly between the riders below">
                <NumberInput value={l.total ?? 0} onChange={(total) => set({ total })} min={0} />
              </Field>
            )}
          </>
        )}
      </div>

      <div>
        <span className="label">Ski level</span>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={chip(l.level === null)} onClick={() => set({ level: null })}>Any</button>
          {SKILLS.map((s) => (
            <button key={s.value} type="button" className={chip(l.level === s.value)} onClick={() => set({ level: s.value })}>{s.label}</button>
          ))}
        </div>
      </div>

      <div>
        <span className="label"><Users size={11} className="mr-1 inline" /> Riders</span>
        <div className="flex flex-wrap gap-1.5">
          {going.map((f) => (
            <button key={f.id} type="button" onClick={() => setL((x) => ({ ...x, friendIds: toggle(x.friendIds, f.id) }))}
              className={cx('flex items-center gap-1.5 rounded-full border py-0.5 pl-0.5 pr-2.5 text-xs font-semibold transition', l.friendIds.includes(f.id) ? 'border-sky-300 bg-sky-50 text-sky-800' : 'border-slate-200 text-slate-400 hover:text-slate-600')}>
              <Avatar name={f.name} color={f.color} size={20} /> {f.name}
              {f.lessons.wanted && <span className="text-[10px] text-amber-600">wants {f.lessons.type}</span>}
            </button>
          ))}
          {!going.length && <span className="text-xs text-slate-400">Nobody is going on this vacation yet.</span>}
        </div>
        {max !== null && riders > max && <p className="mt-1.5 text-xs font-semibold text-amber-600">That’s {riders} riders, but this lesson takes up to {max}.</p>}
        <p className="mt-1.5 text-xs text-slate-400">You can also assign riders later from the Ski stores tab.</p>
      </div>

      <Field label="Notes">
        <input className="input" value={l.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Meeting point, instructor, language…" />
      </Field>

      {!request && price > 0 && lessonTimes(l) > 0 && (
        <div className="rounded-xl bg-sky-50/70 p-3 text-xs text-slate-600">
          {l.priceType === 'from' && <b>At least: </b>}
          {l.type === 'group'
            ? <>{course ? 'Whole course' : `${l.dates.length} day${l.dates.length > 1 ? 's' : ''} × ${m(price)}`} = <b>{m(lessonShare(l, 1))}</b> per rider</>
            : <>
                Lesson costs <b>{m(price * lessonTimes(l))}</b>{!course && <> ({m(price)} × {l.dates.length} day{l.dates.length > 1 ? 's' : ''})</>}
                {riders > 0 ? <>, split between {riders} rider{riders > 1 ? 's' : ''}: <b>{m(share)}</b> each</> : <Badge color="amber" className="ml-1">pick its riders</Badge>}
              </>}
        </div>
      )}

      <div className="flex justify-end gap-2">
        <Button size="sm" onClick={onCancel}>Cancel</Button>
        <Button size="sm" variant="primary" onClick={() => onSave(l)}>{isNew ? 'Add lesson' : 'Update lesson'}</Button>
      </div>
    </div>
  );
}
