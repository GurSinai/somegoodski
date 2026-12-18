import { cx, uid } from '../lib/util';
import { useStore } from '../store/useStore';
import type { LuggageItem, Vacation } from '../types';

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
