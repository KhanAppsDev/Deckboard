/**
 * The site's own copy of Scryfall's card data (from the weekly bulk export, see scripts/bulk.mjs),
 * and a small search engine that answers Scryfall-style queries against it. Brainstorm asks here first,
 * so Scryfall itself only hears from us for what bulk data doesn't have (art tags, oracle tags).
 */
import { get as idbGet, set as idbSet } from 'idb-keyval';

const BASE = (import.meta as any).env?.BASE_URL ?? '/';
const IMG = (size: string, path?: string) => (path ? `https://cards.scryfall.io/${size}/${path}` : undefined);

type Compact = {
  id: string; n: string; m?: string; v?: number; t?: string; o?: string; p?: string; d?: string; l?: string; c?: string[]; ci?: string[];
  k?: string[]; y?: string; r?: string; s?: string; cn?: string; e?: number; i?: string; f?: string;
  cf?: { n: string; m?: string; t?: string; o?: string; c?: string[]; p?: string; d?: string; l?: string; i?: string; f?: string }[];
};
/** a card as Scryfall would send it (what fromScryfall expects), plus lowercase text for searching */
export interface Local {
  sc: any;
  name: string;
  type: string;
  text: string;
  flavor: string;
  kw: string[];
  colors: string[];
  ci: string[];
  rank: number;
}

function expand(x: Compact): Local {
  const imgs = (p?: string) => (p ? { small: IMG('small', p), normal: IMG('normal', p), art_crop: IMG('art_crop', p) } : undefined);
  const sc: any = {
    object: 'card', id: x.id, name: x.n, mana_cost: x.m ?? '', cmc: x.v ?? 0, type_line: x.t ?? '', oracle_text: x.o, power: x.p, toughness: x.d, loyalty: x.l,
    colors: x.c ?? [], color_identity: x.ci ?? [], keywords: x.k ?? [], layout: x.y, rarity: x.r, set: x.s, collector_number: x.cn, edhrec_rank: x.e, flavor_text: x.f,
    image_uris: imgs(x.i), scryfall_uri: x.s && x.cn ? `https://scryfall.com/card/${x.s}/${x.cn}` : `https://scryfall.com/search?q=${encodeURIComponent('!"' + x.n + '"')}`,
    card_faces: x.cf?.map((f) => ({ name: f.n, mana_cost: f.m ?? '', type_line: f.t, oracle_text: f.o, colors: f.c, power: f.p, toughness: f.d, loyalty: f.l, flavor_text: f.f, image_uris: imgs(f.i) })),
  };
  const faces = x.cf ?? [];
  return {
    sc,
    name: x.n.toLowerCase(),
    type: [x.t, ...faces.map((f) => f.t)].filter(Boolean).join(' // ').toLowerCase(),
    text: [x.o, ...faces.map((f) => f.o)].filter(Boolean).join('\n').toLowerCase(),
    flavor: [x.f, ...faces.map((f) => f.f)].filter(Boolean).join('\n').toLowerCase(),
    kw: (x.k ?? []).map((k) => k.toLowerCase()),
    colors: x.c ?? [...new Set(faces.flatMap((f) => f.c ?? []))],
    ci: x.ci ?? [],
    rank: x.e ?? 1e9,
  };
}

let loading: Promise<Local[] | null> | null = null;
/** The card data, from this device if it has this week's copy, otherwise from the site (about 4 MB). null if unavailable. */
export function localCards(): Promise<Local[] | null> {
  return (loading ??= (async () => {
    try {
      const meta = await fetch(`${BASE}data/meta.json`, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      const saved = (await idbGet('bulk-cards').catch(() => undefined)) as { fetched: number; cards: Compact[] } | undefined;
      let cards: Compact[] | undefined;
      if (saved && (!meta || saved.fetched >= meta.fetched)) cards = saved.cards;
      else if (meta) {
        cards = await fetch(`${BASE}data/cards.json`).then((r) => (r.ok ? r.json() : undefined));
        if (cards) void idbSet('bulk-cards', { fetched: meta.fetched, cards }).catch(() => undefined);
      }
      if (!cards?.length) return null;
      return cards.map(expand).sort((a, b) => a.rank - b.rank);
    } catch {
      return null;
    }
  })());
}

/* ---------- a Scryfall query, parsed ---------- */
type Node = { and: Node[] } | { or: Node[] } | { not: Node } | { key: string; op: string; val: string; re?: RegExp };

function tokenize(q: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < q.length) {
    const ch = q[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === '(' || ch === ')') { out.push(ch); i++; continue; }
    let j = i, tok = '';
    while (j < q.length && !/[\s()]/.test(q[j])) {
      if (q[j] === '"') {
        const end = q.indexOf('"', j + 1);
        tok += q.slice(j, end < 0 ? q.length : end + 1);
        j = end < 0 ? q.length : end + 1;
      } else if (q[j] === '/' && /[:=]$/.test(tok)) {
        const end = q.indexOf('/', j + 1);
        tok += q.slice(j, end < 0 ? q.length : end + 1);
        j = end < 0 ? q.length : end + 1;
      } else tok += q[j++];
    }
    out.push(tok);
    i = j;
  }
  return out;
}

