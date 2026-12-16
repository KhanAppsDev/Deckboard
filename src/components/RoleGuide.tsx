import { useEffect, useMemo, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import type { Axis, Card } from '../lib/types';
import { AXES } from '../lib/types';
import { useStore } from '../lib/store';
import { autoTags, cardAxisScore, cardTags, TAGS, TAG_BY_ID } from '../lib/analysis';
import { fromScryfall, lookupNames } from '../lib/scryfall';
import { ROLE_COLOR, ROLE_INFO } from '../lib/roles';
import { hoverProps } from './bits';

const cache = new Map<string, Promise<Card[]>>();
function examples(a: Axis): Promise<Card[]> {
  if (!cache.has(a)) cache.set(a, lookupNames(ROLE_INFO[a].examples).then((r) => ROLE_INFO[a].examples.map((n) => [...r.found.values()].find((c) => c.name === n || c.name.startsWith(n + ' //'))).filter(Boolean) as Card[]).catch(() => (cache.delete(a), [])));
  return cache.get(a)!;
}
function featured(a: Axis): Promise<Card[]> {
  const f = ROLE_INFO[a].featured;
  if (!f) return Promise.resolve([]);
  const k = 'f:' + a;
  if (!cache.has(k))
    cache.set(
      k,
      fetch(`https://api.scryfall.com/cards/search?order=edhrec&unique=cards&q=${encodeURIComponent(f.query)}`)
        .then((r) => (r.ok ? r.json() : { data: [] }))
        .then((j) => (j.data ?? []).map(fromScryfall).filter((c: Card) => autoTags(c).some((id) => TAG_BY_ID[id]?.axis === a)).slice(0, 14))
        .catch(() => (cache.delete(k), [])),
    );
  return cache.get(k)!;
}

/** The four roles: what they do, what earns points, and cards that show it off. */
export function RoleGuide({ open, initial, onClose }: { open: boolean; initial: Axis; onClose: () => void }) {
  const [a, setA] = useState<Axis>(initial);
  useEffect(() => void (open && setA(initial)), [open, initial]);
  const info = ROLE_INFO[a];
  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/60 z-40" />
        <Dialog.Content className="sheet fixed z-50 left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(980px,96vw)] max-h-[92vh] overflow-auto rounded-lg border border-line bg-surface p-5 shadow-2xl" aria-describedby={undefined}>
          <div className="flex justify-between items-start gap-3">
            <Dialog.Title className="font-display text-xl font-semibold">The four roles</Dialog.Title>
            <button className="btn btn-ghost" onClick={onClose} aria-label="Close">✕</button>
          </div>
          <div className="grid grid-cols-4 gap-1.5 mt-3" role="tablist">
            {AXES.map((x) => (
              <button
                key={x}
                role="tab"
                aria-selected={a === x}
                onClick={() => setA(x)}
                className="rounded-md border px-2 py-2 text-left"
                style={{ borderColor: a === x ? ROLE_COLOR[x] : 'var(--line)', background: a === x ? `color-mix(in srgb, ${ROLE_COLOR[x]} 14%, transparent)` : 'transparent' }}
              >
                <div className="font-semibold text-[14px]" style={{ color: ROLE_COLOR[x] }}>{ROLE_INFO[x].name}</div>
                <div className="text-[11px] text-mute truncate">{ROLE_INFO[x].full}</div>
              </button>
            ))}
          </div>

          <div className="mt-4 grid md:grid-cols-[1fr_260px] gap-4">
            <div className="text-[13px]">
              <p className="font-semibold">{info.line}</p>
              <ul className="list-disc pl-5 mt-1.5 space-y-0.5">{info.traits.map((t) => <li key={t}>{t}</li>)}</ul>
              <p className="text-mute mt-2">{info.shape}</p>
            </div>
            <Earns a={a} />
          </div>

          {info.featured && <FeaturedRow a={a} />}
          <Section title="Classic examples" load={() => examples(a)} a={a} key={'ex' + a} />
          <YourCards a={a} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Earns({ a }: { a: Axis }) {
  const { db } = useStore();
  const tags = TAGS.filter((t) => t.axis === a).map((t) => ({ label: t.label, w: db.settings.tagWeights[t.id] ?? t.weight })).sort((x, y) => y.w - x.w);
  const extra = a === 'atk' ? 'plus 0.35 per point of creature power' : a === 'def' ? 'plus 0.25 per point of toughness and 0.3 per creature' : '';
  return (
    <div className="rounded-md border border-line bg-bg p-3 text-[12px]">
      <div className="label mb-1.5">What earns points</div>
      <table className="w-full tabular">
        <tbody>
          {tags.map((t) => (
            <tr key={t.label}>
              <td className="py-0.5">{t.label}</td>
              <td className="text-right font-mono" style={{ color: ROLE_COLOR[a] }}>{t.w}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {extra && <p className="text-mute mt-1.5">{extra}</p>}
    </div>
  );
}

function FeaturedRow({ a }: { a: Axis }) {
  const f = ROLE_INFO[a].featured!;
  return (
    <div className="mt-5">
      <h3 className="font-display text-[17px] font-semibold">{f.title}</h3>
      <p className="text-mute text-[12px] mt-0.5">{f.note}</p>
      <Carousel load={() => featured(a)} a={a} key={'f' + a} />
    </div>
  );
}

function Section({ title, load, a }: { title: string; load: () => Promise<Card[]>; a: Axis }) {
  return (
    <div className="mt-5">
      <h3 className="font-display text-[17px] font-semibold">{title}</h3>
      <Carousel load={load} a={a} />
    </div>
  );
}

/** Cards from your own decks that earn this role the most points. */
function YourCards({ a }: { a: Axis }) {
  const { db } = useStore();
  const top = useMemo(() => {
    const seen = new Set<string>();
    const out: { c: Card; s: number }[] = [];
    for (const d of db.decks)
      for (const e of d.entries) {
        const c = db.cards[e.key];
        if (!c || seen.has(c.key) || c.types.includes('Land') || c.isToken) continue;
        seen.add(c.key);
        const sc = cardAxisScore(c, cardTags(c, db.overrides[c.key]), db.settings.tagWeights);
        const total = AXES.reduce((t, x) => t + sc[x], 0);
        if (sc[a] > 0 && sc[a] >= total * 0.6) out.push({ c, s: sc[a] });
      }
    return out.sort((x, y) => y.s - x.s).slice(0, 14).map((x) => x.c);
  }, [db, a]);
  if (!top.length) return null;
  return (
    <div className="mt-5">
      <h3 className="font-display text-[17px] font-semibold">From your decks</h3>
      <Carousel cards={top} a={a} />
    </div>
  );
}

function Carousel({ load, cards: given, a }: { load?: () => Promise<Card[]>; cards?: Card[]; a: Axis }) {
  const { db } = useStore();
  const [cards, setCards] = useState<Card[] | null>(given ?? null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (given) return setCards(given);
    let live = true;
    setCards(null);
    load?.().then((c) => live && setCards(c));
    return () => void (live = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [given]);
  const step = (d: number) => ref.current?.scrollBy({ left: d * ref.current.clientWidth * 0.8, behavior: 'smooth' });
  if (cards && !cards.length) return <p className="text-mute text-[12px] mt-2">Couldn't load cards right now.</p>;
  return (
    <div className="relative mt-2">
      <div ref={ref} className="flex gap-3 overflow-x-auto snap-x snap-mandatory pb-2 scroll-smooth" data-testid="role-carousel">
        {(cards ?? Array.from({ length: 6 }, () => null)).map((c, i) =>
          c ? (
            <a key={c.key} href={c.scryfallUri} target="_blank" rel="noreferrer" className="snap-start shrink-0 w-[150px]" {...hoverProps(c)}>
              <img src={c.imageNormal ?? c.imageSmall} width={150} className="rounded-[4.75%/3.5%] block bg-raised" style={{ aspectRatio: '63/88' }} alt={c.name} loading="lazy" />
              <div className="flex flex-wrap gap-1 mt-1">
                {cardTags(c, db.overrides[c.key])
                  .filter((id) => TAG_BY_ID[id]?.axis === a)
                  .slice(0, 2)
                  .map((id) => (
                    <span key={id} className="text-[10.5px] rounded px-1" style={{ color: ROLE_COLOR[a], background: `color-mix(in srgb, ${ROLE_COLOR[a]} 14%, transparent)` }}>
                      {TAG_BY_ID[id].label}
                    </span>
                  ))}
              </div>
            </a>
          ) : (
            <div key={i} className="snap-start shrink-0 w-[150px] rounded-[4.75%/3.5%] bg-raised animate-pulse" style={{ aspectRatio: '63/88' }} />
          ),
        )}
      </div>
      <button className="hidden sm:grid absolute left-0 top-[100px] -translate-x-1/2 w-8 h-8 place-items-center rounded-full border border-line bg-surface shadow" onClick={() => step(-1)} aria-label="Previous">‹</button>
      <button className="hidden sm:grid absolute right-0 top-[100px] translate-x-1/2 w-8 h-8 place-items-center rounded-full border border-line bg-surface shadow" onClick={() => step(1)} aria-label="Next">›</button>
    </div>
  );
}
