/**
 * Keeps everything you enter stored in your account (one private document per user) and in sync
 * across your devices. The browser's copy is a cache that keeps the app working offline.
 *
 * Like shared vacations, every sync is a three-way merge of the last saved version (base), this
 * device and the stored version. Shared vacations live in their own documents, synced by
 * engine.ts; the account only remembers which ones you have, so your other devices open them.
 */
import { createInitialData } from '../data/seed';
import { uid as newId } from '../lib/util';
import { CURRENT_VERSION, migrate } from '../store/migrate';
import { useStore } from '../store/useStore';
import type { Airport, AppData, Currency, Friend, Resort, Trip, Vacation, Winter } from '../types';
import { extractShared } from './bundle';
import { adoptShared, asAccountChange, ConflictError, editSource, isOffline, syncNow } from './engine';
import { deepEqual, merge3, type Conflict } from './merge';
import { currentMe, useCollab } from './useCollab';

/** What is stored per account. Exchange rates and the open winter stay per device. */
export interface AccountData {
  displayName: string;
  plannerIds: string[]; // ids you've tagged people with, so every device recognises them as yours
  settings: { currency: Currency; entryCurrency: Currency };
  friends: Friend[];
  winters: Winter[];
  vacations: Vacation[]; // the ones that aren't shared
  trips: Trip[];
  resorts: Resort[];
  airports: Record<string, Airport>;
  sharedIds: string[]; // shared vacations, stored in their own documents
}

export interface AccountFile {
  appVersion: number;
  data: AccountData;
}

/** What this device last agreed on with the account. */
export interface AccountLink extends AccountFile {
  uid: string;
  version: number;
  data: AccountData;
  toOpen: string[]; // shared vacations in the account that this device hasn't opened yet
}

export interface AccountBackend {
  get(): Promise<{ file: AccountFile; version: number } | null>;
  /** Saves on top of `expectedVersion` (0 = nothing stored yet) or throws ConflictError. */
  save(file: AccountFile, expectedVersion: number): Promise<number>;
  watch(onChange: () => void): () => void;
}

const PUSH_DELAY_MS = 2000;
// the same safety brake as engine.ts: repeated saves nobody asked for mean two copies disagree
const MAX_UNPROMPTED_SAVES = 8;
const SAVE_WINDOW_MS = 60_000;

type Local = Pick<AppData, 'settings' | 'friends' | 'winters' | 'vacations' | 'trips' | 'resorts' | 'airports'>;

const byId = <T extends { id: string }>(list: T[]) => [...list].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

/** This device's data in the stored form: sorted, so list order never counts as a change. */
function toAccount(d: Local, who: { displayName: string; myIds: string[] }, sharedIds: string[]): AccountData {
  const shared = new Set(sharedIds);
  const data: AccountData = {
    displayName: who.displayName,
    plannerIds: [...who.myIds].sort(),
    settings: { currency: d.settings.currency, entryCurrency: d.settings.entryCurrency },
    friends: byId(d.friends),
    winters: byId(d.winters),
    vacations: byId(d.vacations.filter((v) => !shared.has(v.id))),
    trips: byId(d.trips.filter((t) => !shared.has(t.vacationId))),
    resorts: byId(d.resorts),
    airports: Object.fromEntries(d.airports.map((a) => [a.iata, a])),
    sharedIds: [...sharedIds].sort(),
  };
  return JSON.parse(JSON.stringify(data)); // exactly what the database will give back
}

const withoutShared = (d: AccountData, ids: Set<string>): AccountData => ({
  ...d,
  vacations: d.vacations.filter((v) => !ids.has(v.id)),
  trips: d.trips.filter((t) => !ids.has(t.vacationId)),
});

const emptyAccount = () => toAccount(createInitialData(), { displayName: '', myIds: [] }, []);

/** Brings stored data from an older app version up to this one's data model. */
function upgrade(file: AccountFile): AccountData {
  if (file.appVersion >= CURRENT_VERSION) return file.data;
  const { displayName, plannerIds, sharedIds, airports, ...rest } = file.data;
  const local = useStore.getState().settings;
  const d = migrate({ ...rest, airports: Object.values(airports), settings: { ...local, ...rest.settings }, version: file.appVersion }, file.appVersion);
  return toAccount(d, { displayName, myIds: plannerIds }, sharedIds);
}

