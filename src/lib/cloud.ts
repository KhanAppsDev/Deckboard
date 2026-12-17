/**
 * Cloud sync with Firebase (Firestore + Google sign-in).
 *
 * Layout (one tree per Google account; security rules only let the owner in):
 *   users/{uid}/decks/{deckId}      one document per deck (+ its position)
 *   users/{uid}/cards/{cardKey}     one document per card (custom art included)
 *   users/{uid}/meta/main           tag fixes + settings
 *
 * The browser copy (IndexedDB) stays the working copy, so the app opens
 * instantly and works offline. When signed in, local changes are pushed a
 * moment after they happen, and changes from other devices stream in live.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { initializeApp } from 'firebase/app';
import { GoogleAuthProvider, getAuth, getRedirectResult, onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut, type User } from 'firebase/auth';
import { collection, doc, getDoc, getDocs, initializeFirestore, onSnapshot, setDoc, writeBatch, type QuerySnapshot, type DocumentData } from 'firebase/firestore';
import { toast } from 'sonner';
import { firebaseConfig } from './firebaseConfig';
import type { Card, DB, Deck } from './types';
import { cleanDeckNotes } from './cardutil';
import { setRemoteCache, type Saved } from './scryfall';
import { upgradeSettings } from './analysis';

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const fs = initializeFirestore(app, { ignoreUndefinedProperties: true });

/* ---------- shared Scryfall backup: users/{uid}/scryfall/{hash of the request} ---------- */
/** 'ok', 'off' (signed out), or 'denied' (the database rules don't allow the scryfall folder yet) */
export let scryfallCloud: 'ok' | 'off' | 'denied' = 'off';
const hashKey = async (k: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(k)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const denied = (e: any) => {
  if (e?.code === 'permission-denied') scryfallCloud = 'denied';
};
onAuthStateChanged(auth, (u) => {
  if (!u) return void ((scryfallCloud = 'off'), setRemoteCache(null));
  if (scryfallCloud !== 'denied') scryfallCloud = 'ok';
  setRemoteCache({
    async get(k) {
      if (scryfallCloud === 'denied') return undefined;
      const snap = await getDoc(doc(fs, 'users', u.uid, 'scryfall', await hashKey(k))).catch((e) => (denied(e), null));
      return snap?.exists() ? (snap.data() as Saved) : undefined;
    },
    async put(k, v) {
      // Firestore documents top out at 1 MB
      if (scryfallCloud === 'denied' || v.body.length > 900_000) return;
      await setDoc(doc(fs, 'users', u.uid, 'scryfall', await hashKey(k)), { ...v, k: k.slice(0, 300) }).catch(denied);
    },
  });
});

export type CloudStatus = 'off' | 'connecting' | 'synced' | 'syncing' | 'error';

/* ---------- stable serialization (key order independent, undefined dropped) ---------- */
function stable(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
  const o = v as Record<string, unknown>;
  return '{' + Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + stable(o[k])).join(',') + '}';
}
const cardStrCache = new WeakMap<Card, string>();
const cardStr = (c: Card) => {
  let s = cardStrCache.get(c);
  if (s == null) cardStrCache.set(c, (s = stable(c)));
  return s;
};
const deckData = (d: Deck, order: number) => ({ ...d, order });
const metaData = (db: DB) => ({ overrides: db.overrides, settings: db.settings });

const docId = (key: string) => encodeURIComponent(key).replace(/\./g, '%2E');

interface Remote {
  decks: Map<string, string>;
  cards: Map<string, string>;
  meta: string;
}

function mergeSettings(local: DB['settings'], remote: DocumentData): DB['settings'] {
  const up = upgradeSettings({ ...remote });
  return { ...local, ...up, tagWeights: { ...local.tagWeights, ...(up.tagWeights ?? {}) } };
}

