import { Users, Wallet } from 'lucide-react';
import type { ReactNode } from 'react';
import { gearKeys } from '../lib/combinations';
import type { Combo, FriendCost } from '../lib/combinations';
import { flightWhen, formatRange, nightsOf, skiDaysOf } from '../lib/dates';
import { comboTransferLabel, gearLabel, liftLabel, stayLabel, transferLabel } from '../lib/labels';
import { addRange, money, moneyRange, range } from '../lib/util';
import type { Airport, DateRange, FlightOption, Range, Resort, Vacation, WinterFriend } from '../types';
import { COST_COLORS } from './CostBar';
import { lessonDaysLabel, lessonTitle } from './LessonEditor';
import { Block, Dim, DocHeader, DocSheet, Dot } from './PdfTemplate';

export interface ReportData {
  vacation: Vacation;
  dates: DateRange | null; // the chosen trip's
  resort: Resort | undefined;
  airport: Airport | undefined;
  combo: Combo;
  costs: FriendCost[];
  friends: WinterFriend[];
  currency: string;
}

const resortName = (d: ReportData) => d.resort?.name.split(' – ')[0] ?? 'Ski trip';

const flightTitle = (f: FlightOption, leg: 'outbound' | 'return') =>
  `${f.airline || 'Flight'} ${leg === 'outbound' ? `${f.homeCity ? `${f.homeCity} ` : ''}→ ${f.airport}` : `${f.airport} → ${f.homeCity || ''}`}`.trim();

interface PlanItem { label: string; color: string; title: string; lines: (string | undefined | null | false)[]; price: string }

/** The plan as one rider experiences it (their own flights, pass and shop). */
function planItems(data: ReportData, c: FriendCost | null): PlanItem[] {
  const { combo, currency } = data;
  const m = (n: number) => money(n, currency);
  const out = c ? c.outbound : combo.outbound;
  const ret = c ? c.ret : combo.ret;
  const items: PlanItem[] = [
    {
      label: 'Departure', color: COST_COLORS.flight,
      title: out ? flightTitle(out, 'outbound') : 'Making own way there',
      lines: [out && flightWhen(out)],
      price: out ? m(out.pricePerPerson) : '–',
    },
    {
      label: 'Return', color: COST_COLORS.flight,
      title: ret ? flightTitle(ret, 'return') : 'Making own way back',
      lines: [ret && flightWhen(ret)],
      price: ret ? m(ret.pricePerPerson) : '–',
    },
    {
      label: 'Transfer', color: COST_COLORS.transfer,
      title: combo.transfer ? (combo.leaveAirport !== combo.airport ? comboTransferLabel(combo) : `${transferLabel(combo.transfer.type)}${combo.transfer.provider ? ` · ${combo.transfer.provider}` : ''}`) : 'Not arranged yet',
      lines: [combo.transfer && (combo.leaveAirport !== combo.airport ? `From ${combo.airport}, back via ${combo.leaveAirport}` : `From ${combo.airport}`), combo.transfer?.pricing === 'per-vehicle' && 'Shared vehicle, split across the group'],
      price: m(combo.parts.transfer),
    },
    {
      label: 'Stay', color: COST_COLORS.hotel,
      title: combo.hotel?.name || 'Not booked yet',
      lines: combo.hotel ? [[stayLabel(combo.hotel.type), combo.hotel.rating && '★'.repeat(combo.hotel.rating)].filter(Boolean).join(' · '), liftLabel(combo.hotel) || undefined] : [],
      price: m(combo.parts.hotel),
    },
  ];
  if (c?.pass) items.push({ label: 'Ski pass', color: COST_COLORS.liftPass, title: c.pass.name, lines: [c.pass.basis === 'per-day' ? `${skiDaysOf(data.dates)} ski days` : 'Whole stay'], price: m(c.skiPass) });
  if (c?.quote && c.rental > 0) {
    const f = data.friends.find((x) => x.id === c.friendId)!;
    items.push({ label: 'Rental', color: COST_COLORS.extras, title: c.quote.shop.name, lines: [[f.gear.equipment && (f.sport === 'snowboard' ? 'snowboard' : 'skis'), ...gearKeys(f).filter((k) => !k.startsWith('equipment')).map((k) => gearLabel(k).toLowerCase())].filter(Boolean).join(', ')], price: m(c.rental) });
  }
  for (const l of c?.lessonLines ?? []) {
    items.push({ label: 'Lesson', color: COST_COLORS.extras, title: `${lessonTitle(l.lesson)} · ${l.shop.name}`, lines: [lessonDaysLabel(l.lesson), l.lesson.notes], price: m(l.amount) });
  }
  return items;
}

