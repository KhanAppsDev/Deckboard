/** What each of the four roles means, and which cards show it off. Used by the Roles guide and Brainstorm. */
import type { Axis } from './types';

export const ROLE_COLOR: Record<Axis, string> = { atk: 'var(--atk)', sup: 'var(--sup)', ctl: 'var(--ctl)', def: 'var(--def)' };

export interface RoleInfo {
  name: string;
  full: string;
  line: string;
  traits: string[];
  shape: string;
  /** hand-picked exemplars (Scryfall names) */
  examples: string[];
  /** an extra Scryfall search shown first, with its own heading */
  featured?: { title: string; note: string; query: string };
}

export const ROLE_INFO: Record<Axis, RoleInfo> = {
  atk: {
    name: 'Attacker',
    full: 'Deals the damage',
    line: 'Ends the horde fast. Damage is the plan.',
    traits: ['Attackers with real power, often evasive (flying, menace, trample) or with vigilance', 'Pump, anthems, equipment, double strike, extra combats', 'Burn and life loss aimed at the horde', 'Tokens with 3+ power count here, not as chump blockers'],
    shape: 'Fewer but better creatures; the spells push damage through.',
    examples: ['Embercleave', 'Craterhoof Behemoth', 'Hellrider', 'Aurelia, the Warleader', 'Goblin Rabblemaster', 'Lightning Bolt', "Akroma's Will", 'Moraug, Fury of Akoum'],
  },
  sup: {
    name: 'Support',
    full: 'Helps the whole table',
    line: 'Keeps the whole table going.',
    traits: ['Card draw and ramp that also help teammates', 'Fogs, and tapping the whole horde before it attacks', 'Healing, and protection for other players’ creatures', 'Recursion and tutors'],
    shape: 'Needs the fewest creatures: most of the work is instants, sorceries and enchantments.',
    examples: ['Howling Mine', 'Collective Voyage', 'Heroic Intervention', 'Holy Day', 'Sleep', 'Vision Skeins'],
    featured: {
      title: 'Battlebond: the team set',
      note: 'Built for Two-Headed Giant, Battlebond is full of cards that say "your team" or help a teammate. That is exactly what Support does in a horde game.',
      query: 'set:bbd (o:teammate or o:"your team" or o:"each player" or o:"target player" or keyword:assist or keyword:partner) -t:land',
    },
  },
  ctl: {
    name: 'Sweeper',
    full: 'Clears the extra mobs',
    line: 'Handles the adds so the horde never overruns the table.',
    traits: ['Board wipes: destroy or exile everything, or everything tapped', 'Targeted and repeatable removal', 'Single-target tap and freeze, stun counters', 'Bounce, steal, counterspells, edicts'],
    shape: 'Creature-light; instants and sorceries carry the deck. (Tapping the whole horde counts as a fog, under Support.)',
    examples: ['Wrath of God', 'Swords to Plowshares', 'Cyclonic Rift', 'Austere Command', 'Control Magic', 'Pestilence', 'Settle the Wreckage', 'Counterspell'],
  },
  def: {
    name: 'Defender',
    full: 'Holds the line',
    line: 'Soaks the hits so the table survives.',
    traits: ['High-toughness blockers, walls, reach', 'Team protection (indestructible, hexproof) and punishing attackers', 'Lots of small tokens to chump block'],
    shape: 'Creature-heavy: bodies on the board are the plan.',
    examples: ['Arcades, the Strategist', 'Ghostly Prison', 'Propaganda', 'Avacyn, Angel of Hope', 'Secure the Wastes', 'Assemble the Legion', 'Wall of Omens', 'Divine Visitation'],
  },
};
