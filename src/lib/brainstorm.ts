/**
 * Brainstorm: pick colors and a role, get deck ideas.
 * Player decks are built around a class (Wizard, Cleric…) with a legendary commander;
 * horde decks around a race (Goblin, Zombie…). Ideas are scored with the same role and
 * difficulty model as your real decks, and never repeat a type + colors already in your pool.
 */
import { teamJobs, JOB_BY_ID } from './jobs';
import { ART, CLASS_HOME, ELEMENTS as FLAVORS, OTAG } from './homecolors';
import type { Axis, Card, DB, Deck, Settings } from './types';
import { AXES } from './types';
import { fromScryfall, sfFetch } from './scryfall';
import { localCreatureTypes, localSearch } from './localcards';
import { INVENTED, CLASS_EXTRA, DESIGN_LAB, ELEMENTS, ELEMENT_CLASS } from './classes';
import { hasEvasion, autoTags, deckStats, hordeDifficulty, scaledScores, TAG_BY_ID, HORDE_TIERS } from './analysis';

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
  // the site's weekly copy of Scryfall answers most searches without asking Scryfall at all
  const local = await localSearch(q, pages);
  if (local) return local;
  // art and oracle tags aren't in bulk data: answer without them unless that leaves almost nothing
  const loose = await localSearch(q, pages, true);
  if (loose && loose.total >= 5) return loose;
  try {
    return await liveSearch(q, pages, signal);
  } catch (e: any) {
    // Scryfall busy: answer from the local copy anyway, without the art/oracle tag parts
    if (e?.name === 'AbortError') throw e;
    const lenient = await localSearch(q, pages, true);
    if (lenient) return lenient;
    throw e;
  }
}
async function liveSearch(q: string, pages = 1, signal?: AbortSignal): Promise<{ cards: any[]; total: number }> {
  let total = 0;
  let url: string | null = `${API}/cards/search?order=edhrec&unique=cards&q=${encodeURIComponent(q + ' game:paper -is:funny')}`;
  const out: any[] = [];
  for (let p = 0; p < pages && url; p++) {
    const r: Response = await sfFetch(url, { signal });
    if (r.status === 404) break;
    if (!r.ok) throw new Error(`Scryfall returned ${r.status}`);
    const j = await r.json();
    total = j.total_cards ?? total;
    out.push(...(j.data ?? []));
    url = j.has_more ? j.next_page : null;
  }
  return { cards: out, total };
}

let typesP: Promise<Set<string>> | null = null;
function creatureTypes(): Promise<Set<string>> {
  // from the site's own card data first; Scryfall's catalog only if that's missing
  typesP ??= localCreatureTypes()
    .then((local) => local ?? sfFetch(`${API}/catalog/creature-types`).then((r) => r.json()).then((j) => j.data ?? []))
    .then((list: string[]) => new Set<string>(list))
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

export interface Land {
  name: string;
  qty: number;
  card?: Card;
  /** why a nonbasic is here */
  why?: string;
}
const BASIC: Record<string, string> = { W: 'Plains', U: 'Island', B: 'Swamp', R: 'Mountain', G: 'Forest' };
/** Which of these colors a land can make: mana symbols it adds, "any color", basic land types it has or fetches. */
function landColors(c: Card): Set<string> {
  const o = c.oracle;
  const out = new Set<string>();
  if (/any color|mana of any type/i.test(o)) 'WUBRG'.split('').forEach((x) => out.add(x));
  for (const m of o.matchAll(/add[^.]*?\./gi)) for (const sym of m[0].matchAll(/\{([WUBRG])\}/g)) out.add(sym[1]);
  for (const [k, n] of Object.entries(BASIC)) if (c.subtypes.includes(n) || new RegExp(`search[^.]*\\b${n}\\b`, 'i').test(o)) out.add(k);
  return out;
}
/**
 * The 18 lands of a 50-card deck. One color: 18 basics. Two: 9 of each. Three: 4 of each plus 6 lands that fix.
 * A land that really fits the deck (names its type, or does its mechanic) takes the place of one or two basics.
 */
export function manaBase(colors: string, th: Theme, pool: Card[]): Land[] {
  const cs = colors.toUpperCase().split('').filter((c) => BASIC[c]);
  if (!cs.length) return [{ name: 'Wastes', qty: 18 }];
  const ok = pool.filter((c) => c.types.includes('Land') && !c.supertypes.includes('Basic') && c.colorIdentity.every((x) => cs.includes(x)));
  // synergy: the land names the deck's type or does its mechanic
  const words = specific(th).flatMap((t) => [t.toLowerCase(), plural(t).toLowerCase()]);
  const fits = (c: Card) => (th.re?.test(c.oracle.toLowerCase()) ? 'does the deck’s mechanic' : words.some((w) => new RegExp(`\\b${w}\\b`, 'i').test(c.oracle)) ? `cares about ${plural(th.name)}` : '');
  const synergy = ok.filter((c) => fits(c)).slice(0, 2);
  const lands: Land[] = synergy.map((c) => ({ name: c.name, qty: 1, card: c, why: fits(c) }));
  let basics = 18 - lands.length;
  if (cs.length >= 3) {
    // fixing: real duals and tri-lands in exactly these colors first (one dual per color pair), any-color lands last
    const cands = ok.filter((c) => !synergy.includes(c)).map((c) => ({ c, made: [...landColors(c)] }));
    const exact = cands.filter((x) => x.made.length >= 2 && x.made.every((m) => cs.includes(m)));
    const tri = exact.filter((x) => x.made.length >= 3).slice(0, 2);
    const pairs = cs.flatMap((a, i) => cs.slice(i + 1).map((b) => [a, b]));
    const duals: typeof cands = [];
    for (let round = 0; round < 3; round++)
      for (const [a, b] of pairs) {
        const d = exact.find((x) => x.made.length === 2 && x.made.includes(a) && x.made.includes(b) && !duals.includes(x));
        if (d && duals.filter((x) => x.made.includes(a) && x.made.includes(b)).length === round) duals.push(d);
      }
    const anyColor = cands.filter((x) => x.made.length >= 3 && !exact.includes(x));
    const fixing = [...tri, ...duals.slice(0, 6 - tri.length), ...anyColor].slice(0, 6).map((x) => x.c);
    lands.push(...fixing.map((c) => ({ name: c.name, qty: 1, card: c, why: `makes ${[...landColors(c)].filter((x) => cs.includes(x)).join('')}` })));
    basics = 18 - lands.length;
  }
  // basics split as evenly as possible
  cs.forEach((c, i) => {
    const q = Math.floor(basics / cs.length) + (i < basics % cs.length ? 1 : 0);
    if (q > 0) lands.push({ name: BASIC[c], qty: q });
  });
  return lands;
}

const COLOR_WORD: Record<string, string> = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' };

export interface Find {
  label: string;
  q: string;
  /** what kind of search it is, so you learn the syntax */
  kind: 'mechanic' | 'type' | 'otag' | 'art';
}

/** Scryfall oracle tags (otag:) that find each team job */
export const JOB_OTAGS: Record<string, string[]> = {
  swarm: ['token-maker', 'repeatable-token-generator'], wall: [], everyone: [], deter: [], keep: ['gives-indestructible', 'gives-hexproof', 'protection'],
  whittle: ['repeatable-removal', 'pinger'], threats: ['removal', 'edict', 'threaten'], burn: ['burn'], wipe: ['board-wipe'], lock: ['tapper', 'bounce', 'counterspell'],
  evasive: ['evasion'], big: ['anthem', 'combat-trick'], wide: ['token-maker', 'repeatable-token-generator'], direct: ['burn', 'mill', 'life-drain'], fast: ['gives-haste', 'extra-combat'],
  life: ['lifegain'], cards: ['draw', 'card-advantage', 'tutor'], mana: ['ramp', 'mana-rock', 'cost-reducer'], shield: ['fog', 'protection'], revive: ['recursion', 'reanimate'],
};
/** plain rules-text searches for jobs Scryfall has no tag for */
const JOB_ORACLE: Record<string, [string, string]> = {
  swarm: ['Makes tokens', 'o:create o:token'], wall: ['Big walls', 't:creature tou>=5'], everyone: ['Gives every player creatures', '(o:"each player creates" or o:"target player creates")'],
  deter: ['Punishes attackers', '(o:"attacks you" or o:"can\'t attack you")'], keep: ['Indestructible for the team', 'o:"creatures you control" o:indestructible'], wide: ['Makes attacking tokens', 'o:create o:token o:haste'],
  fast: ['Gives haste', 'o:"have haste"'], big: ['Pumps the team', 'o:"creatures you control get +"'],
};

/** The searches that find more of this deck: its mechanic, its type, its team job, and art that fits its flavor and colors. */
export function findMore(th: Theme, colors: string, jobIds: string[]): Find[] {
  const id = colors ? ` id<=${colors.toLowerCase()}` : '';
  const out: Find[] = [];
  if (th.invented && th.extra) out.push({ kind: 'mechanic', label: `More cards with the ${th.name} mechanic`, q: `(${th.extra})${id}` });
  const types = specific(th).length ? specific(th) : th.invented ? [] : th.types;
  if (types.length) out.push({ kind: 'type', label: `Every ${types.join(' or ')} in your colors`, q: `(${types.map((t) => `t:${t.toLowerCase()}`).join(' or ')})${id}` });
  for (const j of jobIds) {
    const tags = (JOB_OTAGS[j] ?? []).filter((o) => OTAG[o]);
    for (const o of tags.slice(0, 2)) out.push({ kind: 'otag', label: `${JOB_BY_ID[j]?.label ?? j}: cards tagged ${o.replace(/-/g, ' ')}`, q: `otag:${o}${id}` });
    if (!tags.length && JOB_ORACLE[j]) out.push({ kind: 'mechanic', label: `${JOB_BY_ID[j]?.label ?? j}: ${JOB_ORACLE[j][0].toLowerCase()}`, q: `${JOB_ORACLE[j][1]}${id}` });
  }
  // art: the class's own tags first, then elements that live in these colors
  const own = (th.art ?? []).filter((a) => !Object.keys(ART).length || (ART[a]?.n ?? 0) > 0);
  for (const a of own.slice(0, 3)) out.push({ kind: 'art', label: `Art that looks like ${a.replace(/-/g, ' ')}`, q: `art:${a}${id}` });
  const cs = colors.toUpperCase().split('');
  const els = FLAVORS.filter((e) => e.home && cs.some((c) => e.home[0] === c) && !own.includes(e.name)).slice(0, 4);
  if (els.length) out.push({ kind: 'art', label: `Elements at home in these colors: ${els.map((e) => e.name).join(', ')}`, q: `(${els.map((e) => `art:${e.name}`).join(' or ')})${id}` });
  return out;
}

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
  kit?: HordeKit;
  built?: Built;
  theme?: Theme;
  /** the mechanic that makes this deck play differently */
  angle?: string;
  /** the 18 lands: basics, plus lands that fit the theme or fix three colors */
  lands?: Land[];
  /** Scryfall searches to find the rest of the deck yourself */
  find?: Find[];
  /** an invented class's home colors (WUBRG letters) */
  home?: string;
  /** what the deck does for the team within its role */
  job?: { label: string; line: string; n: number; fresh: boolean };
  /** an out-of-the-box mechanic idea for this class */
  twist?: string;
  lab?: string;
  /** Pokémon-style elements the cards lean into */
  elements?: { name: string; color: string; share: number }[];
  /** where an invented class comes from (Path of Exile, WoW…) */
  from?: string;
  /** how to make this deck your own class */
  yours?: string[];
  /** card name → color to swap it to, for color balance */
  swaps?: Record<string, string>;
  fit: number;
  why: string[];
  tweaks: string[];
}