/** Two devices may each have started the same winter: adopt the account's one. */
export function alignWinters<D extends Local>(d: D, stored: Winter[]): D {
  const rename = new Map<string, string>();
  for (const w of d.winters) {
    if (stored.some((s) => s.id === w.id)) continue;
    const twin = stored.find((s) => s.year === w.year);
    if (twin && !d.winters.some((x) => x.id === twin.id)) rename.set(w.id, twin.id);
  }
  if (!rename.size) return d;
  const to = (id: string) => rename.get(id) ?? id;
  const active = d.settings.activeWinterId;
  return {
    ...d,
    winters: d.winters.map((w) => ({ ...w, id: to(w.id) })),
    vacations: d.vacations.map((v) => ({ ...v, winterId: to(v.winterId) })),
    settings: { ...d.settings, activeWinterId: active && to(active) },
  };
}

/** A record kept by the merge may have lost its parent on the other side: bring the parent back. */
function restoreParents(m: AccountData, kept: Vacation[], sources: Pick<AccountData, 'winters' | 'vacations'>[]): AccountData {
  const find = <T extends { id: string }>(id: string, pick: (s: (typeof sources)[number]) => T[]) => sources.flatMap(pick).find((x) => x.id === id);
  const vacations = [...m.vacations];
  for (const t of m.trips) {
    if (vacations.some((v) => v.id === t.vacationId)) continue;
    const v = find(t.vacationId, (s) => s.vacations);
    if (v) vacations.push(v);
  }
  const winters = [...m.winters];
  for (const v of [...vacations, ...kept]) {
    if (winters.some((w) => w.id === v.winterId)) continue;
    const w = find(v.winterId, (s) => s.winters);
    if (w) winters.push(w);
  }
  return { ...m, vacations, winters };
}

/** Keeps this device's list order and appends what's new. */
const inOrder = <T,>(prev: T[], next: T[], key: (t: T) => string) => {
  const rank = new Map(prev.map((x, i) => [key(x), i]));
  return [...next].sort((a, b) => (rank.get(key(a)) ?? Infinity) - (rank.get(key(b)) ?? Infinity) || 0);
};

// ---------------------------------------------------------------- local state

const linkOf = (uid: string): AccountLink | null => {
  const l = useCollab.getState().account;
  // the store carries the account id too: if either half was lost (cleared storage), treat this
  // device as new instead of reading the missing data as "deleted everything"
  return l?.uid === uid && useStore.getState().accountUid === uid ? l : null;
};
const localSharedIds = (link: AccountLink | null) => {
  const here = new Set(useStore.getState().vacations.map((v) => v.id));
  return [...new Set([...Object.keys(useCollab.getState().shared).filter((id) => here.has(id)), ...(link?.toOpen ?? [])])];
};
const localAccount = (link: AccountLink | null) => toAccount(useStore.getState(), useCollab.getState(), localSharedIds(link));

/** Merges the stored version into this device. Synchronous, so no edit can slip in between. */
function mergeIntoDevice(uid: string, link: AccountLink | null, stored: AccountData): { conflicts: Conflict[]; sharedIds: string[] } {
  const collab = useCollab.getState();
  const before = useStore.getState();
  const base = link ? upgrade(link) : emptyAccount();
  const ownIds = localSharedIds(link);
  const sharedIds = merge3(base.sharedIds, ownIds, stored.sharedIds);
  const shared = new Set(sharedIds);

  let d: Local = alignWinters<Local>(before, stored.winters);
  // a shared vacation that left the account altogether was deleted on another device
  const deleted = new Set(base.sharedIds.filter((id) => ownIds.includes(id) && !shared.has(id) && !stored.vacations.some((v) => v.id === id)));
  if (deleted.size) d = { ...d, vacations: d.vacations.filter((v) => !deleted.has(v.id)), trips: d.trips.filter((t) => !deleted.has(t.vacationId)) };

  const b = withoutShared(base, shared);
  const l = toAccount(d, collab, sharedIds);
  const r = withoutShared(stored, shared);
  const conflicts: Conflict[] = [];
  // on a device's first sync the account has the last word; afterwards the pending edit does
  const merged = link ? merge3(b, l, r, conflicts) : merge3(b, r, l);
  const kept = d.vacations.filter((v) => shared.has(v.id));
  const m = restoreParents(merged, kept, [l, r, b]);

  const id = (x: { id: string }) => x.id;
  asAccountChange(() => {
    useStore.setState({
      accountUid: uid,
      settings: { ...d.settings, ...m.settings },
      friends: inOrder(before.friends, m.friends, id),
      winters: inOrder(d.winters, m.winters, id),
      vacations: inOrder(before.vacations, [...m.vacations, ...kept], id),
      trips: inOrder(before.trips, [...m.trips, ...d.trips.filter((t) => shared.has(t.vacationId))], id),
      resorts: inOrder(before.resorts, m.resorts, id),
      airports: inOrder(before.airports, Object.values(m.airports), (a) => a.iata),
    });
    const entries = Object.fromEntries(Object.entries(collab.shared).filter(([vid]) => shared.has(vid)));
    useCollab.setState({ displayName: m.displayName, myIds: [...new Set([...collab.myIds, ...m.plannerIds])], shared: entries });
  });
  return { conflicts, sharedIds };
}

