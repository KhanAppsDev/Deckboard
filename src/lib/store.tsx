import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { get, set } from 'idb-keyval';
import { toast } from 'sonner';
import type { Card, DB, Deck, DeckKind, Entry, Settings, TagOverride } from './types';
import { defaultTagWeights, deckStats, scaledScores, type DeckStats } from './analysis';
import { parseDecklist } from './parse';
import { lookupNames } from './scryfall';
import { makePlaceholder, normName } from './cardutil';

const DB_KEY = 'deckboard:db';
const FH_KEY = 'deckboard:filehandle';

export const defaultSettings = (): Settings => ({
  tagWeights: defaultTagWeights(),
  hordeEvasionWeight: 1,
  hordeExtraKeywords: [],
  scoreScale: 'relative',
  hoverSize: 260,
});

const emptyDB = (): DB => ({ version: 1, decks: [], cards: {}, overrides: {}, settings: defaultSettings() });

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
  createDeck: (name: string, kind: DeckKind, list: string) => Promise<Deck>;
  updateDeckList: (id: string, list: string) => Promise<void>;
  patchDeck: (id: string, patch: Partial<Deck>) => void;
  deleteDeck: (id: string) => void;
  duplicateDeck: (id: string) => void;
  moveDeck: (id: string, dir: -1 | 1) => void;
  upsertCard: (c: Card, renameFrom?: string) => void;
  deleteCard: (key: string) => void;
  setOverride: (key: string, ov: TagOverride) => void;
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
  return {
    ...base,
    ...raw,
    settings: { ...base.settings, ...(raw.settings ?? {}), tagWeights: { ...base.settings.tagWeights, ...(raw.settings?.tagWeights ?? {}) } },
  };
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [db, setDb] = useState<DB>(emptyDB);
  const [ready, setReady] = useState(false);
  const [fh, setFh] = useState<FileHandle | null>(null);
  const [saveState, setSaveState] = useState<Store['saveState']>('saved');
  const dbRef = useRef(db);
  dbRef.current = db;

  // load
  useEffect(() => {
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
    if (!ready) return;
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

  const mutate = useCallback((fn: (d: DB) => DB) => setDb((d) => fn(d)), []);

  /** Look up any entry keys not in the card pool; returns new cards + entry key remaps (fuzzy fixes). */
  const resolve = useCallback(async (entries: Entry[], pool: Record<string, Card>) => {
    const missing = entries.filter((e) => !pool[e.key] || pool[e.key].typeLine === 'Unknown').map((e) => e.name);
    const newCards: Record<string, Card> = {};
    const remap = new Map<string, Card>();
    let notFound: string[] = [];
    if (missing.length) {
      const id = toast.loading(`Looking up ${missing.length} card${missing.length > 1 ? 's' : ''} on Scryfall…`);
      try {
        const r = await lookupNames(missing, (d, t) => toast.loading(`Looking up cards on Scryfall… ${d}/${t}`, { id }));
        for (const [reqKey, card] of r.found) {
          newCards[card.key] = card;
          remap.set(reqKey, card);
        }
        notFound = r.notFound;
        toast.dismiss(id);
      } catch (e: any) {
        toast.error(`Scryfall lookup failed: ${e.message ?? e}`, { id });
        notFound = missing;
      }
    }
    for (const n of notFound) {
      const k = normName(n);
      if (!pool[k]) newCards[k] = makePlaceholder(n);
    }
    const fixed = entries.map((e) => {
      const c = remap.get(e.key);
      return c && c.key !== e.key ? { ...e, key: c.key, name: c.name } : c ? { ...e, name: c.name } : e;
    });
    if (notFound.length) {
      toast.warning(`${notFound.length} card${notFound.length > 1 ? 's' : ''} not found on Scryfall`, {
        description: notFound.slice(0, 6).join(', ') + (notFound.length > 6 ? '…' : '') + ' — open the card to enter its stats as a custom card.',
        duration: 8000,
      });
    }
    return { entries: fixed, newCards };
  }, []);

  const createDeck = useCallback(
    async (name: string, kind: DeckKind, list: string) => {
      const { entries, tokens } = parseDecklist(list);
      const pool = { ...dbRef.current.cards };
      for (const t of tokens) if (!pool[t.key] || !pool[t.key].isCustom) pool[t.key] = t;
      const r = await resolve(entries, pool);
      const now = Date.now();
      const deck: Deck = { id: uid(), name: name || 'Untitled deck', kind, entries: r.entries, createdAt: now, updatedAt: now };
      mutate((d) => ({ ...d, cards: { ...d.cards, ...Object.fromEntries(tokens.map((t) => [t.key, d.cards[t.key]?.isCustom && !d.cards[t.key].isToken ? d.cards[t.key] : t])), ...r.newCards }, decks: [...d.decks, deck] }));
      return deck;
    },
    [mutate, resolve],
  );

  const updateDeckList = useCallback(
    async (id: string, list: string) => {
      const { entries, tokens } = parseDecklist(list);
      const pool = { ...dbRef.current.cards };
      for (const t of tokens) pool[t.key] = t;
      const r = await resolve(entries, pool);
      mutate((d) => ({
        ...d,
        cards: { ...d.cards, ...Object.fromEntries(tokens.map((t) => [t.key, t])), ...r.newCards },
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
    (c: Card, renameFrom?: string) =>
      mutate((d) => {
        const cards = { ...d.cards, [c.key]: { ...c, updatedAt: Date.now() } };
        let decks = d.decks;
        if (renameFrom && renameFrom !== c.key) {
          delete cards[renameFrom];
          decks = d.decks.map((x) => ({ ...x, entries: x.entries.map((e) => (e.key === renameFrom ? { ...e, key: c.key, name: c.name } : e)) }));
        }
        return { ...d, cards, decks };
      }),
    [mutate],
  );

  const deleteCard = useCallback(
    (key: string) =>
      mutate((d) => {
        const cards = { ...d.cards };
        const old = cards[key];
        if (old) cards[key] = makePlaceholder(old.name);
        return { ...d, cards };
      }),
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

  const value: Store = {
    db, ready, stats, scores, fileName: fh?.name ?? null, saveState,
    createDeck, updateDeckList, patchDeck, deleteDeck, duplicateDeck, moveDeck, upsertCard, deleteCard, setOverride,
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