function parse(q: string): Node {
  const toks = tokenize(q);
  let pos = 0;
  const orExpr = (): Node => {
    const parts = [andExpr()];
    while (toks[pos]?.toLowerCase() === 'or') (pos++, parts.push(andExpr()));
    return parts.length === 1 ? parts[0] : { or: parts };
  };
  const andExpr = (): Node => {
    const parts: Node[] = [];
    while (pos < toks.length && toks[pos] !== ')' && toks[pos].toLowerCase() !== 'or') {
      if (toks[pos].toLowerCase() === 'and') { pos++; continue; }
      parts.push(unary());
    }
    return parts.length === 1 ? parts[0] : { and: parts };
  };
  const unary = (): Node => {
    let t = toks[pos];
    if (t === '-' || (t.startsWith('-') && t.length > 1)) {
      if (t === '-') pos++;
      else toks[pos] = t.slice(1);
      return { not: unary() };
    }
    if (t === '(') {
      pos++;
      const n = orExpr();
      if (toks[pos] === ')') pos++;
      return n;
    }
    pos++;
    const m = t.match(/^([a-z]+)(<=|>=|!=|:|=|<|>)(.*)$/i);
    if (!m) return { key: 'name', op: ':', val: unquote(t) };
    const val = m[3];
    if (/^\/.*\/$/.test(val)) {
      try {
        return { key: m[1].toLowerCase(), op: m[2], val, re: new RegExp(val.slice(1, -1), 'i') };
      } catch {
        /* fall through */
      }
    }
    return { key: m[1].toLowerCase(), op: m[2], val: unquote(val) };
  };
  return orExpr();
}
const unquote = (v: string) => (v.startsWith('"') && v.endsWith('"') && v.length >= 2 ? v.slice(1, -1) : v).toLowerCase();

const COLOR_NAMES: Record<string, string> = {
  white: 'w', blue: 'u', black: 'b', red: 'r', green: 'g', colorless: '', azorius: 'wu', dimir: 'ub', rakdos: 'br', gruul: 'rg', selesnya: 'gw', orzhov: 'wb', izzet: 'ur', golgari: 'bg', boros: 'rw', simic: 'gu',
  esper: 'wub', grixis: 'ubr', jund: 'brg', naya: 'rgw', bant: 'gwu', abzan: 'wbg', jeskai: 'urw', sultai: 'bgu', mardu: 'rwb', temur: 'gur',
};
const colorSet = (v: string) => new Set((COLOR_NAMES[v] ?? v).replace(/c/g, '').toUpperCase().split('').filter(Boolean));
function cmpSets(have: string[], op: string, want: Set<string>): boolean {
  const h = new Set(have);
  const sub = [...h].every((x) => want.has(x)), sup = [...want].every((x) => h.has(x));
  switch (op) {
    case '<=': return sub;
    case '<': return sub && h.size < want.size;
    case '>=': return sup;
    case '>': return sup && h.size > want.size;
    case '=': return sub && sup;
    case '!=': return !(sub && sup);
    default: return sup; // ':' for colors means "at least these"
  }
}
const num = (v?: string) => (v != null && /^-?\d+(\.\d+)?$/.test(v) ? parseFloat(v) : NaN);
function cmpNum(a: number, op: string, b: number): boolean {
  if (Number.isNaN(a) || Number.isNaN(b)) return false;
  return op === '<' ? a < b : op === '<=' ? a <= b : op === '>' ? a > b : op === '>=' ? a >= b : op === '!=' ? a !== b : a === b;
}

/** keys bulk data can't answer */
const REMOTE = new Set(['art', 'atag', 'arttag', 'otag', 'function', 'oracletag', 'set', 's', 'e', 'edition', 'usd', 'eur', 'tix', 'prints', 'in', 'year', 'date', 'artist', 'a', 'border', 'frame', 'st', 'new', 'cube', 'order', 'unique', 'lang']);
function needsRemote(n: Node): boolean {
  if ('and' in n) return n.and.some(needsRemote);
  if ('or' in n) return n.or.some(needsRemote);
  if ('not' in n) return needsRemote(n.not);
  return REMOTE.has(n.key);
}

