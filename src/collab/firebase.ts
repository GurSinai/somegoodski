/**
 * Firebase: Google sign-in, shared vacations in Firestore, invite links.
 * The SDK is loaded on demand so the app stays light for people who never collaborate.
 *
 * Firestore layout (see /firestore.rules):
 *   users/{uid}                           { json, version, updatedAt }  everything you enter, private to you
 *   vacations/{vacationId}               { json, version, members[], names{}, updatedBy, updatedAt, joinCode? }
 *   vacations/{vacationId}/invites/{code} { vacationName, winterYear, fromName, createdBy, createdAt, expiresAt }
 */
import { clearDevice, enterAccount, setAccountBackend, type AccountBackend, type AccountFile } from './account';
import type { SharedVacationFile } from './bundle';
import { ConflictError, setBackend, type Backend } from './engine';
import { appCheckSiteKey, firebaseConfig, isFirebaseConfigured } from './firebaseConfig';
import { currentMe, useCollab } from './useCollab';

type Sdk = {
  auth: import('firebase/auth').Auth;
  db: import('firebase/firestore').Firestore;
  fa: typeof import('firebase/auth');
  fs: typeof import('firebase/firestore');
};

const INVITE_DAYS = 14;
const PENDING_FLAG = 'somegoodski-signin-pending'; // set while Google's window is open
let sdk: Promise<Sdk> | null = null;
let ready: Sdk | null = null; // set once loaded, so sign-in can open its popup without waiting

// mirrors the size cap in firestore.rules
const MAX_ACCOUNT_JSON = 490_000;
function accountBackend(s: Sdk, uid: string): AccountBackend {
  const { db, fs } = s;
  const ref = fs.doc(db, 'users', uid);
  const explain = (e: unknown): never => {
    throw isDenied(e) ? new Error('The database refused access to your account data. The site’s owner needs to publish the latest Firestore rules.') : e;
  };
  return {
    async get() {
      const snap = await fs.getDocFromServer(ref).catch(explain);
      return snap.exists() ? { file: JSON.parse(snap.data().json) as AccountFile, version: snap.data().version as number } : null;
    },
    async save(file, expectedVersion) {
      const json = JSON.stringify(file);
      if (json.length > MAX_ACCOUNT_JSON) throw new Error('Your planning data is too big to store in your account (over 490 KB). Remove old winters or long notes.');
      return fs.runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if ((snap.exists() ? snap.data().version : 0) !== expectedVersion) throw new ConflictError();
        tx.set(ref, { json, version: expectedVersion + 1, updatedAt: fs.serverTimestamp() });
        return expectedVersion + 1;
      }).catch(explain);
    },
    watch(onChange) {
      return fs.onSnapshot(ref, onChange, onChange); // on an error, the sync cycle reports what's wrong
    },
  };
}

/** Loads Firebase once and starts following the signed-in user. */
export function loadFirebase(): Promise<Sdk> {
  if (!isFirebaseConfigured) return Promise.reject(new Error('Collaboration isn’t set up yet (missing Firebase config).'));
  sdk ??= (async () => {
    const [{ initializeApp }, fa, fs, ac] = await Promise.all([import('firebase/app'), import('firebase/auth'), import('firebase/firestore'), import('firebase/app-check')]);
    const app = initializeApp(firebaseConfig);
    // App Check first: every Firestore and Auth request then carries proof it came from this site
    const appCheck = appCheckSiteKey
      ? ac.initializeAppCheck(app, { provider: new ac.ReCaptchaEnterpriseProvider(appCheckSiteKey), isTokenAutoRefreshEnabled: true })
      : null;
    const auth = fa.getAuth(app);
    const db = fs.getFirestore(app);
    const loaded = { auth, db, fa, fs };
    fa.onAuthStateChanged(auth, (u) => {
      if (u) enterAccount(u.uid); // before anything syncs: never mix two accounts' data
      setAccountBackend(u?.uid ?? null, u ? accountBackend(loaded, u.uid) : null);
      useCollab.getState().setUser(u ? { uid: u.uid, name: u.displayName ?? u.email ?? 'Planner', email: u.email ?? '', photo: u.photoURL } : null);
      setBackend(u ? firestoreBackend(loaded) : null);
    });
    // the page was reloaded while Google's window was open (phones drop background tabs to save memory)
    if (sessionStorage.getItem(PENDING_FLAG)) {
      sessionStorage.removeItem(PENDING_FLAG);
      void auth.authStateReady().then(() => {
        if (!auth.currentUser) alert('Your phone reloaded this page while the Google window was open, so the sign-in was lost. Please try again. (page-reloaded)');
      });
    }
    // the popup waits for an App Check token; fetch it now, as phones block popups opened after a delay
    const token = appCheck ? ac.getToken(appCheck).catch((e) => console.warn('[firebase] app check', e)) : null;
    void Promise.race([token, new Promise((r) => setTimeout(r, 6000))]).then(() => useCollab.setState({ signInReady: true }));
    ready = loaded;
    return loaded;
  })().catch((e) => {
    sdk = null; // e.g. offline: let the next tap try again
    useCollab.setState({ signInReady: true });
    throw e;
  });
  return sdk;
}

