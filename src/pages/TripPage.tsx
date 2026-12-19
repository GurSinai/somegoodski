import { BedDouble, Briefcase, Bus, ChevronRight, ClipboardList, ExternalLink, FileDown, Plane, Receipt, Scale, Shirt, Star, Ticket, Trash2, Trophy } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { LuggageEditor } from '../components/Bags';
import OptionDrawer, { type AnyOption, type OptionKind } from '../components/OptionForms';
import { SectionExportDrawer, type ExportSection } from '../components/SectionReports';
import SkiStoresTab from '../components/SkiStores';
import TripComparison from '../components/TripComparison';
import { ExpensesTab, FlightsTab, HotelsTab, PassesTab, TransfersTab } from '../components/TripTabs';
import { Badge, Button, DateRangeFields, Mountains } from '../components/ui';
import { freeForRange } from '../lib/availability';
import { formatRange, nightsOf } from '../lib/dates';
import { cx } from '../lib/util';
import { pricedTrip, useActiveWinter, useConverter, useResort, useStore, useTrip, useVacation, useVacationPeople } from '../store/useStore';
import { driveTime } from './Resorts';
import { SummaryView } from './VacationSummary';

type Tab = OptionKind | 'luggage' | 'compare' | 'summary';

export default function TripPage() {
  const { vacationId, tripId } = useParams();
  const winter = useActiveWinter()!;
  const vacation = useVacation(vacationId);
  const trip = useTrip(tripId);
  const resort = useResort(trip?.resortId);
  const going = useVacationPeople(vacation);
  const cv = useConverter();
  const airports = useStore((s) => s.airports);
  const updateVacation = useStore((s) => s.updateVacation);
  const updateTrip = useStore((s) => s.updateTrip);
  const removeTrip = useStore((s) => s.removeTrip);
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>(() => (new URLSearchParams(location.hash.split('?')[1]).get('tab') === 'compare' || (trip && trip.flights.length) ? 'compare' : 'flights'));
  const [exporting, setExporting] = useState(false);
  const currency = useStore((s) => s.settings.currency);
  const [editing, setEditing] = useState<{ kind: OptionKind; option: AnyOption; isNew: boolean } | null>(null);

  if (!trip || !vacation || trip.vacationId !== vacation.id) {
    return <div className="text-slate-500">Resort not found. <Link to={`/w/${winter.id}`} className="text-sky-600">Back to Winter {winter.year}</Link></div>;
  }
  const pt = pricedTrip(trip, vacation, cv);
  const free = trip.dates ? new Set(freeForRange(going, trip.dates)) : null;
  const busy = free ? going.filter((f) => !free.has(f.id)) : [];
  const chosen = vacation.selectedTripId === trip.id;
  const vacationUrl = `/w/${winter.id}/v/${vacation.id}`;
  // tabs show converted prices; editing must start from the option as entered
  const edit = (kind: OptionKind, option: AnyOption, isNew: boolean) =>
    setEditing({ kind, isNew, option: isNew ? option : (trip[kind] as AnyOption[]).find((o) => o.id === option.id) ?? option });
  const tabProps = { trip: pt, friends: going, edit };

  const tabs: { value: Tab; label: string; icon: React.ReactNode; count?: number }[] = [
    { value: 'flights', label: 'Flights', icon: <Plane size={15} />, count: trip.flights.length },
    { value: 'transfers', label: 'Transfers', icon: <Bus size={15} />, count: trip.transfers.length },
    { value: 'hotels', label: 'Hotels', icon: <BedDouble size={15} />, count: trip.hotels.length },
    { value: 'skiPasses', label: 'Ski passes', icon: <Ticket size={15} />, count: trip.skiPasses.length },
    { value: 'shops', label: 'Ski stores', icon: <Shirt size={15} />, count: trip.shops.length },
    { value: 'expenses', label: 'Expenses', icon: <Receipt size={15} />, count: trip.expenses.length },
    { value: 'luggage', label: 'Luggage', icon: <Briefcase size={15} />, count: vacation.luggage.length },
    { value: 'compare', label: 'Trip comparison', icon: <Scale size={15} /> },
    { value: 'summary', label: 'Summary', icon: <ClipboardList size={15} /> },
  ];

  return (
    <div>
      <div className="mb-4 flex items-center gap-1.5 text-sm text-slate-400">
        <Link to={`/w/${winter.id}`} className="hover:text-slate-800">Winter {winter.year}</Link>
        <ChevronRight size={14} />
        <Link to={vacationUrl} className="hover:text-slate-800">{vacation.name}</Link>
        <ChevronRight size={14} />
        <span className="text-slate-700">{resort?.name ?? trip.name}</span>
      </div>

      {/* Hero */}
      <div className="relative mb-6 overflow-hidden rounded-[2rem] border border-sky-100 bg-gradient-to-br from-sky-100 via-white to-indigo-50 px-5 pb-14 pt-6 shadow-soft md:px-8 md:pb-16 md:pt-8">
        <Mountains className="absolute inset-x-0 bottom-0 h-20 w-full text-sky-200" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="eyebrow">{resort?.country}{resort?.info.skiArea ? ` · ${resort.info.skiArea}` : ''}</div>
            <h1 className="mt-1 flex flex-wrap items-center gap-3 text-3xl font-extrabold tracking-tight text-slate-900 md:text-4xl">
              {resort?.name ?? trip.name}
              {chosen && <Badge color="green" className="text-sm"><Star size={13} /> Chosen</Badge>}
            </h1>
            <div className="mt-2 text-slate-500">{vacation.name} · {formatRange(trip.dates)} · {nightsOf(trip.dates)} nights · {vacation.attendeeIds.length} riders</div>
            <DateRangeFields className="mt-3" value={trip.dates} min={winter.start} max={winter.end} onChange={(dates) => updateTrip(trip.id, { dates })} />
            {busy.length > 0 && <p className="mt-1 text-xs font-semibold text-rose-600">Not free on these dates: {busy.map((f) => f.name).join(', ')}</p>}
            <div className="mt-3 flex flex-wrap gap-1.5">
              {resort?.airports.map((a) => (
                <Badge key={a.iata} color="sky"><Plane size={11} /> {a.iata} · {airports.find((x) => x.iata === a.iata)?.city} · {driveTime(a.driveTimeMin)}</Badge>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {chosen ? (
              <Button onClick={() => updateVacation(vacation.id, { selectedTripId: null })}>Unchoose</Button>
            ) : (
              <Button variant="primary" onClick={() => updateVacation(vacation.id, { selectedTripId: trip.id, status: vacation.status === 'planning' ? 'decided' : vacation.status })}>
                <Trophy size={15} /> Choose this resort
              </Button>
            )}
            <Link to={`/resorts/${trip.resortId}`}><Button variant="ghost" size="sm"><ExternalLink size={15} /></Button></Link>
            <Button variant="danger" size="sm" onClick={() => { if (confirm(`Remove ${resort?.name} (${formatRange(trip.dates)}) from ${vacation.name}?`)) { removeTrip(trip.id); navigate(vacationUrl); } }}>
              <Trash2 size={15} />
            </Button>
          </div>
        </div>
      </div>

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap gap-1 rounded-2xl border border-slate-100 bg-slate-100/70 p-1 xl:flex-nowrap xl:rounded-full">
          {tabs.map((t) => (
            <button
              key={t.value}
              onClick={() => setTab(t.value)}
              className={cx(
                'flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-semibold transition',
                tab === t.value ? (t.value === 'compare' || t.value === 'summary' ? 'bg-slate-900 text-white shadow-sm' : 'bg-white text-slate-900 shadow-sm') : 'text-slate-500 hover:text-slate-800',
              )}
            >
              {t.icon} {t.label}
              {t.count !== undefined && <span className={cx('text-xs', tab === t.value ? 'opacity-60' : 'text-slate-400')}>{t.count}</span>}
            </button>
          ))}
        </div>
        {tab !== 'summary' && tab !== 'luggage' && <Button size="sm" onClick={() => setExporting(true)}><FileDown size={14} /> PDF</Button>}
        {!trip.dates && <Badge color="amber">Set this trip’s dates to price per-night and per-day items</Badge>}
      </div>

      {exporting && (
        <SectionExportDrawer
          data={{ trip: pt, vacation, resort, airports, friends: going, currency }}
          initial={tab === 'compare' || tab === 'summary' || tab === 'luggage' ? 'airports' : (tab as ExportSection)}
          onClose={() => setExporting(false)}
        />
      )}
      {tab === 'flights' && <FlightsTab {...tabProps} />}
      {tab === 'transfers' && <TransfersTab {...tabProps} />}
      {tab === 'hotels' && <HotelsTab {...tabProps} />}
      {tab === 'skiPasses' && <PassesTab {...tabProps} />}
      {tab === 'shops' && <SkiStoresTab {...tabProps} />}
      {tab === 'expenses' && <ExpensesTab {...tabProps} />}
      {tab === 'luggage' && (
        <LuggageEditor vacation={vacation} friends={going}
          intro={`Now that prices are in, decide who takes a trolley or a checked bag (ski bags count as checked). The bags are the same on every resort of ${vacation.name} and on its Plan page; prices come from each flight.`} />
      )}
      {tab === 'compare' && <TripComparison trip={pt} vacation={vacation} friends={going} onSummary={() => { setTab('summary'); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />}
      {tab === 'summary' && (
        <>
          {vacation.selectedTripId && !chosen && (
            <p className="mb-4 rounded-2xl bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
              {vacation.name}’s chosen resort is another one, so its plan is shown. <b>Choose this resort</b> above to plan with {resort?.name.split(' – ')[0] ?? 'it'} instead.
            </p>
          )}
          <SummaryView vacation={vacation} onCompare={() => setTab('compare')} />
        </>
      )}

      {editing && <OptionDrawer trip={pt} friends={going} kind={editing.kind} option={editing.option} isNew={editing.isNew} onClose={() => setEditing(null)} />}
    </div>
  );
}
