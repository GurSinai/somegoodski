import { ArrowLeft, ChevronRight, ClipboardList, NotebookPen, Users } from 'lucide-react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { BagStepper, useBags } from '../components/Bags';
import { PdfButton, PdfStatus, usePdfExport, useReportData } from '../components/PdfExport';
import { Band, DocHeader } from '../components/PdfTemplate';
import { FriendReport, GroupReport, PerPersonBlock, ReportSections, reportHeader } from '../components/Reports';
import { Avatar, Button } from '../components/ui';
import VacationTabs from '../components/VacationTabs';
import { fileSafe } from '../lib/pdf';
import { vacationPlan } from '../lib/plan';
import { cx } from '../lib/util';
import { useActiveWinter, useConverter, useStore, useTripsOf, useVacation, useVacationPeople } from '../store/useStore';
import type { Vacation } from '../types';

/** The chosen plan as its own page: the same layout as the PDF. */
export default function VacationSummary() {
  const { vacationId } = useParams();
  const winter = useActiveWinter()!;
  const vacation = useVacation(vacationId);
  if (!vacation) return <div className="text-slate-500">Vacation not found. <Link to={`/w/${winter.id}`} className="text-sky-600">Back</Link></div>;
  return (
    <div>
      <div className="mb-4 flex items-center gap-1.5 text-sm text-slate-400">
        <Link to={`/w/${winter.id}`} className="hover:text-slate-800">Winter {winter.year}</Link>
        <ChevronRight size={14} />
        <Link to={`/w/${winter.id}/v/${vacation.id}`} className="hover:text-slate-800">{vacation.name}</Link>
        <ChevronRight size={14} />
        <span className="text-slate-700">Summary</span>
      </div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Link to={`/w/${winter.id}/v/${vacation.id}`}>
          <Button variant="ghost" size="sm"><ArrowLeft size={15} /> Back to {vacation.name}</Button>
        </Link>
      </div>
      <VacationTabs winterId={winter.id} vacationId={vacation.id} active="summary" />
      <SummaryView vacation={vacation} />
    </div>
  );
}

/**
 * The vacation's chosen plan laid out like its PDF: title and key facts, trail map, calendar,
 * planner's summary, prices with notes, per person, notes. Also shown as a tab of the trip page.
 */