/** lenient: terms bulk data can't answer count as no match instead of refusing */
function test(n: Node, c: Local, lenient: boolean): boolean {
  void lenient;
  if ('and' in n) return n.and.every((x) => test(x, c, lenient));
  if ('or' in n) return n.or.some((x) => test(x, c, lenient));
  if ('not' in n) return !test(n.not, c, lenient);
  const { key, op, val, re } = n;
  const has = (s: string) => (re ? re.test(s) : s.includes(val));
  switch (key) {
    case 't': case 'type': return has(c.type);
    case 'o': case 'oracle': case 'fo': case 'fulloracle': return has(c.text) || (val.includes('~') && has(c.text.split(c.name.split(' // ')[0]).join('~')));
    case 'kw': case 'keyword': return c.kw.includes(val) || c.kw.some((k) => k === val.replace(/"/g, ''));
    case 'name': case 'n': return has(c.name);
    case 'ft': case 'flavor': return has(c.flavor);
    case 'id': case 'identity': case 'ci': case 'commander':
      return cmpSets(c.ci, op === ':' ? '<=' : op, colorSet(val));
    case 'c': case 'color':
      if (val === 'm' || val === 'multicolor') return c.colors.length > 1;
      if (val === 'c' || val === 'colorless') return c.colors.length === 0;
      return cmpSets(c.colors, op, colorSet(val));
    case 'pow': case 'power': return cmpNum(num(c.sc.power ?? c.sc.card_faces?.[0]?.power), op, num(val));
    case 'tou': case 'toughness': return cmpNum(num(c.sc.toughness ?? c.sc.card_faces?.[0]?.toughness), op, num(val));
    case 'mv': case 'cmc': case 'manavalue': return cmpNum(c.sc.cmc, op, num(val));
    case 'r': case 'rarity': return c.sc.rarity?.startsWith(val);
    case 'game': return true; // everything kept is in paper
    case 'layout': return c.sc.layout === val;
    case 'is':
      switch (val) {
        case 'commander': return (/\blegendary\b/.test(c.type) && /\bcreature\b|\bvehicle\b|\bspacecraft\b/.test(c.type.split(' // ')[0])) || /can be your commander/.test(c.text);
        case 'funny': return false;
        case 'token': return c.sc.layout === 'token' || /\btoken\b/.test(c.type);
        case 'vanilla': return /\bcreature\b/.test(c.type) && !c.text;
        case 'adventure': return c.sc.layout === 'adventure';
        case 'transform': case 'dfc': return ['transform', 'modal_dfc'].includes(c.sc.layout);
        case 'permanent': return !/\binstant\b|\bsorcery\b/.test(c.type);
        case 'spell': return !/\bland\b/.test(c.type);
        default: return false;
      }
    default:
      return false;
  }
}

/** Search the local copy. null when the data isn't here or the query needs something bulk data lacks (unless lenient). */
export async function localSearch(q: string, pages: number, lenient = false): Promise<{ cards: any[]; total: number } | null> {
  const ast = parse(q);
  if (!lenient && needsRemote(ast)) return null;
  const all = await localCards();
  if (!all) return null;
  // like Scryfall: tokens only when the search asks for them
  const tokens = /\btoken|layout[:=]token|include:extras/i.test(q);
  const hits = all.filter((c) => (tokens || c.sc.layout !== 'token') && test(ast, c, lenient));
  return { cards: hits.slice(0, pages * 175).map((c) => c.sc), total: hits.length };
}

/** Every creature type that appears on a card. */
export async function localCreatureTypes(): Promise<string[] | null> {
  const all = await localCards();
  if (!all) return null;
  const out = new Set<string>();
  for (const c of all) {
    for (const part of c.sc.type_line.split(' // ')) {
      const [left, right] = part.split(' — ');
      if (right && /creature|kindred|tribal/i.test(left)) right.split(/\s+/).forEach((t: string) => t && out.add(t));
    }
  }
  return [...out].sort();
}

let byName: Map<string, Local> | null = null;
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
/** A card by name (either face of a double-faced card counts), from the site's copy. */
export async function localByName(name: string): Promise<any | undefined> {
  const all = await localCards();
  if (!all) return undefined;
  if (!byName) {
    byName = new Map();
    for (const c of all) {
      const keys = [c.sc.name, c.sc.name.split(' // ')[0], ...(c.sc.card_faces ?? []).map((f: any) => f.name)];
      for (const k of keys) if (k && !byName.has(norm(k))) byName.set(norm(k), c);
    }
  }
  return byName.get(norm(name))?.sc;
}
/** Card names starting with (or containing) what's typed, most-played first. */
export async function localAutocomplete(q: string, n = 20): Promise<string[] | null> {
  const all = await localCards();
  if (!all) return null;
  const k = norm(q);
  if (!k) return [];
  const starts = all.filter((c) => c.sc.layout !== 'token' && norm(c.sc.name).startsWith(k));
  const has = all.filter((c) => c.sc.layout !== 'token' && !norm(c.sc.name).startsWith(k) && norm(c.sc.name).includes(k));
  return [...starts, ...has].slice(0, n).map((c) => c.sc.name);
}
