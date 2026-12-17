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
/** Taps many creatures at once (Sleep, Icy Blast, an overloaded Blustersquall). */
export function massTap(c: Card, o: string): boolean {
  return /tap (all|each)( other)? ((non\w+|untapped) )*creatures|tap (up to (two|three|four|five|x)|any number of|x) target creatures/.test(o) || (c.keywords.includes('overload') && /tap target creature/.test(o));
}

export function blockFactor(c: Card): number {
  let f = selfUnblockable(c) ? 1 : 0;
  for (const [k, w] of Object.entries(BLOCK_WEIGHTS)) if (kw(c, k)) f += w;
  return Math.min(1.5, f);
}

/** Power at or above this makes a token an attacker rather than a chump blocker. */
export const BIG_TOKEN_POWER = 3;

/**
 * Creature tokens a card makes: for each "create … token" sentence, is the token
 * big (power ≥ BIG_TOKEN_POWER, X/X, or a copy of a creature) and are there several?
 */
export function tokenMakes(o: string): { big: boolean; many: boolean }[] {
  const out: { big: boolean; many: boolean }[] = [];
  for (const sent of o.split(/[.\n]/)) {
    if (!/creates?\b/.test(sent)) continue;
    const copy = /token that's a copy of|tokens? that are copies of/.test(sent) && !/artifact|treasure|clue|food|land/.test(sent.replace(/creature/, ''));
    if (!/creature tokens?/.test(sent) && !copy) continue;
    const m = sent.match(/(\d+|x|\*)\/(\d+|x|\*)/);
    const p = m ? m[1] : null;
    const big = copy || p === 'x' || p === '*' || (p != null && parseInt(p, 10) >= BIG_TOKEN_POWER);
    const many = /create[s]? (two|three|four|five|six|x|a number of|that many|twice)|for each/.test(sent);
    out.push({ big, many });
  }
  return out;
}

