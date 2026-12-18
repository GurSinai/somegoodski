import { Plus, Trash2 } from 'lucide-react';
import { cx, uid } from '../lib/util';
import { useStore } from '../store/useStore';
import type { LuggageItem, Vacation, WinterFriend } from '../types';
import { Avatar, Button } from './ui';

export const BAG_LABEL = { trolley: '🧳 Trolley', checked: '🛄 Checked bag' } as const;

/** A vacation's bags and the edits on them. Bag prices come from each flight; no bags = backpack only. */
export function useBags(vacation: Vacation) {
  const setLuggage = useStore((s) => s.setLuggage);
  const bags = vacation.luggage;
  // updates read the latest luggage so quick successive taps build on each other
  const update = (fn: (current: LuggageItem[]) => LuggageItem[]) =>
    setLuggage(vacation.id, fn(useStore.getState().vacations.find((v) => v.id === vacation.id)?.luggage ?? []));
  const personal = (friendId: string, type: LuggageItem['type']) => bags.filter((b) => !b.shared && b.type === type && b.friendIds[0] === friendId);
  const shared = bags.filter((b) => b.shared);
  const inShared = (friendId: string) => shared.some((b) => b.friendIds.includes(friendId));
  const add = (friendId: string, type: LuggageItem['type']) => update((cur) => [...cur, { id: uid(), type, friendIds: [friendId] }]);
  const remove = (friendId: string, type: LuggageItem['type']) => {
    const last = personal(friendId, type).slice(-1)[0];
    if (last) update((cur) => cur.filter((b) => b.id !== last.id));
  };
  return { bags, shared, update, personal, inShared, add, remove };
}

/** − n + for one rider's personal bags of one type. `icon` shows the bag emoji before the count. */
export function BagStepper({ bags, friendId, type, icon }: { bags: ReturnType<typeof useBags>; friendId: string; type: LuggageItem['type']; icon?: boolean }) {
  const n = bags.personal(friendId, type).length;
  return (
    <div className="flex shrink-0 items-center gap-0.5 rounded-full bg-slate-100/80 p-0.5" onClick={(e) => e.stopPropagation()} title={BAG_LABEL[type]}>
      <button className="h-6 w-6 rounded-full text-sm font-bold text-slate-500 hover:bg-white disabled:opacity-30" disabled={!n}
        aria-label={`One ${type} less`} onClick={() => bags.remove(friendId, type)}>−</button>
      <span className={cx('flex min-w-5 items-center justify-center whitespace-nowrap text-sm font-bold', n ? 'text-slate-900' : 'text-slate-300')}>
        {icon && <span className={cx('mr-0.5', !n && 'opacity-40')}>{BAG_LABEL[type].split(' ')[0]}</span>}{n}
      </span>
      <button className="h-6 w-6 rounded-full text-sm font-bold text-slate-500 hover:bg-white"
        aria-label={`One more ${type}`} onClick={() => bags.add(friendId, type)}>+</button>
    </div>
  );
}

/** Who carries which bags. Bag prices come from each flight; no bags = backpack only. */
export function LuggageEditor({ vacation, friends, intro }: { vacation: Vacation; friends: WinterFriend[]; intro?: string }) {
  const going = friends.filter((f) => vacation.attendeeIds.includes(f.id));
  const b = useBags(vacation);
  const { shared, update, personal, inShared } = b;
  const counter = (f: WinterFriend, type: LuggageItem['type']) => <BagStepper bags={b} friendId={f.id} type={type} />;

  return (
    <section className="card p-6">
      <h2 className="text-xl font-extrabold">Luggage</h2>
      <p className="mb-4 text-sm text-slate-500">{intro ?? 'Everyone flies with a backpack by default. Add trolleys or checked bags (ski bags count as checked); prices come from each flight.'}</p>
      {going.length === 0 ? (
        <p className="text-sm text-slate-400">Nobody is going yet.</p>
      ) : (
        <div className="space-y-2">
          <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-3 gap-y-2 md:gap-x-6">
            <span />
            <span className="label mb-0 text-center">{BAG_LABEL.trolley}</span>
            <span className="label mb-0 text-center">{BAG_LABEL.checked}</span>
            {going.map((f) => (
              <div key={f.id} className="contents">
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <Avatar name={f.name} color={f.color} size={26} /> {f.name}
                  {!personal(f.id, 'trolley').length && !personal(f.id, 'checked').length && !inShared(f.id) && <span className="text-xs font-normal text-slate-400">🎒 backpack only</span>}
                </span>
                {counter(f, 'trolley')}
                {counter(f, 'checked')}
              </div>
            ))}
          </div>

          <div className="mt-5 border-t border-slate-100 pt-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="label mb-0">Shared bags</span>
              <div className="flex gap-2">
                {(['trolley', 'checked'] as const).map((type) => (
                  <Button key={type} size="sm" onClick={() => update((cur) => [...cur, { id: uid(), type, friendIds: [], shared: true }])}>
                    <Plus size={13} /> Shared {type === 'trolley' ? 'trolley' : 'checked bag'}
                  </Button>
                ))}
              </div>
            </div>
            {shared.length === 0 && <p className="text-xs text-slate-400">Two people sharing one bag? Add a shared bag and the price is split between them.</p>}
            <div className="space-y-2">
              {shared.map((bag) => (
                <div key={bag.id} className="flex flex-wrap items-center gap-2 rounded-2xl bg-slate-50/80 p-2.5">
                  <span className="w-28 text-sm font-semibold">{BAG_LABEL[bag.type]}</span>
                  <div className="flex flex-1 flex-wrap gap-1.5">
                    {going.map((f) => {
                      const on = bag.friendIds.includes(f.id);
                      return (
                        <button key={f.id}
                          onClick={() => update((cur) => cur.map((b) => (b.id === bag.id ? { ...b, friendIds: b.friendIds.includes(f.id) ? b.friendIds.filter((x) => x !== f.id) : [...b.friendIds, f.id] } : b)))}
                          className={cx('flex items-center gap-1 rounded-full border py-0.5 pl-0.5 pr-2 text-xs font-semibold transition', on ? 'border-sky-300 bg-white text-sky-800' : 'border-transparent text-slate-400 hover:text-slate-600')}>
                          <Avatar name={f.name} color={f.color} size={18} /> {f.name}
                        </button>
                      );
                    })}
                  </div>
                  <span className="text-xs text-slate-400">{bag.friendIds.length ? `split ${bag.friendIds.length} ways` : 'pick who shares'}</span>
                  <button className="rounded-full p-1 text-slate-300 hover:bg-rose-50 hover:text-rose-500" onClick={() => update((cur) => cur.filter((b) => b.id !== bag.id))}><Trash2 size={14} /></button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
