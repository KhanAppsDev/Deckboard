/**
 * What you changed on a card, compared with the original printing, and what that does to the card's role
 * and its deck's role. Originals are kept on the card (card.original) when you edit it; older edits get
 * theirs fetched from Scryfall once and saved.
 */
import type { Axis, Card, DB, Deck } from './types';
import { AXES } from './types';
import { sameRules } from './pdfcards';
import { cardAxisScore, cardTags, autoTags, deckStats, scaledScores, TAG_BY_ID, ROLE_NAME } from './analysis';

export type Original = Pick<Card, 'name' | 'manaCost' | 'cmc' | 'typeLine' | 'types' | 'subtypes' | 'supertypes' | 'power' | 'toughness' | 'loyalty' | 'oracle' | 'keywords' | 'colors' | 'colorIdentity' | 'imageSmall' | 'imageNormal' | 'set' | 'cn'>;

export function snapshot(c: Card): Original {
  const { name, manaCost, cmc, typeLine, types, subtypes, supertypes, power, toughness, loyalty, oracle, keywords, colors, colorIdentity, imageSmall, imageNormal, set, cn } = c;
  return JSON.parse(JSON.stringify({ name, manaCost, cmc, typeLine, types, subtypes, supertypes, power, toughness, loyalty, oracle, keywords, colors, colorIdentity, imageSmall, imageNormal, set, cn }));
}

export const asCard = (o: Partial<Card>, key: string): Card => ({ types: [], subtypes: [], supertypes: [], keywords: [], colors: [], colorIdentity: [], oracle: '', manaCost: '', cmc: 0, typeLine: '', ...o, key, isCustom: false, original: undefined } as Card);

export interface Change {
  /** short labels: "Art swap", "Renamed", "New text", "Cost", "Type", "P/T", "Colors" */
  kinds: string[];
  /** "Renamed Kami of the Crescent Moon → Stalwart Reinforcers" etc. */
  lines: string[];
  artOnly: boolean;
  gained: string[];
  lost: string[];
  /** points on each role, now minus before */
  delta: Record<Axis, number>;
  /** one-sentence takeaway */
  summary: string;
  /** nothing real changed: worth restoring to the Scryfall version */
  unchanged: boolean;
}

const norm = (s: string) => s.replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
const pt = (c: Pick<Card, 'power' | 'toughness'>) => (c.power != null ? `${c.power}/${c.toughness}` : '');

