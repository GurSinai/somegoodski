import { ChevronLeft, ChevronRight, MapPin, Pause, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { airlineLogo } from '../../lib/airlines';
import { coversBoth, transferCost, type FriendCost } from '../../lib/combinations';
import { flightWhen, formatRange, nightsOf, skiDaysOf } from '../../lib/dates';
import { HOME_MEDIA } from '../../lib/homeMedia';
import { liftLabel, stayLabel, transferLabel, transferRoute } from '../../lib/labels';
import { EpicScore, primeAudio } from '../../lib/epicMusic';
import { useImageSrc, useLocalFile } from '../../lib/localFiles';
import { useTrack } from '../../lib/tracks';
import { trailMapUrl } from '../../lib/trailMaps';
import { cx, money, moneyRange } from '../../lib/util';
import type { FlightOption, Range, ShowcaseSettings, TransferOption, Vacation } from '../../types';
import { lessonTitle } from '../LessonEditor';
import type { ReportData } from '../Reports';
import Snowfall from '../Snowfall';
import { Avatar } from '../ui';

/** "https://youtu.be/abc…", "…watch?v=abc…", "…/shorts/abc…" or a bare id → the 11-character video id. */
export function youtubeId(link: string | undefined): string | null {
  if (!link) return null;
  const s = link.trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  return s.match(/(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)([\w-]{11})/)?.[1] ?? null;
}

export const videoKey = (vacationId: string) => `video:${vacationId}`;
export const musicKey = (vacationId: string) => `music:${vacationId}`;
export const showcaseOf = (v: Vacation): ShowcaseSettings => v.showcase ?? { video: 'home' };

/* ───────────────────────── Background ───────────────────────── */

function Background({ vacation, sound }: { vacation: Vacation; sound: boolean }) {
  const s = showcaseOf(vacation);
  const file = useLocalFile(s.video === 'file' ? videoKey(vacation.id) : null);
  const yt = s.video === 'youtube' ? youtubeId(s.youtube) : null;
  const homeVideos = HOME_MEDIA.filter((m) => m.video);
  const [homeIdx, setHomeIdx] = useState(() => Math.floor(Math.random() * Math.max(1, homeVideos.length)));
  const src = file ?? (s.video !== 'youtube' || !yt ? homeVideos[homeIdx]?.url : undefined);

  return (
    <div className="absolute inset-0 overflow-hidden bg-slate-950">
      {yt ? (
        // a 16:9 frame scaled to cover the screen, like object-cover
        <iframe
          title="Background video"
          src={`https://www.youtube-nocookie.com/embed/${yt}?autoplay=1&mute=${sound ? 0 : 1}&loop=1&playlist=${yt}&controls=0&modestbranding=1&playsinline=1&rel=0&enablejsapi=1&iv_load_policy=3`}
          allow="autoplay; encrypted-media"
          className="pointer-events-none absolute left-1/2 top-1/2 h-[56.25vw] min-h-full w-[177.78vh] min-w-full -translate-x-1/2 -translate-y-1/2 border-0"
        />
      ) : src ? (
        <video key={src} src={src} autoPlay muted={!sound} playsInline loop={Boolean(file) || homeVideos.length < 2}
          onEnded={() => setHomeIdx((i) => (i + 1) % homeVideos.length)} className="h-full w-full object-cover" />
      ) : (
        <div className="h-full w-full bg-gradient-to-br from-sky-900 via-indigo-950 to-slate-950" />
      )}
      <div className="absolute inset-0 bg-gradient-to-b from-slate-950/60 via-slate-950/45 to-slate-950/80" />
    </div>
  );
}

/* ───────────────────────── Shared bits ───────────────────────── */

const glass = 'rounded-3xl border border-white/15 bg-white/10 shadow-2xl backdrop-blur-xl';

export function Img({ src, className, alt = '', fallback = null }: { src: string | undefined; className?: string; alt?: string; fallback?: ReactNode }) {
  const url = useImageSrc(src);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);
  if (!url || failed) return <>{fallback}</>;
  return <img src={url} alt={alt} className={className} onError={() => setFailed(true)} />;
}