export const TAGS: TagDef[] = [
  // Attacker: damage, mill and life loss all hurt a horde
  { id: 'evasion', axis: 'atk', label: 'Evasive attacker', weight: 1.5, test: (c) => isCreature(c) && hasEvasion(c) },
  { id: 'beater', axis: 'atk', label: 'Big attacker', weight: 1, test: (c) => isCreature(c) && num(c.power) >= 4 },
  { id: 'pump', axis: 'atk', label: 'Pump / anthem', weight: 1, test: (_c, o) => /creatures you control get \+\d|(gets?|get) \+\d+\/\+\d+|double strike/.test(o) && !/-\d+\/-\d+/.test(o) },
  { id: 'gear', axis: 'atk', label: 'Equipment / aura', weight: 1, test: (c, o) => c.subtypes.includes('Equipment') || /equipped creature gets \+/.test(o) },
  { id: 'attack-trigger', axis: 'atk', label: 'Attack / combat-damage trigger', weight: 1, test: (_c, o) => /whenever [^.]*(attacks|deals combat damage to a player)/.test(o) && !/attacks you/.test(o) },
  { id: 'haste', axis: 'atk', label: 'Haste', weight: 0.5, test: (c, o) => kw(c, 'haste') || /(have|gains?) haste/.test(o) },
  { id: 'extra-combat', axis: 'atk', label: 'Extra combat', weight: 2, test: (_c, o) => /additional combat/.test(o) },
  { id: 'burn-face', axis: 'atk', label: 'Direct damage', weight: 1.5, test: (_c, o) => /damage( equal to [^.]{1,40}?)? to (any target|each opponent|target player|target opponent|that player|defending player|each player)/.test(o) },
  { id: 'mill', axis: 'atk', label: 'Mill', weight: 1.5, test: (_c, o) => /(player|opponent)s? mills?|mills? (that|those|target) |(each|target) (player|opponent)[^.]*mills?/.test(o) && !/^you mill|you may mill/.test(o) },
  { id: 'drain', axis: 'atk', label: 'Life loss', weight: 1.5, test: (_c, o) => /(each opponent|target (player|opponent)|that player|defending player|each other player|opponent) loses? (\d+|x|that much|life)/.test(o) },

  // Controlling: answers, best when they hit many creatures at once
  {
    id: 'wipe', axis: 'ctl', label: 'Mass removal', weight: 4,
    test: (c, o) =>
      (c.keywords.includes('overload') && /destroy|exile|return|damage|gets? -\d/.test(o)) ||
      /(destroy|exile|return) (all|each)( other)? ((non\w+|tapped|untapped|attacking|blocking|other) )*(creatures?|nonland permanents|permanents)|(all|each)( other)? creatures?[^.]{0,40} gets? -\d|creatures (that aren't|that are not|other than)[^.]{0,40} get -\d|-1\/-1 counters? on each creature|creatures (your opponents control|you don't control|enchanted player controls|target (player|opponent) controls|that player controls) gets? -\d|damage to (each|all)( other)? creatures?|damage to each (opponent and each )?creature|and each other creature|radiance|divided as you choose|each opponent sacrifices|(destroy|exile|return|damage to|sacrifices?) (up to (two|three|four|five|x)|any number of) target creatures|(up to (two|three|four|five|x)|any number of) target creatures[^.]*(get -|can't block|can't attack|deals? damage)/.test(o),
  },
  { id: 'removal', axis: 'ctl', label: 'Targeted removal', weight: 1.5, test: (_c, o) => /(destroy|exile) target (creature|permanent|nonland|artifact|enchantment|attacking|tapped|nontoken)|damage( equal to [^.]{1,40}?)? to (any target|target ((attacking|blocking|tapped) )*(or (attacking|blocking) )?creature)|target creature [^.]*gets [-+]\d+\/-\d|target creature [^.]*gets -\d|-1\/-1 counters? on (target|up to (one|two|three)) |fights? (target|another|up to)|put target creature on (top|the bottom)|enchanted (creature|permanent)[^.]*(gets -\d|loses all|can't block|can't attack|base power and toughness 0)/.test(o) },
  { id: 'engine', axis: 'ctl', label: 'Repeatable removal', weight: 2, test: (_c, o) => /(\{t\}|whenever|at the beginning)[^.]*(deals? \d+ damage to (any target|target creature|each creature)|gets? -\d+\/-\d+|destroy target creature|-1\/-1 counter on target creature)/.test(o) || /whenever[^.]*creatures your opponents control get -/.test(o) },
  { id: 'edict', axis: 'ctl', label: 'Edict / sacrifice', weight: 1, test: (_c, o) => /(target|each) (player|opponent) sacrifices/.test(o) },
  { id: 'bounce', axis: 'ctl', label: 'Bounce', weight: 0.75, test: (_c, o) => /return (target|up to|all|each) [^.]*to (its|their) owner'?s'? hand/.test(o) },
  { id: 'tapdown', axis: 'ctl', label: 'Tap / freeze', weight: 0.75, test: (c, o) => !massTap(c, o) && /tap (target|up to|all)|doesn't untap|don't untap/.test(o) },
  { id: 'steal', axis: 'ctl', label: 'Steal', weight: 1.5, test: (_c, o) => /gain control of/.test(o) },
  { id: 'counter', axis: 'ctl', label: 'Counterspell', weight: 0.5, test: (_c, o) => /counter target/.test(o) },

  // Supporting: helping the other players
  { id: 'team', axis: 'sup', label: 'Helps teammates', weight: 2, test: (_c, o) => /(each player|target player|each other player|another target player|teammate|each of your opponents and you|you and target)[^.]*(draws?|gains?|adds?|untaps?|creates?|searches|puts?|returns?|may )/.test(o) },
  { id: 'lifegain', axis: 'sup', label: 'Healing', weight: 1, test: (c, o) => kw(c, 'lifelink') || /gains? (\d+|x|that much) life|gain life|double [^.]*life total|food token/.test(o) },
  // tapping the whole horde stops its attack for a turn: that's a fog, not removal
  { id: 'fog', axis: 'sup', label: 'Fog / tap them all', weight: 1.5, test: (c, o) => /prevent all (combat )?damage/.test(o) || massTap(c, o) },
  { id: 'protect-other', axis: 'sup', label: 'Protects others', weight: 1, test: (_c, o) => /target (creature|permanent)[^.]* (gains?|gets|have) [^.]*(hexproof|indestructible|protection|shroud)|enchanted (creature|permanent|commander)[^.]* (has|gains?) [^.]*(hexproof|indestructible|protection|shroud)|regenerate target|shield counter/.test(o) },
  { id: 'ramp', axis: 'sup', label: 'Ramp', weight: 1, test: (c, o) => !c.types.includes('Land') && (/adds? \{|adds? one mana|adds? (two|three|x) mana|treasure token|play an additional land|put (a|that) land card [^.]*onto the battlefield/.test(o) || /search your library for [^.]*land/.test(o)) },
  // cheaper spells are ramp you don't have to play: Goblin Electromancer, Starfield Mystic, the Bannerets
  { id: 'cost', axis: 'sup', label: 'Cost reducer', weight: 0.75, test: (_c, o) => /spells? (you (cast|play) )?costs? \{?\d+\}? less|costs? \{?[\dx]+\}? less to (cast|play|activate)/.test(o) },
  { id: 'selection', axis: 'sup', label: 'Card selection', weight: 0.5, test: (_c, o) => /\bscry\b|\bsurveil\b|investigate|clue token|look at the top|reveal (the top|cards from the top)|exile the top [^.]* you may (play|cast)|(play|cast) [^.]* from the top of your library|copy (it|that spell|target (instant|sorcery)|the (exiled|imprinted) card)|(cast|play) the copy/.test(o) },
  { id: 'draw', axis: 'sup', label: 'Card draw', weight: 1, test: (_c, o) => /draws? (a|an|one|two|three|four|x|that many) cards?/.test(o) },
  { id: 'tutor', axis: 'sup', label: 'Tutor', weight: 0.75, test: (_c, o) => /search your library for (a|an|up to)/.test(o) && !/land/.test(o) },
  { id: 'recursion', axis: 'sup', label: 'Recursion', weight: 0.75, test: (_c, o) => /return [^.]*from (your|a|their) graveyard|return (that card|it) to the battlefield|persist|undying/.test(o) },

  // Defender: lots of blockers, or good ones
  // tokens: small ones are expendable chump blockers (Defender); big ones are real attackers (Attacker)
  { id: 'tokens', axis: 'def', label: 'Makes chump blockers', weight: 1.5, test: (_c, o) => tokenMakes(o).some((t) => !t.big) },
  { id: 'many-tokens', axis: 'def', label: 'Makes many chump blockers', weight: 1, test: (_c, o) => tokenMakes(o).some((t) => !t.big && t.many) },
  { id: 'army', axis: 'atk', label: 'Makes attacking tokens', weight: 2, test: (_c, o) => tokenMakes(o).some((t) => t.big) },
  { id: 'wall', axis: 'def', label: 'Blocker body', weight: 1.25, test: (c) => isCreature(c) && (kw(c, 'defender') || num(c.toughness) > num(c.power)) },
  { id: 'tough', axis: 'def', label: 'High toughness', weight: 1, test: (c) => isCreature(c) && num(c.toughness) >= 5 },
  { id: 'reach', axis: 'def', label: 'Reach', weight: 1, test: (c) => kw(c, 'reach') },
  // vigilance lets a creature attack and still be around: an attacker's keyword
  { id: 'vigilance', axis: 'atk', label: 'Vigilance', weight: 0.75, test: (c, o) => kw(c, 'vigilance') || /have vigilance/.test(o) },
  { id: 'protect', axis: 'def', label: 'Team protection', weight: 1.25, test: (c, o) => kw(c, 'indestructible') || /creatures you control (gain|have|get)[^.]*(indestructible|hexproof|protection)/.test(o) },
  { id: 'deterrent', axis: 'def', label: 'Punishes attackers', weight: 1.25, test: (_c, o) => /attacks you|can't attack( you)?\b|attacking creature[^.]*(gets|deals)|whenever [^.]*blocks|can block (an additional|any number|additional)/.test(o) },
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

export const POWER_W = 0.35;
export const TOUGH_W = 0.25;
/** one huge creature (or a typo like 85/5) can't swing a whole deck's role: power and toughness count up to 10 */
export const STAT_CAP = 10;
export const BODY_W = 0.3;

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
    if (Number.isFinite(p)) s.atk += Math.min(STAT_CAP, Math.max(0, p)) * POWER_W;
    if (Number.isFinite(tg)) s.def += Math.min(STAT_CAP, Math.max(0, tg)) * TOUGH_W;
    s.def += BODY_W; // every body can block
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
  /** where each axis's raw points came from (tag id, or __power / __toughness / __bodies), per 10 nonland cards */
  contrib: Record<Axis, Record<string, number>>;
  /** how many cards (copies) earned each tag */
  contribCards: Record<string, number>;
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
    tagCounts: {}, raw: { atk: 0, sup: 0, ctl: 0, def: 0 }, contrib: { atk: {}, sup: {}, ctl: {}, def: {} }, contribCards: {}, evasive: 0, evasionShare: 0, evasivePower: 0, evasionBreakdown: {},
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
    const add = (a: Axis, k: string, v: number) => (st.contrib[a][k] = (st.contrib[a][k] ?? 0) + v);
    for (const id of tags) {
      const t = TAG_BY_ID[id];
      if (!t) continue;
      add(t.axis, id, (weights[id] ?? t.weight) * q);
      st.contribCards[id] = (st.contribCards[id] ?? 0) + q;
    }
    if (creature) {
      const p = num(c.power), t = num(c.toughness);
      if (Number.isFinite(p)) add('atk', '__power', Math.min(STAT_CAP, Math.max(0, p)) * POWER_W * q);
      if (Number.isFinite(t)) add('def', '__toughness', Math.min(STAT_CAP, Math.max(0, t)) * TOUGH_W * q);
      add('def', '__bodies', BODY_W * q);
    }
  }
  st.avgMv = st.nonland ? mvSum / st.nonland : 0;
  st.avgPower = pN ? pSum / pN : 0;
  st.avgToughness = tN ? tSum / tN : 0;
  st.evasionShare = st.creatures ? st.evasive / st.creatures : 0;
  st.evasivePower = st.creatures ? evPw / st.creatures : 0;
  const per = st.nonland ? 10 / st.nonland : 0;
  for (const a of AXES) {
    st.raw[a] *= per;
    for (const k of Object.keys(st.contrib[a])) st.contrib[a][k] *= per;
  }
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

/**
 * Raw points per 10 non-land cards that a typical deck earns on each axis
 * (the average of the labeled decks the model was tuned on). Dividing by these
 * puts the four axes on equal footing before they're turned into shares.
 */
export const AXIS_BASELINE: Record<Axis, number> = { atk: 10, sup: 6.7, ctl: 5, def: 13 };

/** Split 100 points across the axes in proportion to v (largest-remainder rounding, so they add to exactly 100). */
function toHundred(v: Record<Axis, number>): Record<Axis, number> {
  const total = AXES.reduce((s, a) => s + Math.max(0, v[a]), 0);
  if (!total) return { atk: 25, sup: 25, ctl: 25, def: 25 };
  const exact = AXES.map((a) => [a, (Math.max(0, v[a]) / total) * 100] as const);
  const out = Object.fromEntries(exact.map(([a, x]) => [a, Math.floor(x)])) as Record<Axis, number>;
  let left = 100 - AXES.reduce((s, a) => s + out[a], 0);
  for (const [a] of [...exact].sort((x, y) => (y[1] % 1) - (x[1] % 1))) {
    if (left <= 0) break;
    out[a]++;
    left--;
  }
  return out;
}

/** Each deck's profile: how its 100 points split across Attacker / Support / Sweeper / Defender. */
export function scaledScores(stats: Map<string, DeckStats>, decks: Deck[], _settings: Settings): Map<string, Record<Axis, number>> {
  const out = new Map<string, Record<Axis, number>>();
  for (const d of decks) {
    const s = stats.get(d.id);
    if (!s) continue;
    const norm = Object.fromEntries(AXES.map((a) => [a, s.raw[a] / AXIS_BASELINE[a]])) as Record<Axis, number>;
    out.set(d.id, toHundred(norm));
  }
  return out;
}

/** Settings saved before the current difficulty formula get its default weights. */
export function upgradeSettings<T extends Partial<Settings>>(st: T): T {
  let out = st;
  if ((out.hordeModel ?? 1) < 2) out = { ...out, hordeModel: 2, hordeEvasionWeight: 5, hordeToughnessWeight: 0.25 };
  if ((out.tagModel ?? 1) < TAG_MODEL) out = { ...out, tagModel: TAG_MODEL, tagWeights: defaultTagWeights() };
  return out;
}

/** Bump when the role tags change, so saved weights reset to the new defaults. */
export const TAG_MODEL = 6;

export const ROLE_NAME: Record<Axis, string> = { atk: 'Attacker', sup: 'Support', ctl: 'Sweeper', def: 'Defender' };

/** A player deck's role from its four scores; two roles when they're close. */
export function deckRole(sc: Record<Axis, number>): { primary: Axis; secondary?: Axis; label: string } {
  const sorted = (Object.keys(sc) as Axis[]).sort((a, b) => sc[b] - sc[a]);
  const [a, b] = sorted;
  const close = sc[a] - sc[b] <= 8;
  return { primary: a, secondary: close ? b : undefined, label: close ? `${ROLE_NAME[a]}/${ROLE_NAME[b]}` : ROLE_NAME[a] };
}
