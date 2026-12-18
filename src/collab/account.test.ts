import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createInitialData } from '../data/seed';
import { newFriend, useStore } from '../store/useStore';
import { clearDevice, enterAccount, saveEverything, setAccountBackend, syncAccount, type AccountBackend, type AccountFile } from './account';
import type { SharedVacationFile } from './bundle';
import { ConflictError, setBackend, shareVacation, stopSharing, syncNow, type Backend } from './engine';
import { useCollab } from './useCollab';

/** The database: one document per user plus the shared vacations. */
let users: Map<string, { json: string; version: number }>;
let shared: Map<string, { file: SharedVacationFile; version: number }>;
let saves: number;
let offline: boolean;
const down = () => { if (offline) throw Object.assign(new Error('offline'), { code: 'unavailable' }); };

const accountDb = (uid: string): AccountBackend => ({
  async get() { down(); const d = users.get(uid); return d ? { file: JSON.parse(d.json) as AccountFile, version: d.version } : null; },
  async save(file, expected) {
    down();
    if ((users.get(uid)?.version ?? 0) !== expected) throw new ConflictError();
    users.set(uid, { json: JSON.stringify(file), version: expected + 1 });
    saves++;
    return expected + 1;
  },
  watch: () => () => {},
});
const sharedDb: Backend = {
  async get(id) { down(); return structuredClone(shared.get(id)) ?? null; },
  async save(id, file, expected) {
    down();
    if (shared.get(id)!.version !== expected) throw new ConflictError();
    shared.set(id, { file: structuredClone(file), version: expected + 1 });
    return expected + 1;
  },
  async create(id, file) { shared.set(id, { file: structuredClone(file), version: 1 }); },
  async remove(id) { shared.delete(id); },
  watch: () => () => {},
};

/** Each device is a saved pair of stores that `on` swaps in. */
type Device = { store: ReturnType<typeof useStore.getState>; collab: ReturnType<typeof useCollab.getState> };
const newDevice = (): Device => { clearDevice(); return snapshot(); };
const snapshot = (): Device => structuredClone({ store: data(useStore.getState()), collab: data(useCollab.getState()) }) as Device;
const data = (o: object) => Object.fromEntries(Object.entries(o).filter(([, v]) => typeof v !== 'function'));
const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); await new Promise((r) => setTimeout(r, 0)); };

async function on(d: Device, act: () => unknown = () => {}, uid = 'gur') {
  setAccountBackend(null, null);
  setBackend(null);
  useStore.setState({ ...structuredClone(d.store), accountUid: d.store.accountUid });
  useCollab.setState(structuredClone(d.collab));
  enterAccount(uid);
  useCollab.getState().setUser({ uid, name: 'Gur S', email: '', photo: null });
  await act();
  setAccountBackend(uid, accountDb(uid));
  setBackend(sharedDb);
  await syncAccount();
  await settle();
  await Promise.all(Object.keys(useCollab.getState().shared).map(syncNow));
  await syncAccount();
  await settle();
  Object.assign(d, snapshot());
}
const s = () => useStore.getState();
const names = (l: { name: string }[]) => l.map((x) => x.name).sort();

let store: Map<string, string>;
beforeEach(() => {
  users = new Map(); shared = new Map(); saves = 0; offline = false;
  store = new Map();
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) };
});
afterEach(() => { setAccountBackend(null, null); setBackend(null); });

/** A laptop with a winter, a friend and a vacation with one trip. */
async function laptopWithData() {
  const laptop = newDevice();
  await on(laptop, () => {
    s().addFriend(newFriend(0, { id: 'ben', name: 'Ben' }));
    const w = s().createWinter(2027);
    const v = s().createVacation(w);
    s().updateVacation(v, { id: 'v1', name: 'January' });
    s().createTrip('v1', 'ischgl');
    s().updateSettings({ currency: 'EUR' });
  });
  return laptop;
}

