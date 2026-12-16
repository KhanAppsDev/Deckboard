import type { Axis, Card, DB, Deck, Settings, TagOverride } from './types';
import { AXES } from './types';
import { num } from './cardutil';

/* ---------------- Tags ---------------- */

export interface TagDef {
  id: string;
  axis: Axis;
  label: string;
  weight: number; // default weight
  test: (c: Card, o: string) => boolean;
}

const EVASION = ['flying', 'menace', 'trample', 'shadow', 'fear', 'intimidate', 'skulk', 'horsemanship'];
const isCreature = (c: Card) => c.types.includes('Creature');
const kw = (c: Card, k: string) => c.keywords.includes(k) || new RegExp(`(^|\\n|, )${k}(\\b|$)`, 'i').test(c.oracle);
/** "can't be blocked" about the creature itself — not a token it makes ("…create a Fish with 'This creature can't be blocked.'") or other creatures. */
export function selfUnblockable(c: Card): boolean {
  const o = (c.oracle || '').replace(/"[^"]*"|“[^”]*”/g, '');
  // "can't be blocked by Humans", "… except by …" and lords ("Fish you control …") don't count
  return o.split(/[.\n]/).some((sent) => /can't be blocked(?! except| by)/i.test(sent) && !/create|target|you control|each other|other creatures/i.test(sent));
}
export const hasEvasion = (c: Card) => EVASION.some((k) => kw(c, k)) || selfUnblockable(c);

/**
 * How badly this creature punishes your blocks (0 = blocks it fine, up to 1.5).
 * Hard to block: flying, menace, unblockable… · Through chump blocks: trample ·
 * Wins the fight: deathtouch, first/double strike.
 */
export const BLOCK_WEIGHTS: Record<string, number> = {
  flying: 1, menace: 1, shadow: 1, fear: 1, intimidate: 1, skulk: 1, horsemanship: 1,
  trample: 1, 'double strike': 1, deathtouch: 0.75, 'first strike': 0.5,
};
export function blockFactor(c: Card): number {
  let f = selfUnblockable(c) ? 1 : 0;
  for (const [k, w] of Object.entries(BLOCK_WEIGHTS)) if (kw(c, k)) f += w;
  return Math.min(1.5, f);
}

export const TAGS: TagDef[] = [
  // Attacking
  { id: 'evasion', axis: 'atk', label: 'Evasion', weight: 1.5, test: (c) => isCreature(c) && hasEvasion(c) },
  { id: 'haste', axis: 'atk', label: 'Haste', weight: 1, test: (c, o) => kw(c, 'haste') || /have haste|gains? haste/.test(o) },
  { id: 'strike', axis: 'atk', label: 'First/double strike', weight: 1, test: (c, o) => kw(c, 'double strike') || kw(c, 'first strike') || /gains? (double|first) strike/.test(o) },
  { id: 'beater', axis: 'atk', label: 'Big attacker', weight: 1.5, test: (c) => isCreature(c) && num(c.power) >= 4 },
  { id: 'aggro-stats', axis: 'atk', label: 'Aggressive stats', weight: 1, test: (c) => isCreature(c) && num(c.power) > num(c.toughness) },
  { id: 'pump', axis: 'atk', label: 'Pump / anthem', weight: 1.25, test: (_c, o) => /(gets?|get) \+\d+\/\+\d+|\+1\/\+1 counter/.test(o) && !/-\d+\/-\d+/.test(o) },
  { id: 'attack-trigger', axis: 'atk', label: 'Attack trigger', weight: 1, test: (_c, o) => /whenever [^.]*attacks|battle cry|exalted|myriad/.test(o) && !/attacks you/.test(o) },
  { id: 'extra-combat', axis: 'atk', label: 'Extra combat', weight: 2, test: (_c, o) => /additional combat/.test(o) },
  { id: 'burn-face', axis: 'atk', label: 'Direct damage', weight: 1, test: (_c, o) => /damage to (any target|each opponent|target player|target opponent)/.test(o) },

  // Supporting
  { id: 'ramp', axis: 'sup', label: 'Ramp', weight: 1.25, test: (c, o) => !c.types.includes('Land') && (/add \{|add one mana|add (two|three) mana|treasure token/.test(o) || /search your library for [^.]*land/.test(o)) },
  { id: 'draw', axis: 'sup', label: 'Card draw', weight: 1.5, test: (_c, o) => /draws? (a|an|one|two|three|four|x|that many) cards?|draw cards equal/.test(o) },
  { id: 'tutor', axis: 'sup', label: 'Tutor', weight: 1, test: (_c, o) => /search your library for (a|an|up to)/.test(o) && !/basic land|land card/.test(o) },
  { id: 'tokens', axis: 'sup', label: 'Makes tokens', weight: 1.25, test: (_c, o) => /create[s]? [^.]*token/.test(o) && !/treasure token/.test(o) },
  { id: 'gear', axis: 'sup', label: 'Equipment / aura', weight: 1, test: (c, o) => c.subtypes.includes('Equipment') || (c.subtypes.includes('Aura') && /enchanted creature (gets|has)/.test(o)) },
  { id: 'team', axis: 'sup', label: 'Helps teammates', weight: 1.5, test: (_c, o) => /(each player|target player|each other player|your teammates?|each ally)[^.]*(draws?|gains?|untaps?|creates?|puts?|searches)/.test(o) },
  { id: 'recursion', axis: 'sup', label: 'Recursion', weight: 1, test: (_c, o) => /return [^.]*from (your|a|their) graveyard/.test(o) },
  { id: 'untap', axis: 'sup', label: 'Untap / tap-for-value', weight: 0.5, test: (_c, o) => /untap target/.test(o) },

  // Controlling
  { id: 'removal', axis: 'ctl', label: 'Targeted removal', weight: 2, test: (_c, o) => /(destroy|exile) target (creature|permanent|nonland|artifact|enchantment|planeswalker|attacking|tapped|nontoken)/.test(o) || /damage to (any target|target creature)/.test(o) || /target creature [^.]*gets -\d/.test(o) || /fights? (target|another|up to)/.test(o) },
  { id: 'wipe', axis: 'ctl', label: 'Board wipe', weight: 3, test: (_c, o) => /(destroy|exile) all|all creatures get -|each creature gets -|damage to each creature|each player sacrifices/.test(o) },
  { id: 'counter', axis: 'ctl', label: 'Counterspell', weight: 1.5, test: (_c, o) => /counter target/.test(o) },
  { id: 'tapdown', axis: 'ctl', label: 'Tap / freeze', weight: 1, test: (_c, o) => /tap (target|up to|all)|doesn't untap|don't untap|phase out/.test(o) },
  { id: 'bounce', axis: 'ctl', label: 'Bounce', weight: 1, test: (_c, o) => /return (target|up to|all|each) [^.]*to (its|their) owner'?s'? hand/.test(o) },
  { id: 'edict', axis: 'ctl', label: 'Edict / sacrifice', weight: 1.25, test: (_c, o) => /(target|each) (player|opponent) sacrifices/.test(o) },
  { id: 'stax', axis: 'ctl', label: 'Restriction', weight: 1, test: (_c, o) => /(target|enchanted|creatures|players?|opponents?|spells|each)[^.]*can't (attack|block|cast|be cast|activate)|costs? \{\d\} more|your opponents control enter[^.]*tapped/.test(o) },
  { id: 'steal', axis: 'ctl', label: 'Steal', weight: 2, test: (_c, o) => /gain control of/.test(o) },

  // Defending
  { id: 'wall', axis: 'def', label: 'Blocker body', weight: 1.25, test: (c) => isCreature(c) && (kw(c, 'defender') || num(c.toughness) > num(c.power)) },
  { id: 'tough', axis: 'def', label: 'High toughness', weight: 1, test: (c) => isCreature(c) && num(c.toughness) >= 5 },
  { id: 'reach', axis: 'def', label: 'Reach', weight: 1, test: (c) => kw(c, 'reach') },
  { id: 'vigilance', axis: 'def', label: 'Vigilance', weight: 0.75, test: (c, o) => kw(c, 'vigilance') || /have vigilance/.test(o) },
  { id: 'lifegain', axis: 'def', label: 'Life gain', weight: 1, test: (c, o) => kw(c, 'lifelink') || /gains? (\d+|x|that much) life|gain life/.test(o) },
  { id: 'fog', axis: 'def', label: 'Fog', weight: 1.5, test: (_c, o) => /prevent all (combat )?damage/.test(o) },
  { id: 'protect', axis: 'def', label: 'Protection', weight: 1.25, test: (c, o) => ['hexproof', 'indestructible', 'ward', 'shroud'].some((k) => kw(c, k)) || /protection from|gains? (hexproof|indestructible)|have (hexproof|indestructible)/.test(o) },
  { id: 'deterrent', axis: 'def', label: 'Punishes attackers', weight: 1.25, test: (_c, o) => /attacks you|can't attack( you)?\b|attacking creature[^.]*(gets|deals)|whenever [^.]*blocks/.test(o) },
  { id: 'flash', axis: 'def', label: 'Flash blocker', weight: 0.5, test: (c) => isCreature(c) && kw(c, 'flash') },
];

export const TAG_BY_ID = Object.fromEntries(TAGS.map((t) => [t.id, t]));

export function defaultTagWeights(): Record<string, number> {
  return Object.fromEntries(TAGS.map((t) => [t.id, t.weight]));
}

const oracleCache = new WeakMap<Card, string>();
function lowOracle(c: Card) {
  let o = oracleCache.get(c);
  if (o == null) {
    o = c.oracle.toLowerCase().replace(/\([^)]*\)/g, '');
    const nm = c.name.toLowerCase().split(' // ')[0];
    if (nm) o = o.split(nm).join('~');
    oracleCache.set(c, o);
  }
  return o;
}

export function autoTags(c: Card): string[] {
  const o = lowOracle(c);
  return TAGS.filter((t) => {
    try {
      return t.test(c, o);
    } catch {
      return false;
    }
  }).map((t) => t.id);
}

export function cardTags(c: Card, ov?: TagOverride): string[] {
  const set = new Set(autoTags(c));
  ov?.remove.forEach((t) => set.delete(t));
  ov?.add.forEach((t) => set.add(t));
  return [...set];
}

export function cardAxisScore(c: Card, tags: string[], weights: Record<string, number>): Record<Axis, number> {
  const s: Record<Axis, number> = { atk: 0, sup: 0, ctl: 0, def: 0 };
  for (const id of tags) {
    const t = TAG_BY_ID[id];
    if (!t) continue;
    s[t.axis] += weights[id] ?? t.weight;
  }
  // stat-scaled bonuses
  if (isCreature(c)) {
    const p = num(c.power), tg = num(c.toughness);
    if (Number.isFinite(p)) s.atk += Math.max(0, p) * 0.35;
    if (Number.isFinite(tg)) s.def += Math.max(0, tg) * 0.25;
  }
  return s;
}

/* ---------------- Deck stats ---------------- */

export interface DeckStats {
  total: number;
  nonland: number;
  lands: number;
  creatures: number;
  attackers: number;
  instants: number;
  sorceries: number;
  noncreaturePerms: number;
  artifacts: number;
  enchantments: number;
  planeswalkers: number;
  tokens: number;
  unknown: number;
  avgMv: number;
  avgPower: number;
  avgToughness: number;
  curve: { mv: string; creature: number; noncreature: number }[];
  colors: Record<string, number>; // pips
  tagCounts: Record<string, number>;
  raw: Record<Axis, number>; // per 10 nonland cards
  evasive: number;
  evasionShare: number;
  /** power on creatures that punish blocks, averaged over all creatures (weighted by blockFactor) */
  evasivePower: number;
  evasionBreakdown: Record<string, number>;
  horde?: { avgPower: number; avgToughness: number; evasivePower: number; evasionShare: number; score: number; tier: string };
}

export const CURVE_BUCKETS = ['0', '1', '2', '3', '4', '5', '6', '7+'];

export function deckStats(deck: Deck, db: DB, opts: { includeSide?: boolean } = {}): DeckStats {
  const st: DeckStats = {
    total: 0, nonland: 0, lands: 0, creatures: 0, attackers: 0, instants: 0, sorceries: 0, noncreaturePerms: 0,
    artifacts: 0, enchantments: 0, planeswalkers: 0, tokens: 0, unknown: 0, avgMv: 0, avgPower: 0, avgToughness: 0,
    curve: CURVE_BUCKETS.map((mv) => ({ mv, creature: 0, noncreature: 0 })),
    colors: { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 },
    tagCounts: {}, raw: { atk: 0, sup: 0, ctl: 0, def: 0 }, evasive: 0, evasionShare: 0, evasivePower: 0, evasionBreakdown: {},
  };
  let mvSum = 0, pSum = 0, pN = 0, tSum = 0, tN = 0, evPw = 0;
  const weights = db.settings.tagWeights;
  for (const e of deck.entries) {
    if (e.section === 'side' && !opts.includeSide) continue;
    const c = db.cards[e.key];
    const q = e.qty;
    st.total += q;
    if (!c || c.typeLine === 'Unknown') {
      st.unknown += q;
      continue;
    }
    const land = c.types.includes('Land');
    const creature = isCreature(c);
    if (c.isToken) st.tokens += q;
    if (land) {
      st.lands += q;
      continue;
    }
    st.nonland += q;
    mvSum += c.cmc * q;
    const b = Math.min(7, Math.floor(c.cmc));
    st.curve[b][creature ? 'creature' : 'noncreature'] += q;
    if (creature) {
      st.creatures += q;
      const p = num(c.power), t = num(c.toughness);
      if (!kw(c, 'defender') && (Number.isNaN(p) || p > 0 || (c.power ?? '').includes('*'))) st.attackers += q;
      if (Number.isFinite(p)) { pSum += p * q; pN += q; }
      if (Number.isFinite(t)) { tSum += t * q; tN += q; }
      const bf = blockFactor(c);
      if (bf > 0 && Number.isFinite(p)) evPw += Math.max(0, p) * bf * q;
      for (const k of ['deathtouch', 'first strike', 'double strike']) if (kw(c, k)) st.evasionBreakdown[k] = (st.evasionBreakdown[k] ?? 0) + q;
      if (hasEvasion(c)) {
        st.evasive += q;
        for (const k of EVASION) if (kw(c, k)) st.evasionBreakdown[k] = (st.evasionBreakdown[k] ?? 0) + q;
        if (selfUnblockable(c)) st.evasionBreakdown['unblockable'] = (st.evasionBreakdown['unblockable'] ?? 0) + q;
      }
    } else if (['Artifact', 'Enchantment', 'Planeswalker', 'Battle'].some((t) => c.types.includes(t))) {
      st.noncreaturePerms += q;
    }
    if (c.types.includes('Instant')) st.instants += q;
    if (c.types.includes('Sorcery')) st.sorceries += q;
    if (c.types.includes('Artifact') && !creature) st.artifacts += q;
    if (c.types.includes('Enchantment') && !creature) st.enchantments += q;
    if (c.types.includes('Planeswalker')) st.planeswalkers += q;
    for (const sym of c.manaCost.match(/\{[^}]+\}/g) ?? []) {
      for (const ch of sym.slice(1, -1).split('/')) if (ch in st.colors) st.colors[ch] += q;
    }
    const tags = cardTags(c, db.overrides[c.key]);
    for (const t of tags) st.tagCounts[t] = (st.tagCounts[t] ?? 0) + q;
    const s = cardAxisScore(c, tags, weights);
    for (const a of AXES) st.raw[a] += s[a] * q;
  }
  st.avgMv = st.nonland ? mvSum / st.nonland : 0;
  st.avgPower = pN ? pSum / pN : 0;
  st.avgToughness = tN ? tSum / tN : 0;
  st.evasionShare = st.creatures ? st.evasive / st.creatures : 0;
  st.evasivePower = st.creatures ? evPw / st.creatures : 0;
  const per = st.nonland ? 10 / st.nonland : 0;
  for (const a of AXES) st.raw[a] *= per;
  if (deck.kind === 'horde') st.horde = hordeDifficulty(st, db.settings);
  return st;
}

export const HORDE_TIERS = [
  { max: 2.5, label: 'Easy' },
  { max: 5, label: 'Medium' },
  { max: 7.75, label: 'Hard' },
  { max: Infinity, label: 'Brutal' },
];
export const HORDE_SCALE_MAX = 10;

/**
 * Difficulty = average power + toughness weight × average toughness
 *            + evasion weight × (power on creatures that punish blocks, per creature).
 * Size makes a horde hard to kill; evasion/trample/deathtouch decide how much
 * damage gets past your blockers.
 */
export function hordeDifficulty(st: DeckStats, s: Settings) {
  const score = st.avgPower + s.hordeToughnessWeight * st.avgToughness + s.hordeEvasionWeight * st.evasivePower;
  const tier = HORDE_TIERS.find((t) => score < t.max)!.label;
  return { avgPower: st.avgPower, avgToughness: st.avgToughness, evasivePower: st.evasivePower, evasionShare: st.evasionShare, score, tier };
}

/** Absolute scale: raw value per 10 nonland cards mapped so ~12 points ≈ 100. */
const ABS_MAX = 12;

export function scaledScores(stats: Map<string, DeckStats>, decks: Deck[], settings: Settings): Map<string, Record<Axis, number>> {
  const out = new Map<string, Record<Axis, number>>();
  const players = decks.filter((d) => d.kind === 'player');
  const maxes: Record<Axis, number> = { atk: 0, sup: 0, ctl: 0, def: 0 };
  for (const d of players) {
    const s = stats.get(d.id);
    if (!s) continue;
    for (const a of AXES) maxes[a] = Math.max(maxes[a], s.raw[a]);
  }
  for (const d of decks) {
    const s = stats.get(d.id);
    if (!s) continue;
    const r = {} as Record<Axis, number>;
    for (const a of AXES) {
      const denom = settings.scoreScale === 'relative' ? maxes[a] || 1 : ABS_MAX;
      r[a] = Math.max(0, Math.min(100, Math.round((s.raw[a] / denom) * 100)));
    }
    out.set(d.id, r);
  }
  return out;
}

/** Settings saved before the current difficulty formula get its default weights. */
export function upgradeSettings<T extends Partial<Settings>>(st: T): T {
  if ((st.hordeModel ?? 1) >= 2) return st;
  return { ...st, hordeModel: 2, hordeEvasionWeight: 5, hordeToughnessWeight: 0.25 };
}
