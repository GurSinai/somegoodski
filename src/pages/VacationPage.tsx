import { ArrowRight, Check, ClipboardList, FileText, MapPin, Plane, Plus, Search, Sparkles, Star, Trophy, Users, X } from 'lucide-react';
import Showcase from '../components/showcase/Showcase';
import ShowcaseSetup from '../components/showcase/ShowcaseSetup';
import { primeAudio } from '../lib/epicMusic';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PdfButton, PdfStatus, usePdfExport, useReportData } from '../components/PdfExport';
import { FriendReport, GroupReport, reportPdfOptions } from '../components/Reports';
import { Avatar, Badge, Button, DateRangeFields, Drawer } from '../components/ui';
import { freeForRange } from '../lib/availability';
import { formatRange, nightsOf, skiDaysOf } from '../lib/dates';
import { askLabels, skill, sport } from '../lib/labels';
import { AskList } from './People';
import { fileSafe } from '../lib/pdf';
import { cheapestCombo, selectedCombo, vacationPlan } from '../lib/plan';
import { cx, money, moneyRange } from '../lib/util';
import { useActiveWinter, useConverter, useStore, useTripsOf, useVacation, useVacationPeople, useWinterFriends, vacationDates } from '../store/useStore';
import { LuggageEditor } from '../components/Bags';
import FriendDrawer from '../components/FriendDrawer';
import VacationHeader from '../components/VacationTabs';
import type { Trip, Vacation, VacationPerson, Winter, WinterFriend } from '../types';

export default function VacationPage() {
  const { vacationId } = useParams();
  const winter = useActiveWinter()!;
  const vacation = useVacation(vacationId);
  const friends = useVacationPeople(vacation);
  const trips = useTripsOf(vacationId);

  if (!vacation || vacation.winterId !== winter.id) {
    return <div className="text-slate-500">Vacation not found. <Link to={`/w/${winter.id}`} className="text-sky-600">Back to Winter {winter.year}</Link></div>;
  }

  return (
    <div>
      <VacationHeader winter={winter} vacation={vacation} active="plan" />

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <Resorts winter={winter} vacation={vacation} trips={trips} />
          <Crew winter={winter} vacation={vacation} people={friends} />
          <LuggageEditor vacation={vacation} friends={friends} />
        </div>
        <aside className="space-y-6">
          <ExportPanel winter={winter} vacation={vacation} trips={trips} friends={friends} />
        </aside>
      </div>
    </div>
  );
}