/* ---------- first sign-in: combine this device's data with the cloud copy ---------- */
function mergeDB(local: DB, rDecks: (Deck & { order: number })[], rCards: Card[], rMeta: DocumentData | null): DB {
  if (!rDecks.length && !rCards.length && !rMeta) return local;
  const decks = new Map<string, Deck>();
  for (const d of [...rDecks].sort((a, b) => a.order - b.order)) {
    const { order: _o, ...rest } = d;
    void _o;
    decks.set(d.id, cleanDeckNotes(rest as Deck));
  }
  for (const d of local.decks) {
    const r = decks.get(d.id);
    if (!r || (d.updatedAt ?? 0) > (r.updatedAt ?? 0)) decks.set(d.id, d);
  }
  const cards: Record<string, Card> = { ...local.cards };
  const score = (c: Card) => (c.typeLine === 'Unknown' ? 0 : 1) * 10 + (c.isCustom ? 2 : 0);
  for (const rc of rCards) {
    const lc = cards[rc.key];
    if (!lc || score(rc) > score(lc) || (score(rc) === score(lc) && (rc.updatedAt ?? 0) >= (lc.updatedAt ?? 0))) cards[rc.key] = rc;
  }
  return {
    ...local,
    decks: [...decks.values()],
    cards,
    overrides: { ...local.overrides, ...(rMeta?.overrides ?? {}) },
    settings: rMeta?.settings ? mergeSettings(local.settings, rMeta.settings) : local.settings,
  };
}