export type Goal = Axis | 'Easy' | 'Medium' | 'Hard' | 'Brutal';

/* ---------------- themes: a real class, or an invented one spanning several types ---------------- */

export interface Theme {
  name: string;
  /** creature types that belong to it */
  types: string[];
  /** extra Scryfall terms that are on-theme (oracle words, art tags) */
  extra?: string;
  invented?: boolean;
  blurb?: string;
  /** invented classes: the mechanic that makes it play differently, and where the idea comes from */
  angle?: string;
  from?: string;
  /** the mechanic, as a test on rules text */
  re?: RegExp;
  art?: string[];
  /** roles an invented class suits; it only comes up for these */
  roles?: Axis[];
  /** an out-of-the-box mechanic of its own */
  twist?: string;
  /** where the twist comes from, when it's a mechanic real designers cut */
  lab?: string;
}

/** Invented classes (see classes.ts): MMO-inspired, each with its own mechanic and art. */
export const CONCEPTS: Theme[] = INVENTED.map((c) => ({
  name: c.name,
  types: c.types,
  // search by the mechanic only: art tags are too broad to define a class (they’re offered as art tips instead)
  extra: c.mech,
  invented: true,
  blurb: c.fantasy,
  angle: c.angle,
  from: c.from,
  re: c.re,
  art: c.art,
  roles: CLASS_EXTRA[c.name]?.roles,
  twist: CLASS_EXTRA[c.name]?.twist,
  lab: DESIGN_LAB[c.name]?.note,
}));

export const classTheme = (t: string): Theme => ({ name: t, types: [t], extra: `art:"${t.toLowerCase()}"` });

/** Broad creature types: lots of cards have them, so on their own they don't make a card part of an invented class. */
export const BROAD = new Set(['Human', 'Warrior', 'Soldier', 'Wizard', 'Elemental', 'Spirit', 'Knight', 'Cleric', 'Rogue', 'Shaman', 'Artificer', 'Advisor', 'Citizen', 'Peasant', 'Scout', 'Monk', 'Zombie', 'Beast', 'Elf', 'Merfolk', 'Dwarf', 'Mercenary', 'Ranger', 'Assassin', 'Warlock', 'Druid', 'Horror', 'Demon', 'Angel', 'Bird', 'Faerie', 'Vampire', 'Goblin', 'Construct', 'Wall', 'Pirate', 'Noble', 'Performer', 'Bard']);
const specific = (th: Theme) => (th.invented ? th.types.filter((t) => !BROAD.has(t)) : th.types);

export function themeQuery(th: Theme) {
  // invented classes are their mechanic first: search by it (and its art), plus only the creature types that are specific to it
  const parts = [...specific(th).flatMap((t) => [`t:"${t}"`, `o:"${plural(t)}"`]), ...(th.extra ? [`(${th.extra})`] : [])];
  return `(${parts.join(' or ')})`;
}
/** A creature that belongs to the theme by its type, or by doing the theme's mechanic. */
export function isMember(c: Card, th: Theme): boolean {
  if (!c.types.includes('Creature') && !c.subtypes.includes('Vehicle')) return false;
  const types = specific(th);
  if (types.length && c.subtypes.some((t) => types.includes(t))) return true;
  if (th.re) return th.re.test(c.oracle.toLowerCase());
  if (th.types.length) return false;
  const words = (th.extra ?? '').match(/o:"([^"]+)"/g)?.map((x) => x.slice(3, -1).toLowerCase()) ?? [];
  return words.some((w) => c.oracle.toLowerCase().includes(w.toLowerCase()));
}

/** Share of these cards (0-1) that earn points in the role: by tags, or for Attacker/Defender by being a real body. */
export function roleFit(cards: Card[], role: Axis): number {
  if (!cards.length) return 0;
  const hits = cards.filter((c) => {
    if (autoTags(c).some((id) => TAG_BY_ID[id]?.axis === role)) return true;
    const p = parseInt(c.power ?? ''), t = parseInt(c.toughness ?? '');
    if (role === 'atk' && p >= 3) return true;
    if (role === 'def' && t >= 4) return true;
    return false;
  }).length;
  return hits / cards.length;
}

/* ---------------- mechanical angles ---------------- */

