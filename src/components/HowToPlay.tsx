import { useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import type { Deck } from '../lib/types';
import { useStore } from '../lib/store';
import { useUI } from '../lib/ui';

/** Shrink an uploaded picture to a card-sized JPEG. */
export async function imageFile(file: File, maxW = 680): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const s = Math.min(1, maxW / img.naturalWidth);
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * s);
    c.height = Math.round(img.naturalHeight * s);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.86);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The general rules card plus each horde's cover: who it attacks and how to set it up. */
export function HowToPlay({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { db } = useStore();
  const hordes = db.decks.filter((d) => d.kind === 'horde' && !d.hidden);
  const players = db.decks.filter((d) => d.kind === 'player' && !d.hidden && d.cover);
  const [big, setBig] = useState<string | null>(null);
  const items: { name: string; img: string }[] = [
    ...(db.settings.rulesCard ? [{ name: 'Horde rules', img: db.settings.rulesCard }] : []),
    ...hordes.filter((d) => d.cover).map((d) => ({ name: d.name, img: d.cover! })),
    ...players.map((d) => ({ name: `${d.name} class`, img: d.cover! })),
  ];
  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/70 z-40" />
        <Dialog.Content className="sheet fixed z-50 left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(1100px,96vw)] max-h-[92vh] overflow-auto rounded-lg border border-line bg-surface p-5 shadow-2xl" aria-describedby={undefined}>
          <div className="flex justify-between items-start">
            <Dialog.Title className="font-display text-xl font-semibold">How to Play</Dialog.Title>
            <button className="btn btn-ghost" onClick={onClose} aria-label="Close">✕</button>
          </div>
          {!items.length ? (
            <p className="text-mute text-[13px] mt-3">
              No How to Play cards yet. Import a PDF that has them (type line "How to Play"; a title starting with "Horde:" goes on that horde), or set a cover from a horde deck's panel.
            </p>
          ) : big ? (
            <button className="block mx-auto mt-3" onClick={() => setBig(null)} aria-label="Back to all">
              <img src={big} className="max-h-[78vh] w-auto rounded-[4.75%/3.5%]" alt="" />
            </button>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mt-4">
              {items.map((it) => (
                <button key={it.name} onClick={() => setBig(it.img)} className="text-left">
                  <img src={it.img} className="w-full rounded-[4.75%/3.5%]" alt={it.name} />
                  <span className="block text-[12px] text-mute mt-1 truncate">{it.name}</span>
                </button>
              ))}
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Cover section in a horde deck's panel. */
export function CoverSection({ deck }: { deck: Deck }) {
  const { patchDeck, readOnly } = useStore();
  const ui = useUI();
  const ref = useRef<HTMLInputElement>(null);
  if (readOnly && !deck.cover) return null;
  return (
    <section className="mt-5 rounded-md border border-line bg-bg p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="label">{deck.kind === 'player' ? 'Class card' : 'How to Play'}</div>
        {!readOnly && (
          <div className="flex gap-1.5">
            <button className="btn" onClick={() => ref.current?.click()}>{deck.cover ? 'Replace' : 'Add cover card…'}</button>
            {deck.cover && <button className="btn btn-ghost" onClick={() => patchDeck(deck.id, { cover: undefined })}>Remove</button>}
            <input ref={ref} type="file" accept="image/*,application/pdf,.pdf" hidden onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              // a PDF of several cards: pick which one goes on this deck
              if (/pdf$/i.test(f.type) || /\.pdf$/i.test(f.name)) ui.pickCovers(deck.id, [f]);
              else patchDeck(deck.id, { cover: await imageFile(f) });
            }} />
          </div>
        )}
      </div>
      {!readOnly && (
        <button className="text-[12px] text-mute hover:text-accent underline decoration-dotted mt-2" onClick={() => ui.pickCovers()} data-testid="covers-all">
          Assign covers for all your decks from one PDF…
        </button>
      )}
      {deck.cover ? (
        <img src={deck.cover} className="mt-3 w-full max-w-[320px] rounded-[4.75%/3.5%]" alt={`${deck.name} cover card`} />
      ) : (
        <p className="text-mute text-[12px] mt-2">{deck.kind === 'player' ? 'Your explainer card for this class (who should play it, how it helps the team). It shows when you hover the deck\'s name.' : 'The card that says who this horde attacks and how to set it up. It shows when you hover the deck\'s name.'}</p>
      )}
    </section>
  );
}