// ---------------------------------------------------------------- the sync cycle

let backend: AccountBackend | null = null;
let account: string | null = null;
let stopWatch = () => {};
let paused: string | null = null;
let lastUserEdit = 0;
let saves: number[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let queue: Promise<void> = Promise.resolve();
const tried = new Set<string>(); // shared vacations we've attempted to open since signing in

const setStatus = (accountStatus: ReturnType<typeof useCollab.getState>['accountStatus'], accountError: string | null = null) => useCollab.setState({ accountStatus, accountError });

/** Connects the signed-in user's storage (null when signed out). */
export function setAccountBackend(uid: string | null, b: AccountBackend | null) {
  stopWatch();
  stopWatch = () => {};
  clearTimeout(timer);
  backend = b;
  account = uid;
  paused = null;
  saves = [];
  tried.clear();
  if (!b) return setStatus('off');
  setStatus('syncing');
  stopWatch = b.watch(() => void syncAccount());
}

export function syncAccount(): Promise<void> {
  clearTimeout(timer);
  const b = backend;
  queue = queue.then(async () => {
    if (!b || b !== backend) return;
    if (paused) {
      setStatus('error', paused);
      return;
    }
    setStatus('syncing');
    try {
      await cycle(b, account!);
      if (b === backend) setStatus(paused ? 'error' : 'saved', paused);
    } catch (e) {
      if (b !== backend) return;
      console.warn('[account]', e);
      if (isOffline(e)) setStatus('offline', 'You’re offline. Changes are kept on this device and saved to your account when you reconnect.');
      else setStatus('error', (e as Error).message);
    }
  });
  return queue;
}

async function cycle(b: AccountBackend, uid: string, attempt = 0): Promise<void> {
  const got = await b.get();
  if (b !== backend) return; // signed out meanwhile
  if (got && got.file.appVersion > CURRENT_VERSION) {
    paused = 'Your account was saved by a newer SomeGoodSki. Reload the page to update and keep syncing.';
    return;
  }
  // no awaits between reading local data here and writing the merge back
  const link = linkOf(uid);
  const oldBase = link && upgrade(link);
  const stored = got ? upgrade(got.file) : null;
  let sharedIds = localSharedIds(link);
  if (stored && got!.version !== link?.version) {
    const merged = mergeIntoDevice(uid, link, stored);
    sharedIds = merged.sharedIds;
    const n = merged.conflicts.length;
    if (n) useCollab.getState().addNotice('', `You changed ${n === 1 ? 'something' : `${n} things`} here that had also changed on another device. This device’s version was kept.`);
  } else asAccountChange(() => useStore.setState({ accountUid: uid }));

  const toOpen = sharedIds.filter((id) => !useCollab.getState().shared[id]);
  const data = toAccount(useStore.getState(), useCollab.getState(), sharedIds);
  const remember = (version: number, agreed: AccountData) => useCollab.setState({ account: { uid, version, appVersion: CURRENT_VERSION, data: agreed, toOpen } });

  if (stored && deepEqual(data, stored)) remember(got!.version, data);
  else {
    // the merge is already in the local data, so the stored version is the new base even if saving fails
    if (stored) remember(got!.version, stored);
    const now = Date.now();
    saves = saves.filter((t) => now - t < SAVE_WINDOW_MS);
    if (saves.length >= MAX_UNPROMPTED_SAVES && now - lastUserEdit > SAVE_WINDOW_MS) {
      paused = 'Saving to your account paused: it kept re-saving on its own. Reload the page to resume.';
      console.warn('[account] brake: repeated saves', { stored, data });
      return;
    }
    saves.push(now);
    try {
      const version = await b.save({ appVersion: CURRENT_VERSION, data }, got?.version ?? 0);
      if (b !== backend) return;
      remember(version, data);
    } catch (e) {
      if (e instanceof ConflictError && attempt < 3 && b === backend) return cycle(b, uid, attempt + 1);
      throw e;
    }
  }
  void openPending(toOpen, oldBase);
}

/** Opens shared vacations that another of your devices shared or joined. */
async function openPending(ids: string[], base: AccountData | null) {
  for (const id of ids) {
    if (tried.has(id)) continue;
    tried.add(id);
    // it may have been a private vacation here until now: merge from what both devices last had
    const before = base && extractShared({ ...base, airports: Object.values(base.airports) }, id, currentMe())?.data;
    try {
      await adoptShared(id, before ?? undefined);
      const { account: link, shared } = useCollab.getState();
      if (link && shared[id]) useCollab.setState({ account: { ...link, toOpen: link.toOpen.filter((x) => x !== id) } });
    } catch (e) {
      if (isOffline(e)) tried.delete(id);
      console.warn('[account] open shared', e);
    }
  }
}

// ---------------------------------------------------------------- triggers

const isDirty = () => {
  const link = account ? linkOf(account) : null;
  return !link || link.appVersion !== CURRENT_VERSION || !deepEqual(localAccount(link), link.data);
};

function schedule() {
  if (editSource() === 'user') lastUserEdit = Date.now();
  if (!backend) return;
  clearTimeout(timer);
  timer = setTimeout(() => { if (isDirty()) void syncAccount(); }, PUSH_DELAY_MS);
}

let started = false;
export function startAccountSync() {
  if (started) return;
  started = true;
  useStore.subscribe(schedule);
  useCollab.subscribe((s, p) => {
    if (s.displayName !== p.displayName || s.myIds !== p.myIds || Object.keys(s.shared).join() !== Object.keys(p.shared).join()) schedule();
  });
  if (typeof window === 'undefined') return;
  window.addEventListener('online', () => void syncAccount());
  // phones rarely come back to a tab: save as soon as it's hidden
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && backend && isDirty()) void syncAccount();
  });
}

