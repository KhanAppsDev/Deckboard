import { useMemo, useState } from 'react';
import type { Card, Deck } from '../lib/types';
import { AXES, AXIS_LABEL } from '../lib/types';
import { useStore } from '../lib/store';
import { useUI } from '../lib/ui';
import { cardTags, deckRole, type DeckStats } from '../lib/analysis';
import { OverlayRadar, deckColor } from './charts';
import { ManaCost, hoverProps } from './bits';
import { colorVar, primaryType } from '../lib/cardutil';
import type { Pred } from './Board';

/* ---------------- Analysis: compare all decks ---------------- */

type Col = { key: string; label: string; get: (d: Deck, st: DeckStats, sc: Record<string, number>) => number; fmt?: (n: number) => string; title?: string };

export function AnalysisView({ decks }: { decks: Deck[] }) {
  const { stats, scores } = useStore();
  const { openDeck } = useUI();
  const [sortKey, setSortKey] = useState('name');
  const [dir, setDir] = useState<1 | -1>(1);
  const [kind, setKind] = useState<'player' | 'horde'>('player');
  const [hiddenSeries, setHiddenSeries] = useState<Set<string>>(new Set());

  const list = decks.filter((d) => d.kind === kind);
  const f2 = (n: number) => n.toFixed(2);
  const cols: Col[] =
    kind === 'player'
      ? [
          ...AXES.map((a) => ({ key: a, label: AXIS_LABEL[a], get: (_d: Deck, _s: DeckStats, sc: Record<string, number>) => sc[a] })),
          { key: 'attackers', label: 'Attackers', get: (_d, s) => s.attackers },
          { key: 'creatures', label: 'Creatures', get: (_d, s) => s.creatures },
          { key: 'instants', label: 'Instants', get: (_d, s) => s.instants },
          { key: 'sorceries', label: 'Sorceries', get: (_d, s) => s.sorceries },
          { key: 'ncp', label: 'NC perms', get: (_d, s) => s.noncreaturePerms, title: 'Non-creature permanents' },
          { key: 'lands', label: 'Lands', get: (_d, s) => s.lands },
          { key: 'avgMv', label: 'Avg MV', get: (_d, s) => s.avgMv, fmt: f2 },
          { key: 'avgPow', label: 'Avg power', get: (_d, s) => s.avgPower, fmt: f2 },
          { key: 'evasive', label: 'Evasive', get: (_d, s) => s.evasive },
          { key: 'removal', label: 'Removal', get: (_d, s) => (s.tagCounts.removal ?? 0) + (s.tagCounts.wipe ?? 0) },
          { key: 'draw', label: 'Draw', get: (_d, s) => s.tagCounts.draw ?? 0 },
          { key: 'total', label: 'Cards', get: (_d, s) => s.total },
        ]
      : [
          { key: 'diff', label: 'Difficulty', get: (_d, s) => s.horde?.score ?? 0, fmt: f2 },
          { key: 'avgPow', label: 'Avg power', get: (_d, s) => s.avgPower, fmt: f2 },
          { key: 'avgTou', label: 'Avg toughness', get: (_d, s) => s.avgToughness, fmt: f2 },
          { key: 'evPow', label: 'Evasive power', get: (_d, s) => s.evasivePower, fmt: f2, title: 'Power on creatures that get past blockers, per creature' },
          { key: 'creatures', label: 'Creatures', get: (_d, s) => s.creatures },
          { key: 'tokens', label: 'Tokens', get: (_d, s) => s.tokens },
          { key: 'evasive', label: 'Evasive', get: (_d, s) => s.evasive },
          { key: 'nc', label: 'Non-creature', get: (_d, s) => s.nonland - s.creatures },
          { key: 'avgMv', label: 'Avg MV', get: (_d, s) => s.avgMv, fmt: f2 },
          { key: 'total', label: 'Cards', get: (_d, s) => s.total },
        ];

  const sorted = [...list].sort((a, b) => {
    if (sortKey === 'name') return a.name.localeCompare(b.name) * dir;
    const c = cols.find((x) => x.key === sortKey)!;
    const sa = stats.get(a.id)!, sb = stats.get(b.id)!;
    return (c.get(a, sa, scores.get(a.id) ?? {}) - c.get(b, sb, scores.get(b.id) ?? {})) * dir;
  });
  const maxes = Object.fromEntries(cols.map((c) => [c.key, Math.max(...list.map((d) => c.get(d, stats.get(d.id)!, scores.get(d.id) ?? {})), 0)]));
  const sortBy = (k: string) => {
    if (sortKey === k) setDir((d) => (d === 1 ? -1 : 1));
    else {
      setSortKey(k);
      setDir(k === 'name' ? 1 : -1);
    }
  };

  const allIdx = new Map(decks.map((d, i) => [d.id, i]));
  const series = list.filter((d) => !hiddenSeries.has(d.id)).map((d) => ({ name: d.name, color: deckColor(allIdx.get(d.id)!), s: scores.get(d.id)! }));

  return (
    <div className="flex-1 overflow-auto p-3 sm:p-4">
      <div className="flex items-center gap-2 mb-3">
        <div className="flex rounded border border-line overflow-hidden h-7">
          {(['player', 'horde'] as const).map((k) => (
            <button key={k} onClick={() => { setKind(k); setSortKey('name'); }} className={'px-3 text-[12.5px] whitespace-nowrap ' + (kind === k ? 'bg-accent text-accent-ink font-semibold' : 'bg-bg text-mute hover:text-ink')}>
              {k === 'player' ? 'Player decks' : 'Horde decks'}
            </button>
          ))}
        </div>
        <span className="text-mute text-[12px] hidden sm:inline">Click a column to sort. Bars show each value against the highest in the column.</span>
      </div>

      <div className="rounded-md border border-line bg-surface overflow-x-auto">
        <table className="w-full text-[12.5px] tabular">
          <thead>
            <tr className="border-b border-line">
              <Th label="Deck" k="name" sortKey={sortKey} dir={dir} onClick={sortBy} left />
              {cols.map((c) => (
                <Th key={c.key} label={c.label} title={c.title} k={c.key} sortKey={sortKey} dir={dir} onClick={sortBy} />
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((d) => {
              const st = stats.get(d.id)!;
              const sc = scores.get(d.id) ?? {};
              return (
                <tr key={d.id} className="border-b border-line hover:bg-raised">
                  <td className="px-3 py-1.5 whitespace-nowrap">
                    <button className="flex items-center gap-2 hover:text-accent" onClick={() => openDeck(d.id)}>
                      <span className="w-2 h-2 rounded-full" style={{ background: deckColor(allIdx.get(d.id)!) }} />
                      {d.name}
                      {d.kind === 'horde' && st.horde && <span className="text-mute text-[11px]">· {st.horde.tier}</span>}
                      {d.kind === 'player' && scores.get(d.id) && <span className="text-mute text-[11px]">· {deckRole(scores.get(d.id)!).label}</span>}
                    </button>
                  </td>
                  {cols.map((c) => {
                    const v = c.get(d, st, sc);
                    const isAxis = (AXES as string[]).includes(c.key);
                    return (
                      <td key={c.key} className="px-2 py-1.5 text-right font-mono relative min-w-[64px]">
                        <div className="absolute left-1 right-1 bottom-1 h-[3px] rounded-sm" style={{ background: 'var(--bg)' }}>
                          <div className="h-full rounded-sm" style={{ width: `${maxes[c.key] ? (v / maxes[c.key]) * 100 : 0}%`, background: isAxis ? `var(--${c.key})` : 'color-mix(in srgb, var(--accent) 55%, transparent)' }} />
                        </div>
                        {c.fmt ? c.fmt(v) : v}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
            {!sorted.length && (
              <tr>
                <td colSpan={cols.length + 1} className="px-3 py-6 text-center text-mute">No {kind} decks yet.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {kind === 'player' && list.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_260px] gap-4 mt-4">
          <div className="rounded-md border border-line bg-surface p-3">
            <div className="label mb-1">All player decks on the four axes</div>
            <OverlayRadar series={series} height={420} />
          </div>
          <div className="rounded-md border border-line bg-surface p-3">
            <div className="label mb-2">Show on chart</div>
            <div className="flex flex-col gap-1">
              {list.map((d) => (
                <label key={d.id} className="flex items-center gap-2 text-[12.5px] cursor-pointer">
                  <input type="checkbox" className="accent-[var(--accent)]" checked={!hiddenSeries.has(d.id)} onChange={() => setHiddenSeries((s) => { const n = new Set(s); if (n.has(d.id)) n.delete(d.id); else n.add(d.id); return n; })} />
                  <span className="w-2 h-2 rounded-full" style={{ background: deckColor(allIdx.get(d.id)!) }} />
                  {d.name}
                </label>
              ))}
            </div>
            <div className="flex gap-1.5 mt-3">
              <button className="btn" onClick={() => setHiddenSeries(new Set())}>All</button>
              <button className="btn" onClick={() => setHiddenSeries(new Set(list.map((d) => d.id)))}>None</button>
            </div>
          </div>
        </div>
      )}

      <TypeTable decks={list} />
    </div>
  );
}

function Th({ label, k, sortKey, dir, onClick, left, title }: { label: string; k: string; sortKey: string; dir: number; onClick: (k: string) => void; left?: boolean; title?: string }) {
  return (
    <th className={'px-2 py-2 font-medium text-mute whitespace-nowrap ' + (left ? 'text-left px-3' : 'text-right')} title={title}>
      <button className={'hover:text-ink ' + (sortKey === k ? 'text-ink' : '')} onClick={() => onClick(k)}>
        {label} {sortKey === k ? (dir === 1 ? '▲' : '▼') : ''}
      </button>
    </th>
  );
}

/** Rows = card types, columns = decks (like CubeCobra's analysis table). */
function TypeTable({ decks }: { decks: Deck[] }) {
  const { db } = useStore();
  const types = ['Creature', 'Planeswalker', 'Battle', 'Instant', 'Sorcery', 'Artifact', 'Enchantment', 'Land', 'Other'];
  const data = useMemo(() => {
    return decks.map((d) => {
      const m: Record<string, number> = {};
      let total = 0;
      for (const e of d.entries) {
        if (e.section === 'side') continue;
        const c = db.cards[e.key];
        const t = c && c.typeLine !== 'Unknown' ? primaryType(c) : 'Other';
        m[t] = (m[t] ?? 0) + e.qty;
        total += e.qty;
      }
      return { d, m, total };
    });
  }, [decks, db]);
  const used = types.filter((t) => data.some((x) => x.m[t]));
  if (!decks.length) return null;
  return (
    <div className="rounded-md border border-line bg-surface mt-4 overflow-x-auto">
      <div className="label px-3 pt-3">Card types by deck</div>
      <table className="w-full text-[12.5px] tabular mt-1">
        <thead>
          <tr className="border-b border-line text-mute">
            <th className="text-left px-3 py-2 font-medium">Type</th>
            {data.map((x) => (
              <th key={x.d.id} className="text-right px-2 py-2 font-medium whitespace-nowrap">{x.d.name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {used.map((t) => (
            <tr key={t} className="border-b border-line">
              <td className="px-3 py-1.5">{t}</td>
              {data.map((x) => (
                <td key={x.d.id} className="text-right px-2 py-1.5 font-mono">
                  {x.m[t] ?? 0} <span className="text-mute text-[10.5px]">({x.total ? Math.round(((x.m[t] ?? 0) / x.total) * 100) : 0}%)</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---------------- Cards library ---------------- */

export function CardsView({ pred, decks }: { pred: Pred; decks?: Deck[] }) {
  const { db, readOnly } = useStore();
  const { openCard, editCustom } = useUI();
  const [only, setOnly] = useState<'all' | 'custom' | 'unknown' | 'edited'>('all');
  const [sort, setSort] = useState<'name' | 'decks' | 'mv'>('name');

  const usage = useMemo(() => {
    const m = new Map<string, number>();
    for (const d of db.decks) for (const k of new Set(d.entries.map((e) => e.key))) m.set(k, (m.get(k) ?? 0) + 1);
    return m;
  }, [db.decks]);

  const inScope = decks && decks.length !== db.decks.length ? new Set(decks.flatMap((d) => d.entries.map((e) => e.key))) : null;
  const cards = Object.values(db.cards)
    .filter((c) => !inScope || inScope.has(c.key))
    .filter((c) => {
      if (only === 'custom' && !c.isCustom) return false;
      if (only === 'unknown' && c.typeLine !== 'Unknown') return false;
      if (only === 'edited' && !(db.overrides[c.key]?.add.length || db.overrides[c.key]?.remove.length)) return false;
      if (pred && c.typeLine !== 'Unknown' && !pred(c, cardTags(c, db.overrides[c.key]))) return false;
      return true;
    })
    .sort((a, b) => (sort === 'decks' ? (usage.get(b.key) ?? 0) - (usage.get(a.key) ?? 0) : sort === 'mv' ? a.cmc - b.cmc : 0) || a.name.localeCompare(b.name));

  return (
    <div className="flex-1 overflow-auto p-3 sm:p-4">
      <div className="flex items-center gap-2 mb-3 flex-wrap">
        <div className="flex rounded border border-line overflow-hidden h-7">
          {(
            [
              ['all', 'All cards'],
              ['custom', 'Custom & tokens'],
              ['unknown', 'Not found'],
              ['edited', 'Tags edited'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} onClick={() => setOnly(k)} className={'px-2.5 sm:px-3 text-[12.5px] whitespace-nowrap ' + (only === k ? 'bg-accent text-accent-ink font-semibold' : 'bg-bg text-mute hover:text-ink')}>
              {l}
            </button>
          ))}
        </div>
        <select className="select" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
          <option value="name">Sort: name</option>
          <option value="decks">Sort: decks using it</option>
          <option value="mv">Sort: mana value</option>
        </select>
        <span className="text-mute text-[12px]">{cards.length} cards</span>
        <div className="flex-1" />
        {!readOnly && <button className="btn btn-primary" onClick={() => editCustom(null)}>+ New custom card</button>}
      </div>
      <div className="rounded-md border border-line bg-surface">
        <table className="w-full text-[12.5px]">
          <thead>
            <tr className="border-b border-line text-mute">
              <th className="text-left px-3 py-2 font-medium">Name</th>
              <th className="text-left px-2 py-2 font-medium">Cost</th>
              <th className="text-left px-2 py-2 font-medium hidden md:table-cell">Type</th>
              <th className="text-right px-2 py-2 font-medium">P/T</th>
              <th className="text-left px-2 py-2 font-medium hidden lg:table-cell">Tags</th>
              <th className="text-right px-3 py-2 font-medium">Decks</th>
            </tr>
          </thead>
          <tbody>
            {cards.map((c) => (
              <CardLibRow key={c.key} c={c} n={usage.get(c.key) ?? 0} onClick={() => (c.typeLine === 'Unknown' ? !readOnly && editCustom(c, c.key) : openCard(c.key))} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function CardLibRow({ c, n, onClick }: { c: Card; n: number; onClick: () => void }) {
  const { db } = useStore();
  const unknown = c.typeLine === 'Unknown';
  const tags = unknown ? [] : cardTags(c, db.overrides[c.key]);
  return (
    <tr className="border-b border-line hover:bg-raised cursor-pointer" onClick={onClick} {...hoverProps(unknown ? undefined : c)}>
      <td className="px-3 py-1">
        <span className="inline-block w-[3px] h-3 rounded-full mr-2 align-[-1px]" style={{ background: unknown ? 'var(--atk)' : colorVar(c) }} />
        <span className={unknown ? 'text-atk italic' : ''}>{c.name}</span>
        {c.isCustom && !c.isToken && <span className="ml-1 text-[9.5px] text-accent">✦ custom</span>}
        {c.isToken && <span className="ml-1 text-[9.5px] text-mute">token</span>}
        {unknown && <span className="ml-2 text-[11px] text-atk hidden sm:inline">click to enter stats</span>}
      </td>
      <td className="px-2 py-1"><ManaCost cost={c.manaCost} size={12} /></td>
      <td className="px-2 py-1 text-mute truncate max-w-[260px] hidden md:table-cell">{unknown ? '' : c.typeLine}</td>
      <td className="px-2 py-1 text-right font-mono">{c.power != null ? `${c.power}/${c.toughness}` : ''}</td>
      <td className="px-2 py-1 text-mute text-[11px] truncate max-w-[300px] hidden lg:table-cell">{tags.join(', ')}</td>
      <td className="px-3 py-1 text-right font-mono">{n}</td>
    </tr>
  );
}

/* ---------------- Compare two decks ---------------- */

export function CompareView({ decks }: { decks: Deck[] }) {
  const { db, stats, scores } = useStore();
  const { openCard } = useUI();
  const [a, setA] = useState(decks[0]?.id ?? '');
  const [b, setB] = useState(decks[1]?.id ?? '');
  const da = decks.find((d) => d.id === a);
  const dbk = decks.find((d) => d.id === b);

  const diff = useMemo(() => {
    if (!da || !dbk) return null;
    const qa = new Map<string, number>(), qb = new Map<string, number>();
    da.entries.filter((e) => e.section !== 'side').forEach((e) => qa.set(e.key, (qa.get(e.key) ?? 0) + e.qty));
    dbk.entries.filter((e) => e.section !== 'side').forEach((e) => qb.set(e.key, (qb.get(e.key) ?? 0) + e.qty));
    const onlyA: [string, number][] = [], onlyB: [string, number][] = [], both: [string, number, number][] = [];
    for (const [k, n] of qa) qb.has(k) ? both.push([k, n, qb.get(k)!]) : onlyA.push([k, n]);
    for (const [k, n] of qb) if (!qa.has(k)) onlyB.push([k, n]);
    const byName = (x: [string, ...unknown[]], y: [string, ...unknown[]]) => (db.cards[x[0]]?.cmc ?? 0) - (db.cards[y[0]]?.cmc ?? 0) || x[0].localeCompare(y[0]);
    return { onlyA: onlyA.sort(byName), onlyB: onlyB.sort(byName), both: both.sort(byName) };
  }, [da, dbk, db.cards]);

  const Item = ({ k, label }: { k: string; label: string }) => {
    const c = db.cards[k];
    return (
      <li>
        <button className="w-full flex items-center gap-1.5 h-[22px] text-left hover:bg-raised rounded-sm px-1" onClick={() => c && openCard(k)} {...hoverProps(c)}>
          <span className="w-[3px] h-3 rounded-full" style={{ background: colorVar(c) }} />
          <span className="w-8 text-right font-mono text-[11px] text-mute">{label}</span>
          <span className="flex-1 truncate">{c?.name ?? k}</span>
          {c && <ManaCost cost={c.manaCost.split(' // ')[0]} size={12} />}
        </button>
      </li>
    );
  };

  const statRows: [string, (s: DeckStats) => string | number][] = [
    ['Cards', (s) => s.total], ['Creatures', (s) => s.creatures], ['Attackers', (s) => s.attackers], ['Instants', (s) => s.instants],
    ['Sorceries', (s) => s.sorceries], ['Non-creature permanents', (s) => s.noncreaturePerms], ['Lands', (s) => s.lands],
    ['Avg mana value', (s) => s.avgMv.toFixed(2)], ['Avg power', (s) => s.avgPower.toFixed(2)], ['Evasive creatures', (s) => s.evasive],
  ];

  return (
    <div className="flex-1 overflow-auto p-3 sm:p-4">
      <div className="flex items-center gap-2 mb-4">
        <select className="select min-w-0 flex-1 sm:flex-none sm:min-w-[200px]" value={a} onChange={(e) => setA(e.target.value)}>
          {decks.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <span className="text-mute">vs</span>
        <select className="select min-w-0 flex-1 sm:flex-none sm:min-w-[200px]" value={b} onChange={(e) => setB(e.target.value)}>
          {decks.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      </div>
      {da && dbk && diff && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-md border border-line bg-surface p-3">
              <table className="w-full text-[12.5px] tabular">
                <thead>
                  <tr className="text-mute border-b border-line">
                    <th className="text-left py-1 font-medium">Stat</th>
                    <th className="text-right py-1 font-medium">{da.name}</th>
                    <th className="text-right py-1 font-medium">{dbk.name}</th>
                  </tr>
                </thead>
                <tbody>
                  {da.kind === 'player' && dbk.kind === 'player' &&
                    AXES.map((x) => (
                      <tr key={x} className="border-b border-line">
                        <td className="py-1" style={{ color: `var(--${x})` }}>{AXIS_LABEL[x]}</td>
                        <td className="text-right font-mono">{scores.get(da.id)?.[x]}</td>
                        <td className="text-right font-mono">{scores.get(dbk.id)?.[x]}</td>
                      </tr>
                    ))}
                  {statRows.map(([l, f]) => (
                    <tr key={l} className="border-b border-line">
                      <td className="py-1 text-mute">{l}</td>
                      <td className="text-right font-mono">{f(stats.get(da.id)!)}</td>
                      <td className="text-right font-mono">{f(stats.get(dbk.id)!)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {da.kind === 'player' && dbk.kind === 'player' ? (
              <div className="rounded-md border border-line bg-surface p-3">
                <OverlayRadar series={[{ name: da.name, color: deckColor(0), s: scores.get(da.id)! }, { name: dbk.name, color: deckColor(1), s: scores.get(dbk.id)! }]} height={300} />
              </div>
            ) : <div />}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4">
            {[
              [`Only in ${da.name}`, diff.onlyA.map(([k, n]) => <Item key={k} k={k} label={`${n}`} />)],
              ['In both', diff.both.map(([k, n, m]) => <Item key={k} k={k} label={n === m ? `${n}` : `${n}·${m}`} />)],
              [`Only in ${dbk.name}`, diff.onlyB.map(([k, n]) => <Item key={k} k={k} label={`${n}`} />)],
            ].map(([title, items], i) => (
              <div key={i} className="rounded-md border border-line bg-surface p-2">
                <div className="flex justify-between px-1 pb-1.5 mb-1 border-b border-line">
                  <span className="font-semibold text-[12.5px] truncate">{title as string}</span>
                  <span className="font-mono text-mute">{(items as unknown[]).length}</span>
                </div>
                <ul>{items as React.ReactNode}</ul>
              </div>
            ))}
          </div>
        </>
      )}
      {decks.length < 2 && <p className="text-mute">Add at least two decks to compare.</p>}
    </div>
  );
}
