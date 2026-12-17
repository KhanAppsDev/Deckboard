import { useEffect, useMemo, useRef, useState } from 'react';
import type { Axis, DeckKind } from '../lib/types';
import { AXES } from '../lib/types';
import { useStore } from '../lib/store';
import { useUI } from '../lib/ui';
import { type Session, brainstorm, buildHorde, hordeChanges, hordeLevers, hordeBoss, BOSS_RULE, parseColors, CLASSES, CONCEPTS, type Theme, colorKey, colorName, COLORS, deckListFor, type Tier, exploreClass, plural, poolOf, roleWord, type ClassFit, type Goal, type Idea } from '../lib/brainstorm';
import { ManaCost, CardTile, hoverProps } from './bits';
import { deckRole } from '../lib/analysis';
import { ROLE_INFO } from '../lib/roles';
import { JOBS, teamJobs } from '../lib/jobs';
import { CLASS_HOME, ELEMENTS } from '../lib/homecolors';
import { AXIS_FULL } from '../lib/types';

const ROLES: Axis[] = ['atk', 'sup', 'ctl', 'def'];
const TIERS = ['Easy', 'Medium', 'Hard', 'Brutal'] as const;
const AXIS_COLOR: Record<Axis, string> = { atk: 'var(--atk)', sup: 'var(--sup)', ctl: 'var(--ctl)', def: 'var(--def)' };
const pips = (k: string) => (k ? k.split('').map((c) => `{${c}}`).join('') : '{C}');

