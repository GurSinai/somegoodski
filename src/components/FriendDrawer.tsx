import { useEffect, useRef, useState, type ReactNode } from 'react';
import { GEAR_PIECES, GEAR_TIERS, SKILLS, SPORTS } from '../lib/labels';
import { FRIEND_COLORS, cx } from '../lib/util';
import { newFriend, useStore } from '../store/useStore';
import type { AskTopic, Currency, Friend, GearNeeds, Winter } from '../types';
import CurrencyPicker from './CurrencyPicker';
import { Button, Drawer, Field, NumberInput, Segmented, Toggle } from './ui';

interface Props {
  friend: Friend | null; // null = new friend
  winter: Winter;
  open: boolean;
  onClose: () => void;
  /** Editing a collaborator's guest in a shared vacation: saves go to the vacation, not your roster. */
  guestOf?: { vacationId: string; budget: number; budgetCurrency: Currency; addedByName: string };
}

/** Edits a friend's profile plus their budget for this winter (or a guest's, inside one vacation). */
export default function FriendDrawer({ friend, winter, open, onClose, guestOf }: Props) {
  const friendCount = useStore((s) => s.friends.length);
  const displayCurrency = useStore((s) => s.settings.currency);
  const addFriend = useStore((s) => s.addFriend);
  const updateFriend = useStore((s) => s.updateFriend);
  const removeFriend = useStore((s) => s.removeFriend);
  const setInWinter = useStore((s) => s.setInWinter);
  const updateParticipant = useStore((s) => s.updateParticipant);
  const updateVacationPerson = useStore((s) => s.updateVacationPerson);
  const setVacationBudget = useStore((s) => s.setVacationBudget);
  const removeFromVacation = useStore((s) => s.removeFromVacation);
  const [draft, setDraft] = useState<Friend>(() => friend ?? newFriend(friendCount));
  const opened = useRef<Friend | null>(null); // the rider as the form opened
  const [budget, setBudget] = useState(0);
  const [budgetCurrency, setBudgetCurrency] = useState<Currency>(displayCurrency);

  useEffect(() => {
    if (!open) return;
    opened.current = friend;
    setDraft(friend ?? newFriend(friendCount, { defaultBudgetCurrency: displayCurrency }));
    const p = guestOf ?? (friend && winter.participants.find((x) => x.friendId === friend.id));
    setBudget(p ? p.budget : friend?.defaultBudget ?? 0);
    setBudgetCurrency(p ? p.budgetCurrency : friend?.defaultBudgetCurrency ?? displayCurrency);
    // only when another rider opens: a sync replaces the friend object, and must not undo what's being edited
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, friend?.id]);

  // choosing an answer clears that topic's "?"
  const answered = (d: Friend, topic: AskTopic) => d.ask?.filter((t) => t !== topic);
  const set = (patch: Partial<Friend>, topic?: AskTopic) => setDraft((d) => ({ ...d, ...patch, ...(topic ? { ask: answered(d, topic) } : {}) }));
  const setLessons = (patch: Partial<Friend['lessons']>) => setDraft((d) => ({ ...d, lessons: { ...d.lessons, ...patch }, ask: answered(d, 'lessons') }));
  const asked = (topic: AskTopic) => Boolean(draft.ask?.includes(topic));
  const toggleAsk = (topic: AskTopic) => setDraft((d) => ({ ...d, ask: d.ask?.includes(topic) ? answered(d, topic) : [...(d.ask ?? []), topic] }));
  const ask = (topic: AskTopic) => <AskChip on={asked(topic)} onClick={() => toggleAsk(topic)} />;

  const save = () => {
    if (!draft.name.trim()) return;
    // this winter's budget also becomes the default for future winters
    const profile = { ...draft, defaultBudget: budget, defaultBudgetCurrency: budgetCurrency };
    // only what was edited here, so changes that synced in meanwhile stay
    const edits = Object.fromEntries(Object.entries(profile).filter(([k, v]) => v !== opened.current?.[k as keyof Friend])) as Partial<Friend>;
    if (friend && guestOf) {
      updateVacationPerson(guestOf.vacationId, friend.id, edits);
      setVacationBudget(guestOf.vacationId, friend.id, budget, budgetCurrency);
    } else if (friend) {
      updateFriend(friend.id, edits);
      updateParticipant(winter.id, friend.id, { budget, budgetCurrency });
    } else {
      addFriend(profile, winter.id);
    }
    onClose();
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={friend ? (guestOf ? `${friend.name} · added by ${guestOf.addedByName}` : friend.name) : 'Add a rider'}
      footer={
        <>
          {friend && guestOf && (
            <div className="mr-auto">
              <Button variant="ghost" size="sm" onClick={() => { removeFromVacation(guestOf.vacationId, friend.id); onClose(); }}>
                Remove from vacation
              </Button>
            </div>
          )}
          {friend && !guestOf && (
            <div className="mr-auto flex gap-1">
              <Button variant="ghost" size="sm" onClick={() => { setInWinter(winter.id, friend.id, false); onClose(); }}>
                Not this winter
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={() => {
                  if (confirm(`Delete ${friend.name} from all winters?`)) {
                    removeFriend(friend.id);
                    onClose();
                  }
                }}
              >
                Delete
              </Button>
            </div>
          )}
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={save} disabled={!draft.name.trim()}>
            {friend ? 'Save' : 'Add rider'}
          </Button>
        </>
      }
    >
      <Field label="Name">
        <input className="input" autoFocus value={draft.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Gur the number 1 skier" />
      </Field>

      <div>
        <span className="label">Color</span>
        <div className="flex flex-wrap gap-2">
          {FRIEND_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => set({ color: c })}
              className={cx('h-8 w-8 rounded-full ring-offset-2 transition hover:scale-110', draft.color === c && 'ring-2 ring-slate-900')}
              style={{ background: c }}
            />
          ))}
        </div>
      </div>

      <p className="-mb-2 text-xs text-slate-400">Not sure about something? Mark it <b className="text-amber-600">?</b> and it’s listed as a question to ask. Until then, the choice you leave picked is the guess used for prices.</p>

      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="label mb-0">Rides</span>
          {ask('sport')}
        </div>
        <div className={cx(asked('sport') && 'opacity-50')}>
          <Segmented value={draft.sport} onChange={(v) => set({ sport: v }, 'sport')} options={SPORTS.map((s) => ({ value: s.value, label: `${s.emoji} ${s.label}` }))} />
        </div>
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="label mb-0">Skill level</span>
          {ask('skill')}
        </div>
        <div className={cx('grid grid-cols-5 gap-1.5', asked('skill') && 'opacity-50')}>
          {SKILLS.map((s) => (
            <button
              key={s.value}
              type="button"
              onClick={() => set({ skillLevel: s.value }, 'skill')}
              className={cx(
                'flex flex-col items-center gap-1.5 rounded-2xl border px-1 py-2.5 text-xs font-semibold transition',
                draft.skillLevel === s.value ? 'border-sky-300 bg-sky-50 text-sky-900' : 'border-slate-100 text-slate-500 hover:border-slate-200',
              )}
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.dot }} />
              {s.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="label mb-0">Budget per vacation, Winter {winter.year}</span>
          <CurrencyPicker value={budgetCurrency} onChange={setBudgetCurrency} />
        </div>
        <NumberInput value={budget} onChange={setBudget} min={0} />
        <span className="mt-1 block text-xs text-slate-400">Everything: flights, transfer, hotel, pass, lessons, rental. Leave empty for no limit.</span>
      </div>

      <GearPicker gear={draft.gear} onChange={(gear, topic) => set({ gear }, topic)} ask={ask} asked={asked} />

      <div className="rounded-2xl bg-slate-50/80 p-4">
        <div className="flex items-center justify-between gap-3">
          <div className={cx(asked('lessons') && 'opacity-50')}>
            <Toggle checked={draft.lessons.wanted} onChange={(wanted) => setLessons({ wanted })} label="Wants lessons" />
          </div>
          {ask('lessons')}
        </div>
        {draft.lessons.wanted && (
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <Segmented
              size="sm"
              value={draft.lessons.type}
              onChange={(type) => setLessons({ type })}
              options={[{ value: 'group', label: 'Group lessons' }, { value: 'private', label: 'Private lessons' }]}
            />
            <Field label="Days of lessons" className="w-36">
              <NumberInput value={draft.lessons.days} onChange={(days) => setLessons({ days })} min={0} />
            </Field>
            <p className="w-full text-xs text-slate-400">Lessons and their prices are set up per ski store on each resort.</p>
          </div>
        )}
      </div>

      <Field label="Notes">
        <textarea className="input min-h-20" value={draft.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Dietary needs, room preferences, flying from…" />
      </Field>
    </Drawer>
  );
}

/** The "?" toggle next to a choice: need to ask the rider. */
function AskChip({ on, onClick }: { on: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} title={on ? 'Marked: need to ask. Tap to unmark' : 'Not sure? Mark it to ask'}
      className={cx('flex h-7 min-w-7 shrink-0 items-center justify-center gap-1 rounded-full border px-2 text-xs font-bold transition',
        on ? 'border-amber-400 bg-amber-100 text-amber-800' : 'border-slate-200 bg-white text-slate-400 hover:border-amber-300 hover:text-amber-600')}>
      ?{on && <span className="font-semibold">Ask</span>}
    </button>
  );
}

