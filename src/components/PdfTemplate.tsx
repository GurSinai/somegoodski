import { format } from 'date-fns';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cx } from '../lib/util';

/* The look shared by every PDF: a plain header with key facts, then tinted bands over compact tables. */

/** A4 page, 794 px wide, with a one-line footer. Free of app chrome so it rasterizes cleanly. */
export function DocSheet({ children, legend = '★ cheapest option' }: { children: ReactNode; legend?: string }) {
  return (
    <div style={{ width: 794, minHeight: 1123, fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif' }} className="flex flex-col bg-white px-10 pt-10 text-slate-800">
      {children}
      <div className="mt-auto flex justify-between pb-6 pt-8 text-[9px] text-slate-400">
        <span>SomeGoodSki · {format(new Date(), 'd MMM yyyy')}</span>
        {legend && <span>{legend}</span>}
      </div>
    </div>
  );
}

/** Small blue kicker, large title, grey line under it, and a key-facts grid on the right. */
export function DocHeader({ kicker, title, sub, facts }: { kicker: string; title: string; sub?: string; facts: [string, ReactNode][] }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-x-6 gap-y-3 border-b-2 border-slate-800 pb-4">
      <div className="min-w-0">
        <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-sky-600">{kicker}</div>
        <div className="mt-1 text-[26px] font-extrabold leading-tight tracking-tight text-slate-900">{title}</div>
        {sub && <div className="text-[12px] text-slate-500">{sub}</div>}
      </div>
      <div className="grid shrink-0 grid-cols-[auto_auto] gap-x-3 gap-y-0.5 text-[11px]">
        {facts.map(([k, v]) => (
          <div key={k} className="contents">
            <span className="text-right font-semibold uppercase tracking-wider text-slate-400">{k}</span>
            <span className="font-semibold text-slate-800">{v}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export interface Col { label: string; right?: boolean; className?: string; w?: string } // w: width, so similar tables line up
export interface Row { key: string; cells: ReactNode[]; best?: boolean }

/** A titled band and a compact table under it, kept on one page when it fits. The last column is the price. */
export function Block({ icon: Icon, color, title, note, cols, rows, foot, empty = 'Nothing entered yet', dense }: {
  icon: LucideIcon; color: string; title: ReactNode; note?: ReactNode; cols: Col[]; rows: Row[]; foot?: ReactNode[]; empty?: string;
  dense?: boolean; // many columns: smaller text, cells kept on one line
}) {
  const fixed = cols.some((c) => c.w);
  return (
    <div data-pdf-block className="overflow-hidden rounded-lg border border-slate-200">
      <Band icon={Icon} color={color} title={title} note={note} />
      {rows.length === 0 ? (
        <div className="px-3 py-2.5 text-[11px] text-slate-400">{empty}</div>
      ) : (
        <div className="overflow-x-auto">
        <table className={cx('w-full', dense ? 'whitespace-nowrap text-[10.5px]' : 'text-[11.5px]', fixed && 'table-fixed')}>
          {fixed && <colgroup>{cols.map((c, i) => <col key={i} style={{ width: c.w }} />)}</colgroup>}
          <thead>
            <tr className="bg-slate-50 text-[9px] font-bold uppercase tracking-[0.08em] text-slate-400">
              {cols.map((c, i) => <th key={i} className={cx(dense ? 'px-2' : 'px-3', 'py-1.5 text-left font-bold', c.right && 'text-right', c.className)}>{c.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className={cx('border-t border-slate-100', r.best && 'bg-emerald-50/70')}>
                {r.cells.map((c, i) => {
                  const last = i === r.cells.length - 1;
                  return (
                    <td key={i} className={cx(dense ? 'px-2' : 'px-3', 'py-1.5 align-middle', cols[i]?.right && 'text-right', last && 'whitespace-nowrap text-[12.5px] font-extrabold', last && r.best && 'text-emerald-700')}>
                      {last && r.best && '★ '}{c}
                    </td>
                  );
                })}
              </tr>
            ))}
            {foot && (
              <tr className="border-t-2 border-slate-200 bg-slate-50">
                {foot.map((c, i) => (
                  <td key={i} className={cx(dense ? 'px-2' : 'px-3', 'whitespace-nowrap py-2 font-extrabold', cols[i]?.right && 'text-right', i === foot.length - 1 && 'text-[14px]')}>{c}</td>
                ))}
              </tr>
            )}
          </tbody>
        </table>
        </div>
      )}
    </div>
  );
}

/** The tinted title strip at the top of a block. */
export function Band({ icon: Icon, color, title, note }: { icon: LucideIcon; color: string; title: ReactNode; note?: ReactNode }) {
  return (
    <div className="flex items-center gap-2.5 px-3 py-2" style={{ background: `${color}1f` }}>
      <Icon size={16} color={color} strokeWidth={2.4} />
      <span className="text-[11.5px] font-extrabold uppercase tracking-[0.12em] text-slate-700">{title}</span>
      {note && <span className="ml-auto text-[10px] font-semibold text-slate-500">{note}</span>}
    </div>
  );
}

export const Dim = ({ children }: { children: ReactNode }) => <span className="text-slate-400">{children}</span>;

/** A small colored dot, to tie a row to its category color. */
export const Dot = ({ color }: { color: string }) => (
  <span className="mr-2 inline-flex h-[1em] items-center align-middle"><span className="relative h-2 w-2 rounded-full [.pdf-render_&]:top-[2px]" style={{ background: color }} /></span>
);
