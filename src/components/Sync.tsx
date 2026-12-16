import * as DM from '@radix-ui/react-dropdown-menu';
import { toast } from 'sonner';
import { useStore } from '../lib/store';
import { shareLink } from '../lib/cloud';

const STATUS: Record<string, { label: string; color: string }> = {
  off: { label: 'Not syncing', color: 'var(--mute)' },
  connecting: { label: 'Connecting…', color: 'var(--def)' },
  syncing: { label: 'Saving to cloud…', color: 'var(--def)' },
  synced: { label: 'Synced to cloud', color: 'var(--sup)' },
  error: { label: 'Sync problem — will retry', color: 'var(--atk)' },
};

export function SyncButton() {
  const { cloud, setPreview } = useStore();
  if (!cloud.authReady) return null;
  if (!cloud.user) {
    return (
      <button className="btn" onClick={cloud.signIn} title="Sign in with Google to sync your decks across devices">
        <span aria-hidden>☁</span>
        <span className="hidden sm:inline">Sign in to sync</span>
        <span className="sm:hidden">Sync</span>
      </button>
    );
  }
  const st = STATUS[cloud.status] ?? STATUS.off;
  const name = cloud.user.displayName || cloud.user.email || 'You';
  return (
    <DM.Root>
      <DM.Trigger className="btn px-1.5 gap-1.5" aria-label={`Account: ${name}. ${st.label}`} title={st.label}>
        {cloud.user.photoURL ? (
          <img src={cloud.user.photoURL} alt="" width={20} height={20} className="rounded-full" referrerPolicy="no-referrer" />
        ) : (
          <span className="w-5 h-5 rounded-full grid place-items-center bg-accent text-accent-ink text-[11px] font-semibold">{name[0]?.toUpperCase()}</span>
        )}
        <span className="w-2 h-2 rounded-full" style={{ background: st.color }} />
      </DM.Trigger>
      <DM.Portal>
        <DM.Content align="end" sideOffset={6} className="z-50 w-64 rounded-md border border-line bg-surface p-3 shadow-xl text-[12.5px]">
          <div className="font-semibold truncate">{name}</div>
          {cloud.user.email && <div className="text-mute truncate">{cloud.user.email}</div>}
          <div className="flex items-center gap-2 mt-2">
            <span className="w-2 h-2 rounded-full" style={{ background: st.color }} />
            {st.label}
          </div>
          <p className="text-mute text-[11.5px] mt-2">Your decks, custom cards and tag fixes sync to every device where you sign in with this account.</p>
          <DM.Separator className="h-px bg-line my-2" />
          <div className="label mb-1.5">Share</div>
          <label className="flex items-center justify-between gap-2 cursor-pointer py-1" onPointerDown={(e) => e.stopPropagation()}>
            <span>Anyone with the link can view</span>
            <input type="checkbox" className="accent-[var(--accent)] w-4 h-4" checked={cloud.shared} onChange={(e) => cloud.setShared(e.target.checked)} />
          </label>
          {cloud.shared && (
            <DM.Item
              onSelect={(e) => {
                e.preventDefault();
                const url = shareLink(cloud.user!.uid);
                const done = () => toast.success('Share link copied', { description: url });
                if (navigator.share && window.innerWidth < 640) navigator.share({ title: 'My Deckboard', url }).catch(() => {});
                else navigator.clipboard.writeText(url).then(done, () => toast(url));
              }}
              className="mt-1 px-2 py-1.5 rounded-sm outline-none cursor-default bg-raised data-[highlighted]:bg-bg text-center"
            >
              Copy share link
            </DM.Item>
          )}
          <DM.Item onSelect={() => setPreview(true)} className="mt-1 px-2 py-1.5 rounded-sm outline-none cursor-default data-[highlighted]:bg-raised text-center border border-line">
            Preview as viewer
          </DM.Item>
          <p className="text-mute text-[11px] mt-1.5">Viewers can browse, filter and open cards, but can't change anything.</p>
          <DM.Separator className="h-px bg-line my-2" />
          <DM.Item onSelect={cloud.signOut} className="px-2 py-1.5 rounded-sm outline-none cursor-default data-[highlighted]:bg-raised">
            Sign out
          </DM.Item>
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  );
}

export function ViewerBadge() {
  const { viewer, preview, setPreview } = useStore();
  if (preview && !viewer) {
    return (
      <div className="flex items-center gap-2 min-w-0">
        <span className="chip text-ink" style={{ borderColor: 'var(--accent)' }}>Preview: what viewers see</span>
        <button className="btn btn-primary shrink-0" onClick={() => setPreview(false)}>Exit preview</button>
      </div>
    );
  }
  if (!viewer || viewer.status !== 'ok') return null;
  return (
    <div className="flex items-center gap-2 min-w-0">
      {viewer.photo && <img src={viewer.photo} alt="" width={22} height={22} className="rounded-full shrink-0" referrerPolicy="no-referrer" />}
      <span className="text-[12px] text-mute truncate hidden sm:inline">
        <b className="text-ink font-semibold">{viewer.name || 'Someone'}</b>'s decks · view only
      </span>
      <span className="chip text-ink sm:hidden">View only</span>
      <a className="btn shrink-0" href={location.origin + location.pathname} title="Go to your own Deckboard">
        My board
      </a>
    </div>
  );
}
