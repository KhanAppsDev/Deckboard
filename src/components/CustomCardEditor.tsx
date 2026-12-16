import { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { toast } from 'sonner';
import type { Card } from '../lib/types';
import { useStore } from '../lib/store';
import { artFor, cardKeyFor, detectKeywords, parseManaCost, splitTypeLine } from '../lib/cardutil';
import { CardFace } from './bits';
import { snapshot } from '../lib/changes';

type ImageMode = 'art' | 'crop' | 'full';

async function fileToDataUrl(file: File, maxW = 488): Promise<{ url: string; ratio: number }> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, maxW / img.naturalWidth);
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return { url: c.toDataURL('image/jpeg', 0.86), ratio: img.naturalHeight / img.naturalWidth };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function CustomCardEditor({ open, initial, renameFrom, onClose }: { open: boolean; initial: Partial<Card> | null; renameFrom?: string; onClose: () => void }) {
  const { db, upsertCard } = useStore();
  const [f, setF] = useState({ mv: '', name: '', manaCost: '', typeLine: '', power: '', toughness: '', loyalty: '', oracle: '', keywords: '', colors: [] as string[], colorsManual: false, image: '', imageMode: 'art' as ImageMode, isToken: false });
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const c = initial ?? {};
    // A card you're editing keeps its own illustration, drawn in the text frame with your changes;
    // only a whole-card picture you chose on purpose ("show whole card") stays as is.
    const keepFull = c.isCustom && !!c.imageSmall && !!c.imageNormal && !c.imageNormal.includes('cards.scryfall.io');
    const art = artFor(c);
    const img = keepFull ? c.imageNormal! : art.src ?? '';
    const mode: ImageMode = keepFull ? 'full' : art.crop ? 'crop' : 'art';
    setF({
      mv: c.cmc != null && c.typeLine && c.typeLine !== 'Unknown' && parseManaCost(c.manaCost ?? '').cmc !== c.cmc ? String(c.cmc) : '',
      name: c.name ?? '',
      manaCost: c.manaCost ?? '',
      typeLine: c.typeLine && c.typeLine !== 'Unknown' ? c.typeLine : c.hint ?? '',
      power: c.power ?? '',
      toughness: c.toughness ?? '',
      loyalty: c.loyalty ?? '',
      oracle: c.oracle ?? '',
      keywords: (c.keywords ?? []).join(', '),
      colors: c.colors ?? [],
      colorsManual: false,
      image: img,
      imageMode: mode,
      isToken: !!c.isToken,
    });
  }, [open, initial]);

  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const mana = parseManaCost(f.manaCost);
  const colors = f.colorsManual ? f.colors : mana.colors;
  const autoKw = detectKeywords(f.oracle);
  const kws = [...new Set([...autoKw, ...f.keywords.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)])];
  const tl = splitTypeLine(f.typeLine);

  const fromScryfall = !!initial && (initial.edited || (!initial.isCustom && !!initial.typeLine && initial.typeLine !== 'Unknown'));
  const mvOverride = f.mv.trim() !== '' && Number.isFinite(parseFloat(f.mv)) ? parseFloat(f.mv) : null;
  const card: Card = {
    key: '',
    name: f.name || 'Untitled',
    manaCost: f.manaCost.trim(),
    cmc: mvOverride ?? mana.cmc,
    typeLine: f.typeLine || 'Creature',
    types: tl.types.length ? tl.types : ['Creature'],
    subtypes: tl.subtypes,
    supertypes: f.isToken ? [...new Set([...tl.supertypes, 'Token'])] : tl.supertypes,
    power: f.power || undefined,
    toughness: f.toughness || undefined,
    loyalty: f.loyalty || undefined,
    oracle: f.oracle,
    keywords: kws,
    colors,
    colorIdentity: colors,
    imageSmall: f.image && f.imageMode === 'full' ? f.image : undefined,
    imageNormal: f.image || undefined,
    cropArt: f.image && f.imageMode === 'crop' ? true : undefined,
    isCustom: true,
    isToken: f.isToken,
    edited: fromScryfall || undefined,
    set: fromScryfall ? initial?.set : undefined,
    cn: fromScryfall ? initial?.cn : undefined,
    scryfallUri: fromScryfall ? initial?.scryfallUri : undefined,
    original: fromScryfall ? initial?.original ?? (!initial?.edited && initial?.typeLine ? snapshot(initial as Card) : undefined) : undefined,
  };
  card.key = cardKeyFor(card);

  const exists = card.key !== renameFrom && db.cards[card.key] && db.cards[card.key].isCustom && db.cards[card.key].typeLine !== 'Unknown';
  const isCreature = card.types.includes('Creature');

  function save() {
    if (!f.name.trim()) return toast.error('Give the card a name');
    if (!f.typeLine.trim()) return toast.error('Enter a type line, e.g. "Creature — Goblin"');
    upsertCard(card, renameFrom);
    toast.success(fromScryfall ? `Saved your version of ${card.name}` : `Saved custom card ${card.name}`);
    onClose();
  }

  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/60 z-40" />
        <Dialog.Content className="sheet fixed z-50 left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(880px,95vw)] max-h-[92vh] overflow-auto rounded-lg border border-line bg-surface p-5 shadow-2xl">
          <Dialog.Title className="font-display text-xl font-semibold">{fromScryfall ? `Edit ${initial?.name}` : initial?.typeLine === 'Unknown' ? `Enter stats for ${initial?.name}` : initial?.isCustom ? 'Edit custom card' : 'New custom card'}</Dialog.Title>
          <Dialog.Description className="text-mute text-[12px] mt-0.5">{fromScryfall ? 'Your changes replace this card in every deck. You can revert to the Scryfall version from the card panel.' : 'Custom cards go through the same analysis as Scryfall cards. Any deck entry with this exact name uses it.'}</Dialog.Description>
          <div className="grid grid-cols-1 md:grid-cols-[1fr_260px] gap-5 mt-4">
            <div className="grid grid-cols-6 gap-3 content-start">
              <Field label="Name" className="col-span-6 sm:col-span-3">
                <input className="input" value={f.name} onChange={(e) => set('name', e.target.value)} autoFocus />
              </Field>
              <Field label="Mana cost" className="col-span-4 sm:col-span-2" hint="{2}{R}{R}">
                <input className="input font-mono" value={f.manaCost} onChange={(e) => set('manaCost', e.target.value)} placeholder="{2}{R}" />
              </Field>
              <Field label="Mana value" className="col-span-2 sm:col-span-1">
                <input className="input font-mono" value={f.mv} onChange={(e) => set('mv', e.target.value)} placeholder={String(mana.cmc)} title="Leave blank to use the mana cost" />
              </Field>
              <Field label="Type line" className="col-span-6" hint="Legendary Creature — Goblin Warrior">
                <input className="input" value={f.typeLine} onChange={(e) => set('typeLine', e.target.value)} placeholder="Creature — Goblin" />
              </Field>
              <Field label="Power" className="col-span-2">
                <input className="input font-mono" value={f.power} onChange={(e) => set('power', e.target.value)} disabled={!isCreature} />
              </Field>
              <Field label="Toughness" className="col-span-2">
                <input className="input font-mono" value={f.toughness} onChange={(e) => set('toughness', e.target.value)} disabled={!isCreature} />
              </Field>
              <Field label="Loyalty" className="col-span-2">
                <input className="input font-mono" value={f.loyalty} onChange={(e) => set('loyalty', e.target.value)} />
              </Field>
              <Field label="Rules text" className="col-span-6" hint="Use {T}, {2}{G} etc. for symbols">
                <textarea className="textarea font-sans text-[13px] h-36" value={f.oracle} onChange={(e) => set('oracle', e.target.value)} placeholder={'Flying, haste\nWhen this creature enters, draw a card.'} />
              </Field>
              <Field label="Extra keywords" className="col-span-6 sm:col-span-4" hint={autoKw.length ? `Detected: ${autoKw.join(', ')}` : 'Comma separated'}>
                <input className="input" value={f.keywords} onChange={(e) => set('keywords', e.target.value)} placeholder="flying, menace" />
              </Field>
              <Field label="Colors" className="col-span-6 sm:col-span-2" hint={f.colorsManual ? 'Set by hand' : 'From mana cost'}>
                <div className="flex gap-1">
                  {['W', 'U', 'B', 'R', 'G'].map((c) => (
                    <button
                      key={c}
                      onClick={() => setF((x) => ({ ...x, colorsManual: true, colors: (x.colorsManual ? x.colors : mana.colors).includes(c) ? (x.colorsManual ? x.colors : mana.colors).filter((y) => y !== c) : [...(x.colorsManual ? x.colors : mana.colors), c] }))}
                      className="w-7 h-7 rounded border font-mono text-[12px]"
                      style={{ borderColor: colors.includes(c) ? `var(--m${c})` : 'var(--line)', background: colors.includes(c) ? `color-mix(in srgb, var(--m${c}) 30%, transparent)` : 'var(--bg)' }}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </Field>
              <Field label="Image (optional)" className="col-span-6">
                <div className="flex items-center gap-2 flex-wrap">
                  <button className="btn" onClick={() => fileRef.current?.click()}>Upload image…</button>
                  <input ref={fileRef} type="file" accept="image/*" hidden onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    const { url, ratio } = await fileToDataUrl(file);
                    // a picture shaped like a whole card (63×88) is probably a card scan: use just its art box
                    setF((x) => ({ ...x, image: url, imageMode: ratio > 1.25 && ratio < 1.55 ? 'crop' : 'art' }));
                  }} />
                  <input className="input flex-1 min-w-[160px]" placeholder="…or paste an image URL" value={f.image.startsWith('data:') ? '' : f.image} onChange={(e) => set('image', e.target.value)} />
                  {f.image && <button className="btn btn-ghost" onClick={() => set('image', '')}>Remove</button>}
                </div>
                {f.image && (
                  <div className="flex flex-col sm:flex-row sm:flex-wrap gap-x-4 gap-y-1 mt-2 text-[12px]">
                    {(
                      [
                        ['art', 'Just art', 'framed with your text'],
                        ['crop', 'Card picture', 'use only its art box'],
                        ['full', 'Card picture', 'show the whole card as is'],
                      ] as const
                    ).map(([m, l, d]) => (
                      <label key={m} className="flex items-center gap-1.5 cursor-pointer">
                        <input type="radio" checked={f.imageMode === m} onChange={() => set('imageMode', m)} className="accent-[var(--accent)]" />
                        {l} <span className="text-mute">({d})</span>
                      </label>
                    ))}
                  </div>
                )}
              </Field>
              <label className="col-span-6 flex items-center gap-2 text-[12.5px] cursor-pointer">
                <input type="checkbox" checked={f.isToken} onChange={(e) => set('isToken', e.target.checked)} className="accent-[var(--accent)]" />
                This is a token
              </label>
            </div>
            <div className="flex flex-col items-center gap-2">
              <span className="label self-start">Preview</span>
              {card.imageSmall ? <img src={card.imageNormal ?? card.imageSmall} width={250} className="rounded-[4.75%/3.5%]" alt="" /> : <CardFace card={card} width={250} />}
              <div className="text-[11.5px] text-mute self-stretch">
                MV <b className="font-mono text-ink">{card.cmc}</b> · {card.types.join(' ')} {card.keywords.length ? '· ' + card.keywords.join(', ') : ''}
              </div>
              {exists && <p className="text-[11.5px] self-stretch" style={{ color: 'var(--def)' }}>A custom card with this name exists; saving replaces it.</p>}
            </div>
          </div>
          <div className="flex justify-end gap-2 mt-5">
            <button className="btn" onClick={onClose}>Cancel</button>
            <button className="btn btn-primary" onClick={save}>Save card</button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Field({ label, hint, className = '', children }: { label: string; hint?: string; className?: string; children: React.ReactNode }) {
  return (
    <label className={'flex flex-col gap-1 ' + className}>
      <span className="flex justify-between gap-2">
        <span className="label">{label}</span>
        {hint && <span className="text-[10.5px] text-mute truncate">{hint}</span>}
      </span>
      {children}
    </label>
  );
}