export function SummaryView({ vacation, onCompare }: { vacation: Vacation; onCompare?: () => void }) {
  const friends = useVacationPeople(vacation);
  const trips = useTripsOf(vacation.id);
  const cv = useConverter();
  const plan = vacationPlan(vacation, trips, friends, cv);
  const data = useReportData(vacation, plan, friends);
  const resorts = useStore((s) => s.resorts);
  const exporter = usePdfExport();
  const bags = useBags(vacation);
  const [params, setParams] = useSearchParams();
  const vacationUrl = `/w/${vacation.winterId}/v/${vacation.id}`;
  // where a plan gets picked: the chosen resort's comparison, else the first resort's
  const compareTrip = vacation.selectedTripId ?? trips[0]?.id;

  if (!plan || !data) {
    return (
      <div className="card mx-auto max-w-xl p-10 text-center">
        <ClipboardList size={32} className="mx-auto text-sky-500" />
        <h2 className="mt-3 text-2xl font-extrabold">No plan chosen yet</h2>
        <p className="mt-2 text-sm text-slate-500">
          The summary appears once you <b>choose a resort</b> for {vacation.name} and <b>select a combination</b> in its Trip comparison.
        </p>
        {onCompare ? (
          <Button variant="primary" className="mt-5" onClick={onCompare}><ArrowLeft size={15} /> Back to Trip comparison</Button>
        ) : compareTrip ? (
          <Link to={`${vacationUrl}/t/${compareTrip}?tab=compare`}><Button variant="primary" className="mt-5"><ArrowLeft size={15} /> Back to Trip comparison</Button></Link>
        ) : (
          <Link to={vacationUrl}><Button variant="primary" className="mt-5"><ArrowLeft size={15} /> Choose a resort in {vacation.name}</Button></Link>
        )}
      </div>
    );
  }

  const going = data.costs.map((c) => friends.find((f) => f.id === c.friendId)!).filter(Boolean);
  const rider = going.find((f) => f.id === params.get('rider')) ?? null;
  const show = (id: string | null) => setParams((p) => { const next = new URLSearchParams(p); if (id) next.set('rider', id); else next.delete('rider'); return next; }, { replace: true });
  const resort = resorts.find((r) => r.id === plan.trip.resortId);
  const base = fileSafe(`${vacation.name}-${resort?.name.split(' – ')[0] ?? ''}`);
  const head = reportHeader(data, rider?.id);

  return (
    <div>
      {/* Who it's for, and the PDF of what's shown */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button onClick={() => show(null)}
          className={cx('flex items-center gap-2 rounded-full border px-4 py-1.5 text-sm font-semibold transition', !rider ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300')}>
          <Users size={15} /> Everyone
        </button>
        {going.map((f) => (
          <button key={f.id} onClick={() => show(f.id)}
            className={cx('flex items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-sm font-semibold transition', rider?.id === f.id ? 'border-transparent text-white shadow-md' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300')}
            style={rider?.id === f.id ? { background: f.color } : undefined}>
            <Avatar name={f.name} color={f.color} size={26} ring={rider?.id === f.id} /> {f.name}
          </button>
        ))}
        <div className="ml-auto">
          {rider ? (
            <PdfButton id={rider.id} exporter={exporter} variant="primary" size="sm" onClick={() => exporter.run(rider.id, [<FriendReport data={data} friendId={rider.id} />], `${base}-${fileSafe(rider.name)}.pdf`)}>
              {rider.name}’s PDF
            </PdfButton>
          ) : (
            <PdfButton id="group" exporter={exporter} variant="primary" size="sm" onClick={() => exporter.run('group', [<GroupReport data={data} />], `${base}-group-summary.pdf`)}>
              Group PDF
            </PdfButton>
          )}
        </div>
      </div>
      <div className="mb-4"><PdfStatus exporter={exporter} /></div>

      <div className="card mx-auto max-w-[1040px] px-4 py-6 sm:px-8 sm:py-8">
        <DocHeader kicker={head.kicker} title={head.title} facts={head.facts} />
        <ReportSections
          d={data}
          riderId={rider?.id}
          summary={rider ? undefined : <PlannerNote vacation={vacation} />}
          perPerson={
            <PerPersonBlock d={data} onRider={show} extraCol={{
              label: 'Set bags',
              cell: (id) => (
                <div className="flex items-center gap-1" title={bags.inShared(id) ? 'Also shares a bag (set on the Plan page)' : undefined}>
                  <BagStepper bags={bags} friendId={id} type="trolley" icon />
                  <BagStepper bags={bags} friendId={id} type="checked" icon />
                  {bags.inShared(id) && <span className="text-[10px] text-slate-400">+ shared</span>}
                </div>
              ),
            }} />
          }
        />
      </div>
    </div>
  );
}

/** The planner's summary block, editable here; the PDFs print what's written. */
function PlannerNote({ vacation }: { vacation: Vacation }) {
  const updateVacation = useStore((s) => s.updateVacation);
  return (
    <div className="overflow-hidden rounded-lg border border-slate-200">
      <Band icon={NotebookPen} color="#6366f1" title="Planner’s summary" note="optional · saved as you type" />
      <textarea className="block min-h-[84px] w-full resize-y border-0 bg-white px-3 py-2.5 text-[13px] leading-relaxed text-slate-700 outline-none placeholder:text-slate-400 focus:bg-sky-50/40"
        value={vacation.plannerNote ?? ''} onChange={(e) => updateVacation(vacation.id, { plannerNote: e.target.value })}
        placeholder="e.g. Flights and hotel are booked. Pay Dana back for the car by 1 Jan; we meet at the airport at 4:00." />
    </div>
  );
}