/** sameArt: whether your picture is the same image as the original's (checked by eye, see sameImage); unknown = compare addresses */
export function describe(o: Partial<Card>, now: Card, db: DB, sameArt?: boolean | null): Change {
  const orig = asCard(o, now.key);
  const kinds: string[] = [];
  const lines: string[] = [];
  if (orig.name !== now.name) (kinds.push('Renamed'), lines.push(`Renamed “${orig.name}” → “${now.name}”`));
  if ((orig.manaCost || '') !== (now.manaCost || '')) {
    kinds.push('Cost');
    const d = now.cmc - orig.cmc;
    lines.push(`Cost ${orig.manaCost || '—'} → ${now.manaCost || '—'}${d ? ` (${d < 0 ? Math.abs(d) + ' cheaper' : d + ' more'})` : ''}`);
  }
  const oc = [...(orig.colors ?? [])].sort().join(''), nc = [...(now.colors ?? [])].sort().join('');
  if (oc !== nc) (kinds.push('Colors'), lines.push(`Colors ${oc || 'colorless'} → ${nc || 'colorless'}`));
  if (orig.typeLine !== now.typeLine) {
    kinds.push('Type');
    const added = now.subtypes.filter((t) => !orig.subtypes.includes(t));
    const gone = orig.subtypes.filter((t) => !now.subtypes.includes(t));
    lines.push(`Type “${orig.typeLine}” → “${now.typeLine}”${added.length ? ` (now ${added.join(' ')}${gone.length ? `, no longer ${gone.join(' ')}` : ''})` : ''}`);
  }
  if (pt(orig) !== pt(now)) (kinds.push('P/T'), lines.push(`Power/toughness ${pt(orig) || '—'} → ${pt(now) || '—'}`));
  // small differences are usually reading noise from a PDF import, not a rewrite
  const textChanged = norm(orig.oracle) !== norm(now.oracle) && !sameRules(orig.oracle, now.oracle, orig.name, now.name);
  if (textChanged) kinds.push('New text');
  const art = sameArt != null ? !sameArt : (orig.imageSmall ?? '') !== (now.imageSmall ?? '') || (orig.imageNormal ?? '') !== (now.imageNormal ?? '');
  const artOnly = !kinds.length && art;
  if (art) kinds.push('Art swap');

  // role effect: the same scoring as the deck, original vs yours
  const w = db.settings.tagWeights;
  const before = autoTags(orig);
  const after = cardTags(now, db.overrides[now.key]);
  const sb = cardAxisScore(orig, before, w);
  const sa = cardAxisScore(now, after, w);
  const delta = Object.fromEntries(AXES.map((a) => [a, +(sa[a] - sb[a]).toFixed(2)])) as Record<Axis, number>;
  const gainedIds = after.filter((t) => !before.includes(t));
  const gained = gainedIds.map((t) => TAG_BY_ID[t]?.label ?? t);
  const lost = before.filter((t) => !after.includes(t)).map((t) => TAG_BY_ID[t]?.label ?? t);

  const up = AXES.filter((a) => delta[a] > 0.2).sort((a, b) => delta[b] - delta[a]);
  const down = AXES.filter((a) => delta[a] < -0.2).sort((a, b) => delta[a] - delta[b]);
  let summary: string;
  if (artOnly) summary = 'Art swap: same card, your picture.';
  else if (!kinds.length) summary = 'No real changes: same card as the original (an older printing’s wording, or the same picture).';
  else if (!up.length && !down.length) summary = textChanged || kinds.length ? 'Plays the same role as the original.' : 'No changes from the original.';
  else {
    const more = up.map((a) => {
      const why = gainedIds.filter((t) => TAG_BY_ID[t]?.axis === a).map((t) => TAG_BY_ID[t].label.toLowerCase());
      return `${ROLE_NAME[a]}${why.length ? ` (${why.join(', ')})` : ''}`;
    });
    const less = down.map((a) => ROLE_NAME[a]);
    summary = `This makes it ${more.length ? `more of a ${more.join(' and ')} card` : ''}${more.length && less.length ? ' and ' : ''}${less.length ? `less ${less.join(' and ')}` : ''} than the original.`;
  }
  return { kinds, lines, artOnly, gained, lost, delta, summary, unchanged: !kinds.length };
}

/** The deck's role shares as it is, and as it would be with every edited card back to its original. */
export function deckImpact(deck: Deck, db: DB, only?: string): { now: Record<Axis, number>; before: Record<Axis, number> } {
  const now = scaledScores(new Map([[deck.id, deckStats(deck, db)]]), [deck], db.settings).get(deck.id)!;
  const cards = { ...db.cards };
  for (const e of deck.entries) {
    const c = db.cards[e.key];
    if (c?.original && (!only || only === c.key)) cards[e.key] = asCard(c.original, c.key);
  }
  const alt = { ...db, cards, overrides: Object.fromEntries(Object.entries(db.overrides).filter(([k]) => !cards[k] || cards[k] === db.cards[k])) };
  const before = scaledScores(new Map([[deck.id, deckStats(deck, alt)]]), [deck], db.settings).get(deck.id)!;
  return { now, before };
}

export function impactLine(i: { now: Record<Axis, number>; before: Record<Axis, number> }): string {
  const moves = AXES.map((a) => [a, i.now[a] - i.before[a]] as const).filter(([, d]) => Math.abs(d) >= 1).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  if (!moves.length) return 'No change to the deck’s role split.';
  return moves.map(([a, d]) => `${ROLE_NAME[a]} ${d > 0 ? '+' : ''}${d}`).join(' · ');
}

/** Word-level diff for showing old vs new rules text. */
export function wordDiff(a: string, b: string): { t: string; k: 'same' | 'add' | 'del' }[] {
  const A = a.split(/(\s+)/), B = b.split(/(\s+)/);
  const n = A.length, m = B.length;
  if (n * m > 250000) return [{ t: a, k: 'del' }, { t: '\n', k: 'same' }, { t: b, k: 'add' }];
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: { t: string; k: 'same' | 'add' | 'del' }[] = [];
  let i = 0, j = 0;
  const push = (t: string, k: 'same' | 'add' | 'del') => (out.length && out[out.length - 1].k === k ? (out[out.length - 1].t += t) : out.push({ t, k }));
  while (i < n && j < m) {
    if (A[i] === B[j]) push(A[i++], 'same'), j++;
    else if (dp[i + 1][j] >= dp[i][j + 1]) push(A[i++], 'del');
    else push(B[j++], 'add');
  }
  while (i < n) push(A[i++], 'del');
  while (j < m) push(B[j++], 'add');
  return out;
}
