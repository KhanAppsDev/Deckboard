import type { Card, Entry, Section } from './types';
import { detectKeywords, normName, tokenKey } from './cardutil';

export interface ParsedList {
  entries: Entry[];
  tokens: Card[]; // token cards defined inline, e.g. "20 Zombie Token 2/2 menace"
}

const HEADER_RE = /^(\/\/\s*)?(deck|main|mainboard|maindeck|commanders?|companions?|sideboard|side|maybeboard|maybe|tokens?)\s*:?\s*(\(\d+\))?$/i;
// "Name (SET) 123", "Name (SET) 123a *F*", "Name [SET] 123"
const PRINTING_RE = /\s+[([]([A-Z0-9]{2,6})[)\]](?:\s+([\w★-]+))?(?:\s+\*[A-Z]+\*)?\s*$/i;

/**
 * Accepts lines like:
 *   1 Lightning Bolt
 *   1x Lightning Bolt
 *   4 Lightning Bolt (M11) 149       (exact printing; tokens need this to be told apart)
 *   20 Zombie Token 2/2 menace       (inline token definition)
 *   SB: 2 Duress
 * Lines are NOT merged here: two "Dinosaur" lines may be different tokens.
 * The store merges real duplicates after lookup.
 */
export function parseDecklist(text: string): ParsedList {
  const entries: Entry[] = [];
  const tokens: Card[] = [];
  let section: Section = 'main';
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const h = line.match(HEADER_RE);
    if (h) {
      const w = h[2].toLowerCase();
      section = w.startsWith('command') || w.startsWith('companion') ? 'commander' : w.startsWith('side') || w.startsWith('maybe') ? 'side' : 'main';
      continue;
    }
    if (line.startsWith('//')) continue;
    let lineSection = section;
    if (/^sb:\s*/i.test(line)) {
      lineSection = 'side';
      line = line.replace(/^sb:\s*/i, '');
    }
    let qty = 1;
    const m = line.match(/^(\d+)\s*x?\s+(.*)$/i);
    if (m) {
      qty = parseInt(m[1], 10);
      line = m[2];
    }
    let set: string | undefined, cn: string | undefined;
    const pm = line.match(PRINTING_RE);
    if (pm) {
      set = pm[1].toLowerCase();
      cn = pm[2];
      line = line.slice(0, pm.index).trim();
    }
    line = line.replace(/\s+\*[A-Z]+\*\s*$/i, '').trim();

    // inline token: "Zombie Token 2/2 menace, haste" or "Zombie token (2/2)"
    const tk = line.match(/^(.*?)\s*\btoken\b\s*\(?\s*(\d+|\*|X)\s*\/\s*(\d+|\*|X)\s*\)?\s*(.*)$/i);
    if (tk) {
      const name = titleCase(tk[1].trim()) || 'Token';
      const kwText = tk[4].trim().replace(/^[-–—,:]\s*/, '');
      const card: Card = {
        key: '',
        name,
        manaCost: '',
        cmc: 0,
        typeLine: `Token Creature — ${name}`,
        types: ['Creature'],
        subtypes: name.split(/\s+/),
        supertypes: ['Token'],
        power: tk[2],
        toughness: tk[3],
        oracle: kwText ? kwText.charAt(0).toUpperCase() + kwText.slice(1) : '',
        keywords: detectKeywords(kwText.replace(/\s+and\s+/g, ', ')),
        colors: [],
        colorIdentity: [],
        isCustom: true,
        isToken: true,
        updatedAt: Date.now(),
      };
      card.key = tokenKey(card);
      if (!tokens.some((t) => t.key === card.key)) tokens.push(card);
      entries.push({ name, key: card.key, qty, section: lineSection });
      continue;
    }
    if (!line) continue;
    entries.push({ name: line, key: normName(line), qty, section: lineSection, set, cn });
  }
  return { entries, tokens };
}

function titleCase(s: string) {
  return s.replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
}

/** Merge lines that point to the same card in the same section. */
export function mergeEntries(entries: Entry[]): Entry[] {
  const merged = new Map<string, Entry>();
  for (const e of entries) {
    const k = e.key + '|' + e.section;
    const prev = merged.get(k);
    if (prev) prev.qty += e.qty;
    else merged.set(k, { ...e });
  }
  return [...merged.values()];
}

export function serializeDecklist(entries: Entry[], cards: Record<string, Card>): string {
  const bySec: Record<Section, string[]> = { commander: [], main: [], side: [] };
  for (const e of entries) {
    const c = cards[e.key];
    let line: string;
    if (c?.isToken && !c.isCustom && c.set && c.cn) line = `${e.qty} ${c.name} (${c.set.toUpperCase()}) ${c.cn}`;
    else if (c?.isToken && c.power != null) line = `${e.qty} ${c.name.replace(/\s+token$/i, '')} Token ${c.power}/${c.toughness}${c.keywords.length ? ' ' + c.keywords.join(', ') : ''}`;
    else if (c && c.typeLine === 'Unknown' && e.set) line = `${e.qty} ${c.name} (${e.set.toUpperCase()}) ${e.cn ?? ''}`.trim();
    else line = `${e.qty} ${c?.name ?? e.name}`;
    bySec[e.section].push(line);
  }
  const out: string[] = [];
  if (bySec.commander.length) out.push('Commander', ...bySec.commander, '');
  if (bySec.commander.length || bySec.side.length) out.push('Deck');
  out.push(...bySec.main);
  if (bySec.side.length) out.push('', 'Sideboard', ...bySec.side);
  return out.join('\n');
}
