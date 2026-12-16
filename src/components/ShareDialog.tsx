import * as Dialog from '@radix-ui/react-dialog';
import { toast } from 'sonner';
import { useStore } from '../lib/store';
import { shareLink } from '../lib/cloud';

export type ShareScope = 'all' | 'player' | 'horde';

const LINKS: { scope: ShareScope; label: string; note: string }[] = [
  { scope: 'all', label: 'Whole board', note: 'every deck' },
  { scope: 'player', label: 'Player decks', note: 'only player decks are shown' },
  { scope: 'horde', label: 'Horde decks', note: 'only horde decks are shown' },
];

export const scopedLink = (uid: string, scope: ShareScope) => shareLink(uid) + (scope === 'all' ? '' : `&only=${scope}`);

export function ShareDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { cloud, setPreview, db } = useStore();
  const user = cloud.user;
  const counts = { all: db.decks.filter((d) => !d.hidden).length, player: db.decks.filter((d) => !d.hidden && d.kind === 'player').length, horde: db.decks.filter((d) => !d.hidden && d.kind === 'horde').length };

  async function copy(url: string) {
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
      navigator.share({ title: 'My Deckboard', url }).catch(() => {});
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Link copied', { description: url });
    } catch {
      toast(url);
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/60 z-40" />
        <Dialog.Content className="sheet fixed z-50 left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(520px,95vw)] max-h-[90vh] overflow-auto rounded-lg border border-line bg-surface p-5 shadow-2xl">
          <div className="flex justify-between items-start">
            <Dialog.Title className="font-display text-xl font-semibold">Share your Deckboard</Dialog.Title>
            <button className="btn btn-ghost" onClick={onClose} aria-label="Close">✕</button>
          </div>
          <Dialog.Description className="text-mute text-[12.5px] mt-1">People with a link can look at your decks, but can't change anything. No sign-in needed.</Dialog.Description>

          {!user ? (
            <div className="mt-5 rounded-md border border-line bg-bg p-4 text-[13px]">
              <p className="mb-3">Sharing works from your cloud copy, so sign in first.</p>
              <button className="btn btn-primary" onClick={cloud.signIn}>☁ Sign in with Google</button>
            </div>
          ) : (
            <>
              <label className="mt-5 flex items-center justify-between gap-3 rounded-md border border-line bg-bg p-3 cursor-pointer">
                <span>
                  <span className="font-semibold text-[13.5px]">Sharing is {cloud.shared ? 'on' : 'off'}</span>
                  <span className="block text-mute text-[12px]">{cloud.shared ? 'Your links work. Turn off to stop them all at once.' : 'Turn on to make the links below work.'}</span>
                </span>
                <input type="checkbox" className="accent-[var(--accent)] w-5 h-5 shrink-0" checked={cloud.shared} onChange={(e) => cloud.setShared(e.target.checked)} />
              </label>

              <div className={'mt-4 flex flex-col gap-2 ' + (cloud.shared ? '' : 'opacity-40 pointer-events-none')}>
                {LINKS.map((l) => {
                  const url = scopedLink(user.uid, l.scope);
                  return (
                    <div key={l.scope} className="rounded-md border border-line bg-bg p-3">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold text-[13.5px]">{l.label} <span className="text-mute font-normal font-mono text-[12px]">· {counts[l.scope]} decks</span></div>
                          <div className="text-mute text-[12px]">{l.note}</div>
                        </div>
                        <button className="btn btn-primary shrink-0" onClick={() => copy(url)}>Copy link</button>
                      </div>
                      <input readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="input w-full mt-2 font-mono text-[11.5px] text-mute" />
                    </div>
                  );
                })}
              </div>

              <div className="mt-4 flex items-center justify-between gap-2 flex-wrap">
                <p className="text-mute text-[11.5px] max-w-[300px]">The player and horde links choose what's shown. They aren't a lock: someone who edits the link could still see your other decks.</p>
                <button className="btn" onClick={() => { onClose(); setPreview(true); }}>Preview as viewer</button>
              </div>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
