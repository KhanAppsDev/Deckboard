import type { Axis, Card, Entry, GroupBy, OrderBy } from './types';
import { AXIS_LABEL } from './types';
import { colorCategory, num, primaryType } from './cardutil';
import { TAG_BY_ID } from './analysis';

export interface Row {
  entry: Entry;
  card: Card;
  tags: string[];
  axis: Record<Axis, number>;
}

export const GROUP_LABEL: Record<GroupBy, string> = {
  type: 'Card type',
  mv: 'Mana value',
  color: 'Color',
  creature: 'Creature / Non-creature',
  role: 'Main role',
  power: 'Power',
  none: 'No grouping',
};

export const ORDER_LABEL: Record<OrderBy, string> = {
  mv: 'Mana value',
  name: 'Alphabetical',
  power: 'Power',
  toughness: 'Toughness',
  score: 'Role score',
};

const TYPE_ORDER = ['Commander', 'Creature', 'Planeswalker', 'Battle', 'Instant', 'Sorcery', 'Artifact', 'Enchantment', 'Land', 'Other', 'Unknown'];
const COLOR_ORDER = ['White', 'Blue', 'Black', 'Red', 'Green', 'Multicolored', 'Colorless', 'Lands'];
const ROLE_ORDER = [...Object.values(AXIS_LABEL), 'Lands', 'Utility'];

export function mainRole(r: Row): string {
  if (r.card.types.includes('Land')) return 'Lands';
  let best: Axis | null = null;
  let v = 0.5;
  for (const a of Object.keys(r.axis) as Axis[]) if (r.axis[a] > v) { v = r.axis[a]; best = a; }
  return best ? AXIS_LABEL[best] : 'Utility';
}

export function groupKey(r: Row, g: GroupBy): string {
  const c = r.card;
  if (r.entry.section === 'commander' && g === 'type') return 'Commander';
  if (c.typeLine === 'Unknown') return 'Unknown';
  switch (g) {
    case 'type': return primaryType(c);
    case 'mv': return c.types.includes('Land') ? 'Lands' : String(Math.min(7, Math.floor(c.cmc))) + (c.cmc >= 7 ? '+' : '');
    case 'color': return colorCategory(c);
    case 'creature': return c.types.includes('Land') ? 'Lands' : c.types.includes('Creature') ? 'Creatures' : 'Non-creatures';
    case 'role': return mainRole(r);
    case 'power': {
      if (!c.types.includes('Creature')) return 'Non-creatures';
      const p = num(c.power);
      return Number.isFinite(p) ? `Power ${Math.min(6, p)}${p >= 6 ? '+' : ''}` : 'Power *';
    }
    default: return 'Cards';
  }
}

export function groupOrder(g: GroupBy): (a: string, b: string) => number {
  const idx = (list: string[]) => (a: string, b: string) => {
    const ia = list.indexOf(a), ib = list.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
  };
  switch (g) {
    case 'type': return idx(TYPE_ORDER);
    case 'color': return idx(COLOR_ORDER);
    case 'role': return idx(ROLE_ORDER);
    case 'creature': return idx(['Creatures', 'Non-creatures', 'Lands']);
    case 'mv': return (a, b) => (a === 'Lands' ? 99 : parseInt(a)) - (b === 'Lands' ? 99 : parseInt(b));
    case 'power': return (a, b) => {
      const v = (s: string) => (s === 'Non-creatures' ? 99 : s === 'Power *' ? 98 : parseInt(s.replace(/\D/g, '')));
      return v(a) - v(b);
    };
    default: return () => 0;
  }
}

export function rowCompare(o: OrderBy): (a: Row, b: Row) => number {
  const byName = (a: Row, b: Row) => a.card.name.localeCompare(b.card.name);
  switch (o) {
    case 'name': return byName;
    case 'power': return (a, b) => (num(b.card.power) || -1) - (num(a.card.power) || -1) || byName(a, b);
    case 'toughness': return (a, b) => (num(b.card.toughness) || -1) - (num(a.card.toughness) || -1) || byName(a, b);
    case 'score': {
      const tot = (r: Row) => r.axis.atk + r.axis.sup + r.axis.ctl + r.axis.def;
      return (a, b) => tot(b) - tot(a) || byName(a, b);
    }
    default: return (a, b) => a.card.cmc - b.card.cmc || byName(a, b);
  }
}

export function groupRows(rows: Row[], g: GroupBy, o: OrderBy): { key: string; rows: Row[]; count: number }[] {
  const m = new Map<string, Row[]>();
  for (const r of rows) {
    const k = groupKey(r, g);
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(r);
  }
  const cmpRow = rowCompare(o);
  return [...m.entries()]
    .sort((a, b) => groupOrder(g)(a[0], b[0]))
    .map(([key, rs]) => ({ key, rows: rs.sort(cmpRow), count: rs.reduce((s, r) => s + r.entry.qty, 0) }));
}

export const tagLabel = (id: string) => TAG_BY_ID[id]?.label ?? id;
