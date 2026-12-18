import { Users } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import AvailabilityBoard from '../components/AvailabilityBoard';
import VacationHeader from '../components/VacationTabs';
import { Empty } from '../components/ui';
import { formatRange, nightsOf } from '../lib/dates';
import { useActiveWinter, useStore, useVacation, useVacationPeople } from '../store/useStore';
import type { DateRange } from '../types';

/** A vacation's own heatmap: just the people going (yours and your partner's). Picking dates sets the dates it's planned around. */
export default function VacationDates() {
  const { vacationId } = useParams();
  const winter = useActiveWinter()!;
  const vacation = useVacation(vacationId);
  const people = useVacationPeople(vacation);
  const setVacationAvailability = useStore((s) => s.setVacationAvailability);
  const updateVacation = useStore((s) => s.updateVacation);
  const trips = useStore((s) => s.trips).filter((t) => t.vacationId === vacationId && t.dates);

  if (!vacation || vacation.winterId !== winter.id) {
    return <div className="text-slate-500">Vacation not found. <Link to={`/w/${winter.id}`} className="text-sky-600">Back to Winter {winter.year}</Link></div>;
  }

  const setDates = (r: DateRange) => {
    const label = `${formatRange(r)} (${nightsOf(r)} nights)`;
    if (!vacation.dates || confirm(`Plan “${vacation.name}” around ${label}? New resorts start with these dates; resorts already added keep theirs.`)) updateVacation(vacation.id, { dates: r });
  };

  return (
    <div>
      <VacationHeader winter={winter} vacation={vacation} active="dates" />
      <p className="mb-5 text-sm text-slate-500">
        {vacation.dates
          ? `Planned around ${formatRange(vacation.dates)} · ${nightsOf(vacation.dates)} nights. Each resort has its own dates (shown as dashed rings). Drag across days or pick a best window to change it.`
          : 'Drag across days or pick a best window to set the dates new resorts start with.'}
      </p>

      {people.length === 0 ? (
        <Empty icon={<Users size={26} />} title="Nobody’s going yet">
          Add people on the <Link to={`/w/${winter.id}/v/${vacation.id}`} className="font-semibold text-sky-600 hover:underline">Plan tab →</Link>
        </Empty>
      ) : (
        <AvailabilityBoard
          people={people}
          start={winter.start}
          end={winter.end}
          setAvailability={(id, days, on) => setVacationAvailability(vacation.id, id, days, on)}
          rings={[...(vacation.dates ? [{ range: vacation.dates, color: '#f59e0b' }] : []), ...trips.filter((t) => t.dates!.start !== vacation.dates?.start || t.dates!.end !== vacation.dates?.end).map((t) => ({ range: t.dates!, color: '#94a3b8' }))]}
          pickLabel="Plan around these dates"
          onPick={setDates}
        />
      )}
    </div>
  );
}