/** Loads Firebase at startup only if this person has collaborated before (or is mid sign-in). */
export function initCollab() {
  const c = useCollab.getState();
  const midSignIn = typeof sessionStorage !== 'undefined' && Boolean(sessionStorage.getItem(PENDING_FLAG));
  if (isFirebaseConfigured && (c.signedInBefore || midSignIn || Object.keys(c.shared).length)) void loadFirebase().catch((e) => console.warn('[firebase]', e));
  else useCollab.setState({ authReady: true });
}

/** Start loading Firebase where a sign-in button is shown, so tapping it can open the popup at once. */
export function preloadFirebase() {
  if (isFirebaseConfigured) void loadFirebase().catch((e) => console.warn('[firebase]', e));
}

/**
 * Google sign-in, always in a popup. There is no full-page redirect fallback: phone browsers keep
 * storage apart per site, so with the Firebase domain differing from ours the result of a redirect
 * gets lost and you come back signed out. Every failure says so, except a second tap.
 */
export async function signIn(): Promise<void> {
  const { auth, fa } = ready ?? (await loadFirebase());
  const provider = new fa.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  sessionStorage.setItem(PENDING_FLAG, '1');
  try {
    await fa.signInWithPopup(auth, provider);
  } catch (e) {
    const code = (e as { code?: string }).code ?? '';
    if (auth.currentUser || code === 'auth/cancelled-popup-request') return;
    if (code === 'auth/popup-blocked') throw new Error('Your browser blocked the Google window. Allow pop-ups for this site, then tap Sign in again.');
    if (code === 'auth/operation-not-supported-in-this-environment') throw new Error('Google sign-in doesn’t work in this browser. Open the site in Chrome or Safari instead.');
    if (code === 'auth/popup-closed-by-user') throw new Error('The Google window closed before this page got the sign-in, so you’re not signed in. Please try again. (popup-closed)');
    if (code === 'auth/unauthorized-domain') throw new Error(`This site (${location.hostname}) isn’t an authorized domain in Firebase Authentication yet.`);
    throw e;
  } finally {
    sessionStorage.removeItem(PENDING_FLAG);
  }
}

export async function signOut(): Promise<void> {
  const { auth, fa } = await loadFirebase();
  setAccountBackend(null, null); // disconnect first, so clearing this device doesn't sync as deletions
  setBackend(null);
  await fa.signOut(auth);
  clearDevice();
}

const uidOrThrow = (s: Sdk) => {
  const u = s.auth.currentUser;
  if (!u) throw new Error('Sign in first');
  return u.uid;
};
const isDenied = (e: unknown) => (e as { code?: string }).code === 'permission-denied';

// mirrors the size cap in firestore.rules
const MAX_JSON = 290_000;
const serialize = (file: SharedVacationFile) => {
  const json = JSON.stringify(file);
  if (json.length > MAX_JSON) throw new Error('This vacation is too big to share (over 290 KB). Remove some notes or links and try again.');
  return json;
};

