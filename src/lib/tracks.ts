import { useEffect, useState } from 'react';
import { useCollab } from '../collab/useCollab';
import type { MusicFile } from '../types';
import { deleteFile, getFile, putFile } from './localFiles';

/*
 * A Showcase's music track lives in this browser (IndexedDB) and, when you're signed in,
 * in your account too, so your other devices download it the first time they need it.
 */

export const trackKey = (id: string) => `track:${id}`;
export const MAX_TRACK = 700_000 * 24; // what the account can hold (see firebase.ts)
const cloud = () => import('../collab/firebase');
const signedIn = () => Boolean(useCollab.getState().user);

/** Saves a track on this device; call syncTrack next to put it in the account. */
export async function keepTrack(id: string, file: Blob) {
  await putFile(trackKey(id), file);
}

/** Uploads the track to the account; returns how many pieces it took (or null when signed out). */
export async function syncTrack(t: MusicFile, onProgress?: (done: number) => void): Promise<number | null> {
  if (!signedIn()) return null;
  const blob = await getFile(trackKey(t.id));
  if (!blob) return null;
  const { uploadCloudFile } = await cloud();
  return uploadCloudFile(t.id, blob, onProgress);
}

export async function forgetTrack(t: MusicFile | undefined) {
  if (!t) return;
  await deleteFile(trackKey(t.id)).catch(() => {});
  if (t.pieces && signedIn()) await (await cloud()).deleteCloudFile(t.id, t.pieces).catch(() => {});
}

// one download at a time per track, even if the setup and the show both ask
const downloads = new Map<string, Promise<Blob | null>>();

/** The track from this device, or downloaded from the account (and kept here for next time). */
export function loadTrack(t: MusicFile): Promise<Blob | null> {
  const running = downloads.get(t.id);
  if (running) return running;
  const p = (async () => {
    const local = await getFile(trackKey(t.id)).catch(() => undefined);
    if (local) return local;
    if (!t.pieces) return null;
    const blob = await (await cloud()).downloadCloudFile(t.id, t.pieces);
    if (blob) await putFile(trackKey(t.id), blob).catch(() => {});
    return blob;
  })().catch(() => null).finally(() => downloads.delete(t.id));
  downloads.set(t.id, p);
  return p;
}

export type TrackState = { status: 'none' | 'loading' | 'ready' | 'missing'; url?: string };

/** A playable link for the track, fetching it from the account if this device doesn't have it. */
export function useTrack(t: MusicFile | undefined, legacyKey?: string): TrackState {
  const [state, setState] = useState<TrackState>({ status: t || legacyKey ? 'loading' : 'none' });
  const user = useCollab((s) => s.user?.uid);
  useEffect(() => {
    if (!t && !legacyKey) { setState({ status: 'none' }); return; }
    let live = true;
    let url: string | undefined;
    setState({ status: 'loading' });
    (t ? loadTrack(t) : getFile(legacyKey!).catch(() => undefined)).then((blob) => {
      if (!live) return;
      url = blob ? URL.createObjectURL(blob) : undefined;
      setState(blob ? { status: 'ready', url } : { status: 'missing' });
    });
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [t?.id, t?.pieces, legacyKey, user]);
  return state;
}
