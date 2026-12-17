import { useEffect, useRef, useState } from 'react';
import { cacheStats, clearCache } from '../lib/scryfall';
import { scryfallCloud } from '../lib/cloud';
import * as Dialog from '@radix-ui/react-dialog';
import { toast } from 'sonner';
import { AXES, AXIS_LABEL } from '../lib/types';
import { useStore, defaultSettings } from '../lib/store';
import { TAGS } from '../lib/analysis';

export function SettingsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useStore();
  const { db, updateSettings } = s;
  const fileRef = useRef<HTMLInputElement>(null);
  const hidden = db.decks.filter((d) => d.hidden);
  const fsSupported = 'showSaveFilePicker' in window;

  function exportJson() {
    const blob = new Blob([JSON.stringify({ ...db, savedAt: Date.now() }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `deckboard-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function importJson(file: File) {
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data.decks)) throw new Error('not a Deckboard file');
      if (!confirm(`Replace everything with ${data.decks.length} decks from ${file.name}?`)) return;
      s.replaceDB(data);
      toast.success(`Imported ${data.decks.length} decks`);
    } catch (e: unknown) {
      toast.error(`Import failed: ${(e as Error).message}`);
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/60 z-40" />
        <Dialog.Content className="sheet fixed z-50 left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(820px,95vw)] max-h-[90vh] overflow-auto rounded-lg border border-line bg-surface p-5 shadow-2xl">
          <div className="flex justify-between items-start">
            <Dialog.Title className="font-display text-xl font-semibold">Settings</Dialog.Title>
            <button className="btn btn-ghost" onClick={onClose} aria-label="Close">✕</button>
          </div>
          <Dialog.Description className="sr-only">Storage, scoring weights and display settings</Dialog.Description>

          <section className="mt-4">
            <h3 className="label mb-2">Saving</h3>
            <div className="rounded-md border border-line bg-bg p-3 text-[12.5px]">
              <p className="text-mute mb-2">
                {s.cloud.user ? `Signed in as ${s.cloud.user.email} — everything syncs to the cloud automatically. ` : 'Sign in with Google (top bar) to sync across devices. '}Your data is also kept in this browser. {fsSupported ? 'You can also link a file on your computer; every change is then written to it automatically, so it survives clearing the browser and you can move it between machines.' : 'Use Export to keep a backup file.'}
              </p>
              <div className="flex flex-wrap gap-2 items-center">
                {fsSupported && (
                  s.fileName ? (
                    <>
                      <span className="chip text-ink">Linked: {s.fileName}</span>
                      {s.saveState === 'needs-permission' && <button className="btn btn-primary" onClick={s.regrantFile}>Allow saving to file</button>}
                      <button className="btn" onClick={s.unlinkFile}>Unlink</button>
                    </>
                  ) : (
                    <>
                      <button className="btn btn-primary" onClick={s.linkFile}>Save to a file…</button>
                      <button className="btn" onClick={s.openFile}>Open a data file…</button>
                    </>
                  )
                )}
                <button className="btn" onClick={exportJson}>Export backup</button>
                <button className="btn" onClick={() => fileRef.current?.click()}>Import backup…</button>
                <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importJson(f); e.target.value = ''; }} />
              </div>
            </div>
          </section>

          <ScryfallBackup open={open} />
          <section className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <h3 className="label mb-2">Horde difficulty weights</h3>
              <div className="flex gap-3">
                <label className="flex flex-col gap-1 text-[11.5px] text-mute">
                  Evasive power
                  <input type="number" step={0.5} min={0} className="input w-20 font-mono" value={db.settings.hordeEvasionWeight} onChange={(e) => updateSettings({ hordeEvasionWeight: parseFloat(e.target.value) || 0 })} />
                </label>
                <label className="flex flex-col gap-1 text-[11.5px] text-mute">
                  Toughness
                  <input type="number" step={0.05} min={0} className="input w-20 font-mono" value={db.settings.hordeToughnessWeight} onChange={(e) => updateSettings({ hordeToughnessWeight: parseFloat(e.target.value) || 0 })} />
                </label>
                <button className="btn self-end" onClick={() => updateSettings({ hordeEvasionWeight: 5, hordeToughnessWeight: 0.25 })}>Reset</button>
              </div>
              <p className="text-[11.5px] text-mute mt-1.5">Difficulty = avg power + toughness weight × avg toughness + evasive weight × evasive power. Tiers: under 2.5 Easy, under 5 Medium, under 7.75 Hard, above Brutal.</p>
            </div>
            <div>
              <h3 className="label mb-2">Hover preview size</h3>
              <input type="range" min={180} max={360} step={10} value={db.settings.hoverSize} onChange={(e) => updateSettings({ hoverSize: +e.target.value })} className="accent-[var(--accent)] w-48" />
              <span className="ml-2 font-mono text-[12px]">{db.settings.hoverSize}px</span>
            </div>
            <div>
              <h3 className="label mb-2">Cards</h3>
              <button className="btn" onClick={() => s.refreshCards()}>Refresh all cards from Scryfall</button>
            </div>
          </section>

          {hidden.length > 0 && (
            <section className="mt-5">
              <h3 className="label mb-2">Hidden decks</h3>
              <div className="flex flex-wrap gap-1.5">
                {hidden.map((d) => (
                  <button key={d.id} className="chip text-ink hover:border-accent" onClick={() => s.patchDeck(d.id, { hidden: false })}>
                    Show {d.name}
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="mt-5">
            <div className="flex justify-between items-baseline mb-2">
              <h3 className="label">Role tag weights</h3>
              <button className="text-[11.5px] text-mute hover:text-accent" onClick={() => updateSettings({ tagWeights: defaultSettings().tagWeights })}>Reset weights</button>
            </div>
            <p className="text-[11.5px] text-mute mb-2">Each tag a card has adds its weight to that axis. Creatures also add 0.35 × power to Attacker, and 0.25 × toughness + 0.3 per body to Defender. Totals are averaged per 10 non-land cards, divided by a typical deck's total for that axis, then split so each deck's four scores add up to 100.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {AXES.map((a) => (
                <div key={a} className="rounded-md border border-line bg-bg p-2.5">
                  <div className="text-[12px] font-semibold mb-1.5" style={{ color: `var(--${a})` }}>{AXIS_LABEL[a]}</div>
                  {TAGS.filter((t) => t.axis === a).map((t) => (
                    <label key={t.id} className="flex items-center justify-between gap-2 text-[12px] py-0.5">
                      <span>{t.label}</span>
                      <input type="number" step={0.25} min={0} className="input h-6 w-16 font-mono text-right" value={db.settings.tagWeights[t.id] ?? t.weight} onChange={(e) => updateSettings({ tagWeights: { ...db.settings.tagWeights, [t.id]: parseFloat(e.target.value) || 0 } })} />
                    </label>
                  ))}
                </div>
              ))}
            </div>
          </section>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** The saved Scryfall answers: what's kept on this device for when Scryfall is busy. */
function ScryfallBackup({ open }: { open: boolean }) {
  const [st, setSt] = useState<{ n: number; mb: number; oldest?: number } | null>(null);
  useEffect(() => {
    if (open) void cacheStats().then(setSt);
  }, [open]);
  return (
    <section className="mt-5" data-testid="scryfall-backup">
      <h3 className="label mb-2">Scryfall backup</h3>
      <p className="text-[12.5px] text-mute">
        Every Scryfall search and card lookup is saved to your cloud (your Google sign-in), so all your devices share it, with a copy on this device for speed.
        Repeats load instantly, and if Scryfall is down or rate-limiting, the saved copy is used instead. Saved answers are refreshed after a week.
      </p>
      <p className="mt-1.5 text-[12.5px]" data-testid="cloud-cache">
        {scryfallCloud === 'ok' ? '☁ Shared across your devices.' : scryfallCloud === 'off' ? 'Sign in with Google (Sync) to share it across devices; until then it stays on this device.' : (
          <>
            ⚠ Your database rules don't allow the backup folder yet. In the Firebase console, Firestore → Rules, inside <code>match /users/{'{uid}'}</code> add:{' '}
            <code className="font-mono text-[11px] break-all">match /scryfall/{'{id}'} {'{'} allow read, write: if request.auth.uid == uid; {'}'}</code>
          </>
        )}
      </p>
      <div className="mt-2 flex items-center gap-3 text-[12.5px]">
        <span>{st ? `This device: ${st.n} saved answers · ${st.mb.toFixed(1)} MB${st.oldest ? ` · oldest ${new Date(st.oldest).toLocaleDateString()}` : ''}` : 'Counting…'}</span>
        <button className="text-mute hover:text-accent underline decoration-dotted" onClick={() => void clearCache().then(() => cacheStats().then(setSt))}>
          Clear
        </button>
      </div>
    </section>
  );
}
