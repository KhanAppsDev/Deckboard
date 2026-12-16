import { useEffect, useMemo, useRef, useState } from 'react';
import type { Card, Deck } from '../lib/types';
import { useStore } from '../lib/store';
import { useUI } from '../lib/ui';
import { lookupCards } from '../lib/scryfall';
import { deckImpact, describe, impactLine, snapshot, wordDiff, type Change } from '../lib/changes';
import { ManaCost, hoverProps } from './bits';
import { sameImage } from '../lib/pdfcards';

/** Edits made before originals were saved: fetch the printing once from Scryfall and keep it on the card. */
function useOriginals(cards: Card[]) {
  const { patchCard, readOnly } = useStore();
  const asked = useRef(new Set<string>());
  useEffect(() => {
    if (readOnly) return;
    const missing = cards.filter((c) => c.edited && !c.original && c.set && c.cn && !asked.current.has(c.key));
    if (!missing.length) return;
    missing.forEach((c) => asked.current.add(c.key));
    lookupCards(missing.map((c) => ({ ref: c.key, name: c.name, set: c.set, cn: c.cn })))
      .then((r) => {
        for (const c of missing) {
          const o = r.found.get(c.key);
          if (o) patchCard(c.key, { original: snapshot(o) });
        }
      })
      .catch(() => {});
  }, [cards, patchCard, readOnly]);
}