/** Mechanics a deck can be about. Used to give real classes an angle, and to keep every deck’s angle different. */
export const MECHANICS: { label: string; re: RegExp }[] = [
  { label: 'tokens', re: /create [^.]*token/ },
  { label: '+1/+1 counters', re: /\+1\/\+1 counter/ },
  { label: '-1/-1 counters', re: /-1\/-1 counter/ },
  { label: 'blink (exile and return)', re: /exile [^.]*return (it|that card|them) to the battlefield/ },
  { label: 'reanimation', re: /from (your|a) graveyard to the battlefield/ },
  { label: 'sacrifice', re: /sacrifice (a|another) (creature|artifact|permanent)/ },
  { label: 'death triggers', re: /whenever (another|a) (nontoken )?creature (you control )?dies/ },
  { label: 'spellslinging', re: /whenever you cast an instant or sorcery|prowess|magecraft/ },
  { label: 'card draw engines', re: /whenever you draw/ },
  { label: 'lifegain payoffs', re: /whenever you gain life/ },
  { label: 'equipment', re: /equipped creature|\bequip\b/ },
  { label: 'auras', re: /enchanted creature|enchant creature/ },
  { label: 'enchantments', re: /constellation|whenever an enchantment/ },
  { label: 'artifacts', re: /whenever an artifact|artifacts you control|metalcraft|affinity/ },
  { label: 'landfall', re: /landfall|whenever a land enters/ },
  { label: 'flying', re: /creatures you control with flying|with flying you control/ },
  { label: 'tap and freeze', re: /tap target|doesn't untap|don't untap|stun counter/ },
  { label: 'bounce', re: /return [^.]*to its owner's hand/ },
  { label: 'graveyard value', re: /flashback|disturb|escape|unearth|embalm|from your graveyard/ },
  { label: 'deathtouch', re: /deathtouch/ },
  { label: 'fight', re: /\bfights?\b/ },
  { label: 'goad', re: /\bgoad/ },
  { label: 'attack triggers', re: /whenever [^.]* attacks/ },
  { label: 'treasure and food', re: /treasure|food token/ },
  { label: 'copying', re: /copy (target|that|a)/ },
  { label: 'pingers', re: /\{t\}: [^.]*deals 1 damage/ },
  { label: 'scry and top of library', re: /\bscry\b|look at the top|surveil/ },
  { label: 'transform', re: /transform|daybound|nightbound/ },
];

/** Which invented class each mechanic points toward: a real class leaning on it is halfway there. */
export const ANGLE_CLASS: Record<string, string> = {
  tokens: 'Summoner', '+1/+1 counters': 'Chieftain', '-1/-1 counters': 'Occultist', 'blink (exile and return)': 'Mesmer', reanimation: 'Necromancer',
  sacrifice: 'Witchdoctor', 'death triggers': 'Reaper', spellslinging: 'Invoker', 'card draw engines': 'Arcanist', 'lifegain payoffs': 'Templar',
  equipment: 'Battlemage', auras: 'Paladin', enchantments: 'Hierophant', artifacts: 'Puppeteer', landfall: 'Geomancer', flying: 'Aeromancer',
  'tap and freeze': 'Cryomancer', bounce: 'Tidecaller', 'graveyard value': 'Medium', deathtouch: 'Slayer', fight: 'Gladiator', goad: 'Champion',
  'attack triggers': 'Raider', 'treasure and food': 'Smuggler', copying: 'Copycat', pingers: 'Gunslinger', 'scry and top of library': 'Astronomer', transform: 'Skinwalker',
};

/** The mechanic the most of these cards share (at least 20% of them), if any. */
export function angleOf(cards: Card[]): { label: string; share: number } | null {
  if (!cards.length) return null;
  let best: { label: string; share: number } | null = null;
  for (const m of MECHANICS) {
    const n = cards.filter((c) => m.re.test(c.oracle.toLowerCase())).length;
    const share = (n / cards.length) * (m.label === 'tokens' ? 0.6 : 1);
    if (share >= 0.2 && (!best || share > best.share)) best = { label: m.label, share };
  }
  return best;
}

/* ---------------- color balance ---------------- */

export interface Pick {
  card: Card;
  /** suggested color swap so the deck shows all its colors */
  swap?: string;
}

/**
 * Pick n cards, best first, while keeping every chosen color represented.
 * When a color runs out, the best remaining card is suggested as a color swap into it.
 * Colors with almost nothing (fewer than 3 cards) are a splash: a smaller share.
 */
export function pickBalanced(cands: Card[], colors: string, n: number): Pick[] {
  const cs = colors.split('').filter(Boolean);
  const avail = cands.filter((c, i, a) => a.findIndex((x) => x.name === c.name) === i);
  if (cs.length <= 1) return avail.slice(0, n).map((card) => ({ card }));
  const supply = Object.fromEntries(cs.map((c) => [c, avail.filter((x) => x.colorIdentity.includes(c)).length]));
  const weight = Object.fromEntries(cs.map((c) => [c, supply[c] < 3 ? 0.5 : 1]));
  const wsum = cs.reduce((s, c) => s + weight[c], 0);
  const have: Record<string, number> = Object.fromEntries(cs.map((c) => [c, 0]));
  const out: Pick[] = [];
  const used = new Set<string>();
  for (let i = 0; i < n; i++) {
    const total = out.length + 1;
    // the color furthest below its share
    const need = cs.map((c) => [c, (weight[c] / wsum) * total - have[c]] as const).sort((a, b) => b[1] - a[1])[0];
    let pick = need[1] > 0.5 ? avail.find((x) => !used.has(x.name) && x.colorIdentity.includes(need[0])) : undefined;
    let swap: string | undefined;
    if (!pick && need[1] > 0.5) {
      // nothing left in that color: suggest swapping a mono-colored card into it
      pick = avail.find((x) => !used.has(x.name) && x.colorIdentity.length === 1 && x.colorIdentity[0] !== need[0] && !x.supertypes.includes('Legendary'));
      if (pick) swap = need[0];
    }
    pick ??= avail.find((x) => !used.has(x.name));
    if (!pick) break;
    used.add(pick.name);
    const counts = swap ? [swap] : pick.colorIdentity;
    counts.forEach((c) => have[c] !== undefined && have[c]++);
    out.push(swap ? { card: pick, swap } : { card: pick });
  }
  return out;
}

/** "11 red · 9 white" for the chosen colors. */
export function colorSplit(picks: { card: Card; swap?: string; qty?: number }[], colors: string): string {
  const names: Record<string, string> = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' };
  return colors
    .split('')
    .filter(Boolean)
    .map((c) => `${picks.filter((p) => (p.swap ? p.swap === c : p.card.colorIdentity.includes(c))).reduce((s, p) => s + (p.qty ?? 1), 0)} ${names[c]}`)
    .join(' · ');
}

/** Ideas built a batch at a time: the first batch right away, the rest when you ask for more. */
export interface Session {
  ideas: Idea[];
  /** how many candidates are left to build */
  left: number;
  more: (n?: number) => Promise<Idea[]>;
}

function session(cands: (() => Promise<Idea | null>)[], say: (l: string) => void, signal?: AbortSignal): Session {
  const queue = [...cands];
  const s: Session = {
    ideas: [],
    left: queue.length,
    async more(n = 5) {
      const got: Idea[] = [];
      // keep building until n ideas came out (some candidates turn out too thin) or nothing is left
      while (got.length < n && queue.length && !signal?.aborted) {
        const idea = await queue.shift()!();
        if (idea) got.push(idea);
      }
      got.sort((a, b) => b.fit - a.fit);
      s.ideas = [...s.ideas, ...got];
      s.left = queue.length;
      say('Done');
      return got;
    },
  };
  return s;
}

export async function brainstorm(
  /** only: build just this theme (a race for hordes; a class, invented class or type list for players) */
  opts: { kind: Deck['kind']; colors: string; goal: Goal; db: DB; settings: Settings; only?: Theme; style?: 'mix' | 'real' | 'invented' },
  say: (line: string) => void,
  signal?: AbortSignal,
): Promise<Session> {
  const { kind, colors, goal, db, settings, only, style = 'mix' } = opts;
  const pool = poolOf(db);
  const idq = colors || 'c';
  const types = await creatureTypes();
  const s = kind === 'player' ? await playerIdeas() : await hordeIdeas();
  await s.more(5);
  return s;

  async function playerIdeas(): Promise<Session> {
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
    // themes: real classes, plus invented ones (like Gardener) that span several types
    const themes: Theme[] = [...[...CLASSES].map(classTheme), ...CONCEPTS];
    const members = new Map<string, Card[]>();
    for (const th of themes) members.set(th.name, creatures.filter((c) => isMember(c, th)));
    // how many legends already build around each theme: fewer = more untapped
    const mentions = new Map<string, number>();
    const solo = new Map<Card, number>();
    for (const l of legends) solo.set(l.cmd, rolesOf([], settings, l.cmd).shares[role]);
    const cares = (l: Card, th: Theme) => th.types.some((t) => mentionedTypes(l, types).has(t)) || (!th.types.length && isMember(l, th));
    for (const th of themes) mentions.set(th.name, legends.filter((l) => cares(l.cmd, th)).length);
    const cs = colors.split('').filter(Boolean);
    const balanceOf = (cards: Card[]) => (cs.length <= 1 ? 1 : Math.min(...cs.map((c) => cards.filter((x) => x.colorIdentity.includes(c)).length)) / Math.max(1, ...cs.map((c) => cards.filter((x) => x.colorIdentity.includes(c)).length)));
    const usable = themes.filter((th) => {
      if (isTaken(pool, th.name, colors)) return false;
      const n = members.get(th.name)?.length ?? 0;
      if (!th.invented) return n >= 5 || (mentions.get(th.name) ?? 0) > 0;
      // invented classes must suit the role, have real members in these colors, and those members must actually do the role
      const home = CLASS_HOME[th.name] ?? '';
      const offHome = !!home && !cs.some((c) => home.includes(c.toUpperCase()));
      return (!th.roles || th.roles.includes(role)) && n >= (offHome ? 8 : 5) && roleFit(members.get(th.name)!, role) >= 0.15;
    });
    const legendsFor = (th: Theme) =>
      legends
        .map((l) => ({ ...l, tribal: cares(l.cmd, th), is: l.cmd.subtypes.some((t) => th.types.includes(t)) }))
        .filter((l, i, arr) => (l.tribal || l.is) && arr.findIndex((x) => x.cmd.name === l.cmd.name) === i)
        .sort((a, b) => Number(a.close) - Number(b.close) || Number(b.tribal) - Number(a.tribal) || solo.get(b.cmd)! - solo.get(a.cmd)!);
    // mechanics your player decks already lean on: new ideas should bring a different one
    const usedAngles = new Set(
      db.decks
        .filter((d) => d.kind === 'player')
        .map((d) => angleOf(d.entries.map((e) => db.cards[e.key]).filter((c) => c && !c.types.includes('Land')))?.label)
        .filter(Boolean) as string[],
    );
    // invented classes already offered as a next step this run: each one is suggested once
    const bridged = new Set<string>();
    /** The invented class this deck's own cards already lean toward most (at least 3 of them), not yet suggested this run. */
    const bridgeFor = (cards: Card[], theme: string, angle?: string) => {
      const ranked = INVENTED.filter((c) => c.re && c.name !== theme && !bridged.has(c.name) && !isTaken(pool, c.name, colors))
        .map((c) => ({ c, n: cards.filter((x) => c.re!.test(x.oracle.toLowerCase())).length + (angle && ANGLE_CLASS[angle] === c.name ? 1 : 0) }))
        .filter((x) => x.n >= 3)
        .sort((a, b) => b.n - a.n);
      const pick = ranked[0]?.c;
      if (pick) bridged.add(pick.name);
      return pick;
    };
    const pre = (th: Theme) => {
      const ls = legendsFor(th);
      const m = members.get(th.name) ?? [];
      const bestSolo = Math.max(0, ...ls.map((l) => solo.get(l.cmd)!));
      const ang = th.invented ? null : angleOf(m)?.label;
      // does this theme's own cards do the role? (a Farmer pool has nothing for a Sweeper in it)
      const fit = roleFit(m, role);
      // invented classes have home colors (where Magic puts their mechanic and art); off-home they need to earn it
      const home = th.invented ? CLASS_HOME[th.name] ?? '' : '';
      const homeFit = !home ? 0 : cs.some((c) => home.includes(c.toUpperCase())) ? 8 : -12;
      return homeFit + Math.min(25, m.length) + bestSolo * 0.6 + (ls.length ? 10 : 0) + 12 / (1 + (mentions.get(th.name) ?? 0)) + 12 * balanceOf(m) + 40 * fit + (pool.some((p) => p.type === th.name.toLowerCase()) ? -6 : 4) + (ang && !usedAngles.has(ang) ? 5 : 0);
    };
    const ranked = usable.sort((a, b) => pre(b) - pre(a));
    // always leave room for an invented class or two: the unusual ideas
    // how many real vs invented classes to consider
    // ideas are built five at a time, so the pool can be big
    const nReal = style === 'real' ? 25 : style === 'invented' ? 0 : 10;
    const nInv = style === 'invented' ? 30 : style === 'real' ? 0 : 20;
    const keep = new Set([...ranked.filter((t) => !t.invented).slice(0, nReal), ...ranked.filter((t) => t.invented).slice(0, nInv)]);
    // alternate real and invented classes (two real for each invented in a mix), best first within each
    const realQ = ranked.filter((t) => keep.has(t) && !t.invented), invQ = ranked.filter((t) => keep.has(t) && t.invented);
    const mixed: Theme[] = [];
    while (realQ.length || invQ.length) {
      if (style !== 'invented' && realQ.length) mixed.push(realQ.shift()!);
      if (style === 'mix' && realQ.length && mixed.length % 3 === 1) mixed.push(realQ.shift()!);
      if (invQ.length) mixed.push(invQ.shift()!);
      if (style === 'real' && !realQ.length) break;
    }
    const shortlist = only ? [only] : mixed;

    if (only) members.set(only.name, creatures.filter((c) => isMember(c, only)));
    if (!shortlist.length) return session([], say, signal);
    say(`Shortlist: ${shortlist.map((t) => plural(t.name)).join(', ')}`);

    // most classes lean on spells as much as bodies: gather the role's instants and sorceries once
    say(`Gathering ${colorName(colors)} ${roleWord(role)} instants and sorceries`);
    const spellPool = (await search(`(t:instant or t:sorcery) id<=${idq}`, 2, signal)).map(fromScryfall).filter((c) => autoTags(c).some((id) => TAG_BY_ID[id]?.axis === role));

    // lands: the nonbasics in these colors, once
    say(`Gathering ${colorName(colors)} lands`);
    const landPool = (await search(`t:land -t:basic id<=${idq}`, 2, signal)).map(fromScryfall);

    return session(shortlist.map((th) => () => buildTheme(th)), say, signal);

    async function buildTheme(th: Theme): Promise<Idea | null> {
      const theme = th.name;
      say(`Pulling ${colorName(colors)} ${plural(theme)} (by type, text and art) and scoring them as a ${roleWord(role)} deck`);
      const { cards: tr, total } = await searchT(`${themeQuery(th)} id<=${idq} -t:land`, 2, signal);
      const tribe = tr.map(fromScryfall);
      const bodies = tribe.filter((c) => isMember(c, th));
      if (bodies.length < (only ? 1 : 5)) return null;
      let ls = legendsFor(th);
      let similar = false;
      if (!ls.length) {
        // no legend of this class: the closest legend for the role, to retype
        ls = legends.filter((l) => !l.close).sort((a, b) => solo.get(b.cmd)! - solo.get(a.cmd)!).slice(0, 3).map((l) => ({ ...l, tribal: false, is: false }));
        similar = true;
      }
      const names = new Set(ls.map((o) => o.cmd.name));
      const picks = pickBalanced(tribe.filter((c) => !names.has(c.name)), colors, 26);
      const spellPicks = pickBalanced(spellPool.filter((x) => !picks.some((p) => p.card.name === x.name)), colors, 10);
      const cards = picks.map((p) => p.card);
      const deckCards = [...cards, ...spellPicks.map((p) => p.card)];
      let best: { l: (typeof ls)[0]; shares: Record<Axis, number>; stats: ReturnType<typeof deckStats>; fit: number } | null = null;
      for (const l of ls.slice(0, 4)) {
        const r = rolesOf(deckCards, settings, l.cmd);
        const fit = 0.75 * r.shares[role] + 0.25 * solo.get(l.cmd)! + (l.tribal ? 12 : 0) + 8 / (1 + (mentions.get(theme) ?? 0)) + 10 * balanceOf(bodies) - (l.close ? 6 : 0) - (similar ? 6 : 0) + (th.invented ? 4 : 0) + (th.invented || (angleOf(bodies) && !usedAngles.has(angleOf(bodies)!.label)) ? 4 : 0);
        if (!best || fit > best.fit) best = { l, ...r, fit };
      }
      if (!best) return null;
      const all = [...picks, ...spellPicks];
      // shown: about 16 to start from (12 creatures, 4 spells); the rest of the deck is yours to find
      const shown = [...pickBalanced(picks.map((p) => p.card), colors, 12), ...pickBalanced(spellPicks.map((p) => p.card), colors, 4)];
      const swaps = Object.fromEntries(all.filter((p) => p.swap).map((p) => [p.card.name, p.swap!]));
      // the deck's mechanical angle: the invented class's own, or what the real class's cards share
      const found = angleOf(bodies);
      const angle = th.angle ?? (found ? `${plural(theme)} built around ${found.label}` : undefined);
      const fresh = !th.invented && !!found && !usedAngles.has(found.label);
      const tw = tweaksFor(best.l.cmd, theme, colors, role, best.l.close);
      if (Object.keys(swaps).length) tw.unshift(`Color-swap ${Object.keys(swaps).length} card${Object.keys(swaps).length === 1 ? '' : 's'} (marked) so every color pulls its weight.`);
      // make it yours: invented classes need a shared type, real ones can become something new
      const yours: string[] = [];
      if (th.invented && th.types.length) {
        const off = cards.filter((c) => c.types.includes('Creature') && !c.subtypes.some((t) => th.types.includes(t)) && th.re?.test(c.oracle.toLowerCase()));
        if (off.length) yours.push(`Retype ${off.length} creature${off.length === 1 ? " that already does" : "s that already do"} the mechanic (${off.slice(0, 3).map((c) => c.name).join(', ')}${off.length > 3 ? '…' : ''}) as ${th.types[0]}s, so the deck reads as one class.`);
      }
      if (th.invented && !best.l.tribal) yours.push(`Rewrite ${best.l.cmd.name}'s text around the angle (${(th.angle ?? '').toLowerCase()}) and call the deck ${theme}.`);
      const home = th.invented ? CLASS_HOME[th.name] : '';
      if (home && !cs.some((c) => home.includes(c.toUpperCase())))
        yours.push(`${theme}s live in ${home.split('').map((c) => COLOR_WORD[c]).join(' and ')} in Magic. Here, reflavor them for your colors, or color-swap a few of the best ${home.split('').map((c) => COLOR_WORD[c]).join('/')} ones in.`);
      const realArt = (th.art ?? []).filter((a) => (ART[a]?.n ?? 0) > 0);
      if (th.invented && realArt.length) yours.push(`For art, search Scryfall for ${realArt.map((a) => `art:${a} (${ART[a].n})`).join(', ')}.`);
      else if (th.invented && th.art?.length) yours.push(`For art, look for ${th.art.join(', ').replace(/-/g, ' ')} (Scryfall has no art tag for these yet, so browse by name or flavor).`);
      if (!th.invented && found) {
        const idea = bridgeFor(all.map((p) => p.card), theme, found.label);
        yours.push(idea ? `Push it further into an invented class: these ${plural(theme)} already lean on ${idea.angle.charAt(0).toLowerCase() + idea.angle.slice(1)}, so they're halfway to a ${idea.name} (${idea.fantasy}).` : `Name it after its angle: ${found.label} ${plural(theme)} could be their own class.`);
      }
      return {
        type: theme,
        theme: th,
        colors,
        kind,
        commander: best.l.cmd,
        closeLegend: best.l.close,
        similarLegend: similar,
        others: [...new Map(ls.filter((o) => o.cmd.name !== best!.l.cmd.name).map((o) => [o.cmd.name, o.cmd])).values()].slice(0, 3),
        cards: shown.map((p) => p.card),
        lands: manaBase(colors, th, landPool),
        swaps,
        members: bodies.length,
        total,
        shares: best.shares,
        fit: best.fit,
        angle,
        home: th.invented ? CLASS_HOME[th.name] : undefined,
        find: findMore(th, colors, teamJobs(all.map((p) => p.card), role).map((x) => x.job.id)),
        job: (() => {
          const js = teamJobs(all.map((p) => p.card), role);
          if (!js.length) return undefined;
          const j = js[0];
          // does one of your decks already do this job in this role?
          const fresh = !db.decks.some((d) => d.kind === 'player' && teamJobs(d.entries.map((e) => db.cards[e.key]).filter(Boolean), role).some((x) => x.job.id === j.job.id));
          return { label: js.map((x, i) => (i ? x.job.label.charAt(0).toLowerCase() + x.job.label.slice(1) : x.job.label)).join(', and also '), line: j.job.line, n: j.n, fresh };
        })(),
        twist: th.twist,
        lab: th.lab,
        from: th.from,
        yours,
        why: [
          ...(th.invented ? [`invented class: ${th.blurb}`] : []),
          ...(fresh ? [`${found!.label}: a mechanic none of your decks lean on yet`] : []),
          `${bodies.length} ${colorName(colors)} ${plural(theme)}`,
          ...(cs.length > 1 ? [colorSplit(all, colors)] : []),
          ...((mentions.get(theme) ?? 0) <= 1 ? ['few legends build around them yet'] : []),
          ...topReasons(best.stats, role, cards.length),
        ],
        tweaks: tw.slice(0, 4),
      };
    }
  }

  async function hordeIdeas(): Promise<Session> {
    const tier = goal as Tier;
    say(`Looking through ${colorName(colors)} creatures`);
    const raw = (await search(only ? `t:creature id<=${idq} (${only.types.map((t) => `t:"${t}"`).join(' or ') || 't:creature'})` : `t:creature id<=${idq}`, 3, signal)).map(fromScryfall);
    const races = new Map<string, Card[]>();
    for (const c of raw) for (const t of c.subtypes) if (types.has(t) && !CLASSES.has(t) && !TOO_GENERIC.has(t)) races.set(t, [...(races.get(t) ?? []), c]);
    // every color you picked should show up: rank races by size and by how evenly they spread over your colors
    const want = colors.split('').filter(Boolean);
    const spread = (cs: Card[]) => (want.length <= 1 ? 1 : Math.min(...want.map((c) => cs.filter((x) => x.colorIdentity.includes(c)).length)) / Math.max(1, ...want.map((c) => cs.filter((x) => x.colorIdentity.includes(c)).length)));
    const list = only
      ? only.types.map((t) => [t, races.get(t) ?? []] as [string, Card[]]).filter(([, cs]) => cs.length > 0).slice(0, 1)
      : [...races.entries()]
      .filter(([t, cs]) => cs.length >= 6 && !isTaken(pool, t, colors))
      .sort((a, b) => Math.min(30, b[1].length) * (0.4 + spread(b[1])) - Math.min(30, a[1].length) * (0.4 + spread(a[1])))
      .slice(0, 10);
    say(`Races with enough cards: ${list.map(([t]) => plural(t)).join(', ')}`);
    // mechanics your hordes already lean on: a new horde should play differently
    const hordeAngles = new Set(db.decks.filter((d) => d.kind === 'horde').map((d) => angleOf(d.entries.map((e) => db.cards[e.key]).filter((c) => c && c.types.includes('Creature') && !c.types.includes('Token')))?.label).filter(Boolean) as string[]);
    say('Gathering spells that hit everyone and need no choices');
    const general = (await search(`-t:creature -t:land id<=${idq} (o:"all creatures" or o:"each creature" or o:"each player" or o:"each opponent" or o:"creatures you control")`, 2, signal)).map(fromScryfall).filter(noChoices);
    return session(list.map(([race, cs]) => () => buildRace(race, cs)), say, signal);

    async function buildRace(race: string, sample: Card[]): Promise<Idea | null> {
      say(`Finding every ${race}, ${race} tokens and ${plural(race)} spells`);
      // every member in these colors, changelings included, not just the ones in the popular sample
      const full = only ? sample : (await search(`t:creature (t:"${race}" or keyword:changeling) id<=${idq}`, 2, signal)).map(fromScryfall);
      const cs = full.length >= sample.length ? full.filter((c) => c.subtypes.includes(race) || c.keywords.some((k) => /changeling/i.test(k))) : sample;
      const tokens = dedupeTokens((await search(`t:token t:"${race}"`, 1, signal)).map(fromScryfall).filter((c) => c.types.includes('Creature') && c.subtypes.includes(race)));
      if (!tokens.length) return null; // a horde needs its 60 tokens
      // on-theme by text or by art (a generic spell with ${race}s in the picture counts too)
      const themed = (await search(`-t:creature -t:land id<=${idq} (o:"${race}" or o:"${plural(race)}" or art:"${race.toLowerCase()}")`, 2, signal)).map(fromScryfall).filter(noChoices);
      const kit: HordeKit = { race, colors, tokens, creatures: cs, spells: [...themed, ...general.filter((g) => !themed.some((t) => t.name === g.name))] };
      const built = buildHorde(kit, tier, settings);
      const trick = angleOf(cs);
      return {
        type: race,
        colors,
        kind,
        others: [],
        cards: [...built.creatures.map((x) => x.card), ...built.spells.map((x) => x.card)],
        horde: built.horde,
        kit,
        built,
        fit: 100 - 20 * Math.abs(built.horde.score - TIER_TARGET[tier]) + Math.min(15, cs.length) + Math.min(10, themed.length * 2) + 25 * spread(cs) - (built.horde.tier === tier ? 0 : 40) + 3 * Math.min(4, tokens.length) + (trick && !hordeAngles.has(trick.label) ? 6 : 0) + (hordeBoss(kit) ? 4 : 0),
        angle: trick ? `${plural(race)} built around ${trick.label} (${Math.round(trick.share * 100)}% of them)` : undefined,
        find: [
          { kind: 'type', label: `Every ${race} token`, q: `t:token t:${race.toLowerCase()}` },
          { kind: 'type', label: `Every ${race} in your colors`, q: `t:${race.toLowerCase()} id<=${idq}` },
          { kind: 'mechanic', label: `Spells that name ${plural(race)} (the horde can cast them on autopilot if they have no targets)`, q: `-t:creature -t:land o:${race.toLowerCase()} id<=${idq}` },
          { kind: 'otag', label: 'Anthems: the easiest way to make any horde harder', q: `otag:anthem -t:creature id<=${idq}` },
          { kind: 'art', label: `Art with ${plural(race).toLowerCase()} in it`, q: `art:${race.toLowerCase()} -t:creature id<=${idq}` },
        ],
        why: [`${cs.length} ${colorName(colors)} ${plural(race)}`, ...(want.length > 1 ? [colorSplit([...built.creatures, ...built.spells], colors)] : []), `${tokens.length} ${race} token${tokens.length === 1 ? '' : 's'} to pick from`, `${themed.length} on-theme spells (text or art)`],
        tweaks: built.horde.tier !== tier ? [`Its tokens can't quite reach ${tier}: it plays ${built.horde.tier} at best.`] : [],
      };
    }
  }
}

/* ---------------- horde building ---------------- */

export type Tier = 'Easy' | 'Medium' | 'Hard' | 'Brutal';
export const TIER_TARGET: Record<Tier, number> = { Easy: 1.75, Medium: 3.75, Hard: 6.3, Brutal: 9 };

export interface HordeKit {
  race: string;
  colors: string;
  tokens: Card[];
  creatures: Card[];
  spells: Card[];
}
export interface Built {
  tokens: { card: Card; qty: number }[];
  creatures: { card: Card; qty: number; swap?: string }[];
  spells: { card: Card; qty: number; swap?: string }[];
  horde: ReturnType<typeof hordeDifficulty>;
}

/** Spells the horde can cast on autopilot: no targets (other than a player), no choices, no X. */
export function noChoices(c: Card): boolean {
  const o = c.oracle.toLowerCase().replace(/\([^)]*\)/g, '');
  if (/\{x\}/i.test(c.manaCost) || c.types.includes('Planeswalker')) return false;
  // auras and equipment need something to attach to; mana, cards and life do nothing for a horde
  if (c.subtypes.includes('Aura') || c.subtypes.includes('Equipment')) return false;
  if (!hordeUseful(c)) return false;
  if (/\btarget\b(?! (player|opponent))/.test(o)) return false;
  return !/\bchoose\b|you may|search your library|\bdiscard (a|one|two|that|any)|counter target|\bcopy\b|for each mode|\bvote\b|\bscry\b|look at the top|\bexplores?\b|\bmodal\b/.test(o);
}

