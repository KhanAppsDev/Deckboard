import { memo, useMemo } from 'react';
import * as DM from '@radix-ui/react-dropdown-menu';
import type { Card, DB, Deck, GroupBy, OrderBy, ViewMode } from '../lib/types';
import { useStore } from '../lib/store';
import { useUI } from '../lib/ui';
import { cardAxisScore, cardTags, deckRole, type DeckStats } from '../lib/analysis';
import { groupRows, type Row } from '../lib/sort';
import { colorVar, makePlaceholder, tokenStats } from '../lib/cardutil';
import { CardTile, ManaCost, hoverProps } from './bits';
import { HordeMeter, MiniCurve, MiniRadar, CurveChart } from './charts';
import { RoleScores } from './RoleScores';

export type Pred = ((c: Card, tags: string[]) => boolean) | null;

export function buildRows(deck: Deck, db: DB, includeSide = false): Row[] {
  const out: Row[] = [];
  for (const e of deck.entries) {
    if (e.section === 'side' && !includeSide) continue;
    const card = db.cards[e.key] ?? makePlaceholder(e.name, e.key);
    const tags = card.typeLine === 'Unknown' ? [] : cardTags(card, db.overrides[card.key]);
    out.push({ entry: e, card, tags, axis: cardAxisScore(card, tags, db.settings.tagWeights) });
  }
  return out;
}

interface BoardProps {
  decks: Deck[];
  view: ViewMode;
  group: GroupBy;
  order: OrderBy;
  pred: Pred;
  hideNonMatch: boolean;
}

