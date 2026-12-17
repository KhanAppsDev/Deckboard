import { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { useStore } from '../lib/store';
import { cardImages, coverFit, coverKind, extractScans, makeReader, type Scan } from '../lib/pdfcards';
import { imageFile } from './HowToPlay';

/** "__rules" = the general How to Play card in Settings; "" = leave this card out */
const RULES = '__rules';

/**
 * Pick deck covers out of a PDF (or a few images): every card in the file shows up with a deck picker,
 * pre-filled with a guess from the card's title ("Archer Class" → Archer, "Horde: Goblins" → that horde).
 * With a deck given, tapping a card puts it on that deck.
 */
export function CoverPicker({ open, deckId, files, onClose }: { open: boolean; deckId: string | null; files?: File[]; onClose: () => void }) {
  const { db, patchDeck, updateSettings } = useStore();
  const [scans, setScans] = useState<Scan[] | null>(null);
  const [images, setImages] = useState<string[]>([]);
  const [names, setNames] = useState<Record<number, string>>({});
  const [pick, setPick] = useState<Record<number, string>>({});
  const touched = useRef(new Set<number>());
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const one = deckId ? db.decks.find((d) => d.id === deckId) : undefined;
  const run = useRef(0);

  // opened with a file already chosen (from a deck's cover button): start on it
  useEffect(() => {
    if (open && files?.length) void load(files);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, files]);
  useEffect(() => {
    if (!open) {
      run.current++;
      setScans(null);
      setImages([]);
      setNames({});
      setPick({});
      touched.current = new Set();
      setMsg('');
      setErr('');
    }
  }, [open]);

  async function load(files: File[]) {
    const my = ++run.current;
    setErr('');
    try {
      const all: Scan[] = [];
      const imgs: string[] = [];
      for (const f of files) {
        if (/pdf$/i.test(f.type) || /\.pdf$/i.test(f.name)) {
          const s = await extractScans(f, (m) => setMsg(m));
          for (const x of s) {
            all.push({ ...x, id: all.length });
            imgs.push(cardImages(x).cover ?? cardImages(x).normal ?? x.thumb);
          }
        } else {
          // a plain picture: one card, no reading needed
          const url = await imageFile(f);
          all.push({ id: all.length, thumb: url } as Scan);
          imgs.push(url);
        }
      }
      if (my !== run.current) return;
      if (!all.length) throw new Error('No cards found in that file.');
      setScans(all);
      setImages(imgs);
      setMsg(`Found ${all.length} cards. Reading their titles to guess the decks…`);
      // read the titles in the background; picks fill in as they come (unless you already chose)
      const reader = await makeReader((m) => my === run.current && setMsg(m));
      const taken = new Set<string>();
      try {
        for (const s of all) {
          if (my !== run.current) return;
          if (!s.canvas) continue;
          setMsg(`Reading card ${s.id + 1} of ${all.length}`);
          const r = await reader.read(s, new Set());
          setNames((n) => ({ ...n, [s.id]: r.name }));
          const kind = coverKind(r);
          let guess = '';
          if (kind === 'rules') guess = RULES;
          else if (kind === 'cover') {
            const best = coverFit(r, db.decks, db).find((x) => x.score > 0 && !taken.has(x.id));
            if (best) (guess = best.id), taken.add(best.id);
          }
          if (guess && !touched.current.has(s.id)) setPick((p) => ({ ...p, [s.id]: guess }));
        }
      } finally {
        await reader.close();
      }
      if (my === run.current) setMsg('');
    } catch (e: any) {
      if (my === run.current) setErr(e?.message ?? String(e)), setMsg('');
    }
  }

  const choose = (id: number, v: string) => {
    touched.current.add(id);
    setPick((p) => {
      const next = { ...p };
      // a deck gets one cover: taking it here frees it elsewhere
      if (v && v !== RULES) for (const k of Object.keys(next)) if (next[+k] === v) delete next[+k];
      if (v) next[id] = v;
      else delete next[id];
      return next;
    });
  };

  const apply = () => {
    for (const [k, v] of Object.entries(pick)) {
      const img = images[+k];
      if (!img || !v) continue;
      if (v === RULES) updateSettings({ rulesCard: img });
      else patchDeck(v, { cover: img });
    }
    onClose();
  };

  const decks = [...db.decks].sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'player' ? -1 : 1));
  const count = Object.values(pick).filter(Boolean).length;

  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/60 z-40" />
        <Dialog.Content className="sheet fixed z-50 left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(980px,96vw)] max-h-[92vh] overflow-auto rounded-lg border border-line bg-surface p-5 shadow-2xl" aria-describedby={undefined} data-testid="cover-picker">
          <div className="flex justify-between items-start gap-3">
            <Dialog.Title className="font-display text-xl font-semibold">{one ? `Cover card for ${one.name}` : 'Deck covers from a PDF'}</Dialog.Title>
            <button className="btn btn-ghost" onClick={onClose} aria-label="Close">✕</button>
          </div>
          <p className="text-mute text-[13px] mt-1">
            {one
              ? 'Choose the PDF (or a picture) with your cover cards, then tap the one for this deck.'
              : 'Choose the PDF with your class cards and horde How to Play cards. Each card gets a guess from its title; change any of them, then apply.'}
          </p>
          {!scans && (
            <div className="mt-4">
              <button className="btn btn-primary" onClick={() => fileRef.current?.click()} disabled={!!msg}>
                {msg ? 'Opening…' : 'Choose a PDF or pictures…'}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="application/pdf,.pdf,image/*"
                multiple
                hidden
                onChange={(e) => {
                  const fs = [...(e.target.files ?? [])];
                  e.target.value = '';
                  if (fs.length) void load(fs);
                }}
              />
            </div>
          )}
          {msg && <p className="mt-3 text-[13px]" style={{ color: 'var(--accent)' }}>› {msg}</p>}
          {err && <p className="mt-3 text-[13px]" style={{ color: 'var(--atk)' }}>{err}</p>}
          {scans && (
            <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {scans.map((s) => {
                const v = pick[s.id] ?? '';
                const mine = one && v === one.id;
                return (
                  <div key={s.id} className="rounded-md border p-2" style={{ borderColor: mine ? 'var(--accent)' : 'var(--line)' }} data-testid="cover-option">
                    <button
                      className="block w-full"
                      onClick={() => {
                        if (!one) return;
                        patchDeck(one.id, { cover: images[s.id] });
                        onClose();
                      }}
                      style={{ cursor: one ? 'pointer' : 'default' }}
                      aria-label={one ? `Use this card for ${one.name}` : names[s.id] ?? `Card ${s.id + 1}`}
                    >
                      <img src={images[s.id]} className="w-full rounded-[4.75%/3.5%]" alt={names[s.id] ?? `Card ${s.id + 1}`} />
                    </button>
                    {!one && (
                      <select className="input mt-2 w-full text-[12.5px]" value={v} onChange={(e) => choose(s.id, e.target.value)} aria-label={`Deck for ${names[s.id] ?? `card ${s.id + 1}`}`}>
                        <option value="">— leave out —</option>
                        <option value={RULES}>How to Play (the general rules card)</option>
                        <optgroup label="Player decks">
                          {decks.filter((d) => d.kind === 'player').map((d) => (
                            <option key={d.id} value={d.id}>{d.name}{d.cover ? ' (replace cover)' : ''}</option>
                          ))}
                        </optgroup>
                        <optgroup label="Hordes">
                          {decks.filter((d) => d.kind === 'horde').map((d) => (
                            <option key={d.id} value={d.id}>{d.name}{d.cover ? ' (replace cover)' : ''}</option>
                          ))}
                        </optgroup>
                      </select>
                    )}
                    {names[s.id] && <div className="text-[11px] text-mute mt-1 truncate">read as “{names[s.id]}”</div>}
                  </div>
                );
              })}
            </div>
          )}
          {scans && !one && (
            <div className="mt-4 flex items-center gap-3 sticky bottom-0 bg-surface py-2">
              <button className="btn btn-primary" onClick={apply} disabled={!count} data-testid="apply-covers">
                Apply {count} cover{count === 1 ? '' : 's'}
              </button>
              <span className="text-[12px] text-mute">Only this deck’s cover changes; the cards in your decks stay as they are.</span>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
