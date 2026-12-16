import * as DM from '@radix-ui/react-dropdown-menu';
import { useStore } from '../lib/store';

const STATUS: Record<string, { label: string; color: string }> = {
  off: { label: 'Not syncing', color: 'var(--mute)' },
  connecting: { label: 'Connecting…', color: 'var(--def)' },
  syncing: { label: 'Saving to cloud…', color: 'var(--def)' },
  synced: { label: 'Synced to cloud', color: 'var(--sup)' },
  error: { label: 'Sync problem — will retry', color: 'var(--atk)' },
};

export function SyncButton() {
  const { cloud } = useStore();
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
          <DM.Item onSelect={cloud.signOut} className="px-2 py-1.5 rounded-sm outline-none cursor-default data-[highlighted]:bg-raised">
            Sign out
          </DM.Item>
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  );
}