/** The horde has no hand, no mana and no life total that matters: a spell only helps it if it pressures the players. */
const HORDE_GOOD = new Set(['pump', 'haste', 'extra-combat', 'burn-face', 'drain', 'army', 'tokens', 'many-tokens', 'wipe', 'edict', 'evasion', 'attack-trigger', 'deterrent', 'protect', 'engine', 'removal', 'steal', 'tapdown', 'bounce', 'vigilance']);
export function hordeUseful(c: Card): boolean {
  const o = c.oracle.toLowerCase();
  if (/\badds? \{|add one mana|add (two|three) mana/.test(o) && !/creatures? you control/.test(o)) return false;
  if (/(you|target player|each player) (gain|draw|scry|surveil)/.test(o) && !autoTags(c).some((t) => HOT[t])) return false;
  return autoTags(c).some((t) => HORDE_GOOD.has(t)) || /each (opponent|player)|creatures you control|all creatures|whenever a creature you control/.test(o);
}

const tokenSig = (c: Card) => `${c.power}/${c.toughness} ${[...c.keywords].sort().join(',')} ${c.oracle.length > 0 ? c.oracle.slice(0, 40) : ''}`;
/** A real race token is named for its types ("Cat", "Cat Soldier"), not a copy of a card ("Ajani's Pridemate"). */
const genericToken = (t: Card) => t.name.split(/\s+/).every((w) => t.subtypes.includes(w));
function dedupeTokens(ts: Card[]): Card[] {
  const m = new Map<string, Card>();
  for (const t of ts) if (t.power != null && genericToken(t) && !m.has(tokenSig(t))) m.set(tokenSig(t), t);
  return [...m.values()].slice(0, 12);
}

const SPLITS: number[][] = [[60], [30, 30], [40, 20], [50, 10], [20, 20, 20], [30, 20, 10], [40, 10, 10]];

function hordeScoreOf(parts: { card: Card; qty: number }[], settings: Settings) {
  const db: DB = { version: 1, decks: [], cards: {}, overrides: {}, settings };
  const deck: Deck = { id: 'h', name: 'h', kind: 'horde', entries: [], createdAt: 0, updatedAt: 0 };
  parts.forEach((p, i) => {
    const key = p.card.key + '#' + i;
    db.cards[key] = { ...p.card, key };
    deck.entries.push({ name: p.card.name, key, qty: p.qty, section: 'main' });
  });
  return hordeDifficulty(deckStats(deck, db), settings);
}

/**
 * A full horde for a difficulty: 60 tokens in 1-3 kinds plus 40 non-tokens (about 26 creatures, 14 spells).
 * Tokens set most of the difficulty, so they're chosen last to land on the target.
 */
export function buildHorde(kit: HordeKit, tier: Tier, settings: Settings): Built {
  const target = TIER_TARGET[tier];
  // creatures: easy hordes lean on the small ones, brutal on the big ones
  const sized = [...kit.creatures].sort((a, b) => num(a.power) - num(b.power));
  const pool = tier === 'Easy' ? sized.slice(0, Math.ceil(sized.length * 0.6)) : tier === 'Medium' ? sized : tier === 'Hard' ? sized.slice(Math.floor(sized.length * 0.25)) : sized.slice(Math.floor(sized.length * 0.45));
  // keep the original edhrec order within the size band, and every chosen color represented
  const order = (xs: Card[]) => kit.creatures.filter((c) => xs.includes(c));
  // the horde can't activate abilities or make choices: creatures that only do something when activated come last
  const autopilot = (c: Card) => !/^\{[^}]+\}[^:]*:|\n\{[^}]+\}[^:]*:/.test(c.oracle) && !/you may/i.test(c.oracle) && num(c.power) > 0;
  const ordered = (xs: Card[]) => [...order(xs.filter(autopilot)), ...order(xs.filter((c) => !autopilot(c)))];
  const nonLeg = pool.filter((c) => !c.supertypes.includes('Legendary'));
  // many members: 18 different ones, the best eight twice; few members: more copies of each
  const distinct = nonLeg.length >= 18 ? 18 : 13;
  const picks = pickBalanced(ordered(nonLeg), kit.colors, distinct).concat(pickBalanced(ordered(pool.filter((c) => c.supertypes.includes('Legendary'))), kit.colors, 2));
  const creatures: Built['creatures'] = [];
  let left = 26;
  for (const [i, p] of picks.entries()) {
    if (left <= 0) break;
    const q = p.card.supertypes.includes('Legendary') ? 1 : Math.min(left, distinct === 18 ? (i < 8 ? 2 : 1) : picks.length >= 13 ? 2 : 4);
    creatures.push({ card: p.card, qty: q, ...(p.swap ? { swap: p.swap } : {}) });
    left -= q;
  }
  for (let i = 0; left > 0 && creatures.length; i++) {
    const x = creatures[i % creatures.length];
    if (!x.card.supertypes.includes('Legendary') && x.qty < 4) (x.qty++, left--);
    if (i > 200) break;
  }
  // spells set the mood too: easy hordes get gentle spells, hard ones anthems, haste and burn
  const byHeat = kit.spells.map((c, i) => ({ c, i, h: spellHeat(c) }));
  const sign = tier === 'Easy' ? 1 : tier === 'Medium' ? 0 : -1;
  const ranked = byHeat.sort((a, b) => sign * (a.h - b.h) || a.i - b.i).map((x) => x.c);
  const spells: Built['spells'] = pickBalanced(tier === 'Brutal' ? ranked : ranked.filter((c) => tier === 'Easy' ? spellHeat(c) <= 1 : true), kit.colors, 14).map((p) => ({ card: p.card, qty: 1, ...(p.swap ? { swap: p.swap } : {}) }));
  let sl = 40 - creatures.reduce((s, x) => s + x.qty, 0) - spells.length;
  for (let i = 0; sl > 0 && spells.length && i < 100; i++) {
    const x = spells[i % spells.length];
    if (x.qty < 4) (x.qty++, sl--);
  }
  // too few usable spells: more creatures instead, so the horde is always 100 cards
  for (let i = 0; sl > 0 && creatures.length && i < 200; i++) {
    const x = creatures[i % creatures.length];
    if (!x.card.supertypes.includes('Legendary') && x.qty < 4) (x.qty++, sl--);
  }
  // tokens: try 1-3 kinds and the usual splits; closest to the target wins, fewer kinds break ties
  const ts = kit.tokens;
  let best: { tokens: Built['tokens']; horde: Built['horde']; d: number } | null = null;
  const combos: Card[][] = [];
  for (let i = 0; i < ts.length; i++) {
    combos.push([ts[i]]);
    for (let j = i + 1; j < ts.length; j++) {
      combos.push([ts[i], ts[j]]);
      for (let k = j + 1; k < ts.length; k++) combos.push([ts[i], ts[j], ts[k]]);
    }
  }
  const base = [...creatures, ...spells];
  for (const combo of combos.slice(0, 400)) {
    for (const split of SPLITS.filter((s) => s.length === combo.length)) {
      for (const perm of perms(split)) {
        const tokens = combo.map((card, i) => ({ card, qty: perm[i] }));
        const horde = hordeScoreOf([...tokens, ...base], settings);
        const d = Math.abs(horde.score - target) + (horde.tier === tier ? 0 : 5) + 0.15 * (combo.length - 1);
        if (!best || d < best.d) best = { tokens, horde, d };
      }
    }
  }
  return { tokens: best?.tokens ?? [], creatures, spells, horde: best?.horde ?? hordeScoreOf(base, settings) };
}

