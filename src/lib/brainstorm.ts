/**
 * Brainstorm: pick colors and a role, get deck ideas.
 * Player decks are built around a class (Wizard, Cleric…) with a legendary commander;
 * horde decks around a race (Goblin, Zombie…). Ideas are scored with the same role and
 * difficulty model as your real decks, and never repeat a type + colors already in your pool.
 */
import type { Axis, Card, DB, Deck, Settings } from './types';
import { AXES } from './types';
import { fromScryfall } from './scryfall';
import { autoTags, deckStats, hordeDifficulty, scaledScores, TAG_BY_ID, HORDE_TIERS } from './analysis';

const API = 'https://api.scryfall.com';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const COLORS = ['W', 'U', 'B', 'R', 'G'] as const;
const NAMES: Record<string, string> = {
  '': 'Colorless', W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green',
  WU: 'Azorius', UB: 'Dimir', BR: 'Rakdos', RG: 'Gruul', WG: 'Selesnya', WB: 'Orzhov', UR: 'Izzet', BG: 'Golgari', WR: 'Boros', UG: 'Simic',
  WUB: 'Esper', UBR: 'Grixis', BRG: 'Jund', WRG: 'Naya', WUG: 'Bant', WBG: 'Abzan', WUR: 'Jeskai', UBG: 'Sultai', WBR: 'Mardu', URG: 'Temur',
  WUBR: 'Yore-Tiller', UBRG: 'Glint-Eye', WBRG: 'Dune-Brood', WURG: 'Ink-Treader', WUBG: 'Witch-Maw', WUBRG: 'Five-color',
};
export const colorKey = (cs: Iterable<string>) => COLORS.filter((c) => [...cs].includes(c)).join('');
export const colorName = (cs: Iterable<string>) => NAMES[colorKey(cs)] ?? colorKey(cs);

/** Creature types that name what someone does (player decks) rather than what they are (horde decks). */
export const CLASSES = new Set(
  'Advisor Archer Artificer Assassin Barbarian Bard Berserker Citizen Cleric Coward Detective Doctor Druid Employee Flagbearer Gamer Hero Knight Mercenary Minion Monk Ninja Noble Peasant Performer Pilot Pirate Ranger Rebel Rigger Rogue Samurai Scientist Scout Shaman Soldier Spellshaper Survivor Warlock Warrior Wizard Ally Inkling Mystic'.split(' '),
);
const TOO_GENERIC = new Set(['Human', 'Creature', 'Token']);

const IRREGULAR: Record<string, string> = { Elf: 'Elves', Wolf: 'Wolves', Dwarf: 'Dwarves', Mouse: 'Mice', Fungus: 'Fungi', Werewolf: 'Werewolves', Thief: 'Thieves', Ox: 'Oxen', Sheep: 'Sheep', Fish: 'Fish', Octopus: 'Octopuses', Cyclops: 'Cyclopes', Sphinx: 'Sphinxes', Fox: 'Foxes', Ninja: 'Ninjas', Samurai: 'Samurai', Kithkin: 'Kithkin', Merfolk: 'Merfolk', Eldrazi: 'Eldrazi', Phyrexian: 'Phyrexians', Treefolk: 'Treefolk' };
export function plural(t: string) {
  if (IRREGULAR[t]) return IRREGULAR[t];
  if (/[^aeiou]y$/.test(t)) return t.slice(0, -1) + 'ies';
  if (/(s|x|ch|sh)$/.test(t)) return t + 'es';
  if (/[^aeiou]o$/.test(t)) return t + 'es';
  return t + 's';
}
export function singular(w: string) {
  const s = w.trim();
  for (const [a, b] of Object.entries(IRREGULAR)) if (b.toLowerCase() === s.toLowerCase()) return a;
  if (/ies$/i.test(s)) return s.slice(0, -3) + 'y';
  if (/(ches|shes|xes|sses|oes)$/i.test(s)) return s.slice(0, -2);
  if (/[^s]s$/i.test(s)) return s.slice(0, -1);
  return s;
}

/* ---------------- your pool ---------------- */

export interface Taken {
  type: string;
  colors: string;
  deck: string;
  kind: Deck['kind'];
}