function firestoreBackend(s: Sdk): Backend {
  const { db, fs } = s;
  const ref = (vid: string) => fs.doc(db, 'vacations', vid);
  return {
    async get(vid) {
      try {
        const snap = await fs.getDoc(ref(vid));
        if (!snap.exists()) return null;
        const d = snap.data();
        return { file: JSON.parse(d.json) as SharedVacationFile, version: d.version as number };
      } catch (e) {
        if (isDenied(e)) return null; // deleted, or you were removed from it
        throw e;
      }
    },
    async save(vid, file, expectedVersion) {
      const uid = uidOrThrow(s);
      return fs.runTransaction(db, async (tx) => {
        const snap = await tx.get(ref(vid));
        if (!snap.exists()) throw new Error('This vacation was deleted for everyone.');
        if (snap.data().version !== expectedVersion) throw new ConflictError();
        tx.update(ref(vid), {
          json: serialize(file),
          version: expectedVersion + 1,
          updatedBy: file.updatedBy,
          updatedAt: fs.serverTimestamp(),
          [`names.${uid}`]: file.updatedBy,
        });
        return expectedVersion + 1;
      });
    },
    async create(vid, file) {
      const uid = uidOrThrow(s);
      await fs.setDoc(ref(vid), { json: serialize(file), version: 1, members: [uid], names: { [uid]: file.updatedBy }, updatedBy: file.updatedBy, updatedAt: fs.serverTimestamp() });
    },
    async remove(vid) {
      await fs.deleteDoc(ref(vid));
    },
    watch(vid, onChange) {
      return fs.onSnapshot(ref(vid), () => onChange(), (e) => {
        if (!isDenied(e)) console.warn('[firebase] watch', e);
        onChange(); // let the sync cycle notice it's gone
      });
    },
  };
}

// ---------------------------------------------------------------- invites & members

export interface Invite {
  code: string;
  link: string;
  expiresAt: Date;
}

