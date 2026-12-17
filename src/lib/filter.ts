import type { Card } from './types';
import { num } from './cardutil';
import { TAG_BY_ID } from './analysis';

/**
 * Small Scryfall-style filter syntax.
 *   bolt                 name contains "bolt"
 *   "lightning bolt"     exact phrase in name
 *   t:creature  type:elf
 *   o:draw  o:"enters the battlefield"
 *   mv>=3  cmc=2  pow>3  tou<=2
 *   c:r  c:wu (has all)  c=r (exactly)  c:c (colorless)
 *   kw:flying
 *   tag:removal  tag:atk  (axis or tag id)
 *   is:custom  is:token  is:creature  is:evasive
 *   -t:land   (negate any term)
 *   a OR b    (lowest precedence)
 */
type Pred = (c: Card, tags: string[]) => boolean;

function tokenize(q: string): string[] {
  const out: string[] = [];
  const re = /-?[a-z]+(?:[:=<>!]+)"[^"]*"|-?"[^"]*"|\S+/gi;
  let m;
  while ((m = re.exec(q))) out.push(m[0]);
  return out;
}

const unq = (s: string) => s.replace(/^"|"$/g, '').toLowerCase();

function cmp(op: string, a: number, b: number) {
  switch (op) {
    case '>': return a > b;
    case '<': return a < b;
    case '>=': return a >= b;
    case '<=': return a <= b;
    case '!=': return a !== b;
    default: return a === b;
  }
}

function term(t: string): Pred | null {
  let neg = false;
  if (t.startsWith('-') && t.length > 1) {
    neg = true;
    t = t.slice(1);
  }
  const m = t.match(/^([a-z]+)(:|=|>=|<=|>|<|!=)(.+)$/i);
  let p: Pred;
  if (!m) {
    const v = unq(t);
    p = (c) => c.name.toLowerCase().includes(v);
  } else {
    const key = m[1].toLowerCase();
    const op = m[2];
    const val = unq(m[3]);
    switch (key) {
      case 't': case 'type':
        p = (c) => c.typeLine.toLowerCase().includes(val);
        break;
      case 'o': case 'oracle': case 'text':
        p = (c) => c.oracle.toLowerCase().includes(val);
        break;
      case 'n': case 'name':
        p = (c) => c.name.toLowerCase().includes(val);
        break;
      case 'mv': case 'cmc':
        p = (c) => cmp(op === ':' ? '=' : op, c.cmc, parseFloat(val));
        break;
      case 'pow': case 'power':
        p = (c) => Number.isFinite(num(c.power)) && cmp(op === ':' ? '=' : op, num(c.power), parseFloat(val));
        break;
      case 'tou': case 'toughness':
        p = (c) => Number.isFinite(num(c.toughness)) && cmp(op === ':' ? '=' : op, num(c.toughness), parseFloat(val));
        break;
      case 'c': case 'color': case 'ci': {
        const want = val.toUpperCase().split('').filter((x) => 'WUBRGC'.includes(x));
        p = (c) => {
          const cols = key === 'ci' ? c.colorIdentity : c.colors;
          if (want.includes('C')) return cols.length === 0;
          if (op === '=') return cols.length === want.length && want.every((w) => cols.includes(w));
          if (op === '<=' || op === '<') return cols.every((x) => want.includes(x));
          return want.every((w) => cols.includes(w));
        };
        break;
      }
      case 'kw': case 'keyword':
        p = (c) => c.keywords.some((k) => k.includes(val)) || c.oracle.toLowerCase().includes(val);
        break;
      case 'tag': case 'role':
        p = (_c, tags) => { const ax = ({ dps: 'atk', attacker: 'atk', support: 'sup', cc: 'ctl', control: 'ctl', sweeper: 'ctl', tank: 'def', defender: 'def' } as Record<string, string>)[val] ?? val; return tags.includes(val) || tags.some((id) => TAG_BY_ID[id]?.axis === ax); };
        break;
      case 'is':
        p = (c, tags) => {
          if (val === 'custom') return c.isCustom && !c.isToken;
          if (val === 'token') return !!c.isToken;
          if (val === 'evasive') return tags.includes('evasion');
          if (val === 'permanent') return !c.types.includes('Instant') && !c.types.includes('Sorcery');
          return c.typeLine.toLowerCase().includes(val);
        };
        break;
      default:
        p = (c) => c.name.toLowerCase().includes(t.toLowerCase());
    }
  }
  return neg ? (c, tg) => !p(c, tg) : p;
}

export function compileFilter(q: string): Pred | null {
  const s = q.trim();
  if (!s) return null;
  const toks = tokenize(s);
  const groups: Pred[][] = [[]];
  for (const t of toks) {
    if (t.toUpperCase() === 'OR') groups.push([]);
    else if (t.toUpperCase() === 'AND') continue;
    else {
      const p = term(t);
      if (p) groups[groups.length - 1].push(p);
    }
  }
  const valid = groups.filter((g) => g.length);
  if (!valid.length) return null;
  return (c, tags) => valid.some((g) => g.every((p) => p(c, tags)));
}
