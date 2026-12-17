import { useEffect, useMemo, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { toast } from 'sonner';
import type { Card, Entry } from '../lib/types';
import { lookupNames } from '../lib/scryfall';
import { useStore } from '../lib/store';
import { cardKeyFor, detectKeywords, normName, parseManaCost, splitTypeLine } from '../lib/cardutil';
import { readCardConjurer, isClassTitle, bestDeck, cardImages, cardWords, matchPictures, readingOf, colorChange, swapCost, confidence, deckCards, extractScans, groupCopies, makeReader, plan, settle, FRAME, type Plan, type Reading, type Scan } from '../lib/pdfcards';
import { ManaCost } from './bits';
import { snapshot } from '../lib/changes';

type Stage = { kind: 'pick' } | { kind: 'working'; msg: string; frac: number } | { kind: 'review' } | { kind: 'error'; msg: string };
type Look = 'picture' | 'frame';

const pct = (s: number) => Math.round(s * 100);
const confColor = (s: number) => (s >= 0.85 ? 'var(--sup)' : s >= 0.6 ? 'var(--accent)' : 'var(--atk)');
const confWord = (s: number) => (s >= 0.85 ? 'sure' : s >= 0.6 ? 'likely' : 'guess');

export function PdfImport({ open, deckId, onClose }: { open: boolean; deckId: string | null; onClose: () => void }) {
  const { db, upsertCard, patchDeck, updateSettings, addToDeck } = useStore();
  const [stage, setStage] = useState<Stage>({ kind: 'pick' });
  const [fileName, setFileName] = useState('');
  const [scans, setScans] = useState<Scan[]>([]);
  const [readings, setReadings] = useState<Map<number, Reading>>(new Map());
  const [groups, setGroups] = useState<Map<number, number[]>>(new Map());
  const [pictures, setPictures] = useState<Map<number, string>>(new Map());
  const [target, setTarget] = useState<string>('');
  const [deckFit, setDeckFit] = useState<{ id: string; score: number }[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [look, setLook] = useState<Look>('picture');
  const [onlyCheck, setOnlyCheck] = useState(false);
  const [openRow, setOpenRow] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const cancelled = useRef(false);

  useEffect(() => {
    if (!open) return;
    cancelled.current = false;
    setStage({ kind: 'pick' });
    setScans([]);
    setPlans([]);
    setOpenRow(null);
    setOnlyCheck(false);
    return () => void (cancelled.current = true);
  }, [open]);

  const deck = db.decks.find((d) => d.id === target);
  const cards = useMemo(() => (deck ? deckCards(deck, db) : []), [deck, db]);
  const byKey = useMemo(() => new Map(cards.map((c) => [c.key, c])), [cards]);

  // re-match whenever the target deck changes
  useEffect(() => {
    if (stage.kind !== 'review' || !deck) return;
    setPlans(plan(readings, groups, cards, db.decks, db, pictures));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  async function run(file: File) {
    setFileName(file.name.replace(/\.(pdf|cardconjurer|json)$/i, ''));
    const say = (msg: string, frac: number) => !cancelled.current && setStage({ kind: 'working', msg, frac });
    try {
      // Card Conjurer's saved-cards file: exact text and costs, no reading needed
      const cc = /\.(cardconjurer|json)$/i.test(file.name);
      if (cc) setLook('frame');
      say(cc ? 'Opening your Card Conjurer cards' : 'Opening the PDF', 0);
      const ccData = cc ? await readCardConjurer(file) : null;
      const found = ccData ? ccData.scans : await extractScans(file, (m, f) => say(m, f * 0.15));
      if (!found.length) throw new Error(cc ? 'No saved cards in this file.' : "Couldn't find any card pictures in this PDF.");
      const g = ccData ? new Map(found.map((x) => [x.id, [] as number[]])) : groupCopies(found);
      const words = cardWords(Object.values(db.cards));
      const known = new Set<string>();
      for (const c of Object.values(db.cards)) [...c.types, ...c.subtypes, ...c.supertypes].forEach((t) => known.add(t));
      const reps = [...g.keys()];
      // 1. untouched cards: the PDF has the card's own picture. Recognize those by sight; no reading needed.
      const candidates = db.decks.filter((d) => !d.hidden || d.id === deckId);
      const pool = new Map<string, Card>();
      for (const d of deckId ? candidates.filter((x) => x.id === deckId) : candidates) for (const c of deckCards(d, db)) if (!/\bbasic\b/i.test(c.typeLine)) pool.set(c.key, c);
      const pics = ccData ? new Map<number, string>() : await matchPictures(found, reps, [...pool.values()], (n, t) => say(`Comparing with your cards' pictures (${n} of ${t})`, 0.15 + 0.2 * (n / t)));
      const rd = new Map<number, Reading>(ccData?.readings ?? []);
      for (const [id, key] of pics) rd.set(id, readingOf(pool.get(key)!));
      // 2. everything else was changed (or is a different printing): read it
      const toRead = ccData ? [] : reps.filter((id) => !pics.has(id));
      if (toRead.length) {
        say('Loading the text reader (first time takes a few seconds)', 0.35);
        const reader = await makeReader();
        try {
          for (let i = 0; i < toRead.length; i++) {
            if (cancelled.current) return;
            say(`Reading changed card ${i + 1} of ${toRead.length}`, 0.35 + 0.65 * (i / toRead.length));
            rd.set(toRead[i], await reader.read(found[toRead[i]], known, words));
          }
        } finally {
          void reader.close();
        }
      }
      if (cancelled.current) return;
      const fits = bestDeck([...rd.entries()].filter(([id]) => !pics.has(id)).map(([, r]) => r), candidates, db);
      // the deck most of the recognized pictures belong to wins
      const picDeck = [...candidates].map((d) => ({ id: d.id, n: deckCards(d, db).filter((c) => [...pics.values()].includes(c.key)).length })).sort((a, b) => b.n - a.n)[0];
      if (picDeck?.n) {
        const i = fits.findIndex((f) => f.id === picDeck.id);
        if (i > 0) fits.unshift(...fits.splice(i, 1));
      }
      const pick = deckId ?? fits[0]?.id ?? '';
      setPictures(pics);
      setScans(found);
      setGroups(g);
      setReadings(rd);
      setDeckFit(fits);
      setTarget(pick);
      const d = db.decks.find((x) => x.id === pick);
      setPlans(plan(rd, g, d ? deckCards(d, db) : [], db.decks, db, pics));
      setStage({ kind: 'review' });
    } catch (e: any) {
      console.error(e);
      if (!cancelled.current) setStage({ kind: 'error', msg: e?.message ?? String(e) });
    }
  }

  const update = (scan: number, fn: (p: Plan) => Plan) => setPlans((ps) => ps.map((p) => (p.scan === scan ? fn(p) : p)));
  const editReading = (scan: number, patch: Partial<Reading>) =>
    update(scan, (p) => {
      const n = { ...p, reading: { ...p.reading, ...patch } };
      if (p.kind === 'add') return n; // a new card: just take the edit
      const keepUse = p.use;
      settle(n, byKey.get(n.match ?? ''));
      n.use = n.kind === 'none' || n.kind === 'basic' ? false : keepUse || n.kind === 'edited';
      return n;
    });
  const setMatch = (scan: number, key: string | null) =>
    update(scan, (p) => {
      if (key === ADD) return { ...p, match: null, picture: false, kind: 'add', use: true, changes: [] };
      const n = { ...p, match: key, picture: false };
      settle(n, byKey.get(key ?? ''));
      return n;
    });

  const counts = {
    edited: plans.filter((p) => p.kind === 'edited').length,
    same: plans.filter((p) => p.kind === 'same').length,
    basic: plans.filter((p) => p.kind === 'basic').length,
    none: plans.filter((p) => p.kind === 'none').length,
    check: plans.filter((p) => needsCheck(p)).length,
    use: plans.filter((p) => p.use && (p.match || (p.kind === 'cover' && p.coverDeck) || p.kind === 'rules' || p.kind === 'add')).length,
    add: plans.filter((p) => p.kind === 'add' && p.use).length,
    covers: plans.filter((p) => p.kind === 'cover' || p.kind === 'rules').length,
  };
  const dupes = new Map<string, number>();
  plans.forEach((p) => p.match && dupes.set(p.match, (dupes.get(p.match) ?? 0) + 1));

  async function apply() {
    let n = 0, covers = 0, added = 0;
    // cards that weren't in the deck: the real card from Scryfall when the name is one, otherwise a custom card from what was read
    const adds = plans.filter((p) => p.use && p.kind === 'add' && p.reading.name.trim());
    if (adds.length && target) {
      const id = toast.loading(`Adding ${adds.length} card${adds.length === 1 ? '' : 's'} to ${deck?.name}…`);
      const found = await lookupNames(adds.map((p) => p.reading.name)).catch(() => ({ found: new Map<string, Card>(), notFound: [] as string[] }));
      const entries: Entry[] = [];
      for (const p of adds) {
        const qty = 1 + p.copies.length;
        let card = found.found.get(normName(p.reading.name));
        if (card) {
          if (!db.cards[card.key]) upsertCard(card);
        } else {
          const r = p.reading;
          const img = cardImages(scans[p.scan]);
          const tl = splitTypeLine(r.typeLine || 'Creature');
          card = {
            key: '', name: r.name.trim(), manaCost: r.manaCost ?? '', cmc: r.manaCost ? parseManaCost(r.manaCost).cmc : 0, typeLine: r.typeLine || 'Creature', types: tl.types, subtypes: tl.subtypes, supertypes: tl.supertypes,
            power: r.power, toughness: r.toughness, oracle: r.rules, keywords: detectKeywords(r.rules), colors: Array.isArray(r.frame) ? r.frame : [], colorIdentity: Array.isArray(r.frame) ? r.frame : [],
            imageSmall: img.small, imageNormal: img.normal, imageArt: img.art, isCustom: true,
          };
          card.key = cardKeyFor(card);
          upsertCard(card);
        }
        entries.push({ name: card.name, key: card.key, qty, section: 'main' });
        added += qty;
      }
      addToDeck(target, entries);
      toast.dismiss(id);
    }
    for (const p of plans) {
      if (p.use && p.kind === 'cover' && p.coverDeck) {
        patchDeck(p.coverDeck, { cover: cardImages(scans[p.scan]).cover });
        covers++;
        continue;
      }
      if (p.use && p.kind === 'rules') {
        updateSettings({ rulesCard: cardImages(scans[p.scan]).cover });
        covers++;
        continue;
      }
      if (!p.use || !p.match) continue;
      const orig = byKey.get(p.match);
      if (!orig) continue;
      const img = cardImages(scans[p.scan]);
      const r = p.reading;
      const pics = { imageSmall: look === 'picture' ? img.small : undefined, imageNormal: img.normal, imageArt: img.art, cropArt: undefined };
      // a color swap read from the frame: new colors, and the cost swapped when it's simple ({4}{G} → {4}{W})
      const cc = colorChange(r, orig);
      const exact = r.manaCost != null ? parseManaCost(r.manaCost) : null;
      const recolor = exact
        ? { manaCost: r.manaCost!, cmc: exact.cmc, colors: exact.colors, colorIdentity: exact.colors }
        : Array.isArray(cc)
          ? { colors: cc, colorIdentity: cc, manaCost: swapCost(orig.manaCost, orig.colors, cc) ?? orig.manaCost }
          : {};
      let card: Card;
      if (p.kind === 'edited') {
        const typeLine = r.typeLine || orig.typeLine;
        const tl = splitTypeLine(typeLine);
        const creature = tl.types.includes('Creature') || tl.subtypes.includes('Vehicle');
        card = {
          ...orig,
          ...pics,
          name: r.name || orig.name,
          typeLine,
          types: tl.types.length ? tl.types : orig.types,
          subtypes: tl.subtypes,
          supertypes: tl.supertypes,
          oracle: r.rules,
          keywords: detectKeywords(r.rules),
          power: creature ? r.power ?? orig.power : undefined,
          toughness: creature ? r.toughness ?? orig.toughness : undefined,
          isCustom: true,
          edited: true,
          ...recolor,
        };
      } else {
        card = { ...orig, ...pics, isCustom: true, edited: true };
      }
      card.original = orig.original ?? (orig.edited ? undefined : snapshot(orig));
      card.key = cardKeyFor(card);
      upsertCard(card, orig.key, target);
      n++;
    }
    const parts = [n ? `${n} card${n === 1 ? '' : 's'} in ${deck?.name ?? 'your deck'}` : '', added ? `added ${added} new card${added === 1 ? '' : 's'}` : '', covers ? `${covers} cover card${covers === 1 ? '' : 's'}` : ''].filter(Boolean);
    toast.success(`Updated ${parts.join(' and ')}`, n ? { description: 'Mana costs were kept from the original cards. Open a card and choose Edit card to change one.' } : undefined);
    onClose();
  }

  // unchanged cards (recognized by picture, or reading the same as the original) stay out of the way
  const quiet = (p: Plan) => p.kind === 'basic' || (p.kind === 'same' && confidence(p) >= 0.85);
  const hidden = plans.filter(quiet).length;
  const shown = onlyCheck ? plans : plans.filter((p) => !quiet(p));

  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/60 z-40" />
        <Dialog.Content className="sheet fixed z-50 left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(980px,96vw)] h-[min(92vh,900px)] flex flex-col rounded-lg border border-line bg-surface shadow-2xl" aria-describedby={undefined}>
          <div className="flex justify-between items-start gap-3 p-5 pb-3 border-b border-line">
            <div className="min-w-0">
              <Dialog.Title className="font-display text-xl font-semibold">Import edited cards from a PDF</Dialog.Title>
              <p className="text-mute text-[12.5px] mt-0.5">
                {stage.kind === 'review'
                  ? `${fileName}: ${scans.length} card pictures. Check the matches, then apply.`
                  : 'For proxy PDFs where you changed names, art or text. Each card is read, matched to a deck card, and saved as your version of it.'}
              </p>
            </div>
            <button className="btn btn-ghost" onClick={onClose} aria-label="Close">✕</button>
          </div>

          {stage.kind === 'pick' && (
            <div className="flex-1 grid place-items-center p-6">
              <div className="max-w-md text-center">
                <button className="btn btn-primary text-[15px] px-5 h-11" onClick={() => fileRef.current?.click()}>Choose a PDF or Card Conjurer file…</button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="application/pdf,.pdf,.cardconjurer,.json"
                  hidden
                  data-testid="pdf-input"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) void run(f);
                  }}
                />
                <ul className="text-mute text-[12.5px] mt-5 text-left list-disc pl-5 space-y-1">
                  <li>Works with PDFs where each card is its own picture, like the ones proxy makers export.</li>
                  <li>The small print at the bottom of each card often names the original card. That's how most matches are found.</li>
                  <li>Mana symbols can't be read from a PDF, so mana costs stay as the original card's.</li>
                  <li><b>Best accuracy:</b> in Card Conjurer, use <i>Import/Save › Download all saved cards</i> and pick that <code>saved-cards.cardconjurer</code> file here. Names, costs and text come through exactly.</li>
                  <li>Reading takes about a second per card, all on your device.</li>
                </ul>
              </div>
            </div>
          )}

          {stage.kind === 'working' && (
            <div className="flex-1 grid place-items-center p-6">
              <div className="w-[min(420px,80vw)]">
                <div className="text-[13px] mb-2">{stage.msg}…</div>
                <div className="h-2 rounded bg-bg border border-line overflow-hidden">
                  <div className="h-full bg-[var(--accent)] transition-all" style={{ width: `${pct(stage.frac)}%` }} />
                </div>
              </div>
            </div>
          )}

          {stage.kind === 'error' && (
            <div className="flex-1 grid place-items-center p-6 text-center">
              <div>
                <p className="mb-4">{stage.msg}</p>
                <button className="btn" onClick={() => setStage({ kind: 'pick' })}>Try another file</button>
              </div>
            </div>
          )}

          {stage.kind === 'review' && (
            <>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 border-b border-line text-[12.5px]">
                <label className="flex items-center gap-2">
                  <span className="text-mute">Deck</span>
                  <select className="select" value={target} onChange={(e) => setTarget(e.target.value)} data-testid="pdf-deck">
                    {deckFit.map(({ id, score }, i) => {
                      const d = db.decks.find((x) => x.id === id)!;
                      return (
                        <option key={id} value={id}>
                          {d.name}
                          {i === 0 ? ' (best fit)' : ''} · {pct(score)}%
                        </option>
                      );
                    })}
                  </select>
                </label>
                <label className="flex items-center gap-2">
                  <span className="text-mute">Show cards as</span>
                  <select className="select" value={look} onChange={(e) => setLook(e.target.value as Look)}>
                    <option value="picture">Your card picture</option>
                    <option value="frame">App frame with your art</option>
                  </select>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" className="accent-[var(--accent)]" checked={onlyCheck} onChange={(e) => setOnlyCheck(e.target.checked)} data-testid="pdf-show-all" />
                  Show unchanged cards ({hidden})
                </label>
                <span className="text-mute sm:ml-auto">
                  {counts.edited} edited · {counts.same} unchanged{counts.basic ? ` · ${counts.basic} basic lands` : ''}
                  {counts.none ? ` · ${counts.none} unmatched` : ''}
                  {counts.covers ? ` · ${counts.covers} How to Play` : ''}
                </span>
              </div>

              <div className="flex-1 overflow-auto px-3 sm:px-5 py-2">
                {shown.map((p) => (
                  <Row
                    key={p.scan}
                    p={p}
                    scan={scans[p.scan]}
                    cards={cards}
                    hordes={db.decks.filter((d) => d.kind === (isClassTitle(p.reading.name) ? 'player' : 'horde'))}
                    onCover={(id) => update(p.scan, (x) => ({ ...x, coverDeck: id, use: !!id }))}
                    orig={byKey.get(p.match ?? '')}
                    dupe={!!p.match && (dupes.get(p.match) ?? 0) > 1}
                    open={openRow === p.scan}
                    toggle={() => setOpenRow((r) => (r === p.scan ? null : p.scan))}
                    onMatch={(k) => setMatch(p.scan, k)}
                    onUse={(u) => update(p.scan, (x) => ({ ...x, use: u }))}
                    onEdit={(patch) => editReading(p.scan, patch)}
                  />
                ))}
                {!onlyCheck && hidden > 0 && (
                  <p className="text-mute text-[12px] py-2">
                    {hidden} unchanged card{hidden === 1 ? '' : 's'} hidden: recognized by their picture or matching text. <button className="underline" onClick={() => setOnlyCheck(true)}>Show them</button>
                  </p>
                )}
                {!shown.length && <p className="text-mute text-center py-10">Nothing changed in this PDF.</p>}
              </div>

              <div className="flex items-center justify-between gap-3 p-4 border-t border-line">
                <span className="text-mute text-[12px] hidden sm:block">Renamed cards change only in this deck. Any card can go back to its Scryfall version from its panel.</span>
                <div className="flex gap-2 ml-auto">
                  <button className="btn" onClick={onClose}>Cancel</button>
                  <button className="btn btn-primary" disabled={!counts.use} onClick={apply} data-testid="pdf-apply">
                    Apply {counts.use} card{counts.use === 1 ? '' : 's'}
                  </button>
                </div>
              </div>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

const ADD = '__add__';

function needsCheck(p: Plan) {
  if (p.kind === 'add') return false;
  if (p.kind === 'basic' || p.kind === 'rules') return false;
  if (p.kind === 'cover') return !p.coverDeck;
  return !p.match || confidence(p) < 0.85;
}

function Row({ p, scan, cards, hordes, onCover, orig, dupe, open, toggle, onMatch, onUse, onEdit }: {
  p: Plan; scan: Scan; cards: Card[]; hordes: { id: string; name: string }[]; onCover: (id: string | null) => void; orig?: Card; dupe: boolean; open: boolean; toggle: () => void;
  onMatch: (k: string | null) => void; onUse: (u: boolean) => void; onEdit: (patch: Partial<Reading>) => void;
}) {
  const conf = confidence(p);
  const g = p.guesses.find((x) => x.key === p.match);
  const r = p.reading;
  const suggested = new Set(p.guesses.map((x) => x.key));
  const others = cards.filter((c) => !suggested.has(c.key)).sort((a, b) => a.name.localeCompare(b.name));
  const status =
    p.kind === 'cover' ? (isClassTitle(r.name) ? 'Class card: shows when you hover the deck’s name' : 'Horde cover card: shows when you hover the horde deck') : p.kind === 'rules' ? 'General rules card: shows under How to Play' : p.kind === 'basic' ? 'Basic land, skipped' : p.kind === 'add' ? 'New: will be added to the deck' : p.kind === 'none' ? 'Not in this deck: pick a card, add it, or leave it out' : p.kind === 'same' ? 'Same as the original' : `Changed: ${p.changes.join(', ')}`;

  return (
    <div className="border-b border-line py-2.5" data-testid="pdf-row">
      <div className="grid grid-cols-[56px_1fr] sm:grid-cols-[56px_minmax(0,1.1fr)_minmax(0,1.2fr)_auto] gap-x-3 gap-y-2 items-center">
        <button onClick={toggle} className="row-span-2 sm:row-span-1" title="Check this card">
          <img src={scan.thumb} width={56} className="rounded-[4.75%/3.5%] block" alt="" />
        </button>
        <div className="min-w-0">
          <div className="flex items-center gap-1">
            <input
              className="font-semibold text-[13.5px] bg-transparent border border-transparent hover:border-line focus:border-[var(--accent)] focus:bg-bg rounded px-1 -mx-1 min-w-0 flex-1 outline-none"
              value={r.name}
              placeholder="(no name read: type it)"
              onChange={(e) => onEdit({ name: e.target.value })}
              aria-label="Card name"
              data-testid="pdf-name"
            />
            {p.copies.length > 0 && <span className="text-mute text-[12px] shrink-0">×{p.copies.length + 1}</span>}
          </div>
          <input
            className="text-mute text-[12px] bg-transparent border border-transparent hover:border-line focus:border-[var(--accent)] focus:bg-bg rounded px-1 -mx-1 w-full outline-none"
            value={r.typeLine}
            onChange={(e) => onEdit({ typeLine: e.target.value })}
            aria-label="Type line"
          />
          <div className="text-[11.5px] mt-0.5" style={{ color: p.kind === 'edited' ? 'var(--accent)' : 'var(--mute)' }}>{status}</div>
        </div>
        <div className="min-w-0 col-start-2 sm:col-start-auto">
          {p.kind === 'cover' && (
            <div className="flex items-center gap-2">
              <span className="text-mute shrink-0">→</span>
              <select className="select min-w-0 flex-1" value={p.coverDeck ?? ''} onChange={(e) => onCover(e.target.value || null)} data-testid="pdf-cover">
                <option value="">— pick a deck —</option>
                {hordes.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
          )}
          {p.kind === 'rules' && <span className="text-mute text-[12.5px]">→ How to Play (all hordes)</span>}
          {p.kind !== 'basic' && p.kind !== 'cover' && p.kind !== 'rules' && (
            <>
              <div className="flex items-center gap-2">
                <span className="text-mute shrink-0">→</span>
                <select className="select min-w-0 flex-1" value={p.kind === 'add' ? ADD : p.match ?? ''} onChange={(e) => onMatch(e.target.value || null)} data-testid="pdf-match">
                  <option value="">— none (leave out) —</option>
                  <option value={ADD}>+ Add to this deck as a new card</option>
                  <optgroup label="Suggested">
                    {p.guesses.map((x) => (
                      <option key={x.key} value={x.key}>
                        {cards.find((c) => c.key === x.key)?.name} · {pct(x.score)}%
                      </option>
                    ))}
                  </optgroup>
                  {others.length > 0 && (
                    <optgroup label="Rest of the deck">
                      {others.map((c) => (
                        <option key={c.key} value={c.key}>
                          {c.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>
              {p.match && (
                <div className="text-[11.5px] mt-1 flex items-center gap-1.5 min-w-0">
                  <span className="rounded px-1.5 font-mono shrink-0" style={{ background: `color-mix(in srgb, ${confColor(conf)} 22%, transparent)`, color: confColor(conf) }}>
                    {pct(conf)}% {confWord(conf)}
                  </span>
                  <span className="text-mute truncate">{g?.why}</span>
                  {dupe && <span className="shrink-0" style={{ color: 'var(--atk)' }}>· picked twice</span>}
                </div>
              )}
            </>
          )}
        </div>
        <label className="flex items-center gap-1.5 text-[12.5px] col-start-2 sm:col-start-auto justify-self-start sm:justify-self-end cursor-pointer whitespace-nowrap">
          <input type="checkbox" className="accent-[var(--accent)] w-4 h-4" checked={p.use} disabled={p.kind === 'basic' || (p.kind === 'cover' ? !p.coverDeck : p.kind !== 'rules' && p.kind !== 'add' && !p.match)} onChange={(e) => onUse(e.target.checked)} data-testid="pdf-use" />
          {p.kind === 'same' ? 'Use my picture' : p.kind === 'cover' || p.kind === 'rules' ? 'Save' : p.kind === 'add' ? 'Add' : 'Apply'}
        </label>
      </div>
      {open && <Detail p={p} scan={scan} orig={orig} onEdit={onEdit} />}
    </div>
  );
}

function Detail({ p, scan, orig, onEdit }: { p: Plan; scan: Scan; orig?: Card; onEdit: (patch: Partial<Reading>) => void }) {
  const big = useMemo(() => scan.canvas.toDataURL('image/jpeg', 0.85), [scan]);
  const cost = useMemo(() => {
    const [x0, y0, x1, y1] = FRAME.cost;
    const cv = scan.canvas;
    const c = document.createElement('canvas');
    c.width = (x1 - x0) * cv.width;
    c.height = (y1 - y0) * cv.height;
    c.getContext('2d')!.drawImage(cv, x0 * cv.width, y0 * cv.height, c.width, c.height, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.85);
  }, [scan]);
  const r = p.reading;
  const creature = /creature|vehicle/i.test(r.typeLine);
  return (
    <div className="mt-3 grid grid-cols-1 md:grid-cols-[300px_1fr] gap-4 rounded-md border border-line bg-bg p-3">
      <img src={big} className="w-full max-w-[300px] rounded-[4.75%/3.5%] mx-auto" alt="" />
      <div className="grid grid-cols-6 gap-2 content-start text-[12.5px]">
        <label className="col-span-6 sm:col-span-4 flex flex-col gap-1">
          <span className="label">Name</span>
          <input className="input" value={r.name} onChange={(e) => onEdit({ name: e.target.value })} />
        </label>
        <div className="col-span-6 sm:col-span-2 flex flex-col gap-1">
          <span className="label">Mana cost</span>
          <div className="flex items-center gap-2 h-8">
            {r.manaCost != null ? <ManaCost cost={r.manaCost} /> : orig ? <ManaCost cost={(() => { const cc = colorChange(r, orig); return Array.isArray(cc) ? swapCost(orig.manaCost, orig.colors, cc) ?? orig.manaCost : orig.manaCost; })()} /> : '–'}
            {!scan.artOnly && <img src={cost} className="h-6 ml-auto rounded" alt="Mana cost on the card" title="As printed on your card" />}
          </div>
        </div>
        <label className="col-span-6 flex flex-col gap-1">
          <span className="label">Type line</span>
          <input className="input" value={r.typeLine} onChange={(e) => onEdit({ typeLine: e.target.value })} />
        </label>
        <label className="col-span-6 flex flex-col gap-1">
          <span className="label">Rules text</span>
          <textarea className="textarea font-sans text-[13px] h-32" value={r.rules} onChange={(e) => onEdit({ rules: e.target.value })} />
        </label>
        {creature && (
          <>
            <label className="col-span-3 flex flex-col gap-1">
              <span className="label">Power</span>
              <input className="input font-mono" value={r.power ?? ''} placeholder={orig?.power} onChange={(e) => onEdit({ power: e.target.value || undefined })} />
            </label>
            <label className="col-span-3 flex flex-col gap-1">
              <span className="label">Toughness</span>
              <input className="input font-mono" value={r.toughness ?? ''} placeholder={orig?.toughness} onChange={(e) => onEdit({ toughness: e.target.value || undefined })} />
            </label>
          </>
        )}
        {orig && colorChange(r, orig) && (
          <p className="col-span-6 text-[12px]" style={{ color: 'var(--accent)' }}>
            {(() => {
              const cc = colorChange(r, orig)!;
              if (cc === 'gold') return `The frame is multicolor but ${orig.name} is ${orig.colors.join('') || 'colorless'}. Check the mana cost after applying.`;
              const sw = swapCost(orig.manaCost, orig.colors, cc);
              return `Colors changed from ${orig.colors.join('') || 'colorless'} to ${cc.join('') || 'colorless'} (read from the frame). ${sw ? `Mana cost becomes ${sw}.` : 'Check the mana cost after applying.'}`;
            })()}
          </p>
        )}
        {r.flavor && <p className="col-span-6 text-mute italic text-[12px]">Flavor text (not saved): {r.flavor}</p>}
        <p className="col-span-6 text-mute text-[11.5px]">Small print: {r.credit.raw || '–'}</p>
        {orig && p.kind === 'edited' && (
          <details className="col-span-6 text-[12px]">
            <summary className="cursor-pointer text-mute">Original: {orig.name}</summary>
            <p className="mt-1 whitespace-pre-line">{orig.typeLine}{'\n'}{orig.oracle}</p>
          </details>
        )}
      </div>
    </div>
  );
}
