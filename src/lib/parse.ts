import type { Card, Entry, Section } from './types';
import { detectKeywords, normName } from './cardutil';

export interface ParsedList {
  entries: Entry[];
  tokens: Card[]; // token cards defined inline, e.g. "20 Zombie Token 2/2 menace"
}

const HEADER_RE = /^(\/\/\s*)?(deck|main|mainboard|maindeck|commander|companion|sideboard|side|maybeboard|maybe|tokens?)\s*:?\s*(\(\d+\))?$/i;

/**
 * Accepts lines like:
 *   1 Lightning Bolt
 *   1x Lightning Bolt
 *   4 Lightning Bolt (M11) 149
 *   Lightning Bolt           (qty 1)
 *   20 Zombie Token 2/2 menace   (inline token definition)
 *   SB: 2 Duress
 */
export function parseDecklist(text: string): ParsedList {
  const entries: Entry[] = [];
  const tokens: Card[] = [];
  let section: Section = 'main';
  for (let raw of text.split(/\r?\n/)) {
    let line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const h = line.match(HEADER_RE);
    if (h) {
      const w = h[2].toLowerCase();
      section = w.startsWith('command') || w === 'companion' ? 'commander' : w.startsWith('side') || w.startsWith('maybe') ? 'side' : 'main';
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
    // strip set code / collector number / foil markers: "Name (SET) 123 *F*"
    line = line.replace(/\s+\([A-Z0-9]{2,6}\)(\s+[\w-]+)?(\s+\*[A-Z]+\*)?\s*$/i, '').replace(/\s+\*[A-Z]+\*\s*$/i, '').trim();

    // inline token: "Zombie Token 2/2 menace, haste" or "Zombie token (2/2)"
    const tk = line.match(/^(.*?\btoken\b)\s*\(?\s*(\d+|\*)\s*\/\s*(\d+|\*)\s*\)?\s*(.*)$/i);
    if (tk) {
      const name = titleCase(tk[1].trim());
      const kwText = tk[4].trim();
      const subtype = name.replace(/\s*token$/i, '').trim();
      const card: Card = {
        key: normName(name),
        name,
        manaCost: '',
        cmc: 0,
        typeLine: `Token Creature — ${subtype}`,
        types: ['Creature'],
        subtypes: subtype.split(/\s+/),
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
      tokens.push(card);
      entries.push({ name, key: card.key, qty, section: lineSection });
      continue;
    }
    if (!line) continue;
    entries.push({ name: line, key: normName(line), qty, section: lineSection });
  }
  // merge duplicates
  const merged = new Map<string, Entry>();
  for (const e of entries) {
    const k = e.key + '|' + e.section;
    const prev = merged.get(k);
    if (prev) prev.qty += e.qty;
    else merged.set(k, { ...e });
  }
  return { entries: [...merged.values()], tokens };
}

function titleCase(s: string) {
  return s.replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
}

export function serializeDecklist(entries: Entry[], cards: Record<string, Card>): string {
  const bySec: Record<Section, string[]> = { commander: [], main: [], side: [] };
  for (const e of entries) {
    const c = cards[e.key];
    let line = `${e.qty} ${c?.name ?? e.name}`;
    if (c?.isToken && c.power != null) {
      line = `${e.qty} ${c.name} ${c.power}/${c.toughness}${c.oracle ? ' ' + c.oracle.toLowerCase() : ''}`;
    }
    bySec[e.section].push(line);
  }
  const out: string[] = [];
  if (bySec.commander.length) out.push('Commander', ...bySec.commander, '');
  if (bySec.commander.length || bySec.side.length) out.push('Deck');
  out.push(...bySec.main);
  if (bySec.side.length) out.push('', 'Sideboard', ...bySec.side);
  return out.join('\n');
}
