import { CalendarDays, ChevronRight, ClipboardList, Copy, Mountain, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { stopSharing } from '../collab/engine';
import { useCollab } from '../collab/useCollab';
import { formatRange, nightsOf } from '../lib/dates';
import { STATUSES } from '../lib/labels';
import { cx } from '../lib/util';
import { useStore, useTripsOf, vacationDates } from '../store/useStore';
import type { Vacation, Winter } from '../types';
import ShareControl from './ShareControl';
import { Mountains } from './ui';

type VacationTab = 'plan' | 'dates' | 'summary';

/**
 * A vacation's breadcrumb, hero and Plan / Dates / Summary tabs. Every tab shows the same header,
 * so switching tabs doesn't move the page.
 */
export default function VacationHeader({ winter, vacation, active }: { winter: Winter; vacation: Vacation; active: VacationTab }) {
  const trips = useTripsOf(vacation.id);
  const updateVacation = useStore((s) => s.updateVacation);
  const removeVacation = useStore((s) => s.removeVacation);
  const navigate = useNavigate();
  const [editingName, setEditingName] = useState(false);
  return (
    <>
      <div className="mb-4 flex items-center gap-1.5 text-sm text-slate-400">
        <Link to={`/w/${winter.id}`} className="hover:text-slate-800">Winter {winter.year}</Link>
        <ChevronRight size={14} />
        {active === 'plan' ? <span className="text-slate-700">{vacation.name}</span> : <><Link to={`/w/${winter.id}/v/${vacation.id}`} className="hover:text-slate-800">{vacation.name}</Link><ChevronRight size={14} /><span className="text-slate-700">{active === 'dates' ? 'Dates' : 'Summary'}</span></>}
      </div>

      {/* Hero */}
      <div className="relative mb-6 overflow-hidden rounded-[2rem] bg-gradient-to-br from-sky-400 via-blue-500 to-indigo-600 px-5 pb-16 pt-6 text-white shadow-lift md:mb-8 md:px-8 md:pb-20 md:pt-8">
        <Mountains className="absolute inset-x-0 bottom-0 h-24 w-full text-white" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/80">❄ Vacation · Winter {winter.year}</div>
            {editingName ? (
              <input
                autoFocus
                className="mt-1 rounded-xl bg-white/20 px-2 text-4xl font-extrabold text-white outline-none placeholder:text-white/60"
                defaultValue={vacation.name}
                onBlur={(e) => { updateVacation(vacation.id, { name: e.target.value || vacation.name }); setEditingName(false); }}
                onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
              />
            ) : (
              <h1 className="group mt-1 flex items-center gap-3 text-3xl font-extrabold tracking-tight md:text-4xl">
                {vacation.name}
                <button onClick={() => setEditingName(true)} className="text-white/50 opacity-0 transition hover:text-white group-hover:opacity-100"><Pencil size={20} /></button>
              </h1>
            )}
            <div className="mt-2 text-white/90">{formatRange(vacationDates(vacation, trips))}{vacationDates(vacation, trips) && ` · ${nightsOf(vacationDates(vacation, trips))} nights`} · {vacation.attendeeIds.length} riders</div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ShareControl vacationId={vacation.id} />
            <div className="rounded-full bg-white/20 p-1 backdrop-blur">
              {STATUSES.map((s) => (
                <button
                  key={s.value}
                  onClick={() => updateVacation(vacation.id, { status: s.value })}
                  className={cx('rounded-full px-3 py-1 text-xs font-bold transition', vacation.status === s.value ? 'bg-white text-slate-900' : 'text-white/80 hover:text-white')}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <button
              className="rounded-full p-2 text-white/70 hover:bg-white/20 hover:text-white"
              title="Duplicate vacation (with its resorts, options and choices)"
              onClick={() => {
                const copy = useStore.getState().duplicateVacation(vacation.id);
                if (copy) navigate(`/w/${winter.id}/v/${copy}`);
              }}
            >
              <Copy size={16} />
            </button>
            <button
              className="rounded-full p-2 text-white/70 hover:bg-white/20 hover:text-white"
              title="Delete vacation"
              onClick={async () => {
                if (!confirm(`Delete "${vacation.name}" and its resorts?`)) return;
                if (useCollab.getState().shared[vacation.id]) {
                  const both = confirm('This vacation is shared. Delete it for your partner too?\n\nOK: remove it from GitHub for both of you.\nCancel: only remove your copy (your partner keeps theirs).');
                  try {
                    await stopSharing(vacation.id, both);
                  } catch (e) {
                    return alert(`Could not delete it from GitHub: ${(e as Error).message}`);
                  }
                }
                removeVacation(vacation.id);
                navigate(`/w/${winter.id}`);
              }}
            >
              <Trash2 size={16} />
            </button>
          </div>
        </div>
      </div>

      <VacationTabs winterId={winter.id} vacationId={vacation.id} active={active} />
    </>
  );
}

/** Plan / Dates / Summary tabs of a vacation. */
function VacationTabs({ winterId, vacationId, active }: { winterId: string; vacationId: string; active: VacationTab }) {
  const tabs = [
    { key: 'plan', label: 'Plan', icon: Mountain, to: `/w/${winterId}/v/${vacationId}` },
    { key: 'dates', label: 'Dates', icon: CalendarDays, to: `/w/${winterId}/v/${vacationId}/dates` },
    { key: 'summary', label: 'Summary', icon: ClipboardList, to: `/w/${winterId}/v/${vacationId}/summary` },
  ] as const;
  return (
    <div className="mb-6 flex gap-1 rounded-full bg-slate-100/80 p-1 text-sm font-semibold sm:w-fit">
      {tabs.map(({ key, label, icon: Icon, to }) => (
        <Link
          key={key}
          to={to}
          className={cx('flex flex-1 items-center justify-center gap-1.5 rounded-full px-4 py-1.5 transition sm:flex-none', active === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800')}
        >
          <Icon size={15} /> {label}
        </Link>
      ))}
    </div>
  );
}
