import type { Card } from './types';

export const normName = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .replace(/\s+/g, ' ');

const TYPES = ['Creature', 'Instant', 'Sorcery', 'Artifact', 'Enchantment', 'Planeswalker', 'Land', 'Battle', 'Tribal', 'Kindred'];
const SUPERTYPES = ['Legendary', 'Basic', 'Snow', 'World', 'Token'];

export function splitTypeLine(typeLine: string) {
  const front = typeLine.split('//')[0];
  const [left, right = ''] = front.split(/\s+[—-]\s+/);
  const words = left.trim().split(/\s+/).filter(Boolean);
  return {
    types: words.filter((w) => TYPES.includes(w)),
    supertypes: words.filter((w) => SUPERTYPES.includes(w)),
    subtypes: right.trim().split(/\s+/).filter(Boolean),
  };
}

export function parseManaCost(cost: string) {
  const syms = cost.match(/\{[^}]+\}/g) ?? [];
  let cmc = 0;
  const colors = new Set<string>();
  for (const raw of syms) {
    const s = raw.slice(1, -1).toUpperCase();
    if (/^\d+$/.test(s)) cmc += parseInt(s, 10);
    else if (s === 'X' || s === 'Y' || s === 'Z') cmc += 0;
    else if (s.includes('/')) {
      const parts = s.split('/');
      const n = parts.find((p) => /^\d+$/.test(p));
      cmc += n ? parseInt(n, 10) : 1;
      parts.forEach((p) => 'WUBRG'.includes(p) && colors.add(p));
    } else {
      cmc += 1;
      if ('WUBRG'.includes(s)) colors.add(s);
    }
  }
  return { cmc, colors: 'WUBRG'.split('').filter((c) => colors.has(c)) };
}

export const KNOWN_KEYWORDS = [
  'flying', 'first strike', 'double strike', 'deathtouch', 'defender', 'haste', 'hexproof', 'indestructible',
  'lifelink', 'menace', 'reach', 'trample', 'vigilance', 'flash', 'ward', 'shroud', 'fear', 'intimidate',
  'shadow', 'skulk', 'horsemanship', 'protection', 'prowess', 'infect', 'wither', 'toxic', 'annihilator',
  'exalted', 'undying', 'persist', 'riot', 'afflict', 'battle cry', 'myriad', 'dash', 'unblockable',
];

export function detectKeywords(oracle: string): string[] {
  const out = new Set<string>();
  const lines = oracle.toLowerCase().split('\n');
  for (const line of lines) {
    // keyword lines are comma separated lists of keywords, sometimes with costs
    const clean = line.replace(/\([^)]*\)/g, '').trim();
    const parts = clean.split(/,|;/).map((p) => p.trim());
    for (const p of parts) {
      for (const k of KNOWN_KEYWORDS) {
        if (p === k || p.startsWith(k + ' ')) out.add(k);
      }
    }
  }
  return [...out];
}

export function colorCategory(c: Card): string {
  if (c.types.includes('Land')) return 'Lands';
  if (c.colors.length > 1) return 'Multicolored';
  if (c.colors.length === 0) return 'Colorless';
  return { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' }[c.colors[0]] ?? 'Colorless';
}

export function colorVar(c: Card | undefined): string {
  if (!c) return 'var(--mC)';
  if (c.types.includes('Land')) return 'var(--mL)';
  if (c.colors.length > 1) return 'var(--mM)';
  if (c.colors.length === 0) return 'var(--mC)';
  return `var(--m${c.colors[0]})`;
}

export function primaryType(c: Card): string {
  const order = ['Creature', 'Planeswalker', 'Battle', 'Instant', 'Sorcery', 'Artifact', 'Enchantment', 'Land'];
  for (const t of order) if (c.types.includes(t)) return t;
  return 'Other';
}

export const num = (s?: string) => {
  if (s == null) return NaN;
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : s.includes('*') ? 0 : NaN;
};

export function makePlaceholder(name: string, key = normName(name), hint?: string): Card {
  return {
    key,
    hint,
    name,
    manaCost: '',
    cmc: 0,
    typeLine: 'Unknown',
    types: [],
    subtypes: [],
    supertypes: [],
    oracle: '',
    keywords: [],
    colors: [],
    colorIdentity: [],
    isCustom: false,
  };
}

/**
 * Tokens with the same name can differ (a 1/1 haste Dinosaur vs a 3/3 Dinosaur),
 * so their identity includes power/toughness and keywords, not just the name.
 */
export function tokenKey(c: Pick<Card, 'name' | 'power' | 'toughness' | 'keywords'>): string {
  const base = normName(c.name).replace(/\s+token$/, '');
  const kw = [...new Set(c.keywords.map((k) => k.toLowerCase()))].sort().join(',');
  return `token:${base}|${c.power ?? '?'}/${c.toughness ?? '?'}${kw ? '|' + kw : ''}`;
}

export const cardKeyFor = (c: Pick<Card, 'name' | 'power' | 'toughness' | 'keywords' | 'isToken'>) => (c.isToken ? tokenKey(c) : normName(c.name));

/** Short label for a token's stats, e.g. "1/1 haste" */
export function tokenStats(c: Card): string {
  const pt = c.power != null ? `${c.power}/${c.toughness}` : '';
  return [pt, c.keywords.join(', ')].filter(Boolean).join(' ');
}

/** Older imports wrote an "Imported from <link>" note on each deck; strip it. */
export function cleanDeckNotes<T extends { notes?: string }>(d: T): T {
  if (typeof d.notes !== 'string' || !/Imported from https?:\/\//.test(d.notes)) return d;
  const notes = d.notes.replace(/^\s*Imported from https?:\/\/\S+\s*$/gm, '').trim();
  return { ...d, notes: notes || undefined };
}

/** Scryfall card image URL → the same card's art-only crop. */
export function toArtCrop(url?: string): string | undefined {
  if (!url) return undefined;
  const m = url.match(/^(https:\/\/cards\.scryfall\.io)\/(small|normal|large|png|border_crop)\/(.*)$/);
  if (!m) return undefined;
  return `${m[1]}/art_crop/${m[3].replace(/\.png(\?|$)/, '.jpg$1')}`;
}

/**
 * What to draw in a text-framed card's art box:
 *  - an uploaded/art-only image as is
 *  - a whole-card picture: Scryfall's own art crop if we can find it, else crop the frame's art box
 */
export function artFor(c: Pick<Card, 'imageArt' | 'imageNormal' | 'cropArt'>): { src?: string; crop: boolean } {
  if (c.imageArt) return { src: c.imageArt, crop: false };
  const sf = toArtCrop(c.imageNormal);
  if (sf) return { src: sf, crop: false };
  return { src: c.imageNormal, crop: !!c.cropArt };
}

/**
 * Show the card as a picture (Scryfall scan or a full-card image you uploaded)?
 * Cards you've edited are drawn in the text frame instead, so your changes show,
 * unless you uploaded your own whole-card picture on purpose.
 */
export function showsScan(c: Pick<Card, 'imageSmall' | 'edited'>): boolean {
  if (!c.imageSmall) return false;
  return !(c.edited && c.imageSmall.includes('cards.scryfall.io'));
}

/** A horde deck's "How to Play" cover as a picture-only card, so it can use the hover preview. */
export function coverCard(name: string, image: string): Card {
  return { key: 'cover:' + name, name, manaCost: '', cmc: 0, typeLine: 'How to Play', types: [], subtypes: [], supertypes: [], oracle: '', keywords: [], colors: [], colorIdentity: [], imageSmall: image, imageNormal: image, isCustom: true };
}