const HOT = { pump: 2, haste: 2, 'extra-combat': 3, 'burn-face': 2, drain: 2, 'attack-trigger': 1, army: 2, evasion: 1, wipe: 1 } as Record<string, number>;
const MILD = { lifegain: 1, draw: 1, ramp: 1, fog: 2, selection: 1 } as Record<string, number>;
/** How much a horde spell turns up the pressure: anthems, haste, burn and extra combats are hot; healing, draws and fogs are mild. */
export function spellHeat(c: Card): number {
  const t = autoTags(c);
  return t.reduce((s, id) => s + (HOT[id] ?? 0) - (MILD[id] ?? 0), 0);
}
const heatOf = (b: Built) => b.spells.reduce((s, x) => s + x.qty * Math.max(0, spellHeat(x.card)), 0);

/** What changed between two builds of the same horde, in plain words. */
export function hordeChanges(from: Built, to: Built, fromTier: Tier): string[] {
  const out: string[] = [];
  const tok = (b: Built) => b.tokens.map((x) => `${x.qty}× ${x.card.power}/${x.card.toughness}${x.card.keywords.length ? ' ' + x.card.keywords.join(', ').toLowerCase() : ''}`).join(' + ');
  if (tok(from) !== tok(to)) out.push(`Tokens: ${tok(from)} → ${tok(to)}`);
  const names = (xs: { card: Card }[]) => new Set(xs.map((x) => x.card.name));
  const diff = (a: { card: Card }[], b: { card: Card }[]) => b.filter((x) => !names(a).has(x.card.name)).map((x) => x.card);
  const inC = diff(from.creatures, to.creatures), outC = diff(to.creatures, from.creatures);
  if (inC.length) out.push(`In: ${inC.slice(0, 5).map((c) => `${c.name} (${c.power}/${c.toughness})`).join(', ')}${inC.length > 5 ? '…' : ''}`);
  if (outC.length) out.push(`Out: ${outC.slice(0, 5).map((c) => `${c.name} (${c.power}/${c.toughness})`).join(', ')}${outC.length > 5 ? '…' : ''}`);
  const inS = diff(from.spells, to.spells), outS = diff(to.spells, from.spells);
  if (inS.length || outS.length) out.push(`Spells: ${inS.length ? '+ ' + inS.slice(0, 4).map((c) => c.name).join(', ') : ''}${inS.length && outS.length ? '; ' : ''}${outS.length ? '− ' + outS.slice(0, 4).map((c) => c.name).join(', ') : ''}`);
  const dh = heatOf(to) - heatOf(from);
  if (dh) out.push(`Spell pressure ${dh > 0 ? 'up' : 'down'} ${Math.abs(dh)} (anthems, haste, burn vs. gentler spells)`);
  out.push(`Score ${from.horde.score.toFixed(2)} at ${fromTier} → ${to.horde.score.toFixed(2)}`);
  return out;
}