export function Board({ decks, view, group, order, pred, hideNonMatch }: BoardProps) {
  const { editDeckList } = useUI();
  const { readOnly } = useStore();
  if (!decks.length && readOnly) {
    return <div className="flex-1 grid place-items-center text-mute">No decks shared yet.</div>;
  }
  if (!decks.length) {
    return (
      <div className="flex-1 grid place-items-center">
        <div className="max-w-md text-center">
          <h2 className="font-display text-2xl mb-2">No decks on the board</h2>
          <p className="text-mute mb-5">Paste a decklist to start. Cards are looked up on Scryfall; anything it can't find can be entered as a custom card.</p>
          <div className="flex gap-2 justify-center">
            <button className="btn btn-primary" onClick={() => editDeckList(null, 'player')}>New player deck</button>
            <button className="btn" onClick={() => editDeckList(null, 'horde')}>New horde deck</button>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="flex-1 min-h-0 overflow-x-auto overflow-y-hidden snap-x snap-mandatory md:snap-none scroll-px-3">
      <div className="flex gap-3 p-3 h-full items-start min-w-min">
        {decks.map((d) => (
          <DeckColumn key={d.id} deck={d} view={view} group={view === 'curve' ? 'mv' : group} order={order} pred={pred} hideNonMatch={hideNonMatch} />
        ))}
        {!readOnly && (
          <div className="w-40 shrink-0 snap-start flex flex-col gap-2 pt-1">
            <button className="btn justify-center" onClick={() => editDeckList(null, 'player')}>+ Player deck</button>
            <button className="btn justify-center" onClick={() => editDeckList(null, 'horde')}>+ Horde deck</button>
          </div>
        )}
      </div>
    </div>
  );
}

const colWidth = (v: ViewMode) => (v === 'visual' ? 262 : v === 'stacks' ? 236 : 252);

const DeckColumn = memo(function DeckColumn({ deck, view, group, order, pred, hideNonMatch }: { deck: Deck; view: ViewMode; group: GroupBy; order: OrderBy; pred: Pred; hideNonMatch: boolean }) {
  const { db, stats, scores, readOnly } = useStore();
  const { openCard, editCustom } = useUI();
  const st = stats.get(deck.id)!;
  const sc = scores.get(deck.id) ?? { atk: 0, sup: 0, ctl: 0, def: 0 };
  const rows = useMemo(() => buildRows(deck, db), [deck, db]);
  const matches = useMemo(() => (pred ? new Set(rows.filter((r) => pred(r.card, r.tags)).map((r) => r.entry.key)) : null), [rows, pred]);
  const visible = hideNonMatch && matches ? rows.filter((r) => matches.has(r.entry.key)) : rows;
  const groups = useMemo(() => groupRows(visible, group, order), [visible, group, order]);
  const matchCount = matches ? rows.filter((r) => matches.has(r.entry.key)).reduce((s, r) => s + r.entry.qty, 0) : null;

  const click = (r: Row) => (r.card.typeLine === 'Unknown' ? !readOnly && editCustom(r.card, r.entry.key) : openCard(r.card.key, deck.id));

  return (
    <section
      className="shrink-0 snap-start rounded-md border border-line bg-surface flex flex-col max-h-full overflow-hidden"
      style={{ width: `min(${colWidth(view)}px, calc(100vw - 44px))`, ...(deck.kind === 'horde' ? deckTint(st) : {}) }}
    >
      <DeckHeader deck={deck} st={st} sc={sc} matchCount={matchCount} view={view} />
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-1.5 pb-2">
        {groups.map((g) => (
          <div key={g.key} className="mt-2">
            <div className="flex items-center justify-between px-1.5 h-6 rounded-sm bg-black/25 text-[11.5px]">
              <span className="font-semibold">{g.key}</span>
              <span className="font-mono text-mute">{g.count}</span>
            </div>
            {view === 'visual' ? (
              <div className="grid grid-cols-2 gap-1.5 mt-1.5 px-0.5">
                {g.rows.map((r) => (
                  <CardTile key={r.entry.key + r.entry.section} card={r.card} qty={r.entry.qty} width={121} dim={!!matches && !matches.has(r.entry.key)} onClick={() => click(r)} />
                ))}
              </div>
            ) : view === 'stacks' ? (
              <Stack rows={g.rows} matches={matches} onClick={click} />
            ) : (
              <ul className="mt-0.5">
                {g.rows.map((r) => (
                  <CardRow key={r.entry.key + r.entry.section} r={r} dim={!!matches && !matches.has(r.entry.key)} onClick={() => click(r)} />
                ))}
              </ul>
            )}
          </div>
        ))}
        {deck.notes && <p className="mt-3 px-1.5 text-[11.5px] text-mute whitespace-pre-wrap">{deck.notes}</p>}
      </div>
    </section>
  );
});

function Stack({ rows, matches, onClick }: { rows: Row[]; matches: Set<string> | null; onClick: (r: Row) => void }) {
  const flat: Row[] = rows.flatMap((r) => Array.from({ length: Math.min(r.entry.qty, 4) }, () => r));
  const step = 22;
  const w = 212;
  const h = w * (204 / 146);
  return (
    <div className="relative mt-1.5 mx-auto" style={{ width: w, height: h + step * (flat.length - 1) }}>
      {flat.map((r, i) => (
        <div key={i} className="absolute left-0 hover:z-50" style={{ top: i * step, zIndex: i }}>
          <CardTile card={r.card} width={w} dim={!!matches && !matches.has(r.entry.key)} onClick={() => onClick(r)} />
        </div>
      ))}
    </div>
  );
}

function CardRow({ r, dim, onClick }: { r: Row; dim: boolean; onClick: () => void }) {
  const { readOnly } = useStore();
  const unknown = r.card.typeLine === 'Unknown';
  return (
    <li>
      <button
        onClick={onClick}
        {...hoverProps(unknown ? undefined : r.card)}
        className="card-row w-full flex items-center gap-1.5 h-[22px] pl-0 pr-1 rounded-sm hover:bg-raised text-left transition-opacity group"
        style={{ opacity: dim ? 0.22 : 1 }}
      >
        <span className="w-[3px] self-stretch my-[3px] rounded-full shrink-0" style={{ background: unknown ? 'var(--atk)' : colorVar(r.card) }} />
        <span className="w-4 text-right font-mono text-[11px] text-mute shrink-0">{r.entry.qty > 1 ? r.entry.qty : ''}</span>
        <span className={'flex-1 truncate text-[12.5px] ' + (unknown ? 'text-atk italic' : '')}>
          {r.card.name}
          {r.card.isCustom && !r.card.isToken && !r.card.edited && <span className="ml-1 text-[9.5px] text-accent align-[1px]">✦</span>}
          {r.card.isToken && !unknown && <span className="ml-1 font-mono text-[10.5px] text-mute">{tokenStats(r.card)}</span>}
          {r.card.edited && <span className="ml-1 text-[9.5px] text-accent align-[1px]" title="Edited by you">✎</span>}
        </span>
        {unknown ? <span className="text-[10px] text-atk shrink-0">{readOnly ? 'no stats' : r.card.isToken ? 'set stats' : 'add stats'}</span> : <ManaCost cost={r.card.manaCost.split(' // ')[0]} size={12} />}
      </button>
    </li>
  );
}

function DeckHeader({ deck, st, sc, matchCount, view }: { deck: Deck; st: DeckStats; sc: Record<'atk' | 'sup' | 'ctl' | 'def', number>; matchCount: number | null; view: ViewMode }) {
  const { openDeck, editDeckList } = useUI();
  const { patchDeck, deleteDeck, duplicateDeck, moveDeck, readOnly } = useStore();
  const isHorde = deck.kind === 'horde';
  return (
    <header className="shrink-0 p-2.5 border-b border-line rounded-t-md">
      <div className="flex items-start gap-1">
        <button className="flex-1 min-w-0 text-left" onClick={() => openDeck(deck.id)} title="Open deck analysis">
          <h3 className="font-display text-[16px] font-semibold leading-tight truncate hover:text-accent">{deck.name}</h3>
          <div className="flex items-center gap-x-1.5 flex-wrap mt-0.5 text-[11px] text-mute whitespace-nowrap">
            <span className={'uppercase tracking-[0.08em] text-[9.5px] font-semibold px-1 rounded-sm ' + (isHorde ? 'bg-atk/15 text-atk' : 'bg-ctl/15 text-ctl')} style={{ background: isHorde ? 'color-mix(in srgb, var(--atk) 16%, transparent)' : 'color-mix(in srgb, var(--ctl) 16%, transparent)' }}>
              {isHorde ? 'Horde' : 'Player'}
            </span>
            <span className="font-mono">{st.total} cards</span>
            {st.unknown > 0 && <span className="text-atk">· {st.unknown} unknown</span>}
            {!isHorde && st.nonland > 0 && <RoleBadge sc={sc} />}
            {matchCount != null && <span className="text-accent font-mono">· {matchCount} match</span>}
          </div>
        </button>
        {!readOnly && <DM.Root>
          <DM.Trigger className="btn btn-ghost h-6 px-1.5" aria-label="Deck menu">⋯</DM.Trigger>
          <DM.Portal>
            <DM.Content align="end" sideOffset={4} className="z-50 min-w-[170px] rounded-md border border-line bg-surface p-1 shadow-xl text-[12.5px]">
              {[
                ['Open analysis', () => openDeck(deck.id)],
                ['Edit decklist', () => editDeckList(deck.id)],
                ['Rename', () => { const n = prompt('Deck name', deck.name); if (n) patchDeck(deck.id, { name: n }); }],
                [isHorde ? 'Mark as player deck' : 'Mark as horde deck', () => patchDeck(deck.id, { kind: isHorde ? 'player' : 'horde' })],
                ...(isHorde ? [] : [['Move left', () => moveDeck(deck.id, -1)], ['Move right', () => moveDeck(deck.id, 1)]]),
                ['Duplicate', () => duplicateDeck(deck.id)],
                ['Hide from board', () => patchDeck(deck.id, { hidden: true })],
              ].map(([l, fn]) => (
                <DM.Item key={l as string} onSelect={fn as () => void} className="px-2 py-1.5 rounded-sm outline-none cursor-default data-[highlighted]:bg-raised">
                  {l as string}
                </DM.Item>
              ))}
              <DM.Separator className="h-px bg-line my-1" />
              <DM.Item onSelect={() => confirm(`Delete "${deck.name}"? This cannot be undone.`) && deleteDeck(deck.id)} className="px-2 py-1.5 rounded-sm outline-none cursor-default text-atk data-[highlighted]:bg-raised">
                Delete deck
              </DM.Item>
            </DM.Content>
          </DM.Portal>
        </DM.Root>}
      </div>

      <div className="mt-2">
        {st.unknown > 0 && (
          <p className="mb-1.5 text-[11px] leading-snug" style={{ color: 'var(--atk)' }}>
            {st.unknown} card{st.unknown > 1 ? 's' : ''} still need stats, so {isHorde ? 'the difficulty' : 'these scores'} leave{isHorde ? 's' : ''} them out.{readOnly ? '' : ' Click the red names below.'}
          </p>
        )}
        {isHorde ? (
          <HordeMeter st={st} />
        ) : (
          <div className="flex items-center gap-2">
            <MiniRadar s={sc} size={76} fit />
            <div className="flex-1 min-w-0">
              <RoleScores s={sc} st={st} />
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-5 gap-1 mt-2 text-center">
        {(isHorde
          ? [['Crt', st.creatures, 'Creatures'], ['Tok', st.tokens, 'Tokens'], ['Eva', st.evasive, 'Evasive creatures'], ['Pwr', st.avgPower.toFixed(1), 'Average creature power'], ['NC', st.nonland - st.creatures, 'Non-creature spells']]
          : [['Atk', st.attackers, 'Attackers (creatures with power, no defender)'], ['Ins', st.instants, 'Instants'], ['Sor', st.sorceries, 'Sorceries'], ['NCP', st.noncreaturePerms, 'Non-creature permanents'], ['Lnd', st.lands, 'Lands']]
        ).map(([k, v, t]) => (
          <div key={k as string} title={t as string} className="rounded-sm bg-bg py-0.5">
            <div className="font-mono text-[13px] leading-4 tabular">{v}</div>
            <div className="text-[9px] uppercase tracking-[0.06em] text-mute leading-3">{k}</div>
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-end gap-2">
        <div className="flex-1">{view === 'curve' ? <CurveChart st={st} height={110} /> : <MiniCurve st={st} />}</div>
        {view !== 'curve' && (
          <div className="text-right shrink-0">
            <div className="font-mono text-[13px] leading-4 tabular">{st.avgMv.toFixed(2)}</div>
            <div className="text-[9px] uppercase tracking-[0.06em] text-mute">avg mv</div>
          </div>
        )}
      </div>
    </header>
  );
}

/**
 * A subtle background in the deck's main color(s), from its mana symbols:
 * mostly green → green, mostly black → purple. Two strong colors blend top to bottom.
 */
export function deckTint(st: DeckStats): React.CSSProperties {
  const pips = (['W', 'U', 'B', 'R', 'G'] as const).map((c) => [c, st.colors[c] ?? 0] as const).sort((a, b) => b[1] - a[1]);
  const total = pips.reduce((s, [, n]) => s + n, 0);
  if (!total || pips[0][1] / total < 0.25) return {};
  const mix = (c: string, pct: number) => `color-mix(in srgb, var(--t${c}) ${pct}%, var(--surface))`;
  const [first, second] = pips;
  const two = second[1] >= first[1] * 0.6;
  return {
    background: `linear-gradient(180deg, ${mix(first[0], 16)} 0%, ${mix(two ? second[0] : first[0], two ? 14 : 7)} 100%)`,
    borderColor: mix(first[0], 35),
  };
}

const ROLE_COLOR = { atk: 'var(--atk)', sup: 'var(--sup)', ctl: 'var(--ctl)', def: 'var(--def)' } as const;
export function RoleBadge({ sc, big }: { sc: Record<'atk' | 'sup' | 'ctl' | 'def', number>; big?: boolean }) {
  const r = deckRole(sc);
  return (
    <span
      title="Role, from the deck's highest score"
      className={'uppercase tracking-[0.08em] font-semibold rounded-sm ' + (big ? 'text-[11px] px-1.5 py-0.5' : 'text-[9.5px] px-1')}
      style={{ color: ROLE_COLOR[r.primary], background: `color-mix(in srgb, ${ROLE_COLOR[r.primary]} 16%, transparent)` }}
    >
      {r.label}
    </span>
  );
}
