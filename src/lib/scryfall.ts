import type { Card } from './types';
import { normName, splitTypeLine } from './cardutil';

/* eslint-disable @typescript-eslint/no-explicit-any */
const API = 'https://api.scryfall.com';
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
  return {
    key: normName(sc.name),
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
    scryfallUri: sc.scryfall_uri,
    isCustom: false,
    isToken: /token/i.test(sc.layout ?? '') || typeLine.startsWith('Token'),
    set: sc.set,
    rarity: sc.rarity,
    updatedAt: Date.now(),
  };
}

export interface LookupResult {
  found: Map<string, Card>; // requested key -> card
  notFound: string[]; // requested names
}

/** Batch lookup through /cards/collection (75 per request). */
export async function lookupNames(names: string[], onProgress?: (done: number, total: number) => void): Promise<LookupResult> {
  const unique = [...new Map(names.map((n) => [normName(n), n])).values()];
  const found = new Map<string, Card>();
  const notFound: string[] = [];
  for (let i = 0; i < unique.length; i += 75) {
    const batch = unique.slice(i, i + 75);
    const res = await fetch(`${API}/cards/collection`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ identifiers: batch.map((name) => ({ name: name.split('//')[0].trim() })) }),
    });
    if (!res.ok) throw new Error(`Scryfall returned ${res.status}`);
    const json = await res.json();
    const byFront = new Map<string, any>();
    for (const sc of json.data ?? []) {
      byFront.set(normName(sc.name), sc);
      byFront.set(normName(sc.name.split('//')[0]), sc);
      for (const f of sc.card_faces ?? []) byFront.set(normName(f.name), sc);
    }
    for (const name of batch) {
      const k = normName(name);
      const sc = byFront.get(k) ?? byFront.get(normName(name.split('//')[0]));
      if (sc) found.set(k, fromScryfall(sc));
      else notFound.push(name);
    }
    onProgress?.(Math.min(i + 75, unique.length), unique.length);
    if (i + 75 < unique.length) await sleep(120);
  }
  // fuzzy retry for misses (one at a time, polite)
  const stillMissing: string[] = [];
  for (const name of notFound) {
    try {
      const r = await fetch(`${API}/cards/named?fuzzy=${encodeURIComponent(name)}`);
      if (r.ok) {
        found.set(normName(name), fromScryfall(await r.json()));
      } else stillMissing.push(name);
    } catch {
      stillMissing.push(name);
    }
    await sleep(110);
  }
  return { found, notFound: stillMissing };
}

export async function autocomplete(q: string): Promise<string[]> {
  if (q.length < 2) return [];
  const r = await fetch(`${API}/cards/autocomplete?q=${encodeURIComponent(q)}`);
  if (!r.ok) return [];
  return (await r.json()).data ?? [];
}

export const symbolUrl = (sym: string) => `https://svgs.scryfall.io/card-symbols/${sym.replace('/', '')}.svg`;
