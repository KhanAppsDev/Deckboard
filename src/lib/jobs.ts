/**
 * What a deck does for the team, inside its role. Three defenders can defend three ways:
 * lots of blockers (Soldier), really strong blockers (Sentinel), or blockers for everyone (Gardener).
 * A deck's job is whichever of these its cards do most.
 */
import type { Axis, Card } from './types';
import { autoTags } from './analysis';

export interface Job {
  id: string;
  axis: Axis;
  /** what it does for the team, in a few words */
  label: string;
  /** one line more */
  line: string;
  tags?: string[];
  re?: RegExp;
  /** also counts targeted removal that isn't just damage */
  removal?: boolean;
  /** how much each card counts (wipes are few but loud) */
  weight?: number;
}

export const JOBS: Job[] = [
  // Defender
  { id: 'swarm', axis: 'def', label: 'Makes lots of blockers', line: 'Chump blockers every turn, so the horde never gets through.', tags: ['tokens', 'many-tokens'] },
  { id: 'wall', axis: 'def', label: 'Makes really strong blockers', line: 'A few huge walls the horde bounces off.', tags: ['wall', 'tough', 'reach'] },
  { id: 'everyone', axis: 'def', label: 'Gives everyone blockers', line: 'Blockers for teammates too, so the whole table holds.', re: /(each player|each other player|target player|teammate|each of your teammates|that player)[^.]*creates?|creatures (your team controls|each player controls) get \+0/ },
  { id: 'deter', axis: 'def', label: 'Makes attacking hurt', line: 'Attackers take damage, get stuck, or can’t attack at all.', tags: ['deterrent'] },
  { id: 'keep', axis: 'def', label: 'Keeps our creatures alive', line: 'Indestructible, hexproof and protection for the board.', tags: ['protect'] },
  // Sweeper
  { id: 'whittle', axis: 'ctl', label: 'Whittles the horde down over time', line: 'Shrinking and chipping: -1/-1 counters, wither, a little every turn.', tags: ['engine'], re: /-1\/-1 counter|gets? -1\/-1|\bwither\b|\binfect\b|\btoxic\b/ },
  { id: 'threats', axis: 'ctl', label: 'Neutralizes big threats', line: 'Answers the one creature that would end the game.', tags: ['edict', 'steal'], removal: true, re: /(destroy|exile) target (creature|permanent|nonland|attacking)|enchanted creature[^.]*(can't attack|can't block|loses all)|base power and toughness/ },
  { id: 'burn', axis: 'ctl', label: 'Deals noncombat damage', line: 'Spells and abilities that damage creatures directly.', re: /deals? (\d+|x|that much) damage to (any target|target creature|each creature|target attacking|up to)/ },
  { id: 'wipe', axis: 'ctl', label: 'Clears the board', line: 'Wipes for when the horde floods the board.', tags: ['wipe'], weight: 0.6 },
  { id: 'lock', axis: 'ctl', label: 'Locks the horde down', line: 'Tapping, freezing, bouncing and countering.', tags: ['tapdown', 'bounce', 'counter'] },
  // Attacker
  { id: 'evasive', axis: 'atk', label: 'Hits where they can’t block', line: 'Fliers and unblockables that get through every turn.', tags: ['evasion'] },
  { id: 'big', axis: 'atk', label: 'Swings with huge bodies', line: 'Big creatures, pumps and gear.', tags: ['beater', 'pump', 'gear'] },
  { id: 'wide', axis: 'atk', label: 'Floods the board with attackers', line: 'Real attacking tokens, many at a time.', tags: ['army'] },
  { id: 'direct', axis: 'atk', label: 'Hurts the horde without combat', line: 'Burn, drain and mill aimed straight at the horde.', tags: ['burn-face', 'drain', 'mill'] },
  { id: 'fast', axis: 'atk', label: 'Attacks fast and often', line: 'Haste, attack triggers and extra combats.', tags: ['haste', 'extra-combat', 'attack-trigger', 'vigilance'] },
  // Support
  { id: 'life', axis: 'sup', label: 'Gives us life', line: 'Healing that keeps everyone in the game.', tags: ['lifegain'] },
  { id: 'cards', axis: 'sup', label: 'Gives us cards', line: 'Draw, selection and tutors.', tags: ['draw', 'selection', 'tutor'] },
  { id: 'mana', axis: 'sup', label: 'Gives us mana', line: 'Ramp and cost reducers.', tags: ['ramp', 'cost'] },
  { id: 'shield', axis: 'sup', label: 'Shields the table', line: 'Fogs, and protection for other players’ creatures.', tags: ['protect-other', 'fog'] },
  { id: 'revive', axis: 'sup', label: 'Brings back what we lost', line: 'Recursion from the graveyard.', tags: ['recursion'] },
];

const BURN = /deals? (\d+|x|that much) damage to (any target|target creature|each creature|target attacking|up to)/;

export const JOB_BY_ID = Object.fromEntries(JOBS.map((j) => [j.id, j]));

function does(j: Job, c: Card, tags: string[]): boolean {
  if (j.tags?.some((t) => tags.includes(t))) return true;
  if (j.removal && tags.includes('removal') && !BURN.test(c.oracle.toLowerCase())) return true;
  return !!j.re && j.re.test(c.oracle.toLowerCase());
}

/** Every job of this role, with how many of the cards do it, most first. */
export function jobsOf(cards: Card[], axis: Axis): { job: Job; n: number }[] {
  const tagged = cards.filter((c) => c && !c.types.includes('Land')).map((c) => ({ c, t: autoTags(c) }));
  return JOBS.filter((j) => j.axis === axis)
    .map((job) => ({ job, n: tagged.filter(({ c, t }) => does(job, c, t)).length }))
    .sort((a, b) => b.n * (b.job.weight ?? 1) - a.n * (a.job.weight ?? 1));
}

/** The job these cards do most in this role (at least 3 cards), if any. */
export function teamJob(cards: Card[], axis: Axis): { job: Job; n: number } | null {
  const top = jobsOf(cards, axis)[0];
  return top && top.n >= 3 ? top : null;
}

/** The deck's main job, plus a second one when it does that nearly as much (within 25%). */
export function teamJobs(cards: Card[], axis: Axis): { job: Job; n: number }[] {
  const all = jobsOf(cards, axis).filter((x) => x.n >= 3);
  if (!all.length) return [];
  const w = (x: { job: Job; n: number }) => x.n * (x.job.weight ?? 1);
  return all.slice(0, 2).filter((x, i) => i === 0 || w(x) >= 0.75 * w(all[0]));
}