export interface Lever { dir: 'harder' | 'easier'; text: string; delta: number }
/** Small, concrete swaps that nudge this horde up or down, with how much each moves the score. */
export function hordeLevers(b: Built, kit: HordeKit, settings: Settings): Lever[] {
  const base = b.horde.score;
  const parts = () => [...b.tokens, ...b.creatures, ...b.spells];
  const score = (ps: { card: Card; qty: number }[]) => hordeScoreOf(ps, settings).score;
  const out: Lever[] = [];
  const used = new Set(b.creatures.map((x) => x.card.name));
  const unused = kit.creatures.filter((c) => !used.has(c.name) && c.power != null && !c.supertypes.includes('Legendary') && num(c.power) > 0);
  const pw = (c: Card) => num(c.power) + 0.25 * num(c.toughness) + (hasEvasion(c) ? 2 : 0);
  // creature swaps: weakest out for the strongest unused one, and the reverse
  const nonLeg = b.creatures.filter((x) => !x.card.supertypes.includes('Legendary'));
  const weakest = [...nonLeg].sort((a, c) => pw(a.card) - pw(c.card))[0];
  const strongest = [...nonLeg].sort((a, c) => pw(c.card) - pw(a.card))[0];
  const big = [...unused].sort((a, c) => pw(c) - pw(a))[0];
  const small = [...unused].sort((a, c) => pw(a) - pw(c))[0];
  const swap = (outX: { card: Card; qty: number }, inC: Card) => parts().map((x) => (x === outX ? { card: inC, qty: x.qty } : x));
  if (weakest && big && pw(big) > pw(weakest.card)) out.push({ dir: 'harder', text: `Swap ${weakest.qty}× ${weakest.card.name} for ${weakest.qty}× ${big.name} (${big.power}/${big.toughness})`, delta: score(swap(weakest, big)) - base });
  if (strongest && small && pw(small) < pw(strongest.card)) out.push({ dir: 'easier', text: `Swap ${strongest.qty}× ${strongest.card.name} for ${strongest.qty}× ${small.name} (${small.power}/${small.toughness})`, delta: score(swap(strongest, small)) - base });
  // token swaps: move 10 tokens to the strongest or weakest token kind on offer
  const tk = [...kit.tokens].filter((t) => t.power != null).sort((a, c) => pw(c) - pw(a));
  const biggest = b.tokens.reduce((m, x) => (pw(x.card) > pw(m.card) ? x : m), b.tokens[0]);
  const smallest = b.tokens.reduce((m, x) => (pw(x.card) < pw(m.card) ? x : m), b.tokens[0]);
  const shift = (from: { card: Card; qty: number }, to: Card) => {
    const n = Math.min(10, from.qty);
    const ps = parts().map((x) => ({ card: x.card, qty: x === from ? x.qty - n : x.qty })).filter((x) => x.qty > 0);
    const ex = ps.find((x) => x.card.name === to.name && x.card.power === to.power);
    if (ex) ex.qty += n;
    else ps.push({ card: to, qty: n });
    return { ps, n };
  };
  if (smallest && tk[0] && pw(tk[0]) > pw(smallest.card)) {
    const { ps, n } = shift(smallest, tk[0]);
    out.push({ dir: 'harder', text: `Turn ${n} of the ${smallest.card.power}/${smallest.card.toughness} tokens into ${tk[0].power}/${tk[0].toughness} ${tk[0].name}${tk[0].keywords.length ? ' (' + tk[0].keywords.join(', ').toLowerCase() + ')' : ''}`, delta: score(ps) - base });
  }
  const weakT = tk[tk.length - 1];
  if (biggest && weakT && pw(weakT) < pw(biggest.card)) {
    const { ps, n } = shift(biggest, weakT);
    out.push({ dir: 'easier', text: `Turn ${n} of the ${biggest.card.power}/${biggest.card.toughness} tokens into ${weakT.power}/${weakT.toughness} ${weakT.name}`, delta: score(ps) - base });
  }
  // spells: the score doesn't count them, but they change how the game feels
  const inUse = new Set(b.spells.map((x) => x.card.name));
  const hot = kit.spells.filter((c) => !inUse.has(c.name) && spellHeat(c) >= 2).sort((a, c) => spellHeat(c) - spellHeat(a))[0];
  const hottest = [...b.spells].sort((a, c) => spellHeat(c.card) - spellHeat(a.card))[0];
  if (hot) out.push({ dir: 'harder', text: `Add ${hot.name} (${autoTags(hot).filter((t) => HOT[t]).map((t) => TAG_BY_ID[t]?.label.toLowerCase()).join(', ')}) in place of a gentler spell`, delta: 0 });
  if (hottest && spellHeat(hottest.card) >= 2) out.push({ dir: 'easier', text: `Cut ${hottest.card.name} (${autoTags(hottest.card).filter((t) => HOT[t]).map((t) => TAG_BY_ID[t]?.label.toLowerCase()).join(', ')})`, delta: 0 });
  return out;
}

