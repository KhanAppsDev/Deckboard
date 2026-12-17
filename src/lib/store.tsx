import { INVENTED } from './classes';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { get, set } from 'idb-keyval';
import { toast } from 'sonner';
import type { Card, DB, Deck, DeckKind, Entry, Settings, TagOverride } from './types';
import { TAG_MODEL, cardTags, defaultTagWeights, deckStats, scaledScores, upgradeSettings, type DeckStats } from './analysis';
import { mergeEntries, parseDecklist } from './parse';
import { lookupCards, lookupNames, type LookupRequest } from './scryfall';
import { useCloudSync, watchPublicBoard, type Cloud, type ViewerState } from './cloud';
import { cleanDeckNotes, makePlaceholder, normName } from './cardutil';

const DB_KEY = 'deckboard:db';
const FH_KEY = 'deckboard:filehandle';

export const defaultSettings = (): Settings => ({
  tagWeights: defaultTagWeights(),
  hordeModel: 2,
  tagModel: TAG_MODEL,
  hordeEvasionWeight: 5,
  hordeToughnessWeight: 0.25,
  hordeExtraKeywords: [],
  scoreScale: 'relative',
  hoverSize: 260,
});

const emptyDB = (): DB => ({ version: 1, decks: [], cards: {}, overrides: {}, settings: defaultSettings() });

/** Inline tokens only replace placeholders; a token the user already edited (art, text) is kept. */
const newTokens = (tokens: Card[], cards: Record<string, Card>) =>
  Object.fromEntries(tokens.filter((t) => !cards[t.key] || cards[t.key].typeLine === 'Unknown').map((t) => [t.key, t]));

export const uid = () => Math.random().toString(36).slice(2, 10);

/* eslint-disable @typescript-eslint/no-explicit-any */
type FileHandle = any;

interface Store {
  db: DB;
  ready: boolean;
  stats: Map<string, DeckStats>;
  scores: Map<string, Record<'atk' | 'sup' | 'ctl' | 'def', number>>;
  fileName: string | null;
  saveState: 'saved' | 'saving' | 'unsaved' | 'needs-permission';
  cloud: Cloud;
  /** set when viewing someone else's shared board (?u=…): everything is read-only */
  viewer: (ViewerState & { uid: string }) | null;
  readOnly: boolean;
  /** owner previewing what visitors see (read-only, own data) */
  preview: boolean;
  setPreview: (on: boolean) => void;
  createDeck: (name: string, kind: DeckKind, list: string) => Promise<Deck>;
  updateDeckList: (id: string, list: string) => Promise<void>;
  patchDeck: (id: string, patch: Partial<Deck>) => void;
  deleteDeck: (id: string) => void;
  duplicateDeck: (id: string) => void;
  moveDeck: (id: string, dir: -1 | 1) => void;
  /** add cards to a deck (merging with copies already there) */
  addToDeck: (deckId: string, entries: Entry[]) => void;
  /** change a few fields of a stored card without renaming anything */
  patchCard: (key: string, p: Partial<Card>) => void;
  /** onlyDeck: rename the card in that deck only (others keep the original) */
  upsertCard: (c: Card, renameFrom?: string, onlyDeck?: string) => void;
  deleteCard: (key: string) => void;
  setOverride: (key: string, ov: TagOverride) => void;
  revertCard: (key: string) => Promise<void>;
  updateSettings: (p: Partial<Settings>) => void;
  refreshCards: (keys?: string[]) => Promise<void>;
  replaceDB: (db: DB) => void;
  linkFile: () => Promise<void>;
  openFile: () => Promise<void>;
  regrantFile: () => Promise<void>;
  unlinkFile: () => Promise<void>;
}

const Ctx = createContext<Store | null>(null);
export const useStore = () => {
  const s = useContext(Ctx);
  if (!s) throw new Error('no store');
  return s;
};