/** For each card: is your picture the same image as the original's? (checked by eye, so a saved copy of Scryfall's picture isn't an art swap) */
function useSameArt(cards: Card[]): Map<string, boolean | null> {
  const [m, setM] = useState<Map<string, boolean | null>>(new Map());
  const sig = cards.map((c) => c.key + (c.original?.imageSmall ?? '') + (c.imageSmall?.slice(-40) ?? '')).join('|');
  useEffect(() => {
    let live = true;
    Promise.all(cards.map(async (c) => [c.key, c.original ? await sameImage(c.original.imageSmall ?? c.original.imageNormal, c.imageSmall ?? c.imageNormal) : null] as const)).then((r) => live && setM(new Map(r)));
    return () => void (live = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
  return m;
}

function Kinds({ ch }: { ch: Change }) {
  return (
    <div className="flex flex-wrap gap-1">
      {ch.kinds.map((k) => (
        <span key={k} className="chip text-ink" style={k === 'Art swap' ? { borderColor: 'var(--accent)' } : undefined}>
          {k}
        </span>
      ))}
    </div>
  );
}

/** Card panel: what you changed on this card, and what it does. */
export function CardChanges({ card }: { card: Card }) {
  const { db } = useStore();
  const { revertCard, readOnly } = useStore();
  const list = useMemo(() => [card], [card]);
  useOriginals(list);
  const art = useSameArt(list);
  if (!card.edited) return null;
  if (!card.original)
    return (
      <section className="mt-4 rounded-md border border-line bg-bg p-3 text-[12px] text-mute">
        <div className="label mb-1">What you changed</div>
        {card.set && card.cn ? 'Looking up the original printing…' : 'The original printing isn’t known for this card, so there’s nothing to compare against.'}
      </section>
    );
  const ch = describe(card.original, card, db, art.get(card.key));
  const decks = db.decks.filter((d) => d.entries.some((e) => e.key === card.key));
  return (
    <section className="mt-4 rounded-md border border-line bg-bg p-3 text-[12.5px]" data-testid="card-changes">
      <div className="flex items-center justify-between gap-2">
        <span className="label">What you changed</span>
        <Kinds ch={ch} />
      </div>
      <p className="mt-2 font-semibold">{ch.summary}</p>
      {ch.unchanged && !readOnly && (
        <button className="btn mt-2" onClick={() => revertCard(card.key)}>Restore the Scryfall version</button>
      )}
      {ch.lines.length > 0 && (
        <ul className="list-disc pl-5 mt-1.5 space-y-0.5">
          {ch.lines.map((l) => <li key={l}>{l}</li>)}
        </ul>
      )}
      {ch.kinds.includes('New text') && (
        <div className="mt-2 rounded border border-line p-2 leading-snug whitespace-pre-line text-[12px]">
          {wordDiff(card.original.oracle ?? '', card.oracle).map((p, i) =>
            p.k === 'same' ? <span key={i}>{p.t}</span> : p.k === 'add' ? <ins key={i} className="no-underline rounded-sm px-0.5" style={{ background: 'color-mix(in srgb, var(--sup) 25%, transparent)' }}>{p.t}</ins> : <del key={i} className="text-mute" style={{ textDecorationColor: 'var(--atk)' }}>{p.t}</del>,
          )}
        </div>
      )}
      {(ch.gained.length > 0 || ch.lost.length > 0) && (
        <div className="mt-2 flex flex-wrap gap-1 text-[11.5px]">
          {ch.gained.map((g) => <span key={g} className="chip" style={{ color: 'var(--sup)' }}>+ {g}</span>)}
          {ch.lost.map((g) => <span key={g} className="chip" style={{ color: 'var(--atk)' }}>− {g}</span>)}
        </div>
      )}
      {!ch.artOnly && decks.map((d) => (
        <p key={d.id} className="mt-2 text-mute">
          In <b className="text-ink">{d.name}</b>, compared with the original: {impactLine(deckImpact(d, db, card.key))}
        </p>
      ))}
      {card.original.imageSmall && (
        <div className="mt-2 flex items-center gap-2 text-[11.5px] text-mute">
          <img src={card.original.imageSmall} width={60} className="rounded-[4.75%/3.5%]" alt={card.original.name} />
          <span>
            Original: {card.original.name} <ManaCost cost={card.original.manaCost ?? ''} size={12} />
          </span>
        </div>
      )}
    </section>
  );
}

/** Deck panel: every card you changed in this deck, and what your edits did to the deck overall. */
export function DeckChanges({ deck }: { deck: Deck }) {
  const { db, revertCard, readOnly } = useStore();
  const { openCard } = useUI();
  const [restoring, setRestoring] = useState(false);
  const edited = useMemo(() => {
    const seen = new Set<string>();
    return deck.entries.map((e) => db.cards[e.key]).filter((c): c is Card => !!c && !!c.edited && !seen.has(c.key) && !!seen.add(c.key));
  }, [deck, db.cards]);
  useOriginals(edited);
  const art = useSameArt(edited);
  if (!edited.length) return null;
  const known = edited.filter((c) => c.original);
  const impact = known.length ? deckImpact(deck, db) : null;
  const rows = edited.map((c) => ({ c, ch: c.original ? describe(c.original, c, db, art.get(c.key)) : null }));
  const artOnly = rows.filter((r) => r.ch?.artOnly).length;
  const same = rows.filter((r) => r.ch?.unchanged).map((r) => r.c);
  async function restoreAll() {
    setRestoring(true);
    for (const c of same) await revertCard(c.key);
    setRestoring(false);
  }
  return (
    <section className="mt-5 rounded-md border border-line bg-bg p-4" data-testid="deck-changes">
      <div className="flex items-baseline justify-between gap-2">
        <span className="label">Your changes · {edited.length} card{edited.length === 1 ? '' : 's'}</span>
        {artOnly > 0 && <span className="text-[11.5px] text-mute">{artOnly} art swap{artOnly === 1 ? '' : 's'}</span>}
      </div>
      {impact && <p className="text-[12.5px] mt-1.5">Compared with the original cards: <b>{impactLine(impact)}</b></p>}
      {same.length > 0 && (
        <div className="mt-2 rounded border border-line p-2 text-[12px] flex items-center gap-2 flex-wrap" data-testid="unchanged-edits">
          <span className="flex-1 min-w-[200px]">
            {same.length} card{same.length === 1 ? ' is' : 's are'} marked edited but match the original (older wording, same picture): {same.map((c) => c.name).join(', ')}.
          </span>
          {!readOnly && (
            <button className="btn" disabled={restoring} onClick={restoreAll}>
              {restoring ? 'Restoring…' : `Restore ${same.length === 1 ? 'it' : 'them'} to Scryfall`}
            </button>
          )}
        </div>
      )}
      <div className="mt-2 divide-y divide-[var(--line)]">
        {rows.map(({ c, ch }) => (
          <button key={c.key} className="w-full text-left py-2 flex gap-2.5 items-start hover:bg-raised rounded px-1" onClick={() => openCard(c.key)} {...hoverProps(c)}>
            {c.imageSmall && <img src={c.imageSmall} width={40} className="rounded-[4.75%/3.5%] shrink-0" alt="" />}
            <span className="min-w-0 flex-1">
              <span className="font-semibold text-[13px]">{c.name}</span>
              {ch && c.original && c.original.name !== c.name && <span className="text-mute text-[12px]"> · was {c.original.name}</span>}
              <span className="block text-[12px] text-mute">{ch ? (ch.artOnly ? 'Art swap' : ch.summary) : 'Looking up the original…'}</span>
            </span>
            {ch && !ch.artOnly && <span className="shrink-0 hidden sm:block"><Kinds ch={ch} /></span>}
          </button>
        ))}
      </div>
    </section>
  );
}
