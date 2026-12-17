import { useEffect, useMemo, useState } from 'react';
import { Toaster } from 'sonner';
import type { Card, DeckKind, GroupBy, OrderBy, ViewMode } from './lib/types';
import { useStore, usePref } from './lib/store';
import { UICtx, type Tab, type UI } from './lib/ui';
import { compileFilter } from './lib/filter';
import { GROUP_LABEL, ORDER_LABEL } from './lib/sort';
import { Board } from './components/Board';
import { HoverLayer, PeekLayer, useDebounced } from './components/bits';
import { DeckEditor } from './components/DeckEditor';
import { CustomCardEditor } from './components/CustomCardEditor';
import { PdfImport } from './components/PdfImport';
import { CoverPicker } from './components/CoverPicker';
import { BrainstormView } from './components/Brainstorm';
import { HowToPlay } from './components/HowToPlay';
import { RoleGuide } from './components/RoleGuide';
import { CardDrawer, DeckDrawer } from './components/Drawers';
import { AnalysisView, CardsView, CompareView } from './components/Views';
import { SettingsDialog } from './components/Settings';
import { CommandMenu } from './components/CommandMenu';
import { SyncButton, ViewerBadge } from './components/Sync';
import { ShareDialog } from './components/ShareDialog';
import { readImportHash, type ImportPayload } from './lib/importLink';

const VIEWS: { id: ViewMode; label: string; icon: string }[] = [
  { id: 'list', label: 'List', icon: '☰' },
  { id: 'visual', label: 'Visual', icon: '▦' },
  { id: 'stacks', label: 'Stacks', icon: '❏' },
  { id: 'curve', label: 'Curve', icon: '▁▃▅' },
];