const randomCode = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(15));
  return Array.from(bytes, (b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
};
export const inviteLink = (vacationId: string, code: string) => `${location.origin}${location.pathname}#/join/${vacationId}/${code}`;

export async function createInvite(vacationId: string, vacationName: string, winterYear: number): Promise<Invite> {
  const s = await loadFirebase();
  const uid = uidOrThrow(s);
  const code = randomCode();
  const expiresAt = new Date(Date.now() + INVITE_DAYS * 86_400_000);
  await s.fs.setDoc(s.fs.doc(s.db, 'vacations', vacationId, 'invites', code), {
    vacationName, winterYear, fromName: currentMe().name, createdBy: uid, createdAt: s.fs.serverTimestamp(), expiresAt: s.fs.Timestamp.fromDate(expiresAt),
  });
  return { code, link: inviteLink(vacationId, code), expiresAt };
}

export async function listInvites(vacationId: string): Promise<Invite[]> {
  const s = await loadFirebase();
  const snap = await s.fs.getDocs(s.fs.collection(s.db, 'vacations', vacationId, 'invites'));
  return snap.docs
    .map((d) => ({ code: d.id, link: inviteLink(vacationId, d.id), expiresAt: (d.data().expiresAt as import('firebase/firestore').Timestamp).toDate() }))
    .filter((i) => i.expiresAt > new Date());
}

export async function revokeInvite(vacationId: string, code: string): Promise<void> {
  const s = await loadFirebase();
  await s.fs.deleteDoc(s.fs.doc(s.db, 'vacations', vacationId, 'invites', code));
}

export interface InvitePreview {
  vacationName: string;
  winterYear: number;
  fromName: string;
  expired: boolean;
}

export async function readInvite(vacationId: string, code: string): Promise<InvitePreview | null> {
  const s = await loadFirebase();
  const snap = await s.fs.getDoc(s.fs.doc(s.db, 'vacations', vacationId, 'invites', code));
  if (!snap.exists()) return null;
  const d = snap.data();
  return { vacationName: d.vacationName, winterYear: d.winterYear, fromName: d.fromName, expired: (d.expiresAt as import('firebase/firestore').Timestamp).toMillis() < Date.now() };
}

/** Adds you to a shared vacation with an invite code (a no-op if you're already a member). */
export async function joinWithInvite(vacationId: string, code: string): Promise<void> {
  const s = await loadFirebase();
  const uid = uidOrThrow(s);
  try {
    await s.fs.getDoc(s.fs.doc(s.db, 'vacations', vacationId)); // readable = already a member
    return;
  } catch (e) {
    if (!isDenied(e)) throw e;
  }
  await s.fs.updateDoc(s.fs.doc(s.db, 'vacations', vacationId), {
    members: s.fs.arrayUnion(uid),
    [`names.${uid}`]: currentMe().name,
    joinCode: code,
  });
}

export interface Membership {
  vacationId: string;
  name: string;
  winterYear: number;
  updatedBy: string;
  members: { uid: string; name: string }[];
}

const membershipOf = (id: string, d: import('firebase/firestore').DocumentData): Membership => {
  const file = JSON.parse(d.json) as SharedVacationFile;
  const names = (d.names ?? {}) as Record<string, string>;
  return { vacationId: id, name: file.data.vacation.name, winterYear: file.winter.year, updatedBy: d.updatedBy, members: (d.members as string[]).map((uid) => ({ uid, name: names[uid] ?? 'Planner' })) };
};

/** Shared vacations you're a member of (to open them on another device). */
export async function myMemberships(): Promise<Membership[]> {
  const s = await loadFirebase();
  const uid = uidOrThrow(s);
  const snap = await s.fs.getDocs(s.fs.query(s.fs.collection(s.db, 'vacations'), s.fs.where('members', 'array-contains', uid)));
  return snap.docs.map((d) => membershipOf(d.id, d.data()));
}

export async function removeMember(vacationId: string, memberUid: string): Promise<void> {
  const s = await loadFirebase();
  await s.fs.updateDoc(s.fs.doc(s.db, 'vacations', vacationId), { members: s.fs.arrayRemove(memberUid) });
}

// ---------------------------------------------------------------- files (a Showcase's music track)

/*
 * Files are kept in the database itself, in pieces under your account (Firebase's file storage needs
 * a paid plan). The limits match firestore.rules: pieces of up to 700 KB, at most 24 of them.
 */
const PIECE = 700_000;
export const MAX_CLOUD_FILE = PIECE * 24;
const pieceId = (fileId: string, n: number) => `${fileId}_${n}`;

/** Uploads a file in pieces; returns how many pieces it took. */
export async function uploadCloudFile(fileId: string, blob: Blob, onProgress?: (done: number) => void): Promise<number> {
  if (blob.size > MAX_CLOUD_FILE) throw new Error(`Files over ${Math.round(MAX_CLOUD_FILE / 1e6)} MB can’t be saved to your account.`);
  const s = await loadFirebase();
  const uid = uidOrThrow(s);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const count = Math.max(1, Math.ceil(bytes.length / PIECE));
  for (let n = 0; n < count; n++) {
    await s.fs.setDoc(s.fs.doc(s.db, 'users', uid, 'files', pieceId(fileId, n)), {
      data: s.fs.Bytes.fromUint8Array(bytes.subarray(n * PIECE, (n + 1) * PIECE)),
      n,
      count,
      type: blob.type.slice(0, 100),
      updatedAt: s.fs.serverTimestamp(),
    }).catch((e) => {
      throw isDenied(e) ? new Error('Your account refused the file. The site’s owner needs to publish the latest Firestore rules.') : e;
    });
    onProgress?.((n + 1) / count);
  }
  return count;
}

/** Downloads a file saved with uploadCloudFile (null if it's gone or you're signed out). */
export async function downloadCloudFile(fileId: string, count: number): Promise<Blob | null> {
  const s = await loadFirebase();
  await s.auth.authStateReady();
  const uid = s.auth.currentUser?.uid;
  if (!uid) return null;
  const snaps = await Promise.all(Array.from({ length: count }, (_, n) => s.fs.getDoc(s.fs.doc(s.db, 'users', uid, 'files', pieceId(fileId, n)))));
  if (snaps.some((d) => !d.exists())) return null;
  const parts = snaps.map((d) => (d.data()!.data as import('firebase/firestore').Bytes).toUint8Array());
  return new Blob(parts, { type: (snaps[0].data()!.type as string) || 'audio/mpeg' });
}

export async function deleteCloudFile(fileId: string, count: number): Promise<void> {
  const s = await loadFirebase();
  const uid = s.auth.currentUser?.uid;
  if (!uid) return;
  await Promise.all(Array.from({ length: count }, (_, n) => s.fs.deleteDoc(s.fs.doc(s.db, 'users', uid, 'files', pieceId(fileId, n))).catch(() => {})));
}
