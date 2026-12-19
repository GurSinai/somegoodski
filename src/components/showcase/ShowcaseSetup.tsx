import { Clapperboard, Cloud, Film, ImagePlus, Link2, Music, Play, Square, Trash2, Upload, Youtube } from 'lucide-react';
import { useCollab } from '../../collab/useCollab';
import { forgetTrack, keepTrack, MAX_TRACK, syncTrack, useTrack } from '../../lib/tracks';
import { useEffect, useRef, useState } from 'react';
import { EpicScore, primeAudio } from '../../lib/epicMusic';
import { airlineCode, airlineLogo } from '../../lib/airlines';
import { deleteFile, getFile, localKey, putFile } from '../../lib/localFiles';
import { trailMapUrl } from '../../lib/trailMaps';
import { cx, uid } from '../../lib/util';
import { useStore } from '../../store/useStore';
import type { MusicFile, ShowcaseSettings, Vacation } from '../../types';
import type { ReportData } from '../Reports';
import { Button, Drawer, Segmented } from '../ui';
import { Img, MapWithPin, musicKey, showcaseOf, videoKey, youtubeId } from './Showcase';

/** Saves an uploaded image on this device; returns its "local:<id>" reference. */
async function storeImage(file: File): Promise<string> {
  const id = uid();
  await putFile(`img:${id}`, file);
  return `local:${id}`;
}
/** True when another vacation's Showcase (a duplicate) still uses this file. */
const usedElsewhere = (needle: string, vacationId: string) =>
  useStore.getState().vacations.some((v) => v.id !== vacationId && v.showcase && JSON.stringify(v.showcase).includes(needle));
let current = ''; // the vacation whose setup is open
const forget = (src: string | undefined) => { const k = src && localKey(src); if (k && !usedElsewhere(src, current)) deleteFile(k).catch(() => {}); };

function Section({ icon: Icon, title, hint, children }: { icon: typeof Film; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-100 p-4">
      <h3 className="flex items-center gap-2 font-bold"><Icon size={16} className="text-sky-500" /> {title}</h3>
      {hint && <p className="mb-3 mt-0.5 text-xs text-slate-500">{hint}</p>}
      {children}
    </section>
  );
}