describe('account storage', () => {
  it('stores what was on the device and brings it to a new one', async () => {
    await laptopWithData();
    expect(users.get('gur')!.version).toBe(1);
    const phone = newDevice();
    await on(phone);
    expect(names(s().friends)).toEqual(['Ben']);
    expect(s().vacations[0].name).toBe('January');
    expect(s().trips).toHaveLength(1);
    expect(s().settings.currency).toBe('EUR');
    expect(s().resorts).toHaveLength(createInitialData().resorts.length);
  });

  it('settles: idle devices don’t keep saving', async () => {
    const laptop = await laptopWithData();
    const phone = newDevice();
    for (let i = 0; i < 4; i++) { await on(phone); await on(laptop); }
    const n = saves;
    for (let i = 0; i < 4; i++) { await on(phone); await on(laptop); }
    expect(saves).toBe(n);
  });

  it('merges edits from two devices and syncs deletions', async () => {
    const laptop = await laptopWithData();
    const phone = newDevice();
    await on(phone);
    await on(laptop, () => s().updateVacation('v1', { status: 'decided' }));
    await on(phone, () => { s().updateVacation('v1', { name: 'Renamed' }); s().addFriend(newFriend(1, { id: 'noa', name: 'Noa' })); });
    await on(laptop);
    expect(s().vacations[0]).toMatchObject({ name: 'Renamed', status: 'decided' });
    await on(laptop, () => s().removeFriend('ben'));
    await on(phone);
    expect(names(s().friends)).toEqual(['Noa']);
  });

  it('adds what a device had before signing in, joining winters of the same year', async () => {
    await laptopWithData();
    const phone = newDevice();
    await on(phone, () => {
      const w = s().createWinter(2027);
      s().updateVacation(s().createVacation(w), { name: 'From phone' });
    });
    expect(s().winters).toHaveLength(1);
    expect(names(s().vacations)).toEqual(['From phone', 'January']);
    expect(new Set(s().vacations.map((v) => v.winterId))).toEqual(new Set([s().winters[0].id]));
    expect(s().settings.activeWinterId).toBe(s().winters[0].id);
  });

  it('a device that lost its storage restores from the account instead of deleting everything', async () => {
    const laptop = await laptopWithData();
    // planning data wiped, sync bookkeeping still there
    laptop.store = { ...laptop.store, ...createInitialData(), accountUid: undefined };
    await on(laptop);
    expect(s().vacations[0].name).toBe('January');
    expect(JSON.parse(users.get('gur')!.json).data.vacations).toHaveLength(1);
  });

  it('keeps offline edits and saves them later', async () => {
    const laptop = await laptopWithData();
    offline = true;
    await on(laptop, () => s().updateVacation('v1', { name: 'On the plane' }));
    expect(useCollab.getState().accountStatus).toBe('offline');
    expect(await saveEverything()).toBe(false);
    offline = false;
    await syncAccount();
    expect(JSON.parse(users.get('gur')!.json).data.vacations[0].name).toBe('On the plane');
    expect(await saveEverything()).toBe(true);
  });

  it('never mixes two accounts, and puts unsaved changes aside for their owner', async () => {
    const laptop = await laptopWithData();
    offline = true;
    await on(laptop, () => s().updateVacation('v1', { name: 'Unsaved' }));
    offline = false;
    await on(laptop, () => {}, 'dana');
    expect(s().friends).toEqual([]);
    expect(JSON.parse(users.get('dana')!.json).data.vacations).toEqual([]);
    const fresh = newDevice();
    await on(fresh);
    expect(s().vacations[0].name).toBe('Unsaved');
    expect(store.size).toBe(0);
  });
});

describe('shared vacations across your devices', () => {
  const share = async (d: Device) => { await on(d); await shareVacation('v1'); await syncAccount(); await settle(); Object.assign(d, snapshot()); };
  const accountNow = () => JSON.parse(users.get('gur')!.json).data;

  it('open on your other devices by themselves and stay out of the account document', async () => {
    const laptop = await laptopWithData();
    await share(laptop);
    expect(accountNow()).toMatchObject({ vacations: [], trips: [], sharedIds: ['v1'] });
    const phone = newDevice();
    await on(phone);
    expect(Object.keys(useCollab.getState().shared)).toEqual(['v1']);
    expect(s().vacations[0].name).toBe('January');
    expect(s().vacations[0].guests).toEqual([]); // your own people stay yours
    expect(s().trips).toHaveLength(1);
  });

  it('keep an offline edit made elsewhere before it was shared', async () => {
    const laptop = await laptopWithData();
    const phone = newDevice();
    await on(phone);
    offline = true;
    await on(phone, () => s().updateVacation('v1', { name: 'Edited on phone' }));
    offline = false;
    await share(laptop);
    await on(phone);
    expect(shared.get('v1')!.file.data.vacation.name).toBe('Edited on phone');
  });

  it('become private again when sharing stops, and go away when deleted', async () => {
    const laptop = await laptopWithData();
    await share(laptop);
    const phone = newDevice();
    await on(phone);
    await on(laptop, () => stopSharing('v1', false));
    await on(phone);
    expect(useCollab.getState().shared).toEqual({});
    expect(names(s().vacations)).toEqual(['January']);
    expect(accountNow()).toMatchObject({ sharedIds: [], vacations: [{ name: 'January' }] });

    await share(laptop);
    await on(phone);
    expect(Object.keys(useCollab.getState().shared)).toEqual(['v1']);
    await on(laptop, async () => { await stopSharing('v1', false); s().removeVacation('v1'); });
    await on(phone);
    expect(s().vacations).toEqual([]);
    expect(s().trips).toEqual([]);
    expect(accountNow()).toMatchObject({ sharedIds: [], vacations: [] });
  });
});