export function BrainstormView() {
  const { db } = useStore();
  const ui = useUI();
  const [mode, setMode] = useState<'colors' | 'class'>('colors');
  const [kind, setKind] = useState<DeckKind>('player');
  const [colors, setColors] = useState<string[]>(['W', 'U', 'R']);
  const [role, setRole] = useState<Axis>('def');
  const [tier, setTier] = useState<(typeof TIERS)[number]>('Medium');
  const [style, setStyle] = useState<'mix' | 'real' | 'invented'>('mix');
  const [gallery, setGallery] = useState(false);
  const [gq, setGq] = useState('');
  const [typeColors, setTypeColors] = useState<string[]>([]);
  /** a new search (not "More ideas") scrolls to its results when it finishes */
  const scrollNext = useRef(false);
  const results = useRef<HTMLDivElement>(null);
  const [gAll, setGAll] = useState(false);
  const [cls, setCls] = useState('');
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ideas, setIdeas] = useState<Idea[] | null>(null);
  const sess = useRef<Session | null>(null);
  const [left, setLeft] = useState(0);
  const [explore, setExplore] = useState<Awaited<ReturnType<typeof exploreClass>> | null>(null);
  const abort = useRef<AbortController | null>(null);
  const pool = useMemo(() => poolOf(db), [db]);
  const { scores } = useStore();
  const yours = (r: Axis) => db.decks.filter((d) => d.kind === 'player' && scores.get(d.id) && deckRole(scores.get(d.id)!).primary === r).map((d) => d.name);

  /** your decks whose main role is r and whose main job in it is this one */
  const jobDecks = (r: Axis, id: string) =>
    db.decks.filter((d) => d.kind === 'player' && scores.get(d.id) && deckRole(scores.get(d.id)!).primary === r && teamJobs(d.entries.map((e) => db.cards[e.key]).filter(Boolean), r).some((x) => x.job.id === id)).map((d) => d.name);
  useEffect(() => {
    if (busy || !scrollNext.current) return;
    if (!(ideas?.length || explore)) return;
    scrollNext.current = false;
    requestAnimationFrame(() => results.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }, [busy, ideas, explore]);
  const say = (l: string) => setLog((x) => [...x, l]);
  /** keep: continue the current run (More ideas) instead of cancelling it and starting over */
  async function go(fn: (signal: AbortSignal) => Promise<void>, keep = false) {
    let ac = abort.current;
    if (!keep || !ac || ac.signal.aborted) {
      abort.current?.abort();
      ac = new AbortController();
      abort.current = ac;
      setLog([]);
    }
    setBusy(true);
    setErr('');
    try {
      await fn(ac.signal);
    } catch (e: any) {
      if (e?.name !== 'AbortError') setErr(e?.message ?? String(e));
    } finally {
      if (abort.current === ac) setBusy(false);
    }
  }
  const runColors = (k = kind, cs = colorKey(colors), g: Goal = k === 'player' ? role : tier, only?: Theme) =>
    go(async (signal) => {
      scrollNext.current = true;
      setIdeas(null);
      sess.current = null;
      const r = await brainstorm({ kind: k, colors: cs, goal: g, db, settings: db.settings, only, style }, say, signal);
      sess.current = r;
      setIdeas([...r.ideas]);
      setLeft(r.left);
    });
  /** Build one theme in one color mix and show its cards (horde for a race, player deck for a class). */
  const buildOne = (th: Theme, cs: string, k: DeckKind, g: Goal) => {
    setMode('colors');
    setKind(k);
    setColors(cs.split(''));
    if (k === 'player') setRole(g as Axis);
    else setTier(g as (typeof TIERS)[number]);
    void runColors(k, cs, g, th);
  };
  const runClass = (text = cls) =>
    go(async (signal) => {
      scrollNext.current = true;
      setExplore(null);
      // colors picked with the buttons count as typed ("cats" + G W = "cats gw")
      if (typeColors.length && !parseColors(text).colors) text = `${text} ${typeColors.join('').toLowerCase()}`;
      const { colors: typed, rest } = parseColors(text);
      const ex = await exploreClass(rest || text, db, db.settings, say, signal);
      setExplore(ex);
      // colors typed too ("Boros goblins"): go straight to the cards
      if (typed) {
        const race = ex.theme.types.length > 0 && !ex.theme.types.some((t) => CLASSES.has(t)) && !ex.theme.invented;
        const fit = ex.fits.find((f) => f.colors === typed);
        const bestRole = fit ? [...AXES].sort((a, b) => fit.shares[b] - fit.shares[a])[0] : role;
        setTimeout(() => buildOne(ex.theme, typed, race ? 'horde' : 'player', race ? tier : bestRole), 0);
      }
    });

  const start = (idea: Idea) =>
    ui.startDeck({ name: idea.kind === 'horde' ? `Horde: ${plural(idea.type)}` : idea.type, kind: idea.kind, list: deckListFor(idea) });

  return (
    <div className="flex-1 overflow-auto">
      <div className="max-w-[1100px] mx-auto p-3 sm:p-5">
        <div className="flex items-end justify-between gap-3 flex-wrap">
          <div>
            <h2 className="font-display text-2xl font-semibold">Brainstorm</h2>
            <p className="text-mute text-[12.5px]">Deck ideas from Scryfall, scored with the same role model as your decks. It never suggests a type in colors you already have.</p>
          </div>
          <div className="flex rounded border border-line overflow-hidden h-8 text-[13px]">
            {(
              [
                ['colors', 'By colors & role'],
                ['class', 'By type'],
              ] as const
            ).map(([m, l]) => (
              <button key={m} className={'px-3 ' + (mode === m ? 'bg-raised text-ink' : 'text-mute hover:text-ink')} onClick={() => setMode(m)}>
                {l}
              </button>
            ))}
          </div>
        </div>

        {mode === 'colors' ? (
          <div className="mt-4 rounded-lg border border-line bg-surface p-4 grid gap-4">
            <Row label="Deck">
              {(['player', 'horde'] as DeckKind[]).map((k) => (
                <Chip key={k} on={kind === k} onClick={() => setKind(k)}>
                  {k === 'player' ? 'Player (a class)' : 'Horde (a race)'}
                </Chip>
              ))}
            </Row>
            <Row label="Colors">
              {COLORS.map((c) => (
                <button
                  key={c}
                  onClick={() => setColors((x) => (x.includes(c) ? x.filter((y) => y !== c) : [...x, c]))}
                  className="rounded-full p-1 border-2 transition-opacity"
                  style={{ borderColor: colors.includes(c) ? `var(--m${c})` : 'transparent', opacity: colors.includes(c) ? 1 : 0.35 }}
                  aria-pressed={colors.includes(c)}
                  aria-label={c}
                >
                  <ManaCost cost={`{${c}}`} size={26} />
                </button>
              ))}
              <span className="font-semibold ml-2">{colorName(colors)}</span>
            </Row>
            {kind === 'player' && (
              <Row label="Classes">
                {(
                  [
                    ['mix', 'Mix'],
                    ['real', 'Real classes'],
                    ['invented', 'Invented'],
                  ] as const
                ).map(([v, l]) => (
                  <Chip key={v} on={style === v} onClick={() => setStyle(v)} title={v === 'invented' ? 'MMO-style classes like Totemist or Chronomancer, each with its own mechanic' : undefined}>
                    {l}
                  </Chip>
                ))}
                <button className="text-[12px] text-mute underline decoration-dotted ml-1" onClick={() => setGallery((g) => !g)}>
                  {gallery ? 'Hide' : 'Browse'} all {CONCEPTS.length} invented classes
                </button>
              </Row>
            )}
            {kind === 'player' && gallery && (
              <div>
              <div className="flex items-center gap-2 flex-wrap mb-2">
                <input className="input flex-1 min-w-[180px]" value={gq} onChange={(e) => setGq(e.target.value)} placeholder="Search classes, games or mechanics (e.g. Yu-Gi-Oh, tokens, baker)" />
                <label className="flex items-center gap-1.5 text-[12px] text-mute cursor-pointer">
                  <input type="checkbox" className="accent-[var(--accent)]" checked={!gAll} onChange={(e) => setGAll(!e.target.checked)} />
                  Only {roleWord(role)} classes
                </label>
              </div>
              {ELEMENTS.length > 0 && (
                <details className="mb-2 text-[12px]" data-testid="element-colors">
                  <summary className="cursor-pointer text-mute">Elements and where they live on the color pie (from Scryfall art tags)</summary>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {ELEMENTS.filter((e) => e.home).map((e) => (
                      <a key={e.name} className="chip text-[11.5px] inline-flex items-center gap-1" href={`https://scryfall.com/search?q=${encodeURIComponent('art:' + e.name)}`} target="_blank" rel="noreferrer" title={`${e.n} cards tagged art:${e.name}`}>
                        {e.name} <ManaCost cost={pips(e.home)} size={11} />
                      </a>
                    ))}
                  </div>
                </details>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-[340px] overflow-auto pr-1" data-testid="class-gallery">
                {CONCEPTS.filter((c) => (gAll || !c.roles || c.roles.includes(role)) && (!gq.trim() || [c.name, c.from, c.blurb, c.angle, c.twist].join(' ').toLowerCase().includes(gq.trim().toLowerCase()))).map((c) => (
                  <button
                    key={c.name}
                    className="text-left rounded-md border border-line p-2 hover:border-[var(--accent)]"
                    onClick={() => {
                      setMode('class');
                      setCls(c.name);
                      void runClass(c.name);
                    }}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <b className="text-[13px]">{c.name}</b>
                      <span className="text-[10.5px] text-mute truncate">{c.from}</span>
                    </div>
                    <div className="text-[12px] text-mute">{c.blurb}</div>
                    <div className="text-[11.5px] mt-0.5" style={{ color: 'var(--accent)' }}>{c.angle}</div>
                    {c.twist && <div className="text-[11px] mt-0.5 text-mute italic">New: {c.twist.split(' — ')[0]}{c.lab ? ' 🧪' : ''}</div>}
                    {c.roles && (
                      <div className="text-[10.5px] mt-0.5 text-mute flex items-center gap-1.5">
                        {c.roles.map(roleWord).join(' · ')}
                        {CLASS_HOME[c.name] && <span className="inline-flex items-center gap-0.5">· home <ManaCost cost={pips(CLASS_HOME[c.name])} size={11} /></span>}
                      </div>
                    )}
                  </button>
                ))}
              </div>
              </div>
            )}
            <Row label={kind === 'player' ? 'Role' : 'Difficulty'}>
              {kind === 'player'
                ? ROLES.map((r) => (
                    <Chip key={r} on={role === r} onClick={() => setRole(r)} color={AXIS_COLOR[r]} title={AXIS_FULL[r]}>
                      {roleWord(r)}
                    </Chip>
                  ))
                : TIERS.map((t) => (
                    <Chip key={t} on={tier === t} onClick={() => setTier(t)}>
                      {t}
                    </Chip>
                  ))}
            </Row>
            {kind === 'player' && (
              <div className="rounded-md border p-3 text-[12.5px]" style={{ borderColor: AXIS_COLOR[role], background: `color-mix(in srgb, ${AXIS_COLOR[role]} 8%, transparent)` }} data-testid="role-blurb">
                <b style={{ color: AXIS_COLOR[role] }} title={AXIS_FULL[role]}>{roleWord(role)}</b> · {ROLE_INFO[role].line}
                <ul className="list-disc pl-5 mt-1.5 space-y-0.5">
                  {ROLE_INFO[role].traits.map((t) => <li key={t}>{t}</li>)}
                </ul>
                <div className="mt-2" data-testid="team-jobs">
                  <span className="label">What it does for the team</span>
                  <ul className="mt-1 space-y-0.5">
                    {JOBS.filter((j) => j.axis === role).map((j) => {
                      const who = jobDecks(role, j.id);
                      return (
                        <li key={j.id} title={j.line}>
                          <b>{j.label}</b>
                          <span className="text-mute"> · {who.length ? `your ${who.join(', ')}` : 'none of your decks yet'}</span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
                <p className="mt-1.5 text-mute">{ROLE_INFO[role].shape}{yours(role).length ? ` Yours: ${yours(role).join(', ')}.` : ''}</p>
                <button className="mt-1.5 underline decoration-dotted" style={{ color: AXIS_COLOR[role] }} onClick={() => ui.openRoles(role)}>See example cards →</button>
              </div>
            )}
            <div className="flex items-center gap-3 flex-wrap">
              <button className="btn btn-primary h-10 px-5" disabled={busy} onClick={() => runColors()}>
                {busy ? 'Thinking…' : `Brainstorm ${colorName(colors)} ${kind === 'player' ? roleWord(role) : tier + ' horde'}`}
              </button>
              <PoolNote pool={pool} colors={colorKey(colors)} />
            </div>
          </div>
        ) : (
          <form
            className="mt-4 rounded-lg border border-line bg-surface p-4 flex gap-2 flex-wrap items-center"
            onSubmit={(e) => {
              e.preventDefault();
              if (cls.trim()) void runClass();
            }}
          >
            <input className="input flex-1 min-w-[200px]" value={cls} onChange={(e) => setCls(e.target.value)} placeholder="A class, race or Pokémon type: Barbarian · cats · Gardener · electric · ice" />
            <button className="btn btn-primary h-9 px-5" disabled={busy || !cls.trim()}>
              {busy ? 'Thinking…' : typeColors.length ? `Build in ${colorName(typeColors)}` : 'Where does it fit?'}
            </button>
            <div className="w-full flex items-center gap-1.5 flex-wrap" data-testid="type-colors">
              <span className="label mr-1">Colors</span>
              {COLORS.map((c) => (
                <button
                  type="button"
                  key={c}
                  onClick={() => setTypeColors((x) => (x.includes(c) ? x.filter((y) => y !== c) : [...x, c]))}
                  className="rounded-full p-1 border-2 transition-opacity"
                  style={{ borderColor: typeColors.includes(c) ? `var(--m${c})` : 'transparent', opacity: typeColors.includes(c) ? 1 : 0.35 }}
                  aria-pressed={typeColors.includes(c)}
                  aria-label={c}
                >
                  <ManaCost cost={`{${c}}`} size={22} />
                </button>
              ))}
              <span className="text-[12px] text-mute ml-1">{typeColors.length ? `${colorName(typeColors)}: goes straight to the deck` : 'optional: leave empty to see every color mix it fits'}</span>
            </div>
          </form>
        )}

        {(busy || log.length > 0) && (
          <ol className="mt-4 text-[12.5px] text-mute space-y-0.5 font-mono" aria-live="polite">
            {log.map((l, i) => (
              <li key={i} className={i === log.length - 1 && busy ? 'text-ink' : ''}>
                {i === log.length - 1 && busy ? '› ' : '✓ '}
                {l}
              </li>
            ))}
          </ol>
        )}
        {err && <p className="mt-4" style={{ color: 'var(--atk)' }}>{err}</p>}
        <div ref={results} className="scroll-mt-3" />

        {mode === 'colors' && ideas && (
          <div className="mt-5 grid gap-4">
            {!ideas.length && <p className="text-mute">Nothing to suggest here. For a horde, the race needs tokens; for a deck, a few cards in these colors. Try another mix.</p>}
            {ideas.map((idea, i) =>
              idea.kit ? (
                <HordeCard key={idea.type + i} idea={idea} initial={tier} onStart={(built) => start({ ...idea, built })} />
              ) : (
                <IdeaCard key={idea.type + i} idea={idea} goal={kind === 'player' ? role : tier} onStart={() => start(idea)} />
              ),
            )}
            {left > 0 && (
              <button
                className="btn justify-self-center"
                disabled={busy}
                data-testid="more-ideas"
                onClick={() =>
                  go(async () => {
                    const s = sess.current;
                    if (!s) return;
                    await s.more(5);
                    setIdeas([...s.ideas]);
                    setLeft(s.left);
                  }, true)
                }
              >
                {busy ? 'Thinking…' : `More ideas (${left} more to explore)`}
              </button>
            )}
          </div>
        )}

        {mode === 'class' && explore && (
          <div className="mt-5">
            <h3 className="font-display text-xl mb-2">Where {plural(explore.type)} fit</h3>
            {explore.theme.invented && <p className="text-mute text-[12.5px] -mt-1 mb-2">Invented class{explore.theme.types.length ? `: ${explore.theme.types.map(plural).join(', ')}` : ', found by art, flavor text and rules text'}.</p>}
            {!explore.fits.length && <p className="text-mute">No color mix has 5 or more {plural(explore.type)}.</p>}
            <div className="grid gap-2">
              {explore.fits.map((f) => (
                <ClassRow
                  key={f.colors}
                  f={f}
                  isRace={explore.theme.types.length > 0 && !explore.theme.types.some((t) => CLASSES.has(t)) && !explore.theme.invented}
                  onBrainstorm={(r) => buildOne(explore.theme, f.colors, 'player', r)}
                  onHorde={() => buildOne(explore.theme, f.colors, 'horde', tier)}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <span className="label w-20 shrink-0">{label}</span>
      {children}
    </div>
  );
}

function Chip({ on, onClick, color, title, children }: { on: boolean; onClick: () => void; color?: string; title?: string; children: React.ReactNode }) {
  return (
    <button
      title={title}
      onClick={onClick}
      className="h-8 px-3 rounded border text-[13px]"
      style={{ borderColor: on ? color ?? 'var(--accent)' : 'var(--line)', background: on ? `color-mix(in srgb, ${color ?? 'var(--accent)'} 22%, transparent)` : 'transparent', color: on ? 'var(--ink)' : 'var(--mute)' }}
      aria-pressed={on}
    >
      {children}
    </button>
  );
}

function PoolNote({ pool, colors }: { pool: ReturnType<typeof poolOf>; colors: string }) {
  const here = pool.filter((p) => p.colors === colors);
  if (!here.length) return <span className="text-mute text-[12px]">You have no {colorName(colors)} decks yet.</span>;
  return <span className="text-mute text-[12px]">Skipping what you have: {here.map((p) => p.deck).join(', ')}</span>;
}

function SharesBar({ shares }: { shares: Record<Axis, number> }) {
  return (
    <div>
      <div className="flex h-2 rounded overflow-hidden">
        {AXES.map((a) => (
          <div key={a} style={{ width: `${shares[a]}%`, background: AXIS_COLOR[a] }} />
        ))}
      </div>
      <div className="flex justify-between text-[11px] mt-1 font-mono">
        {AXES.map((a) => (
          <span key={a} style={{ color: AXIS_COLOR[a] }}>
            {roleWord(a)} {shares[a]}
          </span>
        ))}
      </div>
    </div>
  );
}

function IdeaCard({ idea, goal, onStart }: { idea: Idea; goal: Goal; onStart: () => void }) {
  const cmd = idea.commander;
  return (
    <div className="rounded-lg border border-line bg-surface p-4 grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-4" data-testid="idea">
      {cmd ? (
        <a href={cmd.scryfallUri} target="_blank" rel="noreferrer" {...hoverProps(cmd)} className="block justify-self-center sm:justify-self-start">
          <img src={cmd.imageNormal ?? cmd.imageSmall} width={180} className="rounded-[4.75%/3.5%]" alt={cmd.name} />
        </a>
      ) : (
        <div className="grid grid-cols-2 gap-1 content-start">
          {idea.cards.slice(0, 4).map((c) => (
            <CardTile key={c.key} card={c} width={88} />
          ))}
        </div>
      )}
      <div className="min-w-0">
        <div className="flex items-baseline gap-2 flex-wrap">
          <h3 className="font-display text-xl font-semibold">{plural(idea.type)}</h3>
          {idea.from && <span className="chip text-[11px]">{idea.from}</span>}
          {idea.home && (
            <span className="text-[11.5px] text-mute inline-flex items-center gap-1" title="Where Magic prints this class's mechanic and art most, counted from Scryfall">
              home <ManaCost cost={pips(idea.home)} size={13} />
            </span>
          )}
          <ManaCost cost={pips(idea.colors)} size={16} />
          <span className="text-mute text-[12.5px]">{colorName(idea.colors)}</span>
          {idea.horde && (
            <span className="text-[12px] rounded px-1.5 bg-raised">
              {idea.horde.tier} · {idea.horde.score.toFixed(1)}
            </span>
          )}
        </div>
        {cmd && (
          <p className="text-[13px] mt-0.5">
            Commander: <b>{cmd.name}</b>
            {idea.similarLegend && <span className="text-mute"> (no {idea.type} legend in these colors, so this is the closest to retype)</span>}
            {idea.closeLegend && !idea.similarLegend && <span className="text-mute"> (close: needs a color added)</span>}
          </p>
        )}
        {idea.shares && (
          <div className="mt-3 max-w-[420px]">
            <SharesBar shares={idea.shares} />
          </div>
        )}
        <ul className="mt-3 text-[12.5px] flex flex-wrap gap-1.5">
          {idea.why.map((w) => (
            <li key={w} className="rounded bg-raised px-2 py-0.5">
              {w}
            </li>
          ))}
        </ul>
        {idea.job && (
          <p className="mt-2 text-[13px]" data-testid="job">
            <span className="label mr-1.5">For the team</span>
            <b>{idea.job.label}</b>
            <span className="text-mute"> · {idea.job.line} ({idea.job.n} cards do it{idea.job.fresh ? '; none of your decks do this yet' : ''})</span>
          </p>
        )}
        {idea.angle && (
          <p className="mt-2 text-[13px]">
            <span className="label mr-1.5">Angle</span>
            <span style={{ color: 'var(--accent)' }}>{idea.angle}</span>
          </p>
        )}
        {idea.twist && (
          <div className="mt-3 rounded-md border p-2.5 text-[12.5px]" style={{ borderColor: 'var(--accent)', background: 'color-mix(in srgb, var(--accent) 7%, transparent)' }} data-testid="twist">
            <span className="label" style={{ color: 'var(--accent)' }}>New mechanic idea</span>
            <p className="mt-1">
              <b>{idea.twist.split(' — ')[0]}</b>
              {idea.twist.includes(' — ') && <span className="italic text-mute"> — {idea.twist.split(' — ').slice(1).join(' — ')}</span>}
            </p>
            {idea.lab && <p className="mt-1.5 text-[11.5px] text-mute">🧪 Design lab: {idea.lab}</p>}
          </div>
        )}
        {idea.find && idea.find.length > 0 && (
          <div className="mt-3 text-[12.5px]" data-testid="find-more">
            <span className="label">Find more on Scryfall</span>
            <span className="text-mute text-[11.5px]"> · about 16 cards here to start; the rest is yours to dig up</span>
            <ul className="mt-1 space-y-1">
              {idea.find.map((f) => (
                <li key={f.q} className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-[10.5px] uppercase tracking-wide text-mute w-[62px] shrink-0">{f.kind}</span>
                  <a className="underline decoration-dotted" href={`https://scryfall.com/search?q=${encodeURIComponent(f.q)}&order=edhrec`} target="_blank" rel="noreferrer">{f.label}</a>
                  <code className="text-[11px] text-mute font-mono break-all">{f.q}</code>
                </li>
              ))}
            </ul>
          </div>
        )}
        {idea.yours && idea.yours.length > 0 && (
          <div className="mt-3 text-[12.5px]">
            <span className="label">Make it yours</span>
            <ul className="list-disc pl-5 mt-1 space-y-0.5">
              {idea.yours.map((t) => <li key={t}>{t}</li>)}
            </ul>
          </div>
        )}
        {idea.tweaks.length > 0 && (
          <div className="mt-3 text-[12.5px]">
            <span className="label">Tweaks</span>
            <ul className="list-disc pl-5 mt-1 space-y-0.5">
              {idea.tweaks.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </div>
        )}
        {idea.others.length > 0 && (
          <p className="text-[12px] text-mute mt-2">
            Other legends:{' '}
            {idea.others.map((o, i) => (
              <span key={o.key}>
                {i ? ', ' : ''}
                <a href={o.scryfallUri} target="_blank" rel="noreferrer" className="underline decoration-dotted" {...hoverProps(o)}>
                  {o.name}
                </a>
              </span>
            ))}
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {[...idea.cards.filter((c) => idea.swaps?.[c.name]), ...idea.cards.filter((c) => !idea.swaps?.[c.name])].slice(0, 16).map((c) => (
            <a key={c.key} href={c.scryfallUri} target="_blank" rel="noreferrer" {...hoverProps(c)} className="shrink-0 relative">
              <img src={c.imageSmall} width={70} className="rounded-[4.75%/3.5%]" alt={c.name} loading="lazy" />
              {idea.swaps?.[c.name] && <SwapBadge to={idea.swaps[c.name]} />}
            </a>
          ))}
        </div>
        {idea.lands && idea.lands.length > 0 && (
          <p className="mt-2 text-[12.5px]" data-testid="lands">
            <span className="label mr-1.5">{idea.lands.reduce((n, l) => n + l.qty, 0)} lands</span>
            {idea.lands.map((l, i) => (
              <span key={l.name}>
                {i ? ' · ' : ''}
                {l.card ? (
                  <a className="underline decoration-dotted" href={l.card.scryfallUri} target="_blank" rel="noreferrer" {...hoverProps(l.card)}>
                    {l.name}
                  </a>
                ) : (
                  `${l.qty} ${l.name}`
                )}
                {l.why && <span className="text-mute"> ({l.why})</span>}
              </span>
            ))}
          </p>
        )}
        <div className="mt-3 flex items-center gap-3">
          <button className="btn" onClick={onStart}>
            Start this deck
          </button>
          <span className="text-mute text-[11.5px]">Opens a draft list with {idea.commander ? 'the commander, ' : ''}these cards{idea.lands?.length ? ' and the lands' : ''} to trim and fill.</span>
        </div>
      </div>
    </div>
  );
}

const TIER_COLOR: Record<string, string> = { Easy: 'var(--sup)', Medium: 'var(--def)', Hard: 'var(--accent)', Brutal: 'var(--atk)' };

/** A horde idea: pick a difficulty and the tokens, creatures and spells re-tune to it. */
function HordeCard({ idea, initial, onStart }: { idea: Idea; initial: Tier; onStart: (b: NonNullable<Idea['built']>) => void }) {
  const { db } = useStore();
  const [t, setT] = useState<Tier>(initial);
  const built = useMemo(() => (t === initial && idea.built ? idea.built : buildHorde(idea.kit!, t, db.settings)), [t, idea, initial, db.settings]);
  const h = built.horde;
  const changes = useMemo(() => (t !== initial && idea.built ? hordeChanges(idea.built, built, initial) : []), [t, initial, idea.built, built]);
  const levers = useMemo(() => hordeLevers(built, idea.kit!, db.settings), [built, idea.kit, db.settings]);
  const boss = useMemo(() => hordeBoss(idea.kit!), [idea.kit]);
  const strip = (xs: { card: import('../lib/types').Card; qty: number; swap?: string }[]) => (
    <div className="flex flex-wrap gap-1.5 mt-1">
      {xs.map((x) => (
        <a key={x.card.key} href={x.card.scryfallUri} target="_blank" rel="noreferrer" {...hoverProps(x.card)} className="shrink-0 relative">
          <img src={x.card.imageSmall} width={70} className="rounded-[4.75%/3.5%]" alt={x.card.name} loading="lazy" />
          {x.qty > 1 && <span className="absolute top-0.5 right-0.5 rounded bg-black/80 text-[10.5px] px-1 font-mono">×{x.qty}</span>}
          {'swap' in x && x.swap && <SwapBadge to={x.swap as string} />}
        </a>
      ))}
    </div>
  );
  return (
    <div className="rounded-lg border border-line bg-surface p-4" data-testid="idea">
      <div className="flex items-baseline gap-2 flex-wrap">
        <h3 className="font-display text-xl font-semibold">Horde: {plural(idea.type)}</h3>
        <ManaCost cost={pips(idea.colors)} size={16} />
        <span className="text-[12px] rounded px-1.5" style={{ color: TIER_COLOR[h.tier], background: `color-mix(in srgb, ${TIER_COLOR[h.tier]} 16%, transparent)` }}>
          {h.tier} · {h.score.toFixed(2)}
        </span>
        <span className="text-mute text-[12px]">avg {h.avgPower.toFixed(1)}/{h.avgToughness.toFixed(1)} · evasive {h.evasivePower.toFixed(2)}</span>
      </div>
      <div className="flex gap-1.5 mt-2" role="group" aria-label="Difficulty">
        {(['Easy', 'Medium', 'Hard', 'Brutal'] as Tier[]).map((x) => (
          <Chip key={x} on={t === x} onClick={() => setT(x)} color={TIER_COLOR[x]}>{x}</Chip>
        ))}
      </div>
      {h.tier !== t && <p className="text-[12px] mt-1.5" style={{ color: 'var(--accent)' }}>Its tokens can't quite reach {t}; this is as close as it gets.</p>}
      {changes.length > 0 && (
        <div className="mt-2 rounded-md border p-2.5 text-[12.5px]" style={{ borderColor: TIER_COLOR[t] }} data-testid="tier-changes">
          <span className="label" style={{ color: TIER_COLOR[t] }}>What changed from {initial} to {t}</span>
          <ul className="list-disc pl-5 mt-1 space-y-0.5">{changes.map((c) => <li key={c}>{c}</li>)}</ul>
        </div>
      )}
      <ul className="mt-2 text-[12.5px] flex flex-wrap gap-1.5">
        {idea.why.map((w) => <li key={w} className="rounded bg-raised px-2 py-0.5">{w}</li>)}
      </ul>
      {idea.angle && (
        <p className="mt-2 text-[13px]">
          <span className="label mr-1.5">The horde’s trick</span>
          <span style={{ color: 'var(--accent)' }}>{idea.angle}</span>
        </p>
      )}
      {boss && (
        <p className="mt-2 text-[13px]" data-testid="boss">
          <span className="label mr-1.5">Boss</span>
          <a className="underline decoration-dotted" href={boss.scryfallUri} target="_blank" rel="noreferrer" {...hoverProps(boss)}>{boss.name}</a>
          <span className="text-mute"> ({boss.power}/{boss.toughness}) · {BOSS_RULE[t]}</span>
        </p>
      )}
      {levers.length > 0 && (
        <div className="mt-3 grid sm:grid-cols-2 gap-3 text-[12.5px]" data-testid="levers">
          {(['harder', 'easier'] as const).map((dir) => (
            <div key={dir}>
              <span className="label">A bit {dir}</span>
              <ul className="list-disc pl-5 mt-1 space-y-0.5">
                {levers.filter((l) => l.dir === dir).map((l) => (
                  <li key={l.text}>
                    {l.text}
                    {l.delta ? <span className="text-mute font-mono"> {l.delta > 0 ? '+' : ''}{l.delta.toFixed(2)}</span> : <span className="text-mute"> (feel, not score)</span>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      <div className="mt-3">
        <span className="label">60 tokens</span>
        <div className="text-[13px] mt-0.5">{built.tokens.map((x) => `${x.qty} × ${x.card.power}/${x.card.toughness} ${x.card.name}${x.card.keywords.length ? ' (' + x.card.keywords.join(', ') + ')' : ''}`).join(' · ')}</div>
        {strip(built.tokens)}
      </div>
      <div className="mt-2">
        <span className="label">{built.creatures.reduce((s, x) => s + x.qty, 0)} creatures</span>
        {strip(built.creatures)}
      </div>
      <div className="mt-2">
        <span className="label">{built.spells.reduce((s, x) => s + x.qty, 0)} spells · hit everyone, no targets or choices</span>
        {strip(built.spells)}
      </div>
      {idea.find && idea.find.length > 0 && (
        <div className="mt-3 text-[12.5px]" data-testid="find-more">
          <span className="label">Find more on Scryfall</span>
          <ul className="mt-1 space-y-1">
            {idea.find.map((f) => (
              <li key={f.q} className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-[10.5px] uppercase tracking-wide text-mute w-[62px] shrink-0">{f.kind}</span>
                <a className="underline decoration-dotted" href={`https://scryfall.com/search?q=${encodeURIComponent(f.q)}&order=edhrec`} target="_blank" rel="noreferrer">{f.label}</a>
                <code className="text-[11px] text-mute font-mono break-all">{f.q}</code>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-3 flex items-center gap-3">
        <button className="btn" onClick={() => onStart(built)}>Start this horde</button>
        <span className="text-mute text-[11.5px]">Opens the 100-card list at {t} to trim and swap.</span>
      </div>
    </div>
  );
}

/** Pokémon-style element badges. */
function Elements({ list }: { list?: { name: string; color: string; share: number }[] }) {
  if (!list?.length) return null;
  return (
    <span className="inline-flex gap-1">
      {list.map((e) => (
        <span key={e.name} className="text-[10.5px] font-semibold uppercase tracking-wide rounded-full px-2 py-0.5" style={{ background: e.color, color: '#1a1a1a' }} title={`${Math.round(e.share * 100)}% of the cards`}>
          {e.name}
        </span>
      ))}
    </span>
  );
}

function SwapBadge({ to }: { to: string }) {
  return (
    <span className="absolute bottom-0.5 left-0.5 right-0.5 rounded bg-black/85 text-[10px] px-1 flex items-center justify-center gap-1" title={`Suggested color swap to ${to}`}>
      swap → <ManaCost cost={`{${to}}`} size={11} />
    </span>
  );
}

function ClassRow({ f, isRace, onBrainstorm, onHorde }: { f: ClassFit; isRace: boolean; onBrainstorm: (r: Axis) => void; onHorde: () => void }) {
  const best = [...AXES].sort((a, b) => f.shares[b] - f.shares[a]);
  return (
    <div className="rounded-lg border border-line bg-surface p-3 grid grid-cols-1 md:grid-cols-[170px_1fr_260px] gap-3 items-center" data-testid="class-fit">
      <div>
        <div className="flex items-center gap-2">
          <ManaCost cost={pips(f.colors)} size={16} />
          <b>{colorName(f.colors)}</b>
        </div>
        <div className="text-mute text-[12px]">{f.members} members{f.balance != null && f.colors.length > 1 && f.balance < 0.35 ? ' · lopsided, needs swaps' : ''}{f.taken ? ` · you have this: ${f.taken}` : ''}</div>
      </div>
      <div>
        <SharesBar shares={f.shares} />
        {f.legend && (
          <div className="text-[12px] text-mute mt-1">
            Legend:{' '}
            <a href={f.legend.scryfallUri} target="_blank" rel="noreferrer" className="underline decoration-dotted text-ink" {...hoverProps(f.legend)}>
              {f.legend.name}
            </a>
            {f.legendIsClose ? ' (fewer colors)' : ''}
          </div>
        )}
      </div>
      <div className="flex gap-1.5 flex-wrap md:justify-end">
        {isRace && (
          <button className="btn btn-primary" onClick={onHorde}>
            Build horde
          </button>
        )}
        {best.slice(0, isRace ? 1 : 2).map((a) => (
          <button key={a} className="btn" onClick={() => onBrainstorm(a)} style={{ borderColor: AXIS_COLOR[a] }}>
            {roleWord(a)} deck
          </button>
        ))}
      </div>
    </div>
  );
}