/** A link box with an Add button. */
function LinkAdder({ placeholder, onAdd }: { placeholder: string; onAdd: (url: string) => void }) {
  const [v, setV] = useState('');
  const add = () => { if (/^https?:\/\//i.test(v.trim())) { onAdd(v.trim()); setV(''); } };
  return (
    <div className="flex gap-2">
      <input className="input py-1.5 text-sm" value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder={placeholder} />
      <Button size="sm" onClick={add} disabled={!/^https?:\/\//i.test(v.trim())}><Link2 size={13} /> Add</Button>
    </div>
  );
}

function UploadButton({ label, accept, multiple, onFiles }: { label: string; accept: string; multiple?: boolean; onFiles: (files: File[]) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={ref} type="file" accept={accept} multiple={multiple} className="hidden" onChange={(e) => { onFiles([...(e.target.files ?? [])]); e.target.value = ''; }} />
      <Button size="sm" onClick={() => ref.current?.click()}><Upload size={13} /> {label}</Button>
    </>
  );
}

/** The uploaded track: kept on this device and, when signed in, in the account for the other devices. */
function TrackPicker({ vacation, s, set }: { vacation: Vacation; s: ShowcaseSettings; set: (patch: Partial<ShowcaseSettings>) => void }) {
  const signed = useCollab((c) => Boolean(c.user));
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const legacy = s.musicName && !s.musicFile ? musicKey(vacation.id) : undefined;
  const track = useTrack(s.musicFile, legacy);
  const latest = () => showcaseOf(useStore.getState().vacations.find((v) => v.id === vacation.id) ?? vacation);

  const upload = async (t: MusicFile) => {
    if (t.size > MAX_TRACK) return;
    setError(null);
    setProgress(0);
    try {
      const pieces = await syncTrack(t, setProgress);
      if (pieces && latest().musicFile?.id === t.id) set({ musicFile: { ...t, pieces } });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setProgress(null);
    }
  };
  const choose = async (f: Blob, name: string) => {
    const old = latest().musicFile;
    const t: MusicFile = { id: uid(), name, size: f.size };
    await keepTrack(t.id, f);
    set({ musicFile: t, musicName: undefined });
    if (old && !usedElsewhere(old.id, vacation.id)) void forgetTrack(old);
    if (legacy) void deleteFile(legacy).catch(() => {});
    if (signed) await upload(t);
  };

  // a track picked while signed out (or before tracks synced): put it in the account once signed in
  useEffect(() => {
    if (!signed || progress !== null || error || track.status !== 'ready') return;
    if (legacy) void getLegacy(legacy).then((b) => b && choose(b, s.musicName!));
    else if (s.musicFile && !s.musicFile.pieces) void upload(s.musicFile);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signed, legacy, s.musicFile?.id, s.musicFile?.pieces, track.status]);

  const name = s.musicFile?.name ?? s.musicName;
  const where = progress !== null ? <><Cloud size={12} className="inline" /> Saving to your account… {Math.round(progress * 100)}%</>
    : track.status === 'loading' ? 'Getting the track from your account…'
    : track.status === 'missing' ? (s.musicFile?.pieces && !signed ? 'Sign in to get this track on this device.' : 'This track isn’t on this device. Choose it again.')
    : track.status === 'none' ? 'No track yet: the epic score plays instead.'
    : s.musicFile?.pieces ? <><Cloud size={12} className="inline text-sky-500" /> In your account: plays on all your devices</>
    : (s.musicFile?.size ?? 0) > MAX_TRACK ? `Only on this device: over ${Math.round(MAX_TRACK / 1e6)} MB is too big for your account.`
    : 'Only on this device. Sign in to have it on your other devices too.';
  return (
    <div className="mt-3 space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <UploadButton label={name ? 'Replace track' : 'Choose a track'} accept="audio/*" onFiles={([f]) => { if (f) void choose(f, f.name); }} />
        {name && track.status === 'ready' && <span className="text-sm font-medium text-slate-700">🎵 {name}</span>}
      </div>
      <p className="text-xs text-slate-500">{where}</p>
      {error && <p className="text-xs text-amber-600">{error}</p>}
    </div>
  );
}
const getLegacy = (key: string) => getFile(key).catch(() => undefined);

/** Everything the Showcase needs before the lights go down: the video, the pin, photos and logos. */
export default function ShowcaseSetup({ vacation, data: d, onClose, onStart }: { vacation: Vacation; data: ReportData; onClose: () => void; onStart: () => void }) {
  const updateVacation = useStore((s) => s.updateVacation);
  const s = showcaseOf(vacation);
  current = vacation.id;
  const set = (patch: Partial<ShowcaseSettings>) => updateVacation(vacation.id, { showcase: { ...showcaseOf(useStore.getState().vacations.find((v) => v.id === vacation.id) ?? vacation), ...patch } });
  const [busy, setBusy] = useState(false);
  const yt = youtubeId(s.youtube);
  const map = s.mapImage ?? trailMapUrl(d.resort?.indexSlug);
  const hotel = d.costs.find((c) => c.stay)?.stay ?? d.combo.hotel;
  const airlines = [...new Set(d.costs.flatMap((c) => [c.outbound?.airline, c.ret?.airline]).filter((a): a is string => Boolean(a?.trim())))];
  const photos = s.hotelPhotos ?? [];
  const music = s.music ?? 'epic';
  const [preview, setPreview] = useState<EpicScore | null>(null);
  const stopPreview = () => setPreview((p) => { p?.stop(0.6); return null; });
  const playPreview = () => {
    const score = new EpicScore(primeAudio());
    score.start();
    score.hit();
    score.setIntensity(2);
    window.setTimeout(() => score.setIntensity(3), 4000);
    window.setTimeout(() => setPreview((p) => { if (p === score) { score.stop(1); return null; } return p; }), 12000);
    setPreview(score);
  };
  useEffect(() => () => { preview?.stop(0.3); }, [preview]);

  return (
    <Drawer
      open
      onClose={onClose}
      title="Showcase setup"
      footer={<>
        <Button onClick={onClose}>Close</Button>
        <Button variant="primary" onClick={() => { stopPreview(); onStart(); }}><Play size={15} /> Start the showcase</Button>
      </>}
    >
      <p className="-mt-2 text-sm text-slate-500">
        A full-screen reveal of the plan for the big night: the resort, flights, the hotel, the prices and everyone’s total. It plays on its own, with music.
      </p>

      <Section icon={Film} title="Background video" hint="Plays behind every slide. Uploaded videos stay on this device.">
        <Segmented value={s.video} onChange={(video) => set({ video })}
          options={[{ value: 'home', label: 'Ski videos' }, { value: 'file', label: 'Video file' }, { value: 'youtube', label: 'YouTube' }]} />
        {s.video === 'file' && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <UploadButton label={s.videoName ? 'Replace video' : 'Choose a video'} accept="video/*" onFiles={async ([f]) => {
              if (!f) return;
              setBusy(true);
              try { await putFile(videoKey(vacation.id), f); set({ videoName: f.name }); } finally { setBusy(false); }
            }} />
            <span className="text-xs text-slate-500">{busy ? 'Saving…' : s.videoName ? <>🎬 {s.videoName}</> : 'No video yet: our ski videos play instead.'}</span>
          </div>
        )}
        {s.video === 'youtube' && (
          <div className="mt-3 space-y-2">
            <input className="input py-1.5 text-sm" value={s.youtube ?? ''} onChange={(e) => set({ youtube: e.target.value })} placeholder="https://www.youtube.com/watch?v=…" />
            {yt ? (
              <div className="flex items-center gap-3">
                <img src={`https://img.youtube.com/vi/${yt}/mqdefault.jpg`} alt="" className="h-16 rounded-lg" />
                <span className="flex items-center gap-1 text-xs text-slate-500"><Youtube size={14} className="text-rose-500" /> Plays muted; tap the speaker in the show for sound.</span>
              </div>
            ) : s.youtube ? <p className="text-xs text-amber-600">That doesn’t look like a YouTube link.</p> : null}
          </div>
        )}
      </Section>

      <Section icon={Music} title="Music" hint="The epic score is made live in the browser: booming drums, a hit on every new slide and a drum roll for the totals.">
        <Segmented value={music} onChange={(m) => { stopPreview(); set({ music: m }); }}
          options={[{ value: 'epic', label: 'Epic score' }, { value: 'file', label: 'Music file' }, { value: 'video', label: 'Video’s sound' }, { value: 'none', label: 'Silent' }]} />
        {music === 'epic' && (
          <div className="mt-3">
            <Button size="sm" onClick={preview ? stopPreview : playPreview}>{preview ? <><Square size={13} /> Stop</> : <><Play size={13} /> Preview</>}</Button>
          </div>
        )}
        {music === 'file' && <TrackPicker vacation={vacation} s={s} set={set} />}
        {music === 'video' && <p className="mt-2 text-xs text-slate-500">Plays the background video with its sound (our ski videos have none).</p>}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <span className="text-sm font-semibold text-slate-700">Each slide stays</span>
          <Segmented value={String(s.slideSeconds ?? 12)} onChange={(v) => set({ slideSeconds: Number(v) })}
            options={[{ value: '8', label: '8 s' }, { value: '12', label: '12 s' }, { value: '16', label: '16 s' }, { value: '22', label: '22 s' }]} />
        </div>
        <p className="mt-1 text-xs text-slate-400">The show moves on by itself. Space pauses; ← → skip.</p>
      </Section>

      <Section icon={Clapperboard} title="Where we sleep" hint={map ? `Tap the map to pin ${hotel?.name || 'the hotel'}.` : 'This resort has no trail map saved. Upload one to pin the hotel on it.'}>
        {map && (
          <div className="overflow-hidden rounded-xl border border-slate-100">
            <MapWithPin src={map} pin={s.hotelPin} label={hotel?.name} editing onPin={(hotelPin) => set({ hotelPin })} className="w-full" imgClassName="w-full" />
          </div>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <UploadButton label={s.mapImage ? 'Replace map' : map ? 'Use another map' : 'Upload a map'} accept="image/*" onFiles={async ([f]) => {
            if (!f) return;
            forget(s.mapImage);
            set({ mapImage: await storeImage(f), hotelPin: undefined });
          }} />
          {s.mapImage && <Button size="sm" variant="ghost" onClick={() => { forget(s.mapImage); set({ mapImage: undefined, hotelPin: undefined }); }}>Back to the trail map</Button>}
          {s.hotelPin && <Button size="sm" variant="ghost" onClick={() => set({ hotelPin: undefined })}>Remove the pin</Button>}
        </div>
      </Section>

      <Section icon={ImagePlus} title={`Photos of ${hotel?.name || 'the hotel'}`} hint="Paste image links (right-click a photo on the booking site → Copy image address) or upload photos. They cycle on the hotel slide.">
        {photos.length > 0 && (
          <div className="mb-3 grid grid-cols-3 gap-2">
            {photos.map((p) => (
              <div key={p} className="group relative aspect-[4/3] overflow-hidden rounded-xl bg-slate-100">
                <Img src={p} className="h-full w-full object-cover" fallback={<span className="flex h-full items-center justify-center text-xs text-slate-400">can’t load</span>} />
                <button onClick={() => { forget(p); set({ hotelPhotos: photos.filter((x) => x !== p) }); }}
                  className="absolute right-1 top-1 rounded-full bg-white/90 p-1 text-slate-500 opacity-0 shadow transition hover:text-rose-500 group-hover:opacity-100"><Trash2 size={13} /></button>
              </div>
            ))}
          </div>
        )}
        <LinkAdder placeholder="https://…/photo.jpg" onAdd={(url) => set({ hotelPhotos: [...photos, url] })} />
        <div className="mt-2">
          <UploadButton label="Upload photos" accept="image/*" multiple onFiles={async (files) => {
            const added = await Promise.all(files.map(storeImage));
            set({ hotelPhotos: [...(showcaseOf(useStore.getState().vacations.find((v) => v.id === vacation.id) ?? vacation).hotelPhotos ?? []), ...added] });
          }} />
        </div>
      </Section>

      {airlines.length > 0 && (
        <Section icon={Film} title="Airline logos" hint="Found automatically by airline name. Wrong or missing? Paste a logo link or upload one.">
          <div className="space-y-3">
            {airlines.map((a) => {
              const own = s.logos?.[a];
              const setLogo = (url: string | undefined) => { const logos = { ...s.logos }; if (url) logos[a] = url; else delete logos[a]; set({ logos }); };
              return (
                <div key={a} className="flex flex-wrap items-center gap-3">
                  <div className="flex h-12 w-36 shrink-0 items-center justify-center rounded-xl border border-slate-100 bg-white px-2">
                    <Img src={airlineLogo(a, s.logos)} className="max-h-9 max-w-full object-contain" alt={a} fallback={<span className="text-xs text-slate-400">no logo found</span>} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold">{a} {airlineCode(a) && <span className="font-normal text-slate-400">· {airlineCode(a)}</span>}</div>
                    <div className="mt-1 flex gap-2">
                      <input className={cx('input py-1 text-xs', own && !localKey(own) && 'border-sky-300')} value={own && !localKey(own) ? own : ''} placeholder="Logo link (optional)"
                        onChange={(e) => setLogo(e.target.value.trim() || undefined)} />
                      <UploadButton label="Upload" accept="image/*" onFiles={async ([f]) => { if (f) { forget(own); setLogo(await storeImage(f)); } }} />
                      {own && <Button size="sm" variant="ghost" onClick={() => { forget(own); setLogo(undefined); }}>Reset</Button>}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </Section>
      )}
    </Drawer>
  );
}