const delay = (i: number, base = 0.15, step = 0.12) => ({ animationDelay: `${base + i * step}s` });

function Title({ kicker, children }: { kicker: string; children: ReactNode }) {
  return (
    <div className="sc-rise mb-6 text-center md:mb-10">
      <div className="text-xs font-bold uppercase tracking-[0.35em] text-sky-200/90 md:text-sm">{kicker}</div>
      <h2 className="mt-2 text-4xl font-extrabold tracking-tight text-white drop-shadow-lg md:text-6xl">{children}</h2>
    </div>
  );
}

/** Counts up to a value (or range) when it appears. */
function useCountUp(target: number, ms = 1600, wait = 300) {
  const [v, setV] = useState(0);
  useEffect(() => {
    let raf = 0;
    const start = performance.now() + wait;
    const tick = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - start) / ms));
      setV(target * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms, wait]);
  return v;
}
function CountUp({ value, currency, wait }: { value: Range; currency: string; wait?: number }) {
  const min = useCountUp(value.min, 1600, wait);
  const max = useCountUp(value.max, 1600, wait);
  return <>{moneyRange({ min: Math.round(min), max: Math.round(max) }, currency)}</>;
}

/* ───────────────────────── Slides ───────────────────────── */

const resortName = (d: ReportData) => d.resort?.name.split(' – ')[0] ?? 'Our ski trip';
const avgOf = (costs: FriendCost[], fn: (c: FriendCost) => number) => costs.reduce((s, c) => s + fn(c), 0) / Math.max(1, costs.length);

/** When each piece of the opening appears (seconds from the start); the music hits on the same beats. */
export const OPENING = { blackFade: 0.6, kicker: 2.4, ski: 4.2, year: 5.3, resort: 6.8, dates: 9, people: 10.3 };
const at = (seconds: number) => ({ animationDelay: `${seconds}s` });