/** Each deck's type (from its name) and colors (the commander's for player decks, the cards' for horde decks). */
export function poolOf(db: DB): Taken[] {
  return db.decks.map((d) => {
    const cmd = d.entries.filter((e) => e.section === 'commander').map((e) => db.cards[e.key]).filter(Boolean);
    const from = d.kind === 'player' && cmd.length ? cmd : d.entries.map((e) => db.cards[e.key]).filter((c) => c && !c.types.includes('Land'));
    const cs = new Set<string>();
    from.forEach((c) => (c.colorIdentity ?? c.colors ?? []).forEach((x) => cs.add(x)));
    return { type: singular(d.name.replace(/^horde\s*:\s*/i, '').replace(/\s*\(.*\)$/, '').trim()).toLowerCase(), colors: colorKey(cs), deck: d.name, kind: d.kind };
  });
}
export const isTaken = (pool: Taken[], type: string, colors: string) => pool.some((p) => p.type === singular(type).toLowerCase() && p.colors === colors);

/* ---------------- Scryfall ---------------- */

async function search(q: string, pages = 1, signal?: AbortSignal): Promise<any[]> {
  return (await searchT(q, pages, signal)).cards;
}
async function searchT(q: string, pages = 1, signal?: AbortSignal): Promise<{ cards: any[]; total: number }> {
  let total = 0;
  let url: string | null = `${API}/cards/search?order=edhrec&unique=cards&q=${encodeURIComponent(q + ' game:paper -is:funny')}`;
  const out: any[] = [];
  for (let p = 0; p < pages && url; p++) {
    const r: Response = await fetch(url, { signal });
    if (r.status === 404) break;
    if (!r.ok) throw new Error(`Scryfall returned ${r.status}`);
    const j = await r.json();
    total = j.total_cards ?? total;
    out.push(...(j.data ?? []));
    url = j.has_more ? j.next_page : null;
    await sleep(110);
  }
  return { cards: out, total };
}

let typesP: Promise<Set<string>> | null = null;
function creatureTypes(): Promise<Set<string>> {
  typesP ??= fetch(`${API}/catalog/creature-types`)
    .then((r) => r.json())
    .then((j) => new Set<string>(j.data ?? []))
    .catch(() => ((typesP = null), new Set<string>()));
  return typesP;
}