/** A legendary of the race to use as a boss, and how to bring it in at each difficulty. */
export function hordeBoss(kit: HordeKit): Card | undefined {
  return kit.creatures.filter((c) => c.supertypes.includes('Legendary')).sort((a, b) => num(b.power) + num(b.toughness) - num(a.power) - num(a.toughness))[0];
}
export const BOSS_RULE: Record<Tier, string> = {
  Easy: 'Leave the boss out, or shuffle it into the bottom 20 cards.',
  Medium: 'Shuffle the boss into the bottom half of the horde’s library.',
  Hard: 'Shuffle the boss into the horde’s library; it can show up any time.',
  Brutal: 'The boss starts on the battlefield. The horde wins if it’s still there on turn 10.',
};

function perms(a: number[]): number[][] {
  if (a.length <= 1) return [a];
  const out = new Map<string, number[]>();
  a.forEach((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).forEach((p) => out.set([x, ...p].join(','), [x, ...p])));
  return [...out.values()];
}
const num = (v?: string) => (v && /^\d+$/.test(v) ? parseInt(v) : 0);

export const roleWord = (a: Axis) => ({ atk: 'Attacker', sup: 'Support', ctl: 'Sweeper', def: 'Defender' })[a];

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
  if (!cmd.subtypes.includes(theme) && !CONCEPTS.some((c) => c.name === theme && c.types.some((x) => cmd.subtypes.includes(x)))) t.push(`Make it a ${theme} so it counts itself.`);
  if (/convoke/.test(o)) t.push('Let teammates tap their creatures to help pay for convoke.');
  if (role === 'sup' && /you control|you gain|you draw|draw a card/.test(o) && !/each player|target player|teammate/.test(o)) t.push('Change "you" to "you and target teammate" so the whole table benefits.');
  if (role === 'def' && !/indestructible|defender|\+0\/\+/.test(o)) t.push('Give it "other creatures you control get +0/+2" or indestructible.');
  if (role === 'ctl' && !/tap|destroy|exile|counter/.test(o)) t.push('Add a tap or freeze trigger when one of your ' + plural(theme) + ' enters.');
  if (role === 'atk' && !/haste|attacks|double strike/.test(o)) t.push(`Give your ${plural(theme)} haste, or a trigger when they attack.`);
  return t.slice(0, 3);
}