export function useCloudSync(db: DB, setDb: (fn: (d: DB) => DB) => void, ready: boolean) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [status, setStatus] = useState<CloudStatus>('off');
  const remote = useRef<Remote | null>(null);
  const dbRef = useRef(db);
  dbRef.current = db;
  const pushing = useRef(false);
  const [shared, setSharedState] = useState(false);

  /* is this account's board shared publicly? (users/{uid}.public) */
  useEffect(() => {
    if (!user) {
      setSharedState(false);
      return;
    }
    return onSnapshot(
      doc(fs, 'users', user.uid),
      (snap) => setSharedState(!!snap.data()?.public),
      () => setSharedState(false),
    );
  }, [user]);

  const setShared = useCallback(
    async (on: boolean) => {
      if (!user) return;
      try {
        await setDoc(doc(fs, 'users', user.uid), { public: on, name: user.displayName ?? '', photo: user.photoURL ?? '', updatedAt: Date.now() }, { merge: true });
        toast.success(on ? 'Your Deckboard is shared — anyone with the link can view it' : 'Sharing turned off — your link no longer works');
      } catch (e: unknown) {
        toast.error(`Couldn't change sharing: ${(e as Error).message}`);
      }
    },
    [user],
  );

  useEffect(() => {
    getRedirectResult(auth).catch((e) => console.warn('redirect sign-in', e));
    return onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
  }, []);

  /* initial merge + live listeners */
  useEffect(() => {
    remote.current = null;
    if (!user || !ready) {
      setStatus(user ? 'connecting' : 'off');
      return;
    }
    let cancelled = false;
    const unsubs: (() => void)[] = [];
    const base = ['users', user.uid] as const;
    (async () => {
      setStatus('connecting');
      const [dSnap, cSnap, mSnap] = await Promise.all([
        getDocs(collection(fs, ...base, 'decks')),
        getDocs(collection(fs, ...base, 'cards')),
        getDoc(doc(fs, ...base, 'meta', 'main')),
      ]);
      if (cancelled) return;
      const rDecks = dSnap.docs.map((d) => d.data() as Deck & { order: number });
      const rCards = cSnap.docs.map((d) => d.data() as Card);
      const rMeta = mSnap.exists() ? mSnap.data() : null;
      remote.current = {
        decks: new Map(rDecks.map((d) => [d.id, stable(d)])),
        cards: new Map(rCards.map((c) => [c.key, stable(c)])),
        meta: rMeta ? stable(rMeta) : '',
      };
      const hadLocal = dbRef.current.decks.length > 0;
      setDb((local) => mergeDB(local, rDecks, rCards, rMeta));
      setStatus('syncing');
      if (rDecks.length && hadLocal) toast.success('Signed in — this device and your cloud decks were combined');

      const onDecks = (snap: QuerySnapshot<DocumentData>) => {
        const r = remote.current;
        if (!r) return;
        const changed = snap.docChanges().some((ch) => (ch.type === 'removed' ? r.decks.has(ch.doc.id) : r.decks.get(ch.doc.id) !== stable(ch.doc.data())));
        if (!changed) return;
        const known = new Set(r.decks.keys());
        const before = new Map(r.decks);
        const docs = snap.docs.map((d) => d.data() as Deck & { order: number }).sort((a, b) => a.order - b.order);
        r.decks = new Map(docs.map((d) => [d.id, stable(d)]));
        setDb((cur) => {
          const byId = new Map(cur.decks.map((x) => [x.id, x]));
          const fromRemote = docs.map((d) => {
            const loc = byId.get(d.id);
            // unchanged in the cloud → keep ours (it may hold edits not pushed yet)
            if (loc && (before.get(d.id) === r.decks.get(d.id) || stable(deckData(loc, d.order)) === r.decks.get(d.id))) return loc;
            const { order: _o, ...rest } = d;
            void _o;
            return cleanDeckNotes(rest as Deck);
          });
          const localOnly = cur.decks.filter((x) => !r.decks.has(x.id) && !known.has(x.id));
          return { ...cur, decks: [...fromRemote, ...localOnly] };
        });
      };
      const onCards = (snap: QuerySnapshot<DocumentData>) => {
        const r = remote.current;
        if (!r) return;
        const sets: Card[] = [];
        const dels: string[] = [];
        for (const ch of snap.docChanges()) {
          const c = ch.doc.data() as Card;
          if (ch.type === 'removed') {
            if (r.cards.delete(c.key)) dels.push(c.key);
          } else {
            const s = stable(c);
            if (r.cards.get(c.key) !== s) {
              r.cards.set(c.key, s);
              sets.push(c);
            }
          }
        }
        if (!sets.length && !dels.length) return;
        setDb((cur) => {
          const cards = { ...cur.cards };
          for (const c of sets) cards[c.key] = c;
          for (const k of dels) delete cards[k];
          return { ...cur, cards };
        });
      };
      unsubs.push(onSnapshot(collection(fs, ...base, 'decks'), onDecks, () => setStatus('error')));
      unsubs.push(onSnapshot(collection(fs, ...base, 'cards'), onCards, () => setStatus('error')));
      unsubs.push(
        onSnapshot(
          doc(fs, ...base, 'meta', 'main'),
          (snap) => {
            const r = remote.current;
            if (!r || !snap.exists()) return;
            const s = stable(snap.data());
            if (s === r.meta) return;
            r.meta = s;
            const m = snap.data();
            setDb((cur) => ({ ...cur, overrides: m.overrides ?? cur.overrides, settings: mergeSettings(cur.settings, m.settings ?? {}) }));
          },
          () => setStatus('error'),
        ),
      );
    })().catch((e) => {
      console.error(e);
      setStatus('error');
      toast.error(`Cloud sync failed: ${e.message ?? e}`);
    });
    return () => {
      cancelled = true;
      unsubs.forEach((u) => u());
    };
  }, [user, ready, setDb]);

  /* push local changes */
  const push = useCallback(async () => {
    const r = remote.current;
    if (!r || !user || pushing.current) return;
    const d = dbRef.current;
    const base = ['users', user.uid] as const;
    type Op = { kind: 'set' | 'del'; path: string[]; data?: unknown; after: () => void };
    const ops: Op[] = [];
    const liveDecks = new Set<string>();
    d.decks.forEach((x, i) => {
      liveDecks.add(x.id);
      const data = deckData(x, i);
      const s = stable(data);
      if (r.decks.get(x.id) !== s) ops.push({ kind: 'set', path: ['decks', x.id], data, after: () => r.decks.set(x.id, s) });
    });
    for (const id of r.decks.keys()) if (!liveDecks.has(id)) ops.push({ kind: 'del', path: ['decks', id], after: () => r.decks.delete(id) });
    for (const c of Object.values(d.cards)) {
      const s = cardStr(c);
      if (r.cards.get(c.key) !== s) ops.push({ kind: 'set', path: ['cards', docId(c.key)], data: c, after: () => r.cards.set(c.key, s) });
    }
    for (const k of r.cards.keys()) if (!d.cards[k]) ops.push({ kind: 'del', path: ['cards', docId(k)], after: () => r.cards.delete(k) });
    const meta = metaData(d);
    const ms = stable(meta);
    if (ms !== r.meta) ops.push({ kind: 'set', path: ['meta', 'main'], data: meta, after: () => (r.meta = ms) });
    if (!ops.length) {
      setStatus('synced');
      return;
    }
    pushing.current = true;
    setStatus('syncing');
    try {
      // a commit can carry at most 500 writes and 10 MB; card pictures are big, so split by size too
      const chunks: Op[][] = [];
      let cur: Op[] = [], bytes = 0;
      for (const op of ops) {
        const n = op.data ? JSON.stringify(op.data).length : 100;
        if (cur.length && (cur.length >= 300 || bytes + n > 6_000_000)) chunks.push(cur), (cur = []), (bytes = 0);
        cur.push(op);
        bytes += n;
      }
      if (cur.length) chunks.push(cur);
      for (const chunk of chunks) {
        const batch = writeBatch(fs);
        for (const op of chunk) {
          const ref = doc(fs, ...base, ...(op.path as [string, string]));
          if (op.kind === 'set') batch.set(ref, op.data as DocumentData);
          else batch.delete(ref);
        }
        await batch.commit();
        chunk.forEach((op) => op.after());
      }
      setStatus('synced');
    } catch (e: unknown) {
      console.error(e);
      setStatus('error');
      toast.error(`Couldn't save to the cloud: ${(e as Error).message}`);
    } finally {
      pushing.current = false;
    }
    // changes made while pushing
    if (remote.current) setTimeout(() => void pushRef.current?.(), 50);
  }, [user]);
  const pushRef = useRef<typeof push>();
  pushRef.current = push;

  useEffect(() => {
    if (!user || !remote.current) return;
    const t = window.setTimeout(() => void push(), 800);
    return () => window.clearTimeout(t);
  }, [db, user, push, status]);

  const signIn = useCallback(async () => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      await signInWithPopup(auth, provider);
    } catch (e: unknown) {
      const code = (e as { code?: string }).code ?? '';
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-environment' || code === 'auth/cancelled-popup-request') {
        await signInWithRedirect(auth, provider);
      } else if (code !== 'auth/popup-closed-by-user') {
        toast.error(`Sign-in failed: ${(e as Error).message}`);
      }
    }
  }, []);

  const signOutUser = useCallback(async () => {
    await signOut(auth);
    toast('Signed out. Your decks stay on this device; sign in again to sync.');
  }, []);

  return { user, authReady, status, signIn, signOut: signOutUser, shared, setShared };
}