export default function App() {
  const store = useStore();
  const { db, ready, saveState, fileName } = store;
  const [tab, setTab] = usePref<Tab>('tab', 'board');
  const [view, setView] = usePref<ViewMode>('view', 'list');
  const [group, setGroup] = usePref<GroupBy>('group', 'type');
  const [order, setOrder] = usePref<OrderBy>('order', 'mv');
  const [scopePref, setScope] = usePref<'all' | DeckKind>('scope', 'all');
  // a share link can ask to show only player or horde decks (?only=player|horde)
  const [onlyParam] = useState<DeckKind | null>(() => {
    const v = new URLSearchParams(location.search).get('only');
    return v === 'player' || v === 'horde' ? (v as DeckKind) : null;
  });
  const scope: 'all' | DeckKind = store.readOnly && onlyParam ? onlyParam : scopePref;
  const [shareOpen, setShareOpen] = useState(false);
  const [hideNon, setHideNon] = usePref<boolean>('hideNon', false);
  const [filter, setFilter] = useState('');
  const [showHelp, setShowHelp] = useState(false);
  const dFilter = useDebounced(filter, 120);
  const pred = useMemo(() => compileFilter(dFilter), [dFilter]);

  const [deckOpen, setDeckOpen] = useState<string | null>(null);
  const [cardOpen, setCardOpen] = useState<string | null>(null);
  const [editor, setEditor] = useState<{ open: boolean; id: string | null; kind: DeckKind; prefill?: ImportPayload | null }>({ open: false, id: null, kind: 'player' });

  // "Send to Deckboard" bookmark lands here with #import=…
  useEffect(() => {
    if (store.readOnly) return;
    const take = () => {
      const p = readImportHash(location.hash);
      if (!p) return;
      history.replaceState(null, '', location.pathname + location.search);
      setTab('board');
      setEditor({ open: true, id: null, kind: p.kind ?? 'player', prefill: p });
    };
    take();
    window.addEventListener('hashchange', take);
    return () => window.removeEventListener('hashchange', take);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [custom, setCustom] = useState<{ open: boolean; card: Partial<Card> | null; renameFrom?: string }>({ open: false, card: null });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [roles, setRoles] = useState<{ open: boolean; a: 'atk' | 'sup' | 'ctl' | 'def' }>({ open: false, a: 'atk' });
  const [covers, setCovers] = useState<{ open: boolean; deckId: string | null; files?: File[] }>({ open: false, deckId: null });
  const [pdf, setPdf] = useState<{ open: boolean; deckId: string | null }>({ open: false, deckId: null });
  const [cmdOpen, setCmdOpen] = useState(false);

  const ui: UI = {
    openDeck: (id) => { setCardOpen(null); setDeckOpen(id); },
    openCard: (key) => { setDeckOpen(null); setCardOpen(key); },
    editDeckList: (id, kind = 'player') => { setDeckOpen(null); setEditor({ open: true, id, kind, prefill: null }); },
    editCustom: (card, renameFrom) => { setCardOpen(null); setCustom({ open: true, card, renameFrom }); },
    setFilter,
    setTab,
    openSettings: () => setSettingsOpen(true),
    openCommand: () => setCmdOpen(true),
    openRoles: (a = 'atk') => { setDeckOpen(null); setRoles({ open: true, a }); },
    startDeck: (p) => { setTab('board'); setEditor({ open: true, id: null, kind: p.kind, prefill: p }); },
    importPdf: (deckId = null) => { setDeckOpen(null); setCardOpen(null); setPdf({ open: true, deckId }); },
    pickCovers: (deckId = null, files) => setCovers({ open: true, deckId, files }),
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((o) => !o);
      } else if (e.key === '/' && !(e.target as HTMLElement).closest('input,textarea,[contenteditable]')) {
        e.preventDefault();
        [...document.querySelectorAll<HTMLInputElement>('input[data-filter]')].find((el) => el.offsetParent !== null)?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // player decks keep your order; horde decks line up easiest → most brutal
  const visible = db.decks.filter((d) => !d.hidden && (scope === 'all' || d.kind === scope));
  const hordeScore = (id: string) => store.stats.get(id)?.horde?.score ?? 0;
  const shown = [...visible.filter((d) => d.kind === 'player'), ...visible.filter((d) => d.kind === 'horde').sort((a, b) => hordeScore(a.id) - hordeScore(b.id))];
  const saveLabel = saveState === 'needs-permission' ? 'Click to allow saving' : saveState === 'saving' ? 'Saving…' : fileName ? `Saved to ${fileName}` : 'Saved in browser';

  const filterBox = (
    <>
      <input
        data-filter
        className="input w-full pl-7 pr-14"
        placeholder="Filter: t:creature  mv<=2  kw:flying  tag:removal"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && setFilter('')}
      />
      <span className="absolute left-4 md:left-2 top-1/2 -translate-y-1/2 text-mute text-[12px] pointer-events-none">⌕</span>
      <div className="absolute right-3 md:right-1 top-1/2 -translate-y-1/2 flex items-center gap-1">
        {filter && <button className="text-mute hover:text-ink px-1" onClick={() => setFilter('')} aria-label="Clear filter">✕</button>}
        <button className="kbd hover:text-ink" onClick={() => setShowHelp((x) => !x)} title="Filter syntax">?</button>
      </div>
      {showHelp && <FilterHelp onPick={(q) => { setFilter(q); setShowHelp(false); }} onClose={() => setShowHelp(false)} />}
    </>
  );

  return (
    <UICtx.Provider value={ui}>
      <div className="h-full flex flex-col">
        <header className="border-b border-line bg-surface">
          <div className="flex items-center gap-2 md:gap-3 px-3 h-12">
            <div className="flex items-baseline gap-2 shrink-0">
              <span className="font-display text-[20px] font-semibold tracking-tight">Deckboard</span>
              <span className="text-mute text-[11px] font-mono hidden sm:inline">{db.decks.length} decks</span>
            </div>
            <nav className="hidden md:flex gap-0.5 ml-2">
              <Tabs tab={tab} setTab={setTab} readOnly={store.readOnly} />
            </nav>
            <div className="hidden md:block relative flex-1 max-w-[560px] ml-2">
              {filterBox}
            </div>
            <div className="flex-1" />
            {store.readOnly ? (
              <ViewerBadge />
            ) : (
              <>
                <button className={'hidden xl:inline whitespace-nowrap text-[11.5px] ' + (saveState === 'needs-permission' ? 'text-accent' : 'text-mute')} onClick={() => (saveState === 'needs-permission' ? store.regrantFile() : setSettingsOpen(true))}>
                  {saveLabel}
                </button>
                <SyncButton />
                <button className="btn" onClick={() => setShareOpen(true)} aria-label="Share">
                  <span aria-hidden>⤴</span>
                  <span className="hidden sm:inline">Share</span>
                </button>
              </>
            )}
            <button className="btn hidden md:inline-flex" onClick={() => ui.openRoles()} title="What Attacker, Support, Sweeper and Defender mean, with example cards">Roles</button>
            <button className="btn" onClick={() => setCmdOpen(true)} aria-label="Search">
              <span className="hidden sm:inline">Search</span>
              <span className="sm:hidden">⌕</span>
              <span className="kbd hidden lg:inline-flex">Ctrl K</span>
            </button>
            {!store.readOnly && (
              <>
                <button className="btn hidden lg:inline-flex" onClick={() => setCustom({ open: true, card: null })}>+ Custom card</button>
                <button className="btn btn-primary" onClick={() => setEditor({ open: true, id: null, kind: 'player', prefill: null })}>+ Deck</button>
                <button className="btn btn-ghost px-2" onClick={() => setSettingsOpen(true)} aria-label="Settings">⚙</button>
              </>
            )}
          </div>
          <nav className="md:hidden grid grid-cols-5 gap-1 px-2 pb-2">
            <Tabs tab={tab} setTab={setTab} readOnly={store.readOnly} />
          </nav>
          {tab !== 'compare' && tab !== 'brainstorm' && (
            <div className="md:hidden relative px-2 pb-2">
              {filterBox}
            </div>
          )}

          {(tab === 'board' || tab === 'analysis') && (
            <div className="flex items-center gap-2 px-3 h-11 border-t border-line text-[12.5px] overflow-x-auto whitespace-nowrap">
              {!(store.readOnly && onlyParam) && <Seg value={scope} onChange={setScope} options={[['all', 'All decks'], ['player', 'Players'], ['horde', 'Horde']]} />}
              {(db.settings.rulesCard || db.decks.some((d) => d.cover)) && (
                <button className="btn h-8 md:h-7 shrink-0" onClick={() => setRulesOpen(true)}>📜 How to Play</button>
              )}
              {tab === 'board' && (
                <>
                  <span className="w-px h-5 bg-line mx-1" />
                  <Seg value={view} onChange={setView} options={VIEWS.map((v) => [v.id, `${v.icon}  ${v.label}`])} />
                  <span className="w-px h-5 bg-line mx-1" />
                  <label className="flex items-center gap-1.5 text-mute shrink-0">
                    <span className="hidden sm:inline">Group</span>
                    <select className="select" value={view === 'curve' ? 'mv' : group} disabled={view === 'curve'} onChange={(e) => setGroup(e.target.value as GroupBy)}>
                      {(Object.keys(GROUP_LABEL) as GroupBy[]).map((g) => <option key={g} value={g}>{GROUP_LABEL[g]}</option>)}
                    </select>
                  </label>
                  <label className="flex items-center gap-1.5 text-mute shrink-0">
                    <span className="hidden sm:inline">Order</span>
                    <select className="select" value={order} onChange={(e) => setOrder(e.target.value as OrderBy)}>
                      {(Object.keys(ORDER_LABEL) as OrderBy[]).map((o) => <option key={o} value={o}>{ORDER_LABEL[o]}</option>)}
                    </select>
                  </label>
                  <label className="flex items-center gap-1.5 text-mute cursor-pointer ml-1 shrink-0">
                    <input type="checkbox" className="accent-[var(--accent)]" checked={hideNon} onChange={(e) => setHideNon(e.target.checked)} />
                    Hide non-matching
                  </label>
                </>
              )}
            </div>
          )}
        </header>

        {!ready || store.viewer?.status === 'loading' ? (
          <div className="flex-1 grid place-items-center text-mute">Loading…</div>
        ) : store.viewer?.status === 'private' ? (
          <div className="flex-1 grid place-items-center p-6">
            <div className="max-w-sm text-center">
              <h2 className="font-display text-2xl mb-2">This Deckboard isn't shared</h2>
              <p className="text-mute mb-5">The owner hasn't turned on sharing, or turned it off.</p>
              <a className="btn btn-primary" href={location.origin + location.pathname}>Open my own Deckboard</a>
            </div>
          </div>
        ) : tab === 'board' ? (
          <Board decks={shown} view={view} group={group} order={order} pred={pred} hideNonMatch={hideNon} />
        ) : tab === 'analysis' ? (
          <AnalysisView decks={db.decks.filter((d) => !d.hidden && (!onlyParam || !store.readOnly || d.kind === onlyParam))} />
        ) : tab === 'cards' ? (
          <CardsView pred={pred} decks={db.decks.filter((d) => !onlyParam || !store.readOnly || d.kind === onlyParam)} />
        ) : tab === 'brainstorm' ? (
          <BrainstormView />
        ) : (
          <CompareView decks={db.decks.filter((d) => !onlyParam || !store.readOnly || d.kind === onlyParam)} />
        )}
      </div>

      <DeckDrawer deckId={deckOpen} onClose={() => setDeckOpen(null)} />
      <CardDrawer cardKey={cardOpen} onClose={() => setCardOpen(null)} />
      <DeckEditor open={editor.open} deckId={editor.id} kind={editor.kind} prefill={editor.prefill} onClose={() => setEditor((e) => ({ ...e, open: false, prefill: null }))} />
      <CustomCardEditor open={custom.open} initial={custom.card} renameFrom={custom.renameFrom} onClose={() => setCustom((c) => ({ ...c, open: false }))} />
      <PdfImport open={pdf.open} deckId={pdf.deckId} onClose={() => setPdf((x) => ({ ...x, open: false }))} />
      <CoverPicker open={covers.open} deckId={covers.deckId} files={covers.files} onClose={() => setCovers((x) => ({ ...x, open: false }))} />
      <RoleGuide open={roles.open} initial={roles.a} onClose={() => setRoles((r) => ({ ...r, open: false }))} />
      <HowToPlay open={rulesOpen} onClose={() => setRulesOpen(false)} />
      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <ShareDialog open={shareOpen} onClose={() => setShareOpen(false)} />
      <CommandMenu open={cmdOpen} onClose={() => setCmdOpen(false)} />
      <HoverLayer />
      <PeekLayer />
      <Toaster theme="dark" position={window.innerWidth < 640 ? "bottom-center" : "bottom-right"} toastOptions={{ style: { background: 'var(--surface)', border: '1px solid var(--line)', color: 'var(--ink)', fontFamily: 'inherit' } }} />
    </UICtx.Provider>
  );
}

function Tabs({ tab, setTab, readOnly }: { tab: Tab; setTab: (t: Tab) => void; readOnly?: boolean }) {
  return (
    <>
      {([...(['board', 'analysis', 'cards', 'compare'] as Tab[]), ...(readOnly ? [] : (['brainstorm'] as Tab[]))]).map((t) => (
        <button key={t} onClick={() => setTab(t)} className={'px-2.5 h-8 md:h-7 rounded text-[13px] capitalize ' + (tab === t ? 'bg-raised text-ink' : 'text-mute hover:text-ink')}>
          {t}
        </button>
      ))}
    </>
  );
}

function Seg<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div className="flex shrink-0 rounded border border-line overflow-hidden h-8 md:h-7">
      {options.map(([v, l]) => (
        <button key={v} onClick={() => onChange(v)} className={'px-2.5 text-[12.5px] whitespace-pre ' + (value === v ? 'bg-raised text-ink' : 'bg-bg text-mute hover:text-ink')}>
          {l}
        </button>
      ))}
    </div>
  );
}