export function deckListFor(idea: Idea): string {
  if (idea.built) {
    const b = idea.built;
    const line = (x: { card: Card; qty: number }) => `${x.qty} ${x.card.name}${x.card.set && x.card.cn ? ` (${x.card.set.toUpperCase()}) ${x.card.cn}` : ''}`;
    return [...b.tokens.map(line), ...b.creatures.map(line), ...b.spells.map(line)].join('\n');
  }
  const lines: string[] = [];
  if (idea.commander) lines.push('Commander', `1 ${idea.commander.name}`, '', 'Deck');
  for (const c of idea.cards.slice(0, idea.kind === 'player' ? 30 : 40)) lines.push(`1 ${c.name}`);
  for (const l of idea.lands ?? []) lines.push(`${l.qty} ${l.name}`);
  return lines.join('\n');
}

/* ---------------- "Boros goblins", "red white goblin" ---------------- */

const COLOR_WORDS: Record<string, string> = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G', w: 'W', u: 'U', b: 'B', r: 'R', g: 'G' };
/** Pull color words and guild/shard names out of what was typed. */
export function parseColors(text: string): { colors: string | null; rest: string } {
  const found = new Set<string>();
  const byName = Object.entries(NAMES).filter(([k]) => k.length > 0);
  const rest = text
    .split(/[\s,]+/)
    .filter((w) => {
      const lw = w.toLowerCase();
      const guild = byName.find(([, n]) => n.toLowerCase() === lw);
      if (guild) return guild[0].split('').forEach((c) => found.add(c)), false;
      if (lw === 'mono' || lw === 'colorless') return false;
      if (COLOR_WORDS[lw] && (lw.length > 1 || text.trim().split(/\s+/).length > 1)) return found.add(COLOR_WORDS[lw]), false;
      if (/^[wubrg]{2,5}$/i.test(w)) return w.toUpperCase().split('').forEach((c) => found.add(c)), false;
      return true;
    })
    .join(' ');
  return { colors: found.size ? colorKey(found) : null, rest };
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
  /** smallest color's members ÷ largest color's (1 = even) */
  balance?: number;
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
export async function exploreClass(name: string, db: DB, settings: Settings, say: (l: string) => void, signal?: AbortSignal): Promise<{ type: string; theme: Theme; fits: ClassFit[] }> {
  const types = await creatureTypes();
  // "Barbarian" (a type), "Gardener" (an invented class), "Plant, Saproling" (types you list), or any word (searched in art and text)
  let words = name.split(/[,/]+|\s+and\s+/).map((w) => w.trim()).filter(Boolean);
  // "plant fungus": several types with only spaces between them
  if (words.length === 1 && words[0].includes(' ')) {
    const parts = words[0].split(/\s+/);
    if (parts.every((p) => [...types].some((t) => t.toLowerCase() === singular(p).toLowerCase()))) words = parts;
  }
  const asType = (w: string) => {
    const s1 = singular(w.replace(/^./, (c) => c.toUpperCase()));
    return [...types].find((t) => t.toLowerCase() === s1.toLowerCase());
  };
  const concept = CONCEPTS.find((c) => c.name.toLowerCase() === singular(name.trim()).toLowerCase());
  // an element ("electric", "ice", "poison"): cards by element words and art
  const element = ELEMENTS.find((e) => e.name.toLowerCase() === name.trim().toLowerCase() || (e.name === 'Electric' && /^(lightning|thunder)$/i.test(name.trim())));
  const listed = words.map(asType).filter(Boolean) as string[];
  let theme: Theme;
  // a Pokémon type goes to its elemental mage ("electric" → Stormcaller)
  const mage = element ? CONCEPTS.find((c) => c.name === ELEMENT_CLASS[element.name]) : undefined;
  if (mage) theme = mage;
  else if (concept) theme = concept;
  else if (listed.length === 1 && words.length === 1) theme = classTheme(listed[0]);
  else if (listed.length) theme = { name: listed.join(' / '), types: listed, extra: listed.map((t) => `art:"${t.toLowerCase()}"`).join(' or '), invented: true };
  else {
    const w = name.trim().toLowerCase();
    theme = { name: name.trim().replace(/^./, (c) => c.toUpperCase()), types: [], extra: `art:"${w}" or ft:"${w}" or o:"${w}" or name:"${w}"`, invented: true };
  }
  say(`Gathering ${plural(theme.name)} by type, text and art`);
  const all = (await search(themeQuery(theme), 3, signal)).map(fromScryfall);
  const bodies = all.filter((c) => (theme.types.length || theme.re ? isMember(c, theme) : c.types.includes('Creature')));
  say(`${bodies.length} ${plural(theme.name)} found. Checking every 1, 2 and 3 color mix`);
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
    const picks = pickBalanced(cards.filter((c) => c !== legend), k, 35);
    const { shares } = rolesOf(picks.map((p) => p.card), settings, legend);
    const taken = pool.find((p) => p.type === theme.name.toLowerCase() && p.colors === k);
    // how evenly the mix's colors share the members
    const counts = [...k].map((x) => mem.filter((c) => c.colorIdentity.includes(x)).length);
    fits.push({ colors: k, members: mem.length, shares, legend, legendIsClose: !!legend && !exactL, taken: taken?.deck, cards: picks.map((p) => p.card).slice(0, 30), balance: Math.min(...counts) / Math.max(...counts) });
  }
  say('Done');
  // big pools first, but a lopsided mix ranks below a balanced one
  return { type: theme.name, theme, fits: fits.sort((a, b) => b.members * (0.5 + (b.balance ?? 1)) - a.members * (0.5 + (a.balance ?? 1))) };
}

export { AXES };
