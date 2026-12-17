import type { Card } from './types';
import { cardKeyFor, normName, splitTypeLine } from './cardutil';
import { localAutocomplete, localByName } from './localcards';

/* eslint-disable @typescript-eslint/no-explicit-any */
const API = 'https://api.scryfall.com';

/**
 * Every Scryfall request goes through here: one at a time, at most about two a second, and retried
 * when Scryfall pushes back (it rate-limits bursts of searches; a blocked request shows up as "Load failed").
 */
let chain: Promise<unknown> = Promise.resolve();
let last = 0;
const GAP = 520;
const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((res, rej) => {
    const t = setTimeout(res, ms);
    signal?.addEventListener('abort', () => (clearTimeout(t), rej(new DOMException('Aborted', 'AbortError'))), { once: true });
  });
/* ---------- the backup: every Scryfall answer is kept on this device ---------- */
// Trimmed to the fields the site uses, in IndexedDB. Fresh answers (under a week old) are used without asking
// Scryfall at all; older ones are used whenever Scryfall is down or rate-limiting.
const FRESH_MS = 7 * 24 * 3600 * 1000;
let dbP: Promise<IDBDatabase | null> | null = null;
function idb(): Promise<IDBDatabase | null> {
  return (dbP ??= new Promise((res) => {
    try {
      const r = indexedDB.open('deckboard-scryfall', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('resp');
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
    } catch {
      res(null);
    }
  }));
}
type Saved = { t: number; status: number; body: string };
async function cacheGet(k: string): Promise<Saved | undefined> {
  const d = await idb();
  if (!d) return undefined;
  return new Promise((res) => {
    const q = d.transaction('resp').objectStore('resp').get(k);
    q.onsuccess = () => res(q.result as Saved | undefined);
    q.onerror = () => res(undefined);
  });
}
async function cachePut(k: string, v: Saved) {
  const d = await idb();
  if (!d) return;
  try {
    d.transaction('resp', 'readwrite').objectStore('resp').put(v, k);
  } catch {
    /* storage full: skip */
  }
}
/** How many Scryfall answers are saved, and about how big they are. */
export async function cacheStats(): Promise<{ n: number; mb: number; oldest?: number }> {
  const d = await idb();
  if (!d) return { n: 0, mb: 0 };
  return new Promise((res) => {
    let n = 0, bytes = 0, oldest: number | undefined;
    const c = d.transaction('resp').objectStore('resp').openCursor();
    c.onsuccess = () => {
      const cur = c.result;
      if (!cur) return res({ n, mb: bytes / 1e6, oldest });
      const v = cur.value as Saved;
      n++;
      bytes += v.body.length;
      oldest = Math.min(oldest ?? v.t, v.t);
      cur.continue();
    };
    c.onerror = () => res({ n, mb: bytes / 1e6, oldest });
  });
}
export async function clearCache() {
  const d = await idb();
  if (d) d.transaction('resp', 'readwrite').objectStore('resp').clear();
}
const pick = (o: any, keys: string[]) => Object.fromEntries(keys.filter((k) => o?.[k] !== undefined).map((k) => [k, o[k]]));
const IMG = ['small', 'normal', 'art_crop'];
const FACE = ['name', 'mana_cost', 'type_line', 'oracle_text', 'colors', 'power', 'toughness', 'loyalty'];
const CARD = ['object', 'id', 'name', 'mana_cost', 'cmc', 'type_line', 'oracle_text', 'power', 'toughness', 'loyalty', 'colors', 'color_identity', 'keywords', 'layout', 'rarity', 'set', 'collector_number', 'scryfall_uri'];
function trimCard(c: any) {
  const out: any = pick(c, CARD);
  if (c.image_uris) out.image_uris = pick(c.image_uris, IMG);
  if (c.card_faces) out.card_faces = c.card_faces.map((f: any) => ({ ...pick(f, FACE), ...(f.image_uris ? { image_uris: pick(f.image_uris, IMG) } : {}) }));
  return out;
}
function trim(j: any) {
  if (j?.object === 'card') return trimCard(j);
  if (Array.isArray(j?.data) && j.data[0]?.object === 'card') return { ...j, data: j.data.map(trimCard) };
  return j;
}
const saved = (v: Saved) => new Response(v.body, { status: v.status, headers: { 'content-type': 'application/json', 'x-deckboard-cache': String(v.t) } });
/** The shared copy in your cloud database (set by cloud.ts when you're signed in), so every device benefits. */
export interface RemoteCache {
  get(key: string): Promise<Saved | undefined>;
  put(key: string, v: Saved): Promise<void>;
}
let remote: RemoteCache | null = null;
export const setRemoteCache = (r: RemoteCache | null) => void (remote = r);
export type { Saved };
/** Set when the last answer came from the saved copy because Scryfall wasn't answering. */
export let usedBackup = false;

export function sfFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const key = `${init.method ?? 'GET'} ${url} ${typeof init.body === 'string' ? init.body : ''}`;
  const live = async (): Promise<Response> => {
    const signal = init.signal ?? undefined;
    for (let attempt = 0; ; attempt++) {
      await wait(Math.max(0, last + GAP - Date.now()), signal);
      last = Date.now();
      try {
        const r = await fetch(url, init);
        if ((r.status === 429 || r.status >= 500) && attempt < 4) {
          await wait(1500 * 2 ** attempt, signal);
          continue;
        }
        if (r.ok || r.status === 404) {
          const body = JSON.stringify(trim(await r.json().catch(() => ({}))));
          void cachePut(key, { t: Date.now(), status: r.status, body });
          void remote?.put(key, { t: Date.now(), status: r.status, body }).catch(() => undefined);
          return saved({ t: Date.now(), status: r.status, body });
        }
        return r;
      } catch (e: any) {
        if (e?.name === 'AbortError') throw e;
        if (attempt >= 4) throw new Error('Scryfall is busy right now (rate limited), and this search was never saved. Try again in a minute.');
        await wait(1500 * 2 ** attempt, signal);
      }
    }
  };
  const run = async (): Promise<Response> => {
    let hit = await cacheGet(key);
    if (hit && Date.now() - hit.t < FRESH_MS) return saved(hit);
    // another device may have asked already: the cloud copy
    const far = remote ? await remote.get(key).catch(() => undefined) : undefined;
    if (far && (!hit || far.t > hit.t)) {
      void cachePut(key, far);
      hit = far;
      if (Date.now() - far.t < FRESH_MS) return saved(far);
    }
    try {
      const r = await live();
      if (!r.ok && r.status !== 404 && hit) return (usedBackup = true), saved(hit);
      return r;
    } catch (e: any) {
      if (hit && e?.name !== 'AbortError') return (usedBackup = true), saved(hit);
      throw e;
    }
  };
  const p = chain.then(run, run);
  chain = p.catch(() => undefined);
  return p;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function fromScryfall(sc: any): Card {
  const faces: any[] = sc.card_faces ?? [];
  const front = faces[0] ?? sc;
  const typeLine: string = sc.type_line ?? front.type_line ?? '';
  const { types, subtypes, supertypes } = splitTypeLine(front.type_line ?? typeLine);
  const imgs = sc.image_uris ?? front.image_uris ?? {};
  const oracle = faces.length
    ? faces.map((f) => `${f.name}${f.mana_cost ? ' ' + f.mana_cost : ''}\n${f.type_line ?? ''}\n${f.oracle_text ?? ''}`).join('\n—\n')
    : sc.oracle_text ?? '';
  const card: Card = {
    key: '',
    name: sc.name,
    manaCost: sc.mana_cost ?? front.mana_cost ?? '',
    cmc: sc.cmc ?? 0,
    typeLine,
    types,
    subtypes,
    supertypes,
    power: front.power ?? sc.power,
    toughness: front.toughness ?? sc.toughness,
    loyalty: front.loyalty ?? sc.loyalty,
    oracle,
    keywords: (sc.keywords ?? []).map((k: string) => k.toLowerCase()),
    colors: sc.colors ?? front.colors ?? [],
    colorIdentity: sc.color_identity ?? [],
    imageSmall: imgs.small,
    imageNormal: imgs.normal,
    imageArt: imgs.art_crop,
    scryfallUri: sc.scryfall_uri,
    isCustom: false,
    isToken: /token/i.test(sc.layout ?? '') || /^token\b/i.test(typeLine),
    set: sc.set,
    cn: sc.collector_number,
    rarity: sc.rarity,
    updatedAt: Date.now(),
  };
  card.key = cardKeyFor(card);
  return card;
}

export interface LookupRequest {
  ref: string; // caller's id for this request
  name: string;
  set?: string;
  cn?: string;
}

export interface LookupResult {
  found: Map<string, Card>; // ref -> card
  notFound: LookupRequest[];
}

/** Batch lookup through /cards/collection (75 per request). Exact printings (set + number) when given. */
export async function lookupCards(reqs: LookupRequest[], onProgress?: (done: number, total: number) => void): Promise<LookupResult> {
  const all = [...new Map(reqs.map((r) => [r.ref, r])).values()];
  const found = new Map<string, Card>();
  const notFound: LookupRequest[] = [];
  // the site's own copy answers name lookups; Scryfall is only asked for exact printings (set + number)
  const unique: LookupRequest[] = [];
  for (const r of all) {
    const local = r.set && r.cn ? undefined : await localByName(r.name).catch(() => undefined);
    if (local) found.set(r.ref, fromScryfall(local));
    else unique.push(r);
  }
  if (all.length) onProgress?.(found.size, all.length);
  for (let i = 0; i < unique.length; i += 75) {
    const batch = unique.slice(i, i + 75);
    const res = await sfFetch(`${API}/cards/collection`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        identifiers: batch.map((r) => (r.set && r.cn ? { set: r.set, collector_number: r.cn } : { name: r.name.split('//')[0].trim() })),
      }),
    }).catch(() => null);
    if (!res || !res.ok) {
      // Scryfall down: the same cards from the site's copy (its usual printing, not the exact one)
      for (const r of batch) {
        const local = await localByName(r.name).catch(() => undefined);
        if (local) found.set(r.ref, fromScryfall(local));
        else notFound.push(r);
      }
      continue;
    }
    if (!res.ok) throw new Error(`Scryfall returned ${res.status}`);
    const json = await res.json();
    const byName = new Map<string, any>();
    const byPrint = new Map<string, any>();
    for (const sc of json.data ?? []) {
      byPrint.set(`${sc.set}|${sc.collector_number}`.toLowerCase(), sc);
      if (!byName.has(normName(sc.name))) byName.set(normName(sc.name), sc);
      if (!byName.has(normName(sc.name.split('//')[0]))) byName.set(normName(sc.name.split('//')[0]), sc);
      for (const f of sc.card_faces ?? []) if (!byName.has(normName(f.name))) byName.set(normName(f.name), sc);
    }
    for (const r of batch) {
      const sc = r.set && r.cn ? byPrint.get(`${r.set}|${r.cn}`.toLowerCase()) : byName.get(normName(r.name)) ?? byName.get(normName(r.name.split('//')[0]));
      if (sc) found.set(r.ref, fromScryfall(sc));
      else notFound.push(r);
    }
    onProgress?.(found.size + notFound.length, all.length);
    if (i + 75 < unique.length) await sleep(120);
  }
  // retry misses by fuzzy name (one at a time, politely)
  const stillMissing: LookupRequest[] = [];
  for (const r of notFound) {
    try {
      const resp = await sfFetch(`${API}/cards/named?fuzzy=${encodeURIComponent(r.name)}`);
      if (resp.ok) found.set(r.ref, fromScryfall(await resp.json()));
      else stillMissing.push(r);
    } catch {
      stillMissing.push(r);
    }
    await sleep(110);
  }
  return { found, notFound: stillMissing };
}

/** Name-only convenience wrapper (used for refreshing cards). */
export async function lookupNames(names: string[], onProgress?: (done: number, total: number) => void) {
  const r = await lookupCards(names.map((n) => ({ ref: normName(n), name: n })), onProgress);
  return { found: r.found, notFound: r.notFound.map((x) => x.name) };
}

export async function autocomplete(q: string): Promise<string[]> {
  if (q.length < 2) return [];
  const local = await localAutocomplete(q).catch(() => null);
  if (local) return local;
  const r = await fetch(`${API}/cards/autocomplete?q=${encodeURIComponent(q)}`);
  if (!r.ok) return [];
  return (await r.json()).data ?? [];
}

export const symbolUrl = (sym: string) => `https://svgs.scryfall.io/card-symbols/${sym.replace('/', '')}.svg`;