export type Cloud = ReturnType<typeof useCloudSync>;

/* ---------- view someone's shared board (read-only, no sign-in needed) ---------- */
export type ViewerState = { status: 'loading' | 'ok' | 'private'; name?: string; photo?: string };

export function watchPublicBoard(uid: string, onData: (fn: (d: DB) => DB) => void, onState: (s: ViewerState) => void): () => void {
  const unsubs: (() => void)[] = [];
  const fail = (e: { code?: string }) => {
    console.warn(e);
    onState({ status: 'private' });
  };
  unsubs.push(
    onSnapshot(
      doc(fs, 'users', uid),
      (snap) => {
        const d = snap.data();
        if (!d?.public) return onState({ status: 'private' });
        onState({ status: 'ok', name: d.name, photo: d.photo });
      },
      fail,
    ),
  );
  unsubs.push(
    onSnapshot(
      collection(fs, 'users', uid, 'decks'),
      (snap) => {
        const decks = snap.docs.map((x) => x.data() as Deck & { order: number }).sort((a, b) => a.order - b.order).map(({ order: _o, ...rest }) => cleanDeckNotes(rest as Deck));
        onData((cur) => ({ ...cur, decks }));
      },
      fail,
    ),
  );
  unsubs.push(
    onSnapshot(
      collection(fs, 'users', uid, 'cards'),
      (snap) => {
        const cards: Record<string, Card> = {};
        for (const x of snap.docs) {
          const c = x.data() as Card;
          cards[c.key] = c;
        }
        onData((cur) => ({ ...cur, cards }));
      },
      fail,
    ),
  );
  unsubs.push(
    onSnapshot(
      doc(fs, 'users', uid, 'meta', 'main'),
      (snap) => {
        const m = snap.data();
        if (m) onData((cur) => ({ ...cur, overrides: m.overrides ?? {}, settings: mergeSettings(cur.settings, m.settings ?? {}) }));
      },
      fail,
    ),
  );
  return () => unsubs.forEach((u) => u());
}

export const shareLink = (uid: string) => {
  const base = location.protocol.startsWith('http') ? location.origin + location.pathname : 'https://khanappsdev.github.io/Deckboard/';
  return `${base}?u=${encodeURIComponent(uid)}`;
};