function migrate(raw: any): DB {
  const base = emptyDB();
  if (!raw || typeof raw !== 'object') return base;
  // older imports wrote an "Imported from <link>" note on each deck; drop it
  const decks = Array.isArray(raw.decks)
    ? raw.decks.map((d: any) => cleanDeckNotes(d))
    : base.decks;
  const upgraded = upgradeSettings({ ...(raw.settings ?? {}) });
  return {
    ...base,
    ...raw,
    decks,
    settings: { ...base.settings, ...upgraded, tagWeights: { ...base.settings.tagWeights, ...(upgraded.tagWeights ?? {}) } },
  };
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [db, setDb] = useState<DB>(emptyDB);
  const [ready, setReady] = useState(false);
  const [fh, setFh] = useState<FileHandle | null>(null);
  const [saveState, setSaveState] = useState<Store['saveState']>('saved');
  const dbRef = useRef(db);
  dbRef.current = db;
  const [viewUid] = useState(() => new URLSearchParams(location.search).get('u'));
  const [viewer, setViewer] = useState<(ViewerState & { uid: string }) | null>(viewUid ? { uid: viewUid, status: 'loading' } : null);
  const [preview, setPreview] = useState(() => new URLSearchParams(location.search).has('preview'));
  const readOnly = !!viewUid || preview;

  // shared board: stream the owner's data, never touch this browser's own decks
  useEffect(() => {
    if (!viewUid) return;
    setReady(true);
    return watchPublicBoard(viewUid, (fn) => setDb((d) => fn(d)), (st) => setViewer({ uid: viewUid, ...st }));
  }, [viewUid]);

  // load
  useEffect(() => {
    if (viewUid) return;
    (async () => {
      try {
        const stored = await get(DB_KEY);
        const handle = await get(FH_KEY);
        let loaded = migrate(stored);
        if (handle) {
          setFh(handle);
          try {
            const perm = await handle.queryPermission?.({ mode: 'readwrite' });
            if (perm === 'granted') {
              const file = await handle.getFile();
              const txt = await file.text();
              if (txt.trim()) {
                const fromFile = migrate(JSON.parse(txt));
                if ((fromFile as any).savedAt >= ((stored as any)?.savedAt ?? 0)) loaded = fromFile;
              }
            } else setSaveState('needs-permission');
          } catch {
            setSaveState('needs-permission');
          }
        }
        setDb(loaded);
      } catch (e) {
        console.error(e);
      }
      setReady(true);
    })();
  }, []);

  // persist (debounced)
  const timer = useRef<number>();
  const firstRun = useRef(true);
  useEffect(() => {
    if (!ready || viewUid) return;
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    setSaveState((s) => (s === 'needs-permission' ? s : 'saving'));
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(async () => {
      const payload = { ...db, savedAt: Date.now() };
      await set(DB_KEY, payload);
      if (fh) {
        try {
          const perm = await fh.queryPermission?.({ mode: 'readwrite' });
          if (perm !== 'granted') {
            setSaveState('needs-permission');
            return;
          }
          const w = await fh.createWritable();
          await w.write(JSON.stringify(payload, null, 1));
          await w.close();
        } catch (e) {
          console.error(e);
          setSaveState('needs-permission');
          return;
        }
      }
      setSaveState('saved');
    }, 700);
  }, [db, ready, fh]);

  const mutate = useCallback(
    (fn: (d: DB) => DB) => {
      if (viewUid || preview) return; // read-only
      setDb((d) => fn(d));
    },
    [viewUid, preview],
  );

  // horde decks have no commander: move any commander lines (from imports) into the deck
  useEffect(() => {
    if (viewUid || !ready) return;
    if (!db.decks.some((d) => d.kind === 'horde' && d.entries.some((e) => e.section === 'commander'))) return;
    setDb((cur) => ({
      ...cur,
      decks: cur.decks.map((d) =>
        d.kind === 'horde' && d.entries.some((e) => e.section === 'commander')
          ? { ...d, entries: mergeEntries(d.entries.map((e) => (e.section === 'commander' ? { ...e, section: 'main' as const } : e))), updatedAt: Date.now() }
          : d,
      ),
    }));
  }, [db.decks, viewUid, ready]);
  const cloud = useCloudSync(db, mutate, ready && !viewUid);

  /**
   * Resolve parsed entries to cards: exact printings (set + number) first, then names.
   * Same-named token lines without a printing can't be told apart, so each becomes
   * its own placeholder for the user to fill in.
   */
  const resolve = useCallback(async (entries: Entry[], pool: Record<string, Card>) => {
    const refOf = (e: Entry) => (e.set && e.cn ? `print:${e.set}|${e.cn}`.toLowerCase() : e.key);
    const printIdx = new Map<string, Card>();
    for (const c of Object.values(pool)) if (c.set && c.cn && !c.isCustom) printIdx.set(`print:${c.set}|${c.cn}`.toLowerCase(), c);

    const resolved = new Map<string, Card>();
    const reqs: LookupRequest[] = [];
    for (const e of entries) {
      const ref = refOf(e);
      if (resolved.has(ref) || reqs.some((r) => r.ref === ref)) continue;
      const known = e.set && e.cn ? printIdx.get(ref) : pool[e.key];
      if (known && known.typeLine !== 'Unknown') resolved.set(ref, known);
      else reqs.push({ ref, name: e.name, set: e.set, cn: e.cn });
    }

    let notFound: LookupRequest[] = [];
    if (reqs.length) {
      const id = toast.loading(`Looking up ${reqs.length} card${reqs.length > 1 ? 's' : ''} on Scryfall…`);
      try {
        const r = await lookupCards(reqs, (d, t) => toast.loading(`Looking up cards on Scryfall… ${d}/${t}`, { id }));
        for (const [ref, card] of r.found) resolved.set(ref, card);
        notFound = r.notFound;
        toast.dismiss(id);
      } catch (e: any) {
        toast.error(`Scryfall lookup failed: ${e.message ?? e}`, { id });
        notFound = reqs;
      }
    }

    const nameOnlyLines = new Map<string, number>();
    for (const e of entries) if (!(e.set && e.cn)) nameOnlyLines.set(e.key, (nameOnlyLines.get(e.key) ?? 0) + 1);

    const newCards: Record<string, Card> = {};
    const ambiguous = new Set<string>();
    const guessedTokens = new Set<string>();
    const variantN = new Map<string, number>();
    const out: Entry[] = [];
    for (const e of entries) {
      const ref = refOf(e);
      const c = resolved.get(ref);
      const nameOnly = !(e.set && e.cn);
      if (nameOnly && !e.key.startsWith('token:') && (nameOnlyLines.get(e.key) ?? 0) > 1 && (!c || c.isToken)) {
        const n = (variantN.get(e.key) ?? 0) + 1;
        variantN.set(e.key, n);
        const base = (c?.name ?? e.name).replace(/\s+token$/i, '');
        const vkey = `token:${normName(base)}|unknown ${n}`;
        const ph = makePlaceholder(base, vkey, c?.typeLine ?? `Token Creature — ${base}`);
        ph.isToken = true;
        newCards[vkey] = ph;
        ambiguous.add(base);
        out.push({ ...e, key: vkey, name: base });
        continue;
      }
      if (c) {
        if (nameOnly && c.isToken && !c.isCustom) guessedTokens.add(c.name);
        const existing = pool[c.key];
        if (!existing || existing.typeLine === 'Unknown' || !existing.isCustom) newCards[c.key] = c;
        out.push({ ...e, key: c.key, name: c.name });
      } else {
        if (!pool[e.key]) newCards[e.key] = makePlaceholder(e.name, e.key);
        out.push(e);
      }
    }

    if (ambiguous.size) {
      toast.warning(`Several different "${[...ambiguous].join('", "')}" tokens`, {
        description: 'The list doesn\'t say which version each line is, so they were kept apart. Tap each red one to set its stats — or in Moxfield use Export → "Copy for Moxfield" and paste that instead; it fills them in automatically.',
        duration: 10000,
      });
    }
    if (guessedTokens.size) {
      toast.info(`Token looked up by name only: ${[...guessedTokens].join(', ')}`, {
        description: 'Scryfall has several versions of some tokens. Check its stats, or use set codes for the exact one.',
        duration: 10000,
      });
    }
    if (notFound.length) {
      const names = notFound.map((r) => r.name);
      toast.warning(`${names.length} card${names.length > 1 ? 's' : ''} not found on Scryfall`, {
        description: names.slice(0, 6).join(', ') + (names.length > 6 ? '…' : '') + ' — click it to enter its stats as a custom card.',
        duration: 8000,
      });
    }
    return { entries: mergeEntries(out), newCards };
  }, []);

  const createDeck = useCallback(
    async (name: string, kind: DeckKind, list: string) => {
      const { entries, tokens } = parseDecklist(list);
      const pool = { ...dbRef.current.cards };
      for (const t of tokens) if (!pool[t.key] || pool[t.key].typeLine === 'Unknown') pool[t.key] = t;
      const r = await resolve(entries, pool);
      const now = Date.now();
      const deck: Deck = { id: uid(), name: name || 'Untitled deck', kind, entries: r.entries, createdAt: now, updatedAt: now };
      mutate((d) => ({ ...d, cards: { ...d.cards, ...newTokens(tokens, d.cards), ...r.newCards }, decks: [...d.decks, deck] }));
      return deck;
    },
    [mutate, resolve],
  );

  const updateDeckList = useCallback(
    async (id: string, list: string) => {
      const { entries, tokens } = parseDecklist(list);
      const pool = { ...dbRef.current.cards };
      for (const t of tokens) if (!pool[t.key] || pool[t.key].typeLine === 'Unknown') pool[t.key] = t;
      const r = await resolve(entries, pool);
      mutate((d) => ({
        ...d,
        cards: { ...d.cards, ...newTokens(tokens, d.cards), ...r.newCards },
        decks: d.decks.map((x) => (x.id === id ? { ...x, entries: r.entries, updatedAt: Date.now() } : x)),
      }));
    },
    [mutate, resolve],
  );

  const patchDeck = useCallback((id: string, patch: Partial<Deck>) => mutate((d) => ({ ...d, decks: d.decks.map((x) => (x.id === id ? { ...x, ...patch, updatedAt: Date.now() } : x)) })), [mutate]);
  const deleteDeck = useCallback((id: string) => mutate((d) => ({ ...d, decks: d.decks.filter((x) => x.id !== id) })), [mutate]);
  const duplicateDeck = useCallback(
    (id: string) =>
      mutate((d) => {
        const src = d.decks.find((x) => x.id === id);
        if (!src) return d;
        const i = d.decks.indexOf(src);
        const copy = { ...src, id: uid(), name: src.name + ' (copy)', entries: src.entries.map((e) => ({ ...e })), createdAt: Date.now(), updatedAt: Date.now() };
        const decks = [...d.decks];
        decks.splice(i + 1, 0, copy);
        return { ...d, decks };
      }),
    [mutate],
  );
  const moveDeck = useCallback(
    (id: string, dir: -1 | 1) =>
      mutate((d) => {
        const decks = [...d.decks];
        const i = decks.findIndex((x) => x.id === id);
        const j = i + dir;
        if (i < 0 || j < 0 || j >= decks.length) return d;
        [decks[i], decks[j]] = [decks[j], decks[i]];
        return { ...d, decks };
      }),
    [mutate],
  );

  const upsertCard = useCallback(
    (c: Card, renameFrom?: string, onlyDeck?: string) =>
      mutate((d) => {
        const cards = { ...d.cards, [c.key]: { ...c, updatedAt: Date.now() } };
        let decks = d.decks;
        if (renameFrom && renameFrom !== c.key) {
          const inScope = (x: Deck) => !onlyDeck || x.id === onlyDeck;
          decks = d.decks.map((x) => (inScope(x) && x.entries.some((e) => e.key === renameFrom) ? { ...x, entries: mergeEntries(x.entries.map((e) => (e.key === renameFrom ? { ...e, key: c.key, name: c.name, set: undefined, cn: undefined } : e))) } : x));
          // keep the original if another deck still uses it
          if (!decks.some((x) => x.entries.some((e) => e.key === renameFrom))) delete cards[renameFrom];
        }
        return { ...d, cards, decks };
      }),
    [mutate],
  );

  const addToDeck = useCallback((deckId: string, entries: Entry[]) => mutate((d) => ({ ...d, decks: d.decks.map((x) => (x.id === deckId ? { ...x, entries: mergeEntries([...x.entries, ...entries]), updatedAt: Date.now() } : x)) })), [mutate]);
  const patchCard = useCallback((key: string, p: Partial<Card>) => mutate((d) => (d.cards[key] ? { ...d, cards: { ...d.cards, [key]: { ...d.cards[key], ...p } } } : d)), [mutate]);

  const deleteCard = useCallback(
    (key: string) =>
      mutate((d) => {
        const cards = { ...d.cards };
        const old = cards[key];
        if (old) cards[key] = makePlaceholder(old.name, key);
        return { ...d, cards };
      }),
    [mutate],
  );

  const revertCard = useCallback(
    async (key: string) => {
      const c = dbRef.current.cards[key];
      if (!c) return;
      const id = toast.loading(`Getting the Scryfall version of ${c.name}…`);
      try {
        const r = await lookupCards([{ ref: 'x', name: c.name, set: c.set, cn: c.cn }]);
        const fresh = r.found.get('x');
        if (!fresh) throw new Error('not found');
        mutate((d) => {
          const cards = { ...d.cards };
          delete cards[key];
          cards[fresh.key] = fresh;
          const decks = fresh.key === key ? d.decks : d.decks.map((x) => ({ ...x, entries: mergeEntries(x.entries.map((e) => (e.key === key ? { ...e, key: fresh.key, name: fresh.name } : e))) }));
          return { ...d, cards, decks };
        });
        toast.success(`${fresh.name} is back to the Scryfall version`, { id });
      } catch (e: any) {
        toast.error(`Couldn't revert: ${e.message ?? e}`, { id });
      }
    },
    [mutate],
  );

  const setOverride = useCallback((key: string, ov: TagOverride) => mutate((d) => ({ ...d, overrides: { ...d.overrides, [key]: ov } })), [mutate]);
  const updateSettings = useCallback((p: Partial<Settings>) => mutate((d) => ({ ...d, settings: { ...d.settings, ...p } })), [mutate]);

  const refreshCards = useCallback(
    async (keys?: string[]) => {
      const d = dbRef.current;
      const target = (keys ?? Object.keys(d.cards)).map((k) => d.cards[k]).filter((c) => c && !c.isCustom);
      if (!target.length) return;
      const id = toast.loading(`Refreshing ${target.length} cards from Scryfall…`);
      try {
        const r = await lookupNames(target.map((c) => c.name), (x, t) => toast.loading(`Refreshing… ${x}/${t}`, { id }));
        mutate((dd) => {
          const cards = { ...dd.cards };
          for (const c of r.found.values()) cards[c.key] = c;
          return { ...dd, cards };
        });
        toast.success(`Refreshed ${r.found.size} cards`, { id });
      } catch (e: any) {
        toast.error(`Refresh failed: ${e.message ?? e}`, { id });
      }
    },
    [mutate],
  );

  const replaceDB = useCallback((n: DB) => setDb(migrate(n)), []);

  const linkFile = useCallback(async () => {
    const w = window as any;
    if (!w.showSaveFilePicker) {
      toast.error('This browser cannot save to a file directly. Use Export instead (Chrome or Edge can).');
      return;
    }
    try {
      const handle = await w.showSaveFilePicker({ suggestedName: 'deckboard-data.json', types: [{ description: 'Deckboard data', accept: { 'application/json': ['.json'] } }] });
      await set(FH_KEY, handle);
      setFh(handle);
      setSaveState('saving');
      setDb((d) => ({ ...d })); // trigger save
      toast.success(`Auto-saving to ${handle.name}`);
    } catch {
      /* cancelled */
    }
  }, []);

  const openFile = useCallback(async () => {
    const w = window as any;
    if (!w.showOpenFilePicker) {
      toast.error('Use Import instead — this browser cannot link files.');
      return;
    }
    try {
      const [handle] = await w.showOpenFilePicker({ types: [{ description: 'Deckboard data', accept: { 'application/json': ['.json'] } }] });
      await handle.requestPermission?.({ mode: 'readwrite' });
      const txt = await (await handle.getFile()).text();
      const data = migrate(JSON.parse(txt));
      await set(FH_KEY, handle);
      setFh(handle);
      setDb(data);
      setSaveState('saved');
      toast.success(`Opened ${handle.name} — changes auto-save to it`);
    } catch (e: any) {
      if (e?.name !== 'AbortError') toast.error('Could not open that file');
    }
  }, []);

  const regrantFile = useCallback(async () => {
    if (!fh) return;
    const p = await fh.requestPermission?.({ mode: 'readwrite' });
    if (p === 'granted') {
      try {
        const txt = await (await fh.getFile()).text();
        if (txt.trim()) {
          const fromFile = migrate(JSON.parse(txt));
          if (((fromFile as any).savedAt ?? 0) > ((dbRef.current as any).savedAt ?? 0)) setDb(fromFile);
          else setDb((d) => ({ ...d }));
        } else setDb((d) => ({ ...d }));
      } catch {
        setDb((d) => ({ ...d }));
      }
      setSaveState('saving');
    }
  }, [fh]);

  const unlinkFile = useCallback(async () => {
    await set(FH_KEY, undefined);
    setFh(null);
    setSaveState('saved');
  }, []);

  const stats = useMemo(() => {
    const m = new Map<string, DeckStats>();
    for (const d of db.decks) m.set(d.id, deckStats(d, db));
    return m;
  }, [db]);
  const scores = useMemo(() => scaledScores(stats, db.decks, db.settings), [stats, db.decks, db.settings]);
  // handy for checking the model from the browser console
  (window as unknown as { __deckboard: unknown }).__deckboard = { db, stats, scores, invented: INVENTED.map((c) => ({ n: c.name, m: c.mech, a: c.art })), tags: (key: string) => (db.cards[key] ? cardTags(db.cards[key], db.overrides[key]) : []), patchDeck: readOnly ? undefined : (id: string, p: Partial<Deck>) => mutate((d) => ({ ...d, decks: d.decks.map((x) => (x.id === id ? { ...x, ...p, updatedAt: Date.now() } : x)) })) };

  const value: Store = {
    db, ready, stats, scores, fileName: fh?.name ?? null, saveState, cloud, viewer, readOnly, preview, setPreview,
    createDeck, updateDeckList, patchDeck, deleteDeck, duplicateDeck, moveDeck, upsertCard, patchCard, addToDeck, deleteCard, setOverride, revertCard,
    updateSettings, refreshCards, replaceDB, linkFile, openFile, regrantFile, unlinkFile,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** UI prefs persisted in localStorage */
export function usePref<T>(key: string, init: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try {
      const s = localStorage.getItem('deckboard:pref:' + key);
      return s != null ? JSON.parse(s) : init;
    } catch {
      return init;
    }
  });
  const save = useCallback(
    (nv: T) => {
      setV(nv);
      try {
        localStorage.setItem('deckboard:pref:' + key, JSON.stringify(nv));
      } catch {
        /* ignore */
      }
    },
    [key],
  );
  return [v, save];
}