/** Creature types a card's text cares about ("other Advisors you control", "create a Servo"). */
export function mentionedTypes(c: Card, types: Set<string>): Map<string, number> {
  const m = new Map<string, number>();
  const text = c.oracle.replace(new RegExp(c.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), '');
  for (const w of text.match(/\b[A-Z][a-z'-]+\b/g) ?? []) {
    const s = types.has(w) ? w : types.has(singular(w)) ? singular(w) : null;
    if (s && !TOO_GENERIC.has(s)) m.set(s, (m.get(s) ?? 0) + 1);
  }
  return m;
}

/** The four role shares (adding to 100) a set of cards would have as a deck, by the same model as your decks. */
export function rolesOf(cards: Card[], settings: Settings, commander?: Card): { shares: Record<Axis, number>; stats: ReturnType<typeof deckStats> } {
  const db: DB = { version: 1, decks: [], cards: {}, overrides: {}, settings };
  const deck: Deck = { id: 'x', name: 'x', kind: commander ? 'player' : 'horde', entries: [], createdAt: 0, updatedAt: 0 };
  for (const c of [...(commander ? [commander] : []), ...cards]) {
    if (db.cards[c.key]) continue;
    db.cards[c.key] = c;
    deck.entries.push({ name: c.name, key: c.key, qty: 1, section: c === commander ? 'commander' : 'main' });
  }
  const stats = deckStats(deck, db);
  return { shares: scaledScores(new Map([['x', stats]]), [deck], settings).get('x')!, stats };
}

/* ---------------- ideas ---------------- */

export interface Idea {
  type: string;
  colors: string;
  kind: Deck['kind'];
  commander?: Card;
  /** commander's identity is only part of the colors you picked */
  closeLegend?: boolean;
  /** no legend of this type exists in these colors: this one is the nearest to retype */
  similarLegend?: boolean;
  members?: number;
  total?: number;
  others: Card[];
  cards: Card[];
  shares?: Record<Axis, number>;
  horde?: ReturnType<typeof hordeDifficulty>;
  fit: number;
  why: string[];
  tweaks: string[];
}

export type Goal = Axis | 'Easy' | 'Medium' | 'Hard' | 'Brutal';

export async function brainstorm(
  opts: { kind: Deck['kind']; colors: string; goal: Goal; db: DB; settings: Settings },
  say: (line: string) => void,
  signal?: AbortSignal,
): Promise<Idea[]> {
  const { kind, colors, goal, db, settings } = opts;
  const pool = poolOf(db);
  const idq = colors || 'c';
  const types = await creatureTypes();
  return kind === 'player' ? playerIdeas() : hordeIdeas();

  async function playerIdeas(): Promise<Idea[]> {
    const role = goal as Axis;
    say(`Looking for ${colorName(colors)} legends`);
    let raw = await search(`is:commander id=${idq}`, 2, signal);
    const exact = new Set(raw.map((x) => x.id));
    if (raw.length < 25 && colors.length > 1) {
      say(`Only ${raw.length} exact ${colorName(colors)} legends; adding close ones you could tweak`);
      raw = [...raw, ...(await search(`is:commander id<${idq} -id=c`, 1, signal))];
    }
    const legends = raw.map((sc) => ({ cmd: fromScryfall(sc), close: !exact.has(sc.id) }));
    say(`Found ${legends.length} legends. Counting ${colorName(colors)} classes`);
    const creatures = (await search(`t:creature id<=${idq}`, 3, signal)).map(fromScryfall);
    const members = new Map<string, number>();
    for (const c of creatures) for (const t of c.subtypes) if (CLASSES.has(t)) members.set(t, (members.get(t) ?? 0) + 1);
    // how many legends already build around each class: fewer = more untapped
    const mentions = new Map<string, number>();
    const solo = new Map<Card, number>();
    for (const l of legends) {
      for (const t of mentionedTypes(l.cmd, types).keys()) mentions.set(t, (mentions.get(t) ?? 0) + 1);
      solo.set(l.cmd, rolesOf([], settings, l.cmd).shares[role]);
    }
    const classes = [...CLASSES].filter((t) => ((members.get(t) ?? 0) >= 5 || (mentions.get(t) ?? 0) > 0) && !isTaken(pool, t, colors));
    const legendsFor = (t: string) =>
      legends
        .map((l) => ({ ...l, tribal: mentionedTypes(l.cmd, types).has(t), is: l.cmd.subtypes.includes(t) }))
        .filter((l, i, arr) => (l.tribal || l.is) && arr.findIndex((x) => x.cmd.name === l.cmd.name) === i)
        .sort((a, b) => Number(a.close) - Number(b.close) || Number(b.tribal) - Number(a.tribal) || solo.get(b.cmd)! - solo.get(a.cmd)!);
    const pre = (t: string) => {
      const ls = legendsFor(t);
      const bestSolo = Math.max(0, ...ls.map((l) => solo.get(l.cmd)!));
      return Math.min(25, members.get(t) ?? 0) + bestSolo * 0.6 + (ls.length ? 10 : 0) + 12 / (1 + (mentions.get(t) ?? 0)) + (pool.some((p) => p.type === t.toLowerCase()) ? -6 : 4);
    };
    const shortlist = classes.sort((a, b) => pre(b) - pre(a)).slice(0, 8);
    if (!shortlist.length) return [];
    say(`Shortlist: ${shortlist.map(plural).join(', ')}`);

    // most classes lean on spells as much as bodies: gather the role's instants and sorceries once
    say(`Gathering ${colorName(colors)} ${roleWord(role)} instants and sorceries`);
    const spells = (await search(`(t:instant or t:sorcery) id<=${idq}`, 2, signal)).map(fromScryfall).filter((c) => autoTags(c).some((id) => TAG_BY_ID[id]?.axis === role)).slice(0, 14);

    const ideas: Idea[] = [];
    for (const theme of shortlist) {
      if (signal?.aborted) break;
      say(`Pulling ${colorName(colors)} ${plural(theme)} and scoring them as a ${roleWord(role)} deck`);
      const { cards: tr, total } = await searchT(`(t:"${theme}" or o:"${plural(theme)}") id<=${idq} -t:land`, 1, signal);
      const tribe = tr.map(fromScryfall);
      const bodies = tribe.filter((c) => c.subtypes.includes(theme));
      if (bodies.length < 5) continue;
      let ls = legendsFor(theme);
      let similar = false;
      if (!ls.length) {
        // no legend of this class: the closest legend for the role, to retype
        ls = legends.filter((l) => !l.close).sort((a, b) => solo.get(b.cmd)! - solo.get(a.cmd)!).slice(0, 3).map((l) => ({ ...l, tribal: false, is: false }));
        similar = true;
      }
      const names = new Set(ls.map((o) => o.cmd.name));
      const cards = tribe.filter((c) => !names.has(c.name)).slice(0, 26);
      const deckCards = [...cards, ...spells.filter((s) => !cards.some((c) => c.name === s.name))];
      let best: { l: (typeof ls)[0]; shares: Record<Axis, number>; stats: ReturnType<typeof deckStats>; fit: number } | null = null;
      for (const l of ls.slice(0, 4)) {
        const r = rolesOf(deckCards, settings, l.cmd);
        const fit = 0.75 * r.shares[role] + 0.25 * solo.get(l.cmd)! + (l.tribal ? 12 : 0) + 8 / (1 + (mentions.get(theme) ?? 0)) - (l.close ? 6 : 0) - (similar ? 6 : 0);
        if (!best || fit > best.fit) best = { l, ...r, fit };
      }
      if (!best) continue;
      const tw = tweaksFor(best.l.cmd, theme, colors, role, best.l.close);
      ideas.push({
        type: theme,
        colors,
        kind,
        commander: best.l.cmd,
        closeLegend: best.l.close,
        similarLegend: similar,
        others: [...new Map(ls.filter((o) => o.cmd.name !== best!.l.cmd.name).map((o) => [o.cmd.name, o.cmd])).values()].slice(0, 3),
        cards: [...cards, ...spells.filter((s) => !cards.some((c) => c.name === s.name)).slice(0, 10)],
        members: Math.max(bodies.length, members.get(theme) ?? 0),
        total,
        shares: best.shares,
        fit: best.fit,
        why: [
          `${Math.max(bodies.length, members.get(theme) ?? 0)} ${colorName(colors)} ${plural(theme)}`,
          ...((mentions.get(theme) ?? 0) <= 1 ? ['few legends build around them yet'] : []),
          ...topReasons(best.stats, role, cards.length),
        ],
        tweaks: tw,
      });
    }
    say('Done');
    return ideas.sort((a, b) => b.fit - a.fit);
  }

  async function hordeIdeas(): Promise<Idea[]> {
    const tier = goal as string;
    say(`Looking through ${colorName(colors)} creatures`);
    const raw = (await search(`t:creature id<=${idq}`, 3, signal)).map(fromScryfall);
    const races = new Map<string, Card[]>();
    for (const c of raw) for (const t of c.subtypes) if (types.has(t) && !CLASSES.has(t) && !TOO_GENERIC.has(t)) races.set(t, [...(races.get(t) ?? []), c]);
    const list = [...races.entries()].filter(([t, cs]) => cs.length >= 6 && !isTaken(pool, t, colors)).sort((a, b) => b[1].length - a[1].length).slice(0, 14);
    say(`Races with enough cards: ${list.map(([t]) => plural(t)).join(', ')}`);
    const range = HORDE_TIERS.findIndex((t) => t.label === tier);
    const lo = range > 0 ? HORDE_TIERS[range - 1].max : 0;
    const hi = HORDE_TIERS[range]?.max === Infinity ? lo + 3 : HORDE_TIERS[range]?.max ?? lo + 3;
    const ideas: Idea[] = [];
    for (const [race, cs] of list) {
      say(`Sizing up ${plural(race)}`);
      const { stats } = rolesOf(cs, settings);
      const h = hordeDifficulty(stats, settings);
      const mid = (lo + hi) / 2;
      const fit = 100 - 25 * Math.abs(h.score - mid) + Math.min(20, cs.length) - (h.tier === tier ? 0 : 30);
      ideas.push({
        type: race,
        colors,
        kind,
        others: [],
        cards: cs.slice(0, 40),
        horde: h,
        fit,
        why: [`${cs.length} ${colorName(colors)} ${plural(race)} to draw from`, `average ${h.avgPower.toFixed(1)}/${h.avgToughness.toFixed(1)}`, h.evasivePower > 0.3 ? 'lots of evasive power' : 'mostly ground bodies'],
        tweaks: h.tier !== tier ? [h.score < lo ? `Plays ${h.tier.toLowerCase()}: lean on the bigger ${plural(race)} or add evasion to reach ${tier}.` : `Plays ${h.tier.toLowerCase()}: cut the biggest ${plural(race)} or evasion to bring it to ${tier}.`] : [],
      });
    }
    say('Done');
    return ideas.sort((a, b) => b.fit - a.fit);
  }
}

export const roleWord = (a: Axis) => ({ atk: 'DPS', sup: 'Support', ctl: 'Control', def: 'Tank' })[a];

function topReasons(stats: ReturnType<typeof deckStats>, role: Axis, n: number): string[] {
  const c = stats.contrib[role] ?? {};
  const names: Record<string, string> = { __power: 'big power', __toughness: 'high toughness', __bodies: 'lots of bodies' };
  return Object.entries(c)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([k]) => (names[k] ?? TAG_BY_ID[k]?.label ?? k).toLowerCase())
    .concat(n < 20 ? [`only ${n} on-theme cards, so expect to fill in`] : []);
}

function tweaksFor(cmd: Card, theme: string, colors: string, role: Axis, close: boolean): string[] {
  const t: string[] = [];
  const o = cmd.oracle.toLowerCase();
  if (close) {
    const missing = [...colors].filter((c) => !cmd.colorIdentity.includes(c));
    t.push(`Add ${missing.map((m) => `{${m}}`).join('')} to its cost or abilities so it leads a ${colorName(colors)} deck.`);
  }
  if (!cmd.subtypes.includes(theme)) t.push(`Make it a ${theme} so it counts itself.`);
  if (/convoke/.test(o)) t.push('Let teammates tap their creatures to help pay for convoke.');
  if (role === 'sup' && /you control|you gain|you draw|draw a card/.test(o) && !/each player|target player|teammate/.test(o)) t.push('Change "you" to "you and target teammate" so the whole table benefits.');
  if (role === 'def' && !/vigilance|indestructible|defender/.test(o)) t.push('Give it vigilance or "other creatures you control get +0/+2".');
  if (role === 'ctl' && !/tap|destroy|exile|counter/.test(o)) t.push('Add a tap or freeze trigger when one of your ' + plural(theme) + ' enters.');
  if (role === 'atk' && !/haste|attacks|double strike/.test(o)) t.push(`Give your ${plural(theme)} haste, or a trigger when they attack.`);
  return t.slice(0, 3);
}

export function deckListFor(idea: Idea): string {
  const lines: string[] = [];
  if (idea.commander) lines.push('Commander', `1 ${idea.commander.name}`, '', 'Deck');
  for (const c of idea.cards.slice(0, idea.kind === 'player' ? 30 : 40)) lines.push(`1 ${c.name}`);
  return lines.join('\n');
}

/* ---------------- start from a class ---------------- */

export interface ClassFit {
  colors: string;
  members: number;
  shares: Record<Axis, number>;
  legend?: Card;
  legendIsClose?: boolean;
  taken?: string;
  cards: Card[];
}

const COMBOS = (() => {
  const out: string[] = [];
  for (let m = 1; m < 32; m++) {
    const k = COLORS.filter((_, i) => m & (1 << i)).join('');
    if (k.length <= 3) out.push(k);
  }
  return out;
})();

/** Where a class lives: which colors have enough of them, and what role each would play. */
export async function exploreClass(name: string, db: DB, settings: Settings, say: (l: string) => void, signal?: AbortSignal): Promise<{ type: string; fits: ClassFit[] }> {
  const types = await creatureTypes();
  const want = singular(name.trim().replace(/^./, (c) => c.toUpperCase()));
  const type = [...types].find((t) => t.toLowerCase() === want.toLowerCase()) ?? want;
  if (types.size && !types.has(type)) throw new Error(`"${name}" isn't a creature type`);
  say(`Gathering every ${type}`);
  const all = (await search(`t:"${type}" or o:"${plural(type)}"`, 3, signal)).map(fromScryfall);
  const bodies = all.filter((c) => c.subtypes.includes(type));
  say(`${bodies.length} ${plural(type)} found. Checking every 1, 2 and 3 color mix`);
  const pool = poolOf(db);
  const fits: ClassFit[] = [];
  for (const k of COMBOS) {
    const inC = (c: Card) => c.colorIdentity.every((x) => k.includes(x));
    const mem = bodies.filter(inC);
    // every color in the mix must bring at least one of them, or it's just a smaller mix
    if (mem.length < 5 || ![...k].every((x) => mem.some((c) => c.colorIdentity.includes(x)))) continue;
    const cards = all.filter(inC);
    const legends = cards.filter((c) => c.supertypes.includes('Legendary') && c.types.includes('Creature'));
    const exactL = legends.find((c) => colorKey(c.colorIdentity) === k);
    const legend = exactL ?? legends.sort((a, b) => b.colorIdentity.length - a.colorIdentity.length)[0];
    const { shares } = rolesOf(cards.filter((c) => c !== legend).slice(0, 35), settings, legend);
    const taken = pool.find((p) => p.type === type.toLowerCase() && p.colors === k);
    fits.push({ colors: k, members: mem.length, shares, legend, legendIsClose: !!legend && !exactL, taken: taken?.deck, cards: cards.slice(0, 30) });
  }
  say('Done');
  return { type, fits: fits.sort((a, b) => b.members - a.members) };
}

export { AXES };