/** What a rider rents: a ski / snowboard level (or their own) plus individual pieces. */
function GearPicker({ gear, onChange, ask, asked }: { gear: GearNeeds; onChange: (g: GearNeeds, topic: AskTopic) => void; ask: (t: AskTopic) => ReactNode; asked: (t: AskTopic) => boolean }) {
  const chip = (active: boolean) =>
    cx('rounded-full border px-3 py-1 text-xs font-semibold transition', active ? 'border-sky-400 bg-sky-50 text-sky-800' : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300');
  const togglePiece = (p: GearNeeds['pieces'][number]) =>
    onChange({ ...gear, pieces: gear.pieces.includes(p) ? gear.pieces.filter((x) => x !== p) : [...gear.pieces, p] }, 'pieces');

  return (
    <div className="space-y-3 rounded-2xl bg-slate-50/80 p-4">
      <span className="label mb-0">Rental gear</span>
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-600">Ski / Snowboard</span>
          {ask('equipment')}
        </div>
        <div className={cx('flex flex-wrap gap-1.5', asked('equipment') && 'opacity-50')}>
          {[{ value: null, label: 'Own', hint: 'brings their own' }, ...GEAR_TIERS].map((t) => (
            <button key={t.value ?? 'own'} type="button" title={t.hint} onClick={() => onChange({ ...gear, equipment: t.value }, 'equipment')} className={chip(gear.equipment === t.value)}>
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-600">Pieces</span>
          {ask('pieces')}
        </div>
        <div className={cx('flex flex-wrap gap-1.5', asked('pieces') && 'opacity-50')}>
          {GEAR_PIECES.map((p) => (
            <button key={p.value} type="button" onClick={() => togglePiece(p.value)} className={chip(gear.pieces.includes(p.value))}>
              {p.emoji} {p.label}
            </button>
          ))}
        </div>
        {gear.pieces.includes('goggles') && (
          <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-600">
            <input type="checkbox" className="h-4 w-4 accent-sky-600" checked={Boolean(gear.glasses)}
              onChange={(e) => onChange({ ...gear, glasses: e.target.checked || undefined }, 'pieces')} />
            👓 Wears glasses: rent goggles that fit over them
          </label>
        )}
      </div>
    </div>
  );
}
