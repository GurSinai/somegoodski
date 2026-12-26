import { Camera, ImageOff, ImagePlus, Loader2, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { addPhoto, usePhoto, useLoadedPhotos } from '../lib/hotelPhotos';
import { cx } from '../lib/util';
import type { HotelOption, HotelPhoto } from '../types';
import { COST_COLORS } from './CostBar';
import { Band } from './PdfTemplate';

/** One photo, cropped to fill its box (a background, which html2canvas draws cropped in PDFs too). */
export function PhotoTile({ photo, className, onRemove }: { photo: HotelPhoto; className?: string; onRemove?: () => void }) {
  const { status, url } = usePhoto(photo);
  return (
    <div className={cx('relative overflow-hidden rounded-xl bg-slate-100', className)}
      style={url ? { backgroundImage: `url(${url})`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined}>
      {status === 'loading' && <Loader2 size={16} className="absolute inset-0 m-auto animate-spin text-slate-300" />}
      {status === 'missing' && (
        <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 p-1 text-center text-[10px] leading-tight text-slate-400" title="Added on another device or by another planner">
          <ImageOff size={15} /> Not on this device
        </span>
      )}
      {onRemove && (
        <button type="button" onClick={(e) => { e.stopPropagation(); onRemove(); }} aria-label="Remove photo"
          className="absolute right-1 top-1 rounded-full bg-black/55 p-1 text-white hover:bg-black/75">
          <X size={12} />
        </button>
      )}
    </div>
  );
}

/** The photos on a hotel's card: the first one large, a couple more beside it. */
export function HotelCardPhotos({ photos }: { photos: HotelPhoto[] }) {
  if (!photos.length) return null;
  const rest = photos.slice(1, 3);
  return (
    <div className="mb-3 flex h-32 gap-1.5">
      <PhotoTile photo={photos[0]} className="h-full flex-[2]" />
      {rest.length > 0 && (
        <div className="flex flex-1 flex-col gap-1.5">
          {rest.map((p, i) => (
            <div key={p.id} className="relative min-h-0 flex-1">
              <PhotoTile photo={p} className="h-full" />
              {i === rest.length - 1 && photos.length > 3 && (
                <span className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/40 text-sm font-bold text-white">+{photos.length - 3}</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Photos in the hotel form: add from the device, remove with the X. */
export function HotelPhotosField({ photos, onChange }: { photos: HotelPhoto[]; onChange: (photos: HotelPhoto[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(photos);
  latest.current = photos;

  const pick = async (files: FileList | null) => {
    const list = [...(files ?? [])].filter((f) => f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name));
    if (input.current) input.current.value = '';
    if (!list.length) return;
    setError(null);
    setBusy(list.length);
    for (const file of list) {
      try {
        const photo = await addPhoto(file);
        latest.current = [...latest.current, photo];
        onChange(latest.current);
      } catch (e) {
        setError((e as Error).message);
      }
      setBusy((n) => n - 1);
    }
  };

  return (
    <div>
      <span className="label">Photos</span>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {photos.map((p) => (
          <PhotoTile key={p.id} photo={p} className="aspect-[4/3]" onRemove={() => onChange(photos.filter((x) => x.id !== p.id))} />
        ))}
        <button type="button" onClick={() => input.current?.click()} disabled={busy > 0}
          className="flex aspect-[4/3] flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-200 text-xs font-semibold text-slate-500 transition hover:border-sky-300 hover:text-sky-700 disabled:opacity-60">
          {busy > 0 ? <Loader2 size={18} className="animate-spin" /> : <ImagePlus size={18} />}
          {busy > 0 ? 'Adding…' : 'Add photos'}
        </button>
      </div>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => pick(e.target.files)} />
      {error && <p className="mt-1.5 text-xs text-rose-600">{error}</p>}
      <p className="mt-1.5 text-xs text-slate-400">Shown on the hotel’s card and in the PDFs. Kept on this device, and in your account when you’re signed in.</p>
    </div>
  );
}

/**
 * The PDFs' photo block: each hotel's name and its photos in rows of three.
 * Only photos that are on this device (or in your account) are drawn.
 */
export function PdfHotelPhotos({ hotels, title = 'Hotel photos' }: { hotels: HotelOption[]; title?: string }) {
  const withPhotos = hotels.filter((h) => h.photos?.length);
  if (!withPhotos.length) return null;
  return <PdfHotelPhotosList hotels={withPhotos} title={title} />;
}

function PdfHotelPhotosList({ hotels, title }: { hotels: HotelOption[]; title: string }) {
  const loaded = useLoadedPhotos(hotels.flatMap((h) => h.photos ?? []));
  const ready = new Map(loaded.map((x) => [x.photo.id, x.url]));
  const shown = hotels.map((h) => ({ h, urls: (h.photos ?? []).flatMap((p) => (ready.has(p.id) ? [ready.get(p.id)!] : [])) })).filter((x) => x.urls.length);
  if (!shown.length) return null;
  return (
    <div data-pdf-block className="overflow-hidden rounded-lg border border-slate-200">
      <Band icon={Camera} color={COST_COLORS.hotel} title={title} />
      <div className="space-y-3 px-3 py-2.5">
        {shown.map(({ h, urls }) => (
          <div key={h.id}>
            {(shown.length > 1 || hotels.length > 1) && <div className="mb-1.5 text-[11.5px] font-bold text-slate-700">{h.name || 'Hotel'}{h.town ? <span className="font-semibold text-slate-400"> · {h.town}</span> : null}</div>}
            <div className="grid grid-cols-3 gap-2">
              {urls.map((url, i) => (
                <div key={i} data-pdf-row className="h-[150px] rounded-md bg-slate-100"
                  style={{ backgroundImage: `url(${url})`, backgroundSize: 'cover', backgroundPosition: 'center' }} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
