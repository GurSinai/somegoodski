import { useEffect, useState } from 'react';
import { useCollab } from '../collab/useCollab';
import { useStore } from '../store/useStore';
import type { HotelOption, HotelPhoto } from '../types';
import { deleteFile, getFile, putFile } from './localFiles';
import { uid } from './util';

/*
 * Hotel photos. Each one is shrunk to a sharp but light JPEG and kept in this browser (IndexedDB)
 * and, when you're signed in, in your account (in pieces, like a Showcase's music track), so your
 * other devices download it the first time they need it. The vacation data only carries the ids,
 * which keeps it small enough to sync. A collaborator's photos stay on their own devices.
 */

const MAX_SIDE = 1600; // px: sharp at the PDF's print size
const QUALITY = 0.82;

const photoKey = (id: string) => `photo:${id}`;
const cloud = () => import('../collab/firebase');
const signedIn = () => Boolean(useCollab.getState().user);

/** Shrinks an image file to a JPEG of at most MAX_SIDE px, turned the right way up. */
async function shrink(file: Blob): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('This browser can’t read that image. Try a JPEG or PNG.');
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff'; // transparent PNGs get a white background, not black
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY));
  if (!blob) throw new Error('Couldn’t process that image.');
  return blob;
}

// object URLs of photos already loaded, so PDFs (rendered in one go) can draw them straight away
const urls = new Map<string, string>();
const remember = (id: string, blob: Blob) => {
  const old = urls.get(id);
  if (old) URL.revokeObjectURL(old);
  const url = URL.createObjectURL(blob);
  urls.set(id, url);
  return url;
};

/** Saves a picked image on this device; returns the photo to add to the hotel. */
export async function addPhoto(file: Blob): Promise<HotelPhoto> {
  const blob = await shrink(file);
  const id = uid();
  await putFile(photoKey(id), blob);
  remember(id, blob);
  return { id };
}

// one download at a time per photo
const loading = new Map<string, Promise<string | null>>();

/** A link for the photo: from this device, else downloaded from your account (and kept here). */
export function loadPhoto(p: HotelPhoto): Promise<string | null> {
  const known = urls.get(p.id);
  if (known) return Promise.resolve(known);
  const running = loading.get(p.id);
  if (running) return running;
  const job = (async () => {
    const local = await getFile(photoKey(p.id)).catch(() => undefined);
    if (local) return remember(p.id, local);
    if (!p.pieces || !signedIn()) return null;
    const blob = await (await cloud()).downloadCloudFile(p.id, p.pieces);
    if (!blob) return null;
    await putFile(photoKey(p.id), blob).catch(() => {});
    return remember(p.id, blob);
  })().catch(() => null).finally(() => loading.delete(p.id));
  loading.set(p.id, job);
  return job;
}

export type PhotoState = { status: 'loading' | 'ready' | 'missing'; url?: string };

/** The photo's link, ready at once when it was loaded before (as in a PDF). */
export function usePhoto(p: HotelPhoto): PhotoState {
  const [state, setState] = useState<PhotoState>(() => (urls.has(p.id) ? { status: 'ready', url: urls.get(p.id) } : { status: 'loading' }));
  const user = useCollab((s) => s.user?.uid);
  useEffect(() => {
    let live = true;
    loadPhoto(p).then((url) => live && setState(url ? { status: 'ready', url } : { status: 'missing' }));
    return () => { live = false; };
  }, [p.id, p.pieces, user]); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}

/** Loads every hotel photo in the app, so a PDF has them all before it's drawn. */
export async function loadAllHotelPhotos(): Promise<void> {
  const photos = useStore.getState().trips.flatMap((t) => t.hotels.flatMap((h) => h.photos ?? []));
  await Promise.all(photos.map(loadPhoto));
}

/** Is the photo still on some hotel (a duplicated vacation shares its photos)? */
const inUse = (id: string) => useStore.getState().trips.some((t) => t.hotels.some((h) => h.photos?.some((p) => p.id === id)));

/** Deletes photos from this device and the account, unless a hotel still shows them. */
export async function forgetPhotos(photos: HotelPhoto[] | undefined): Promise<void> {
  for (const p of photos ?? []) {
    if (inUse(p.id)) continue;
    const url = urls.get(p.id);
    if (url) URL.revokeObjectURL(url);
    urls.delete(p.id);
    await deleteFile(photoKey(p.id)).catch(() => {});
    if (p.pieces && signedIn()) await (await cloud()).deleteCloudFile(p.id, p.pieces).catch(() => {});
  }
}

// photos being saved to the account right now
const syncing = new Set<string>();

/**
 * Saves this device's photos of a trip's hotels to your account (when signed in), then records
 * on each hotel that its photos are there, so your other devices can download them.
 */
export async function syncHotelPhotos(tripId: string): Promise<void> {
  if (!signedIn()) return;
  const trip = useStore.getState().trips.find((t) => t.id === tripId);
  for (const h of trip?.hotels ?? []) {
    for (const p of h.photos ?? []) {
      if (p.pieces || syncing.has(p.id)) continue;
      syncing.add(p.id);
      try {
        const blob = await getFile(photoKey(p.id)).catch(() => undefined);
        if (!blob) continue; // a collaborator's photo, or deleted meanwhile
        const pieces = await (await cloud()).uploadCloudFile(p.id, blob);
        markSynced(tripId, h.id, p.id, pieces);
      } catch {
        // stays on this device; tried again next time
      } finally {
        syncing.delete(p.id);
      }
    }
  }
}

/** Records the pieces on the hotel as it is in the store now (the planner may have edited it meanwhile). */
function markSynced(tripId: string, hotelId: string, photoId: string, pieces: number) {
  const { trips, saveOption } = useStore.getState();
  const hotel: HotelOption | undefined = trips.find((t) => t.id === tripId)?.hotels.find((h) => h.id === hotelId);
  if (!hotel?.photos?.some((p) => p.id === photoId)) return;
  saveOption(tripId, 'hotels', { ...hotel, photos: hotel.photos.map((p) => (p.id === photoId ? { ...p, pieces } : p)) });
}

/** The photos that could be loaded, with their links: at once for those loaded before (as in a PDF). */
export function useLoadedPhotos(photos: HotelPhoto[]): { photo: HotelPhoto; url: string }[] {
  const now = () => photos.flatMap((photo) => (urls.has(photo.id) ? [{ photo, url: urls.get(photo.id)! }] : []));
  const [loaded, setLoaded] = useState(now);
  const ids = photos.map((p) => `${p.id}:${p.pieces ?? 0}`).join(',');
  const user = useCollab((s) => s.user?.uid);
  useEffect(() => {
    let live = true;
    Promise.all(photos.map(loadPhoto)).then(() => live && setLoaded(now()));
    return () => { live = false; };
  }, [ids, user]); // eslint-disable-line react-hooks/exhaustive-deps
  return loaded;
}