/** One row per plan item: what it is, the choice, a short detail line, the price. */
function PlanBlock({ items, title, foot }: { items: PlanItem[]; title: string; foot?: ReactNode[] }) {
  return (
    <Block icon={Wallet} color="#0ea5e9" title={title}
      cols={[{ label: '', w: '17%' }, { label: 'Choice', w: '38%' }, { label: 'Details', w: '29%' }, { label: 'Price', right: true, w: '16%' }]}
      rows={items.map((i) => ({
        key: i.label + i.title,
        cells: [<span className="font-bold"><Dot color={i.color} />{i.label}</span>, <span className="font-semibold">{i.title}</span>, <Dim>{i.lines.filter(Boolean).join(' · ')}</Dim>, i.price],
      }))}
      foot={foot} />
  );
}

const budgetText = (c: FriendCost, m: (n: number) => string) =>
  !c.budget ? null : c.overBy ? <span className="text-rose-600">{m(c.overBy)} over</span> : c.mayExceed ? <span className="text-amber-600">may go over</span> : <span className="text-emerald-600">{m(c.budget - c.total.max)} left</span>;

export function GroupReport({ data }: { data: ReportData }) {
  const { vacation, combo, costs, friends, currency, dates } = data;
  const m = (n: number) => money(n, currency);
  const mr = (r: Range) => moneyRange(r, currency);
  const total = costs.reduce((s, c) => addRange(s, c.total), range(0));
  return (
    <DocSheet legend="">
      <DocHeader kicker={vacation.name} title={resortName(data)} sub="Group summary" facts={[
        ['Dates', formatRange(dates)],
        ['Nights', String(nightsOf(dates))],
        ['Riders', String(costs.length)],
        ['Per person', <span className="font-extrabold">{mr(combo.perPerson)}</span>],
        ['Group', <span className="font-extrabold">{mr(total)}</span>],
      ]} />
      <div className="space-y-5">
        <PlanBlock title="The plan" items={planItems(data, null)} />
        <Block icon={Users} color="#6366f1" title="Per rider" note={`${costs.length} riders`}
          cols={[{ label: 'Rider' }, { label: 'Flights', right: true }, { label: 'Stay & transfer', right: true }, { label: 'Pass', right: true }, { label: 'Rental', right: true }, { label: 'Extras', right: true }, { label: 'Budget', right: true }, { label: 'Total', right: true }]}
          rows={costs.map((c) => {
            const f = friends.find((x) => x.id === c.friendId)!;
            return {
              key: c.friendId,
              cells: [
                <span className="font-semibold"><Dot color={f.color} />{f.name}</span>,
                m(c.flights + c.luggage),
                m(c.transfer + c.hotel),
                c.skiPass ? m(c.skiPass) : <Dim>–</Dim>,
                c.rental + c.lessons ? m(c.rental + c.lessons) : <Dim>–</Dim>,
                c.expenses.max ? mr(c.expenses) : <Dim>–</Dim>,
                <span className="text-[10.5px] font-semibold">{budgetText(c, m) ?? <Dim>–</Dim>}</span>,
                mr(c.total),
              ],
            };
          })}
          foot={['Group total', '', '', '', '', '', '', mr(total)]} />
      </div>
    </DocSheet>
  );
}

export function FriendReport({ data, friendId }: { data: ReportData; friendId: string }) {
  const { vacation, costs, friends, currency, dates } = data;
  const m = (n: number) => money(n, currency);
  const mr = (r: Range) => moneyRange(r, currency);
  const f = friends.find((x) => x.id === friendId)!;
  const c = costs.find((x) => x.friendId === friendId)!;
  const items = planItems(data, c);
  if (c.luggage) items.splice(2, 0, { label: 'Luggage', color: '#38bdf8', title: 'Bags', lines: [], price: m(c.luggage) });
  for (const l of c.expenseLines) if (l.amount.max > 0) items.push({ label: 'Expense', color: '#fb923c', title: l.expense.name, lines: [l.expense.split === 'shared' ? 'shared' : ''], price: mr(l.amount) });
  return (
    <DocSheet legend={c.total.max !== c.total.min ? 'Ranges are estimates' : ''}>
      <DocHeader kicker={vacation.name} title={`${f.name}’s trip`} sub={data.resort ? `${resortName(data)}, ${data.resort.country}` : undefined} facts={[
        ['Dates', formatRange(dates)],
        ['Nights', String(nightsOf(dates))],
        ['Ski days', String(skiDaysOf(dates))],
        ['Total', <span className="font-extrabold">{mr(c.total)}</span>],
        ...(c.budget ? [['Budget', <>{m(c.budget)} · {budgetText(c, m)}</>] as [string, ReactNode]] : []),
      ]} />
      <PlanBlock title="Your trip" items={items} foot={['Total', '', '', mr(c.total)]} />
    </DocSheet>
  );
}
