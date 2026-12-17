import { Command } from 'cmdk';
import * as Dialog from '@radix-ui/react-dialog';
import { useStore } from '../lib/store';
import { useUI } from '../lib/ui';
import { ManaCost } from './bits';

export function CommandMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { db, readOnly } = useStore();
  const ui = useUI();
  const run = (fn: () => void) => {
    onClose();
    setTimeout(fn, 0);
  };
  const cards = Object.values(db.cards).filter((c) => c.typeLine !== 'Unknown');
  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/50 z-40" />
        <Dialog.Content className="fixed z-50 left-1/2 top-[14vh] -translate-x-1/2 w-[min(600px,94vw)] rounded-lg border border-line bg-surface shadow-2xl overflow-hidden">
          <Dialog.Title className="sr-only">Command menu</Dialog.Title>
          <Dialog.Description className="sr-only">Search decks, cards and actions</Dialog.Description>
          <Command label="Command menu" loop>
            <Command.Input autoFocus placeholder="Search decks, cards, actions…" className="w-full h-11 px-4 bg-transparent border-b border-line outline-none text-[14px] placeholder:text-mute" />
            <Command.List className="max-h-[56vh] overflow-auto p-1.5">
              <Command.Empty className="p-4 text-mute text-[12.5px]">Nothing found.</Command.Empty>
              <Command.Group heading="Actions">
                {[
                  ...(readOnly
                    ? []
                    : [
                        ['New player deck', () => ui.editDeckList(null, 'player')],
                        ['New horde deck', () => ui.editDeckList(null, 'horde')],
                        ['New custom card', () => ui.editCustom(null)],
                        ['Import edited cards from a PDF', () => ui.importPdf()],
                        ['Deck covers from a PDF (class cards, How to Play cards)', () => ui.pickCovers()],
                      ]),
                  ['Role guide: Attacker, Support, Sweeper, Defender', () => ui.openRoles()],
                  ['Go to board', () => ui.setTab('board')],
                  ['Go to analysis', () => ui.setTab('analysis')],
                  ['Go to card library', () => ui.setTab('cards')],
                  ['Compare two decks', () => ui.setTab('compare')],
                  ...(readOnly ? [] : [['Settings & saving', () => ui.openSettings()]]),
                  ['Clear filter', () => ui.setFilter('')],
                ].map(([l, fn]) => (
                  <Command.Item key={l as string} onSelect={() => run(fn as () => void)} className="px-2.5 h-8 flex items-center rounded text-[13px] cursor-default">
                    {l as string}
                  </Command.Item>
                ))}
              </Command.Group>
              <Command.Group heading="Decks">
                {db.decks.map((d) => (
                  <Command.Item key={d.id} value={'deck ' + d.name} onSelect={() => run(() => ui.openDeck(d.id))} className="px-2.5 h-8 flex items-center justify-between rounded text-[13px] cursor-default">
                    <span>{d.name}</span>
                    <span className="text-[11px] text-mute capitalize">{d.kind}</span>
                  </Command.Item>
                ))}
              </Command.Group>
              <Command.Group heading="Cards">
                {cards.map((c) => (
                  <Command.Item key={c.key} value={'card ' + c.name} onSelect={() => run(() => ui.openCard(c.key))} className="px-2.5 h-8 flex items-center justify-between gap-2 rounded text-[13px] cursor-default">
                    <span className="truncate">{c.name}</span>
                    <ManaCost cost={c.manaCost.split(' // ')[0]} size={12} />
                  </Command.Item>
                ))}
              </Command.Group>
            </Command.List>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