// ---------------------------------------------------------------- signing in and out

const STASH = 'ski-planner-unsaved-';
const hasContent = () => {
  const s = useStore.getState();
  return s.friends.length + s.winters.length + s.vacations.length > 0;
};

/** Empties this device's copy (the account keeps everything). */
export function clearDevice() {
  const id = `local-${newId()}`;
  asAccountChange(() => {
    useStore.setState({ ...createInitialData(), accountUid: undefined });
    useCollab.setState({ displayName: '', plannerId: id, myIds: [id], shared: {}, fileBases: {}, notices: [], unread: 0, account: null });
  });
}

/**
 * Called before a user's storage is connected. Data on this device that belongs to another
 * account never mixes into this one: it's put aside if it has unsaved changes, else cleared.
 */
export function enterAccount(uid: string) {
  const owner = useStore.getState().accountUid;
  if (owner && owner !== uid) {
    const link = linkOf(owner);
    const { settings, friends, winters, vacations, trips, resorts, airports, version } = useStore.getState();
    const { displayName, plannerId, myIds, shared, fileBases, account: acc } = useCollab.getState();
    if (!link || Object.keys(shared).length || !deepEqual(localAccount(link), link.data))
      localStorage.setItem(STASH + owner, JSON.stringify({ version, store: { settings, friends, winters, vacations, trips, resorts, airports, accountUid: owner }, collab: { displayName, plannerId, myIds, shared, fileBases, account: acc } }));
    clearDevice();
  }
  const stash = typeof localStorage !== 'undefined' && localStorage.getItem(STASH + uid);
  if (!stash || hasContent()) return;
  const s = JSON.parse(stash);
  asAccountChange(() => {
    useStore.setState({ ...migrate({ ...s.store, version: s.version }, s.version), accountUid: uid });
    useCollab.setState(s.collab);
  });
  localStorage.removeItem(STASH + uid);
}

/** Saves everything still waiting; false if something couldn't be saved. */
export async function saveEverything(): Promise<boolean> {
  await Promise.all(Object.keys(useCollab.getState().shared).map((id) => syncNow(id)));
  await syncAccount();
  const c = useCollab.getState();
  return c.accountStatus === 'saved' && !isDirty() && c.waiting === 0;
}