const EXAMPLES: [string, string][] = [
  ['t:creature mv<=2', 'Cheap creatures'],
  ['kw:flying OR kw:menace OR kw:trample', 'Evasion keywords'],
  ['tag:removal OR tag:wipe', 'Removal and wipes'],
  ['tag:atk pow>=4', 'Big attackers'],
  ['-t:creature -t:land', 'Non-creature spells'],
  ['t:instant OR t:sorcery', 'Instants and sorceries'],
  ['o:"draw a card"', 'Exact rules text'],
  ['c:r', 'Red cards'],
  ['is:custom', 'Your custom cards'],
  ['is:token', 'Tokens'],
];

function FilterHelp({ onPick, onClose }: { onPick: (q: string) => void; onClose: () => void }) {
  return (
    <div className="absolute z-30 top-9 left-0 w-[min(520px,calc(100vw-16px))] max-h-[70vh] overflow-auto rounded-md border border-line bg-surface shadow-2xl p-3 text-[12px]">
      <div className="flex justify-between mb-2">
        <span className="label">Filter syntax</span>
        <button className="text-mute hover:text-ink" onClick={onClose}>✕</button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-0.5 text-mute mb-3 font-mono text-[11.5px]">
        <span><b className="text-ink">t:</b> type line</span>
        <span><b className="text-ink">o:</b> rules text</span>
        <span><b className="text-ink">mv</b> = &lt; &gt; &lt;= &gt;=</span>
        <span><b className="text-ink">pow / tou</b> same operators</span>
        <span><b className="text-ink">c:</b> wubrg / c (colorless)</span>
        <span><b className="text-ink">kw:</b> keyword</span>
        <span><b className="text-ink">tag:</b> atk sup ctl def, or a tag</span>
        <span><b className="text-ink">is:</b> custom token evasive</span>
        <span><b className="text-ink">-</b> negates a term</span>
        <span><b className="text-ink">OR</b> between terms</span>
      </div>
      <div className="flex flex-col gap-0.5">
        {EXAMPLES.map(([q, l]) => (
          <button key={q} onClick={() => onPick(q)} className="flex justify-between gap-3 px-2 py-1 rounded hover:bg-raised text-left">
            <code className="font-mono text-ink">{q}</code>
            <span className="text-mute">{l}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
