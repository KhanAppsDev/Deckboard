import { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { toast } from 'sonner';
import type { DeckKind } from '../lib/types';
import { useStore } from '../lib/store';
import { parseDecklist, serializeDecklist } from '../lib/parse';
import { appUrl, bookmarkletCode, isDeckSiteUrl, type ImportPayload } from '../lib/importLink';

export function DeckEditor({ open, deckId, kind, prefill, onClose }: { open: boolean; deckId: string | null; kind: DeckKind; prefill?: ImportPayload | null; onClose: () => void }) {
  const { db, createDeck, updateDeckList, patchDeck } = useStore();
  const deck = deckId ? db.decks.find((d) => d.id === deckId) : null;
  const [name, setName] = useState('');
  const [k, setK] = useState<DeckKind>(kind);
  const [list, setList] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [showImport, setShowImport] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(deck?.name ?? prefill?.name ?? '');
    setK(deck?.kind ?? prefill?.kind ?? kind);
    setList(deck ? serializeDecklist(deck.entries, db.cards) : prefill?.list ?? '');
    setNotes(deck?.notes ?? (prefill?.source ? `Imported from ${prefill.source}` : ''));
    setShowImport(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, deckId, prefill]);

  const parsed = parseDecklist(list);
  const count = parsed.entries.filter((e) => e.section !== 'side').reduce((s, e) => s + e.qty, 0);
  const target = k === 'player' ? 50 : 100;

  async function save() {
    if (isDeckSiteUrl(list)) {
      toast.error('Deck sites block reading a link directly — use Moxfield\'s "Copy for Moxfield" export and paste the list instead.');
      return;
    }
    if (!parsed.entries.length) {
      toast.error('The list is empty');
      return;
    }
    setBusy(true);
    try {
      if (deck) {
        await updateDeckList(deck.id, list);
        patchDeck(deck.id, { name: name || deck.name, kind: k, notes });
        toast.success(`Updated ${name || deck.name}`);
      } else {
        const d = await createDeck(name, k, list);
        patchDeck(d.id, { notes });
        toast.success(`Added ${d.name}`);
      }
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/60 z-40" />
        <Dialog.Content className="sheet fixed z-50 left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(860px,94vw)] max-h-[90vh] overflow-auto rounded-lg border border-line bg-surface p-5 shadow-2xl">
          <Dialog.Title className="font-display text-xl font-semibold">{deck ? 'Edit deck' : 'New deck'}</Dialog.Title>
          <Dialog.Description className="text-mute text-[12px] mt-0.5">Paste or type a list. Arena, MTGO and plain "4 Card Name" formats all work.</Dialog.Description>
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 mt-4">
            <label className="flex flex-col gap-1">
              <span className="label">Name</span>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Boros Skies" autoFocus />
            </label>
            <div className="flex flex-col gap-1">
              <span className="label">Kind</span>
              <div className="flex rounded border border-line overflow-hidden h-7">
                {(['player', 'horde'] as DeckKind[]).map((x) => (
                  <button key={x} onClick={() => setK(x)} className={'px-3 text-[12.5px] capitalize ' + (k === x ? 'bg-accent text-accent-ink font-semibold' : 'bg-bg text-mute hover:text-ink')}>
                    {x}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-[1fr_250px] gap-4 mt-3">
            <div className="flex flex-col gap-1">
              <div className="flex justify-between items-baseline">
                <span className="flex items-baseline gap-3">
                  <span className="label">Decklist</span>
                  <button className="text-[11.5px] text-accent hover:underline" onClick={() => setShowImport((x) => !x)}>Import from Moxfield…</button>
                </span>
                <span className={'font-mono text-[12px] ' + (count === target ? 'text-sup' : 'text-mute')} style={{ color: count === target ? 'var(--sup)' : undefined }}>
                  {count} / {target}
                </span>
              </div>
              {(showImport || isDeckSiteUrl(list)) && <ImportHelp linkPasted={isDeckSiteUrl(list)} />}
              <textarea className={'textarea ' + (showImport || isDeckSiteUrl(list) ? 'h-[26vh]' : 'h-[46vh]')} spellCheck={false} value={list} onChange={(e) => setList(e.target.value)} placeholder={'1 Lightning Bolt\n1 Goblin Guide\n...\n\nor paste a Moxfield link'} />
            </div>
            <div className="text-[12px] text-mute flex flex-col gap-3">
              <div>
                <div className="label mb-1">Formats</div>
                <pre className="font-mono text-[11px] text-ink bg-bg rounded p-2 leading-5 whitespace-pre-wrap">{`1 Sol Ring\n1x Sol Ring\n4 Bolt (M11) 149\nCommander\n1 Krenko, Mob Boss\nSideboard\nSB: 2 Duress`}</pre>
              </div>
              <div>
                <div className="label mb-1">Horde tokens</div>
                <p className="mb-1">Define tokens inline with power/toughness and keywords:</p>
                <pre className="font-mono text-[11px] text-ink bg-bg rounded p-2 leading-5 whitespace-pre-wrap">{`40 Zombie Token 2/2\n10 Bat Token 1/1 flying\n6 Spirit Token 1/1 flying, haste`}</pre>
              </div>
              <p>Cards Scryfall can't find appear in red. Click one to enter its stats as a custom card.</p>
              <label className="flex flex-col gap-1">
                <span className="label">Notes</span>
                <textarea className="textarea h-24 font-sans" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Strategy, who plays it…" />
              </label>
            </div>
          </div>
          <div className="flex justify-end gap-2 mt-4">
            <button className="btn" onClick={onClose}>Cancel</button>
            <button className="btn btn-primary" disabled={busy} onClick={save}>
              {busy ? 'Looking up cards…' : deck ? 'Save changes' : 'Add deck'}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function ImportHelp({ linkPasted }: { linkPasted?: boolean }) {
  const ref = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    // set via DOM: React refuses javascript: URLs in JSX
    ref.current?.setAttribute('href', bookmarkletCode(appUrl()));
  }, []);
  return (
    <div className="rounded-md border border-line bg-bg p-3 text-[12px] mb-1">
      {linkPasted && <p className="mb-2" style={{ color: 'var(--def)' }}>Moxfield doesn't let other websites read a deck from its link, so a pasted link can't be loaded here. This one-time bookmark gets around that by running on the Moxfield page itself:</p>}
      <ol className="list-decimal pl-4 space-y-1.5 text-ink">
        <li>
          Drag this button to your bookmarks bar:{' '}
          <a ref={ref} onClick={(e) => e.preventDefault()} className="btn btn-primary h-6 align-middle cursor-grab" draggable title="Drag me to the bookmarks bar">
            Send to Deckboard
          </a>
          <span className="text-mute"> (Ctrl+Shift+B shows the bar)</span>
        </li>
        <li>Open any deck on moxfield.com and click the bookmark.</li>
        <li>Deckboard opens with the list filled in — every card with its exact printing, so tokens with the same name stay separate.</li>
      </ol>
      <p className="text-mute mt-2"><b className="text-ink">On a phone:</b> in Moxfield tap More → Download / Export → <b className="text-ink">Copy for Moxfield</b>, then paste here. That copy includes set codes, so tokens come out right.</p>
    </div>
  );
}
