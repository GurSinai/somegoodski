import { formatDistanceToNow } from 'date-fns';
import { AlertTriangle, Check, CircleUser, CloudOff, Loader2, Settings2 } from 'lucide-react';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useCollab } from '../collab/useCollab';
import { cx } from '../lib/util';
import CollabDrawer from './CollabDrawer';
import { Avatar } from './ui';

/** Header control: sync status, recent changes from your partner, and the sharing settings. */
export default function SyncPill() {
  const c = useCollab();
  const [open, setOpen] = useState(false);
  const sharing = Boolean(c.user) && Object.keys(c.shared).length > 0;

  // one status for both your account and the vacations you share: the worst of the two
  const is = (status: 'syncing' | 'offline' | 'error') => c.accountStatus === status || (sharing && c.status === status);
  const avatar = c.user && <Avatar name={c.user.name} color="#0ea5e9" size={20} />;
  const look = !c.user
    ? { icon: <CircleUser size={15} />, label: 'Sign in', cls: 'bg-sky-50 text-sky-700 hover:bg-sky-100' }
    : is('error')
      ? { icon: <AlertTriangle size={15} />, label: 'Not saved', cls: 'bg-rose-50 text-rose-600' }
      : is('offline')
        ? { icon: <CloudOff size={15} />, label: 'Offline', cls: 'bg-amber-50 text-amber-700' }
        : is('syncing')
          ? { icon: <>{avatar}<Loader2 size={13} className="animate-spin" /></>, label: 'Saving', cls: 'bg-sky-50 text-sky-700' }
          : { icon: <>{avatar}<Check size={13} /></>, label: 'Saved', cls: 'bg-emerald-50 text-emerald-700' };

  const onClick = () => {
    if (!c.user || (!sharing && !c.notices.length)) return c.setDrawerOpen(true);
    setOpen((o) => !o);
    c.markRead();
  };

  return (
    <div className="relative">
      <button onClick={onClick} className={cx('relative flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-bold transition', look.cls)} title={c.user ? `Account · signed in as ${c.user.name}` : 'Sign in to save your planning to your account'}>
        {look.icon}
        <span className={cx(c.user && 'hidden sm:inline')}>{look.label}</span>
        {c.unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white">{c.unread > 99 ? '99+' : c.unread}</span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="animate-fade-up fixed inset-x-3 top-16 z-50 overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-lift sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-80">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <div>
                <div className="text-sm font-bold">Your account</div>
                <div className="text-xs text-slate-400">{c.user ? c.user.email : 'Not signed in'}</div>
              </div>
              <button onClick={() => { setOpen(false); c.setDrawerOpen(true); }} className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" title="Account and sharing">
                <Settings2 size={16} />
              </button>
            </div>
            {c.accountError && <div className="bg-rose-50 px-4 py-2 text-xs text-rose-600">{c.accountError}</div>}
            {c.error && <div className="bg-rose-50 px-4 py-2 text-xs text-rose-600">{c.error}</div>}
            {Object.values(c.shared).some((e) => e.paused) && (
              <div className="bg-amber-50 px-4 py-2 text-xs text-amber-700">{Object.values(c.shared).find((e) => e.paused)!.paused}</div>
            )}
            <div className="max-h-80 overflow-y-auto">
              {c.notices.length === 0 && <div className="px-4 py-6 text-center text-xs text-slate-400">No changes yet.</div>}
              {c.notices.map((n) => (
                <div key={n.id} className="border-b border-slate-50 px-4 py-2.5 text-xs">
                  <div className="text-slate-700">{n.text}</div>
                  <div className="mt-0.5 text-[10px] text-slate-400">{formatDistanceToNow(new Date(n.at), { addSuffix: true })}</div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {/* portalled: the header's backdrop blur would otherwise clip this fixed overlay */}
      {createPortal(<CollabDrawer open={c.drawerOpen} onClose={() => c.setDrawerOpen(false)} />, document.body)}
    </div>
  );
}
