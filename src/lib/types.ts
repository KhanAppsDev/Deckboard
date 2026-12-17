export type Axis = 'atk' | 'sup' | 'ctl' | 'def';
export const AXES: Axis[] = ['atk', 'sup', 'ctl', 'def'];
export const AXIS_LABEL: Record<Axis, string> = {
  atk: 'Attacker',
  sup: 'Support',
  ctl: 'Sweeper',
  def: 'Defender',
};

/** Spelled out, for hover text. */
export const AXIS_FULL: Record<Axis, string> = {
  atk: 'Attacker: deals the damage',
  sup: 'Support: helps the whole table',
  ctl: 'Sweeper: clears the extra mobs',
  def: 'Defender: holds the line',
};

export interface Card {
  key: string; // normalized name, lowercase
  name: string;
  manaCost: string;
  cmc: number;
  typeLine: string;
  types: string[]; // Creature, Instant, ...
  subtypes: string[];
  supertypes: string[];
  power?: string;
  toughness?: string;
  loyalty?: string;
  oracle: string;
  keywords: string[]; // lowercase
  colors: string[]; // W U B R G
  colorIdentity: string[];
  imageSmall?: string;
  imageNormal?: string;
  /** just the illustration (Scryfall art_crop), for drawing the card in a text frame */
  imageArt?: string;
  /** imageNormal is a whole card picture: show only its art box in the frame */
  cropArt?: boolean;
  scryfallUri?: string;
  isCustom: boolean;
  isToken?: boolean;
  set?: string;
  cn?: string; // collector number
  rarity?: string;
  /** the card as printed, saved when you first edit it (for "what you changed") */
  original?: Partial<Card>;
  /** true when the user edited a Scryfall card (it is now custom; can revert) */
  edited?: boolean;
  /** for unresolved placeholders: suggested type line when the user fills it in */
  hint?: string;
  updatedAt?: number;
}

export type Section = 'main' | 'commander' | 'side';

export interface Entry {
  name: string; // as typed (display)
  key: string;
  qty: number;
  section: Section;
  set?: string; // printing, when the list gave one: "(TIKO) 8"
  cn?: string;
}

export type DeckKind = 'player' | 'horde';

export interface Deck {
  id: string;
  name: string;
  kind: DeckKind;
  entries: Entry[];
  notes?: string;
  hidden?: boolean;
  /** horde decks: the "How to Play" cover card (who the horde attacks, setup), as an image */
  cover?: string;
  createdAt: number;
  updatedAt: number;
}

export interface TagOverride {
  add: string[];
  remove: string[];
}

export interface Settings {
  tagWeights: Record<string, number>;
  hordeModel?: number;
  tagModel?: number; // bumped when the difficulty formula changes, to reset its weights
  hordeEvasionWeight: number;
  hordeToughnessWeight: number;
  hordeExtraKeywords: string[];
  scoreScale: 'relative' | 'absolute';
  hoverSize: number;
  /** the general Horde rules card ("Horde MtG — How to Play"), as an image */
  rulesCard?: string;
}

export interface DB {
  version: 1;
  decks: Deck[];
  cards: Record<string, Card>;
  overrides: Record<string, TagOverride>;
  settings: Settings;
}

export type ViewMode = 'list' | 'visual' | 'stacks' | 'curve';
export type GroupBy = 'type' | 'mv' | 'color' | 'creature' | 'role' | 'power' | 'none';
export type OrderBy = 'mv' | 'name' | 'power' | 'toughness' | 'score';
