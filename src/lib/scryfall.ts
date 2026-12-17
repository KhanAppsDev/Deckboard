import type { Card } from './types';
import { cardKeyFor, normName, splitTypeLine } from './cardutil';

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
export function sfFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const run = async () => {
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
        return r;
      } catch (e: any) {
        if (e?.name === 'AbortError' || attempt >= 4) throw attempt >= 4 ? new Error('Scryfall is busy right now (rate limited). Try again in a minute.') : e;
        await wait(1500 * 2 ** attempt, signal);
      }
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
  const unique = [...new Map(reqs.map((r) => [r.ref, r])).values()];
  const found = new Map<string, Card>();
  const notFound: LookupRequest[] = [];
  for (let i = 0; i < unique.length; i += 75) {
    const batch = unique.slice(i, i + 75);
    const res = await sfFetch(`${API}/cards/collection`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        identifiers: batch.map((r) => (r.set && r.cn ? { set: r.set, collector_number: r.cn } : { name: r.name.split('//')[0].trim() })),
      }),
    });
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
    onProgress?.(Math.min(i + 75, unique.length), unique.length);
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
  const r = await fetch(`${API}/cards/autocomplete?q=${encodeURIComponent(q)}`);
  if (!r.ok) return [];
  return (await r.json()).data ?? [];
}

export const symbolUrl = (sym: string) => `https://svgs.scryfall.io/card-symbols/${sym.replace('/', '')}.svg`;
