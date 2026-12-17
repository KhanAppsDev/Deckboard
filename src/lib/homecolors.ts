/**
 * Where each invented class, art tag and element lives on the color pie, counted from Scryfall:
 * for every class's mechanic search and every art tag, how many cards of each color it has,
 * compared to how common that color is overall. Generated once (see scripts/homecolors), not hand-picked.
 */
/** class name → its home colors (WUBRG letters, strongest first) */
export const CLASS_HOME: Record<string, string> = {};
/** art tag → cards with it, and its home colors */
export const ART: Record<string, { n: number; home: string }> = {};
/** elements and other flavor words, with their home colors */
export const ELEMENTS: { name: string; n: number; home: string }[] = [];
/** Scryfall oracle tags that exist, with card counts */
export const OTAG: Record<string, number> = {};