function Intro({ d }: { d: ReportData }) {
  const going = d.costs.map((c) => d.friends.find((f) => f.id === c.friendId)!).filter(Boolean);
  const words = resortName(d).split(/\s+/);
  return (
    <div className="flex flex-col items-center text-center">
      <div className="sc-reveal text-sm font-bold uppercase tracking-[0.4em] text-sky-200" style={at(OPENING.kicker)}>❄ {d.vacation.name}</div>
      <h1 className="mt-4 flex gap-[0.25em] text-6xl font-black tracking-tight text-white drop-shadow-2xl md:text-8xl">
        <span className="sc-slam" style={at(OPENING.ski)}>Ski</span>
        <span className="sc-slam" style={at(OPENING.year)}>{d.year}</span>
      </h1>
      <div className="mt-2 flex flex-wrap justify-center gap-x-[0.3em] text-4xl font-extrabold md:text-6xl">
        {words.map((w, k) => (
          <span key={k} className="sc-reveal bg-gradient-to-r from-sky-200 via-white to-indigo-200 bg-clip-text text-transparent" style={at(OPENING.resort + k * 0.45)}>{w}</span>
        ))}
      </div>
      <div className="sc-reveal mt-6 text-lg text-white/80 md:text-2xl" style={at(OPENING.dates)}>{formatRange(d.dates)} · {nightsOf(d.dates)} nights · {skiDaysOf(d.dates)} ski days</div>
      <div className="mt-10 flex flex-wrap justify-center gap-4">
        {going.map((f, i) => (
          <div key={f.id} className="sc-pop flex flex-col items-center gap-2" style={at(OPENING.people + i * 0.35)}>
            <Avatar name={f.name} color={f.color} size={64} ring />
            <span className="text-sm font-semibold text-white">{f.name}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** The map with the pin on where we sleep; in pin mode a click moves the pin. */
export function MapWithPin({ src, pin, label, editing, onPin, className, imgClassName }: {
  src: string | undefined; pin?: { x: number; y: number }; label?: string; editing?: boolean;
  onPin?: (p: { x: number; y: number }) => void; className?: string; imgClassName?: string;
}) {
  const url = useImageSrc(src);
  if (!url) return null;
  return (
    <div className={cx('relative inline-block', editing && 'cursor-crosshair', className)}
      onClick={(e) => {
        if (!editing || !onPin) return;
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
        onPin({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
      }}>
      <img src={url} alt="Trail map" className={cx('block select-none', imgClassName)} draggable={false} />
      {pin && (
        <div key={`${pin.x},${pin.y}`} className="pointer-events-none absolute" style={{ left: `${pin.x}%`, top: `${pin.y}%` }}>
          <span className="sc-pulse absolute left-0 top-0 h-10 w-10 rounded-full bg-rose-500/60" />
          <div className="sc-drop absolute left-0 top-0 flex flex-col items-center" style={{ animationDelay: '0.6s' }}>
            {label && <span className="mb-1 whitespace-nowrap rounded-full bg-white px-3 py-1 text-xs font-bold text-slate-900 shadow-lg md:text-sm">🏨 {label}</span>}
            <MapPin size={40} className="fill-rose-500 text-white drop-shadow-lg" strokeWidth={1.5} />
          </div>
        </div>
      )}
    </div>
  );
}

function Resort({ d, s }: { d: ReportData; s: ShowcaseSettings }) {
  const map = s.mapImage ?? trailMapUrl(d.resort?.indexSlug);
  const hotel = d.costs.find((c) => c.stay)?.stay ?? d.combo.hotel;
  const info = d.resort?.info;
  const facts = [
    d.resort?.country && ['📍', d.resort.country],
    info?.pisteKm && ['⛷️', `${info.pisteKm} km of pistes`],
    info?.lifts && ['🚡', `${info.lifts} lifts`],
    info?.altitudeTop && ['🏔️', `up to ${info.altitudeTop.toLocaleString()} m`],
  ].filter(Boolean) as [string, string][];
  return (
    <div className="flex w-full flex-col items-center">
      <Title kicker="The resort">{resortName(d)}</Title>
      {map ? (
        <div className={cx('sc-rise overflow-hidden p-2', glass)} style={delay(1)}>
          <MapWithPin src={map} pin={s.hotelPin} label={hotel?.name} imgClassName="max-h-[58vh] max-w-full rounded-2xl" />
        </div>
      ) : (
        <div className={cx('sc-rise px-10 py-16 text-center text-white/80', glass)}>No map for this resort yet. Add one in the Showcase setup.</div>
      )}
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        {facts.map(([icon, text], i) => (
          <span key={text} className={cx('sc-pop px-4 py-2 text-sm font-semibold text-white md:text-base', glass, 'rounded-full')} style={delay(i, 1.2, 0.1)}>{icon} {text}</span>
        ))}
      </div>
    </div>
  );
}

function FlightCard({ f, d, logos, i }: { f: FlightOption; d: ReportData; logos?: Record<string, string>; i: number }) {
  const out = f.direction === 'outbound';
  return (
    <div className={cx('sc-rise flex-1 p-6 text-white md:p-8', glass)} style={delay(i, 0.3, 0.2)}>
      <div className="flex items-center justify-between gap-4">
        <span className="text-xs font-bold uppercase tracking-[0.25em] text-sky-200">{out ? '🛫 Flying out' : '🛬 Flying home'}</span>
        <div className="flex h-12 items-center rounded-xl bg-white px-3">
          <Img src={airlineLogo(f.airline, logos)} className="h-9 max-w-[9rem] object-contain" alt={f.airline}
            fallback={<span className="font-bold text-slate-800">{f.airline || 'Flight'}</span>} />
        </div>
      </div>
      <div className="mt-5 flex items-center gap-4 text-4xl font-black tracking-tight md:text-5xl">
        <span>{out ? f.homeCity || '?' : f.airport}</span>
        <span className="text-2xl text-sky-300">✈</span>
        <span>{out ? f.airport : f.homeCity || '?'}</span>
      </div>
      <div className="mt-2 text-lg text-white/80">{f.airline}{flightWhen(f) ? ` · ${flightWhen(f)}` : ''}</div>
      <div className="mt-5 flex items-baseline gap-2">
        <span className="text-3xl font-extrabold">{money(f.pricePerPerson, d.currency)}</span>
        <span className="text-sm text-white/60">per person, backpack</span>
      </div>
    </div>
  );
}

function Travel({ d, s }: { d: ReportData; s: ShowcaseSettings }) {
  const n = Math.max(1, d.costs.length);
  const { outbound, ret, transfer, transferBack, airport, leaveAirport } = d.combo;
  const transfers = [transfer, transferBack].filter(Boolean) as TransferOption[];
  const legPrice = (t: TransferOption) => transferCost(t, n, !transferBack && coversBoth(t, airport, leaveAirport) ? 2 : 1);
  return (
    <div className="w-full max-w-6xl">
      <Title kicker="Getting there">Flights & transfers</Title>
      <div className="flex flex-col gap-5 lg:flex-row">
        {outbound && <FlightCard f={outbound} d={d} logos={s.logos} i={0} />}
        {ret && <FlightCard f={ret} d={d} logos={s.logos} i={1} />}
      </div>
      <div className="mt-5 grid gap-5 md:grid-cols-2">
        {transfers.map((t, i) => (
          <div key={t.id} className={cx('sc-rise flex items-center gap-5 p-6 text-white', glass)} style={delay(i, 0.8, 0.2)}>
            <span className="text-5xl">{t.type === 'rental-car' ? '🚗' : t.type === 'train' ? '🚆' : '🚐'}</span>
            <div className="min-w-0 flex-1">
              <div className="text-2xl font-bold">{transferLabel(t.type)}{t.provider ? ` · ${t.provider}` : ''}</div>
              <div className="text-white/70">{transferRoute(t)}</div>
            </div>
            <div className="text-right">
              <div className="text-2xl font-extrabold">{money(legPrice(t), d.currency)}</div>
              <div className="text-xs text-white/60">per person</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Hotel({ d, s }: { d: ReportData; s: ShowcaseSettings }) {
  const stays = [...new Map(d.costs.filter((c) => c.stay).map((c) => [c.stay!.id, c.stay!])).values()];
  const h = stays[0] ?? d.combo.hotel;
  const photos = s.hotelPhotos ?? [];
  const [i, setI] = useState(0);
  useEffect(() => {
    if (photos.length < 2) return;
    const t = setInterval(() => setI((x) => (x + 1) % photos.length), 4500);
    return () => clearInterval(t);
  }, [photos.length]);
  if (!h) return null;
  return (
    <div className="grid w-full max-w-6xl items-center gap-8 lg:grid-cols-[1.4fr_1fr]">
      <div className={cx('sc-rise relative aspect-[4/3] overflow-hidden', glass)} style={delay(0)}>
        {photos.length ? (
          photos.map((p, k) => (
            <div key={p} className={cx('absolute inset-0 transition-opacity duration-1000', k === i ? 'opacity-100' : 'opacity-0')}>
              {k === i && <Img src={p} className="sc-kenburns h-full w-full object-cover" />}
            </div>
          ))
        ) : (
          <div className="flex h-full items-center justify-center text-9xl">🏨</div>
        )}
        {photos.length > 1 && (
          <div className="absolute inset-x-0 bottom-3 flex justify-center gap-1.5">
            {photos.map((p, k) => <button key={p} onClick={() => setI(k)} className={cx('h-2 rounded-full transition-all', k === i ? 'w-6 bg-white' : 'w-2 bg-white/50')} />)}
          </div>
        )}
      </div>
      <div className="text-white">
        <div className="sc-rise text-xs font-bold uppercase tracking-[0.35em] text-sky-200" style={delay(1)}>Where we sleep</div>
        <h2 className="sc-rise mt-2 text-5xl font-extrabold tracking-tight md:text-6xl" style={delay(2)}>{h.name || 'Our hotel'}</h2>
        <div className="sc-rise mt-3 text-xl text-white/80" style={delay(3)}>
          {stayLabel(h.type)}{h.rating ? ` · ${'★'.repeat(h.rating)}` : ''}
        </div>
        <div className="mt-6 space-y-3">
          {[liftLabel(h) && `${h.skiInOut ? '⛷️' : h.walkable ? '🚶' : '🚗'} ${liftLabel(h)}`, `🌙 ${nightsOf(d.dates)} nights · ${formatRange(d.dates)}`,
            stays.length > 1 && `🛏️ Also: ${stays.slice(1).map((x) => x.name || 'another place').join(', ')}`]
            .filter(Boolean).map((line, k) => (
              <div key={k} className={cx('sc-rise px-5 py-3 text-lg', glass, 'rounded-2xl')} style={delay(k, 0.6)}>{line}</div>
            ))}
        </div>
        <div className="sc-pop mt-6 flex items-baseline gap-2" style={delay(0, 1.1)}>
          <span className="text-5xl font-black">{money(avgOf(d.costs, (c) => c.hotel), d.currency)}</span>
          <span className="text-white/60">per person</span>
        </div>
      </div>
    </div>
  );
}

function Extras({ d }: { d: ReportData }) {
  const m = (n: number) => money(n, d.currency);
  const nameOf = (id: string) => d.friends.find((f) => f.id === id)?.name ?? '?';
  const cards: { icon: string; title: string; sub: string; price: string; unit: string }[] = [];
  const passes = new Map<string, { name: string; price: number; n: number }>();
  for (const c of d.costs) if (c.pass) { const p = passes.get(c.pass.id) ?? { name: c.pass.name, price: c.skiPass, n: 0 }; p.n++; passes.set(c.pass.id, p); }
  for (const p of passes.values()) cards.push({ icon: '🎫', title: 'Ski pass', sub: `${p.name}${passes.size > 1 ? ` · ${p.n} riders` : ''}`, price: m(p.price), unit: 'per person' });
  const renters = d.costs.filter((c) => c.rental > 0);
  if (renters.length) {
    const shops = [...new Set(renters.flatMap((c) => c.quote?.shops.map((s) => s.name) ?? []))].join(', ');
    cards.push({ icon: '🎿', title: 'Gear rental', sub: `${shops} · ${renters.length} renting`, price: m(avgOf(renters, (c) => c.rental)), unit: 'average per renter' });
  }
  const lessons = new Map<string, { title: string; riders: string[]; price: string }>();
  for (const c of d.costs) for (const l of c.lessonLines) {
    const e = lessons.get(l.lesson.id) ?? { title: lessonTitle(l.lesson), riders: [], price: l.lesson.priceType === 'request' ? 'On request' : `${l.lesson.priceType === 'from' ? 'from ' : ''}${m(l.amount)}` };
    e.riders.push(nameOf(c.friendId));
    lessons.set(l.lesson.id, e);
  }
  for (const l of lessons.values()) cards.push({ icon: '🎓', title: l.title, sub: l.riders.join(', '), price: l.price, unit: l.price === 'On request' ? '' : 'each' });
  const expenses = new Map<string, { name: string; amount: Range }>();
  for (const c of d.costs) for (const l of c.expenseLines) if (!expenses.has(l.expense.id)) expenses.set(l.expense.id, { name: l.expense.name, amount: l.amount });
  const icon = (n: string) => (/food|eat|meal|dinner|lunch|grocer|super/i.test(n) ? '🍽️' : /park/i.test(n) ? '🅿️' : /gas|fuel/i.test(n) ? '⛽' : /drink|bar|beer|apr/i.test(n) ? '🍻' : '🧾');
  for (const e of expenses.values()) cards.push({ icon: icon(e.name), title: e.name, sub: 'estimate', price: moneyRange(e.amount, d.currency), unit: 'per person' });

  return (
    <div className="w-full max-w-6xl">
      <Title kicker="On the mountain">Passes, gear & the rest</Title>
      <div className="flex flex-wrap justify-center gap-5">
        {cards.map((c, i) => (
          <div key={i} className={cx('sc-pop w-full p-6 text-white sm:w-[calc(50%-0.75rem)] lg:w-[calc(33.333%-0.85rem)]', glass)} style={delay(i, 0.3, 0.12)}>
            <div className="text-5xl">{c.icon}</div>
            <div className="mt-3 text-2xl font-bold">{c.title}</div>
            <div className="text-white/65">{c.sub}</div>
            <div className="mt-4 flex items-baseline gap-2">
              <span className="text-3xl font-extrabold">{c.price}</span>
              <span className="text-xs text-white/60">{c.unit}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Totals({ d }: { d: ReportData }) {
  const rows = [...d.costs].sort((x, y) => y.total.max - x.total.max);
  const groupAt = 900 + rows.length * 350 + 600;
  return (
    <div className="w-full max-w-3xl">
      <Title kicker="The bottom line">What it costs each of us</Title>
      <div className={cx('sc-rise divide-y divide-white/10 px-2', glass)} style={delay(1)}>
        {rows.map((c, i) => {
          const f = d.friends.find((x) => x.id === c.friendId)!;
          return (
            <div key={c.friendId} className="sc-rise flex items-center justify-between gap-4 px-5 py-4 md:px-8" style={{ animationDelay: `${0.5 + i * 0.35}s` }}>
              <span className="flex items-center gap-4 text-xl font-bold md:text-2xl"><Avatar name={f.name} color={f.color} size={44} /> {f.name}</span>
              <span className="whitespace-nowrap text-3xl font-black md:text-4xl"><CountUp value={c.total} currency={d.currency} wait={900 + i * 350} /></span>
            </div>
          );
        })}
      </div>
      <div className="sc-pop mt-8 text-center" style={{ animationDelay: `${groupAt / 1000}s` }}>
        <div className="text-xs font-bold uppercase tracking-[0.35em] text-sky-200">All of us together</div>
        <div className="mt-2 text-5xl font-black text-white drop-shadow-lg md:text-7xl"><CountUp value={d.combo.groupTotal} currency={d.currency} wait={groupAt} /></div>
      </div>
    </div>
  );
}

/** A burst of confetti for the last slide. */
function Confetti() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = canvas.getContext('2d')!;
    const w = (canvas.width = canvas.clientWidth);
    const h = (canvas.height = canvas.clientHeight);
    const colors = ['#38bdf8', '#f43f5e', '#facc15', '#a78bfa', '#34d399', '#ffffff'];
    const bits = Array.from({ length: 220 }, () => ({
      x: w / 2 + (Math.random() - 0.5) * w * 0.3, y: h * 0.55, vx: (Math.random() - 0.5) * 16, vy: -Math.random() * 18 - 6,
      r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.3, s: 6 + Math.random() * 7, c: colors[Math.floor(Math.random() * colors.length)],
    }));
    let raf = 0;
    const tick = () => {
      ctx.clearRect(0, 0, w, h);
      let alive = false;
      for (const b of bits) {
        b.vy += 0.35; b.vx *= 0.99; b.x += b.vx; b.y += b.vy; b.r += b.vr;
        if (b.y < h + 20) alive = true;
        ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.r); ctx.fillStyle = b.c; ctx.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2); ctx.restore();
      }
      if (alive) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} className="pointer-events-none absolute inset-0 h-full w-full" />;
}

function Finale({ d }: { d: ReportData }) {
  const going = d.costs.map((c) => d.friends.find((f) => f.id === c.friendId)!).filter(Boolean);
  return (
    <div className="flex flex-col items-center text-center text-white">
      <div className="sc-pop text-8xl" style={delay(0)}>🎿</div>
      <h1 className="sc-rise mt-4 text-6xl font-black tracking-tight drop-shadow-2xl md:text-8xl" style={delay(1)}>Let’s go!</h1>
      <div className="sc-rise mt-4 text-2xl text-white/85 md:text-3xl" style={delay(2)}>{resortName(d)} · {formatRange(d.dates)}</div>
      <div className="sc-rise mt-8 flex -space-x-3" style={delay(3)}>
        {going.map((f) => <Avatar key={f.id} name={f.name} color={f.color} size={56} ring />)}
      </div>
      <div className="sc-rise mt-8 text-lg text-white/70" style={delay(4)}>See you on the slopes ❄</div>
    </div>
  );
}

/* ───────────────────────── The show ───────────────────────── */

type Cue = 'intro' | 'resort' | 'travel' | 'hotel' | 'extras' | 'totals' | 'finale';

/** What the score does as each slide arrives. */
function cue(score: EpicScore, key: Cue) {
  score.cancelPending();
  if (key === 'intro') {
    // in time with the title: "Ski" and the year slam in, then the resort's name
    return score.opening({ hit: OPENING.ski + 0.45, booms: [OPENING.year + 0.45, OPENING.resort + 0.4], groove: OPENING.dates });
  }
  if (key === 'finale') return score.finale();
  if (key === 'totals') { score.setIntensity(3); return score.drumroll(2.9); }
  score.setIntensity(key === 'hotel' ? 1 : 2);
  score.hit();
}

export default function Showcase({ vacation, data: d, onClose }: { vacation: Vacation; data: ReportData; onClose: () => void }) {
  const s = showcaseOf(vacation);
  const music = s.music ?? 'epic';
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [idle, setIdle] = useState(true); // nothing but the X over the dark opening
  const hasHotel = Boolean(d.combo.hotel || d.costs.some((c) => c.stay));
  const hasExtras = d.costs.some((c) => c.pass || c.rental || c.lessons || c.expenses.max);

  const slides = useMemo(() => [
    { key: 'intro' as Cue, el: <Intro d={d} /> },
    { key: 'resort' as Cue, el: <Resort d={d} s={s} /> },
    { key: 'travel' as Cue, el: <Travel d={d} s={s} /> },
    ...(hasHotel ? [{ key: 'hotel' as Cue, el: <Hotel d={d} s={s} /> }] : []),
    ...(hasExtras ? [{ key: 'extras' as Cue, el: <Extras d={d} /> }] : []),
    { key: 'totals' as Cue, el: <Totals d={d} /> },
    { key: 'finale' as Cue, el: <Finale d={d} /> },
  ], [d, s, hasHotel, hasExtras]);
  const slide = slides[Math.min(i, slides.length - 1)];
  const last = i >= slides.length - 1;
  const go = (to: number) => setI(Math.max(0, Math.min(slides.length - 1, to)));

  // how long each slide stays: the totals get time to count up, the hotel time for its photos
  const base = s.slideSeconds ?? 12;
  const seconds = slide.key === 'intro' ? Math.max(base, OPENING.people + d.costs.length * 0.35 + 4)
    : slide.key === 'totals' ? base + 6
    : slide.key === 'hotel' ? Math.max(base, Math.min(24, (s.hotelPhotos?.length ?? 0) * 4.5))
    : base;

  /* ── sound ── */
  const scoreRef = useRef<EpicScore | null>(null);
  // an uploaded track, from this device or the account; without one the score plays
  const track = useTrack(music === 'file' ? s.musicFile : undefined, music === 'file' && !s.musicFile && s.musicName ? musicKey(vacation.id) : undefined);
  const epic = music === 'epic' || (music === 'file' && (track.status === 'none' || track.status === 'missing'));
  const audioRef = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    if (!epic) return;
    const score = new EpicScore(primeAudio());
    score.start(0.6, i === 0 ? 5 : 1.2); // out of the dark, slowly
    scoreRef.current = score;
    cue(score, slide.key);
    return () => { score.stop(1.2); scoreRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [epic]);
  const firstCue = useRef(true);
  useEffect(() => {
    if (firstCue.current) { firstCue.current = false; return; } // the score's start already cued the first slide
    if (scoreRef.current) cue(scoreRef.current, slide.key);
  }, [slide.key]);
  useEffect(() => {
    const a = audioRef.current;
    if (!a || !track.url) return;
    a.volume = 0;
    a.play().catch(() => {});
    const fade = window.setInterval(() => { a.volume = Math.min(0.9, a.volume + 0.015); if (a.volume >= 0.9) window.clearInterval(fade); }, 80);
    return () => window.clearInterval(fade);
  }, [track.url]);

  /* ── the show moves on by itself ── */
  useEffect(() => {
    if (paused || last) return;
    const riser = window.setTimeout(() => scoreRef.current?.riser(2), (seconds - 2) * 1000);
    const next = window.setTimeout(() => setI((x) => Math.min(slides.length - 1, x + 1)), seconds * 1000);
    return () => { window.clearTimeout(riser); window.clearTimeout(next); };
  }, [i, paused, last, seconds, slides.length]);

  // the controls and cursor fade away while nobody moves the mouse
  useEffect(() => {
    let t = window.setTimeout(() => setIdle(true), 2500);
    const wake = () => { setIdle(false); window.clearTimeout(t); t = window.setTimeout(() => setIdle(true), 2500); };
    window.addEventListener('mousemove', wake);
    window.addEventListener('touchstart', wake);
    return () => { window.clearTimeout(t); window.removeEventListener('mousemove', wake); window.removeEventListener('touchstart', wake); };
  }, []);

  const close = () => {
    const a = audioRef.current;
    if (a) a.pause();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    onClose();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ') { e.preventDefault(); setPaused((p) => !p); }
      else if (['ArrowRight', 'PageDown', 'Enter'].includes(e.key)) { e.preventDefault(); go(i + 1); }
      else if (['ArrowLeft', 'PageUp', 'Backspace'].includes(e.key)) { e.preventDefault(); go(i - 1); }
      else if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; };
  });

  // on the page body: a styled parent (blur, transform) would trap a fixed layer inside itself
  return createPortal(
    <div className={cx('fixed inset-0 z-[300] overflow-hidden bg-slate-950 text-white', idle && 'cursor-none')}>
      <Background vacation={vacation} sound={music === 'video'} />
      {track.url && <audio ref={audioRef} src={track.url} loop />}
      <Snowfall count={70} className="pointer-events-none absolute inset-0 h-full w-full opacity-70" />
      {/* the show opens in the dark and slowly fades into the video */}
      <div className="sc-black pointer-events-none absolute inset-0 bg-black" style={{ animationDelay: `${OPENING.blackFade}s` }} />
      {slide.key === 'finale' && <Confetti />}

      <div key={slide.key} className="absolute inset-0 flex items-center justify-center overflow-y-auto px-5 pb-24 pt-16 md:px-12">
        {slide.el}
      </div>

      <button onClick={close} title="Close (Esc)" className="absolute right-4 top-4 rounded-full bg-white/15 p-2.5 backdrop-blur hover:bg-white/25"><X size={18} /></button>

      {paused && (
        <button onClick={() => setPaused(false)} className="sc-pop absolute left-1/2 top-5 flex -translate-x-1/2 items-center gap-2 rounded-full bg-white/15 px-4 py-2 text-sm font-semibold backdrop-blur">
          <Pause size={14} /> Paused · press space to go on
        </button>
      )}

      <div className={cx('absolute inset-x-0 bottom-5 flex items-center justify-center gap-3 transition-opacity duration-700', idle && !paused && 'pointer-events-none opacity-0')}>
        <button onClick={() => go(i - 1)} disabled={i === 0} className="rounded-full bg-white/15 p-3 backdrop-blur transition hover:bg-white/25 disabled:opacity-30"><ChevronLeft size={22} /></button>
        <div className="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-2 backdrop-blur">
          {slides.map((x, k) => (
            <button key={x.key} onClick={() => go(k)} className={cx('relative h-2.5 overflow-hidden rounded-full transition-all', k === i ? 'w-10 bg-white/30' : k < i ? 'w-2.5 bg-white' : 'w-2.5 bg-white/40 hover:bg-white/70')}>
              {k === i && (
                <span key={`${i}-${paused}`} className="absolute inset-y-0 left-0 bg-white"
                  style={last ? { width: '100%' } : { animation: `sc-fill ${seconds}s linear both`, animationPlayState: paused ? 'paused' : 'running' }} />
              )}
            </button>
          ))}
        </div>
        <button onClick={() => go(i + 1)} disabled={last} className="rounded-full bg-white p-3 text-slate-900 shadow-lg transition hover:scale-105 disabled:opacity-30"><ChevronRight size={22} /></button>
      </div>
    </div>,
    document.body,
  );
}