function Resorts({ winter, vacation, trips }: { winter: Winter; vacation: Vacation; trips: Trip[] }) {
  const resorts = useStore((s) => s.resorts);
  const airports = useStore((s) => s.airports);
  const currency = useStore((s) => s.settings.currency);
  const createTrip = useStore((s) => s.createTrip);
  const updateVacation = useStore((s) => s.updateVacation);
  const friends = useVacationPeople(vacation);
  const people = friends;
  const freeCount = (t: Trip) => (t.dates ? freeForRange(people, t.dates).length : people.length);
  const cv = useConverter();
  const navigate = useNavigate();
  const [picking, setPicking] = useState(false);
  const [q, setQ] = useState('');
  const [dates, setDates] = useState(vacation.dates);
  const open = () => { setDates(vacation.dates); setPicking(true); };

  const rows = trips.map((t) => {
    const sel = selectedCombo(t, vacation, friends, cv);
    const best = sel ?? cheapestCombo(t, vacation, friends, cv);
    return { trip: t, resort: resorts.find((r) => r.id === t.resortId), sel, price: best?.perPerson ?? null };
  }).sort((a, b) => Number(b.trip.id === vacation.selectedTripId) - Number(a.trip.id === vacation.selectedTripId)); // the chosen resort first
  const decided = Boolean(vacation.selectedTripId && trips.some((t) => t.id === vacation.selectedTripId));
  const maxPrice = Math.max(1, ...rows.map((r) => r.price?.max ?? 0));
  const tripUrl = (t: Trip) => `/w/${winter.id}/v/${vacation.id}/t/${t.id}`;

  return (
    <section>
      <div className="mb-4 flex items-end justify-between">
        <div>
          <h2 className="text-2xl font-extrabold">Where to?</h2>
          <p className="text-sm text-slate-500">Add candidate resorts, each on its own dates, price their options, then crown a winner.</p>
        </div>
        <Button variant="primary" onClick={open}><Plus size={16} /> Add resort</Button>
      </div>

      {rows.length === 0 ? (
        <button onClick={open} className="flex w-full flex-col items-center gap-2 rounded-3xl border-2 border-dashed border-slate-200 bg-white/60 py-12 text-slate-400 transition hover:border-sky-300 hover:text-sky-600">
          <MapPin size={28} />
          <span className="font-semibold">Add the first resort</span>
        </button>
      ) : (
        <div className="space-y-3">
          {rows.map(({ trip, resort, sel, price }) => {
            const chosen = vacation.selectedTripId === trip.id;
            return (
              <div key={trip.id} className={cx('card flex flex-wrap items-center gap-4 p-4 transition hover:shadow-lift', chosen && 'ring-2 ring-emerald-300', decided && !chosen && 'bg-slate-50 opacity-55 grayscale hover:opacity-100 hover:grayscale-0')}>
                <Link to={tripUrl(trip)} className="flex min-w-0 flex-1 basis-full items-center gap-3 sm:basis-auto sm:gap-4">
                  <div className={cx('flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-2xl', chosen ? 'bg-emerald-50' : 'bg-sky-50')}>
                    {chosen ? '🏆' : '🏔️'}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-lg font-bold">{resort?.name ?? trip.name}</span>
                      {chosen && <Badge color="green"><Star size={11} /> Chosen</Badge>}
                    </div>
                    <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-slate-500">
                      <span className="font-semibold text-slate-700">{formatRange(trip.dates)}{trip.dates && ` · ${nightsOf(trip.dates)} nights`}</span>
                      {trip.dates && people.length > 0 && <span className={freeCount(trip) < people.length ? 'text-rose-600' : 'text-emerald-600'}>{freeCount(trip)}/{people.length} free</span>}
                      <span>{resort?.country}</span>
                      <span>{trip.flights.length} flights · {trip.transfers.length} transfers · {trip.hotels.length} hotels</span>
                      {sel && <span className="font-semibold text-emerald-600">plan selected</span>}
                    </div>
                    {price !== null && (
                      <div className="mt-2 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-slate-100">
                        <div className={cx('h-full rounded-full', chosen ? 'bg-emerald-400' : 'bg-gradient-to-r from-sky-400 to-blue-600')} style={{ width: `${(price.min / maxPrice) * 100}%` }} />
                      </div>
                    )}
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{sel ? 'per person' : price !== null ? 'from' : ''}</div>
                    <div className="text-xl font-extrabold">{price !== null ? moneyRange(price, currency) : <span className="text-sm font-medium text-slate-400">No prices yet</span>}</div>
                  </div>
                </Link>
                <div className="ml-auto flex items-center gap-2">
                  {!chosen && (
                    <Button size="sm" onClick={() => updateVacation(vacation.id, { selectedTripId: trip.id, status: vacation.status === 'planning' ? 'decided' : vacation.status })}>
                      <Trophy size={13} /> Choose
                    </Button>
                  )}
                  <Link to={tripUrl(trip)}><Button size="sm" variant="ghost"><ArrowRight size={16} /></Button></Link>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Drawer open={picking} onClose={() => setPicking(false)} title="Add a resort">
        <div className="rounded-2xl bg-sky-50/70 p-3">
          <div className="mb-1 text-sm font-bold text-slate-700">When?</div>
          <p className="mb-2 text-xs text-slate-500">Prices change with the dates. To compare dates, add the same resort again with other dates.</p>
          <DateRangeFields value={dates} min={winter.start} max={winter.end} onChange={setDates} />
          {dates && people.length > 0 && (
            <p className={cx('mt-1 text-xs font-semibold', freeForRange(people, dates).length < people.length ? 'text-rose-600' : 'text-emerald-600')}>
              {freeForRange(people, dates).length} of {people.length} going are free
            </p>
          )}
        </div>
        <div className="relative">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="input pl-10" autoFocus placeholder="Search resorts or countries" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="space-y-1">
          {[...resorts]
            .filter((r) => !q || `${r.name} ${r.country}`.toLowerCase().includes(q.toLowerCase()))
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((r) => {
              const added = trips.filter((t) => t.resortId === r.id);
              const same = added.find((t) => t.dates?.start === dates?.start && t.dates?.end === dates?.end);
              return (
                <button
                  key={r.id}
                  disabled={Boolean(same)}
                  title={same ? 'Already added on these dates' : undefined}
                  onClick={() => navigate(tripUrl({ id: createTrip(vacation.id, r.id, dates) } as Trip))}
                  className="flex w-full items-center justify-between gap-3 rounded-2xl px-3 py-2.5 text-left transition hover:bg-sky-50 disabled:opacity-40"
                >
                  <span className="min-w-0">
                    <span className="block break-words font-semibold leading-snug">{r.name}</span>
                    <span className="text-sm text-slate-400">{r.country}</span>
                  </span>
                  <span className="flex max-w-[40%] shrink-0 items-center justify-end gap-1 text-right text-xs text-slate-400">
                    {same ? <><Check size={13} /> on these dates</> : added.length ? <><Check size={13} /> {added.length}× other dates</> : <><Plane size={12} /> {r.airports.map((a) => airports.find((x) => x.iata === a.iata)?.iata ?? a.iata).join(' · ')}</>}
                  </span>
                </button>
              );
            })}
        </div>
      </Drawer>
    </section>
  );
}

function Crew({ winter, vacation, people }: { winter: Winter; vacation: Vacation; people: VacationPerson[] }) {
  const updateVacation = useStore((s) => s.updateVacation);
  const addToVacation = useStore((s) => s.addToVacation);
  const removeFromVacation = useStore((s) => s.removeFromVacation);
  const roster = useWinterFriends(winter);
  const [editing, setEditing] = useState<VacationPerson | null>(null);
  // free / busy on the chosen resort's dates, else the ones the vacation is planned around
  const dates = vacationDates(vacation, useTripsOf(vacation.id));
  const free = new Set(dates ? freeForRange(people, dates) : people.map((f) => f.id));
  const notGoing = roster.filter((f) => !vacation.attendeeIds.includes(f.id));
  const freeToAdd = dates ? freeForRange(notGoing, dates) : [];

  // "Added by you" first, then one group per collaborator
  const groups = new Map<string, { name: string; people: VacationPerson[] }>([['me', { name: 'you', people: [] }]]);
  for (const p of people) {
    const key = p.guest?.addedBy ?? 'me';
    if (!groups.has(key)) groups.set(key, { name: p.guest!.addedByName, people: [] });
    groups.get(key)!.people.push(p);
  }
  const first = (n: string) => n.trim().toLowerCase().split(/\s+/)[0];
  const ownerOf = (p: VacationPerson) => p.guest?.addedBy ?? 'me';
  const clash = (p: VacationPerson) => people.find((o) => o.id !== p.id && first(o.name) === first(p.name) && ownerOf(o) !== ownerOf(p));
  const guestRecord = editing?.guest ? vacation.guests.find((g) => g.id === editing.id) : undefined;

  return (
    <section className="card p-6">
      <h2 className="mb-4 text-xl font-extrabold">Dates & crew</h2>
      <div className="mb-6">
        <div className="label">Planning around</div>
        <DateRangeFields value={vacation.dates} min={winter.start} max={winter.end} onChange={(dates) => updateVacation(vacation.id, { dates })} />
        <p className="mt-1 text-xs text-slate-400">New resorts start with these dates. Each resort keeps its own{vacation.dates ? ` · ${skiDaysOf(vacation.dates)} ski days` : ''}.</p>
      </div>

      <AskList people={people} onOpen={setEditing} />
      <div className="mb-3 flex items-center justify-between">
        <span className="label mb-0"><Users size={12} className="mr-1 inline" /> Going ({people.length})</span>
        <Link to={`/w/${winter.id}/v/${vacation.id}/dates`} className="text-xs font-semibold text-sky-600 hover:underline">Availability heatmap →</Link>
      </div>

      <div className="space-y-4">
        {[...groups.entries()].filter(([key, g]) => g.people.length || key === 'me').map(([key, g]) => (
          <div key={key}>
            <div className="mb-1.5 text-xs font-semibold text-slate-500">Added by {g.name}</div>
            {g.people.length === 0 ? (
              <p className="text-xs text-slate-400">Nobody from your roster yet.</p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {g.people.map((f) => {
                  const other = clash(f);
                  return (
                    <div key={f.id} className="group flex items-center gap-3 rounded-2xl border border-slate-100 p-3 transition hover:border-sky-200">
                      <button onClick={() => setEditing(f)} className="flex min-w-0 flex-1 items-center gap-3 text-left" title="Edit">
                        <Avatar name={f.name} color={f.color} />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-semibold">{f.name} <span className="ml-0.5">{sport(f.sport).emoji}</span></div>
                          <div className="text-xs text-slate-400">
                            {skill(f.skillLevel).label}{f.ask?.includes('skill') ? '?' : ''}{f.lessons.wanted ? ' · lessons' : ''}
                            {askLabels(f).length > 0 && <span className="font-semibold text-amber-600"> · ? ask</span>}
                            {other && <span className="text-amber-600"> · also added by {other.guest?.addedByName ?? 'you'}</span>}
                          </div>
                        </div>
                      </button>
                      {dates && (free.has(f.id) ? <Badge color="green">free</Badge> : <Badge color="rose">busy</Badge>)}
                      <button onClick={() => removeFromVacation(vacation.id, f.id)} className="rounded-full p-1 text-slate-300 opacity-0 transition hover:bg-rose-50 hover:text-rose-500 group-hover:opacity-100" title="Remove from this vacation">
                        <X size={14} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="mt-5 rounded-2xl bg-slate-50/80 p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-600">Add from your roster</span>
          {freeToAdd.length > 0 && (
            <Button size="sm" variant="ghost" onClick={() => addToVacation(vacation.id, freeToAdd)}>Add everyone free ({freeToAdd.length})</Button>
          )}
        </div>
        {roster.length === 0 ? (
          <p className="text-xs text-slate-500">No riders this winter yet. <Link to={`/w/${winter.id}/people`} className="text-sky-600">Add people →</Link></p>
        ) : notGoing.length === 0 ? (
          <p className="text-xs text-slate-400">Everyone in your roster is going.</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {notGoing.map((f) => (
              <button key={f.id} onClick={() => addToVacation(vacation.id, [f.id])} className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-white py-0.5 pl-0.5 pr-2.5 text-xs font-semibold text-slate-600 hover:border-sky-300 hover:text-sky-700">
                <Avatar name={f.name} color={f.color} size={20} /> {f.name} <Plus size={12} />
              </button>
            ))}
          </div>
        )}
      </div>

      <FriendDrawer
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        winter={winter}
        friend={editing ? (guestRecord ? { ...guestRecord.profile, id: guestRecord.id } : roster.find((f) => f.id === editing.id) ?? null) : null}
        guestOf={guestRecord ? { vacationId: vacation.id, budget: guestRecord.budget, budgetCurrency: guestRecord.budgetCurrency, addedByName: guestRecord.addedByName } : undefined}
      />
    </section>
  );
}

function ExportPanel({ winter, vacation, trips, friends }: { winter: Winter; vacation: Vacation; trips: Trip[]; friends: WinterFriend[] }) {
  const currency = useStore((s) => s.settings.currency);
  const cv = useConverter();
  const plan = vacationPlan(vacation, trips, friends, cv);
  const data = useReportData(vacation, plan, friends);
  const exporter = usePdfExport();
  const base = fileSafe(`${vacation.name}-${data?.resort?.name ?? ''}`);
  const [show, setShow] = useState<'setup' | 'live' | null>(null);
  const start = () => {
    // both must start from the click itself
    document.documentElement.requestFullscreen?.().catch(() => {});
    primeAudio();
    setShow('live');
  };

  return (
    <div className="card sticky top-24 p-6">
      <div className="mb-1 flex items-center gap-2 text-lg font-extrabold"><FileText size={18} className="text-sky-500" /> Share the plan</div>
      {!data ? (
        <div className="mt-3 rounded-2xl bg-slate-50 p-4 text-sm text-slate-500">
          To see the summary and export PDFs, <b>choose a resort</b> and <b>select a combination</b> in its Trip comparison.
          {vacation.selectedTripId && <div className="mt-2 text-xs">The chosen resort doesn’t have a selected combination yet.</div>}
        </div>
      ) : (
        <>
          <p className="mb-5 text-sm text-slate-500">
            {data.resort?.name} · {moneyRange(data.combo.perPerson, currency)} average per person
          </p>
          <button onClick={() => setShow('setup')}
            className="group relative mb-2 flex w-full items-center justify-center gap-2 overflow-hidden rounded-full bg-gradient-to-r from-indigo-500 via-sky-500 to-emerald-400 px-5 py-3 font-bold text-white shadow-glow transition hover:scale-[1.02]">
            <Sparkles size={17} className="transition group-hover:rotate-12" /> Showcase
          </button>
          {show === 'setup' && <ShowcaseSetup vacation={vacation} data={data} onClose={() => setShow(null)} onStart={start} />}
          {show === 'live' && <Showcase vacation={vacation} data={data} onClose={() => setShow(null)} />}
          <Link to={`/w/${winter.id}/v/${vacation.id}/summary`}>
            <Button variant="accent" className="w-full"><ClipboardList size={16} /> Vacation summary</Button>
          </Link>
          <div className="mt-2 space-y-2">
            <PdfButton id="group" exporter={exporter} className="w-full" onClick={() => exporter.run('group', [<GroupReport data={data} />], `${base}-group-summary.pdf`, reportPdfOptions(data))}>
              Group price summary PDF
            </PdfButton>
            <PdfButton id="all" exporter={exporter} className="w-full"
              onClick={() => exporter.run('all', data.costs.map((c) => <FriendReport key={c.friendId} data={data} friendId={c.friendId} />), `${base}-all-riders.pdf`, reportPdfOptions(data))}>
              All riders, one page each
            </PdfButton>
            <PdfStatus exporter={exporter} />
          </div>

          <div className="label mt-6">Personal PDFs</div>
          <div className="space-y-1.5">
            {data.costs.map((c) => {
              const f = friends.find((x) => x.id === c.friendId)!;
              return (
                <div key={c.friendId} className="flex items-center gap-3 rounded-2xl px-2 py-1.5 hover:bg-slate-50">
                  <Avatar name={f.name} color={f.color} size={30} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold">{f.name}</div>
                    <div className={cx('text-xs', c.overBy ? 'text-rose-500' : 'text-slate-400')}>{moneyRange(c.total, currency)}{c.overBy ? ` · ${money(c.overBy, currency)} over` : ''}</div>
                  </div>
                  <PdfButton id={c.friendId} exporter={exporter} size="sm" onClick={() => exporter.run(c.friendId, [<FriendReport data={data} friendId={c.friendId} />], `${base}-${fileSafe(f.name)}.pdf`, reportPdfOptions(data))}>
                    PDF
                  </PdfButton>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
