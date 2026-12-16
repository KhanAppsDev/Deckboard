import { useMemo } from 'react';
import { Drawer } from 'vaul';
import type { Axis } from '../lib/types';
import { AXES, AXIS_LABEL } from '../lib/types';
import { useStore } from '../lib/store';
import { useUI } from '../lib/ui';
import { TAGS, autoTags, cardAxisScore, cardTags, deckRole } from '../lib/analysis';
import { CurveChart, HordeMeter, MiniRadar } from './charts';
import { CoverSection } from './HowToPlay';
import { CardChanges, DeckChanges } from './Changes';
import { AxisExplain, RoleScores } from './RoleScores';
import { CardFace, ManaCost, OracleText, hoverProps } from './bits';
import { buildRows, RoleBadge } from './Board';
import { showsScan } from '../lib/cardutil';
import { mainRole } from '../lib/sort';

function Side({ open, onClose, children, width = 520 }: { open: boolean; onClose: () => void; children: React.ReactNode; width?: number }) {
  return (
    <Drawer.Root open={open} onOpenChange={(o) => !o && onClose()} direction="right">
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 bg-black/50 z-40" />
        <Drawer.Content className="fixed right-0 top-0 bottom-0 z-50 flex outline-none" style={{ width: `min(${width}px, 96vw)` }}>
          <div className="flex-1 bg-surface border-l border-line overflow-y-auto">{children}</div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

const AXIS_COLOR: Record<Axis, string> = { atk: 'var(--atk)', sup: 'var(--sup)', ctl: 'var(--ctl)', def: 'var(--def)' };

export function DeckDrawer({ deckId, onClose }: { deckId: string | null; onClose: () => void }) {
  const { db, stats, scores, patchDeck, readOnly } = useStore();
  const { editDeckList, openCard, importPdf, openRoles } = useUI();
  const deck = db.decks.find((d) => d.id === deckId);
  const st = deck ? stats.get(deck.id) : undefined;
  const sc = deck ? scores.get(deck.id) : undefined;
  const rows = useMemo(() => (deck ? buildRows(deck, db) : []), [deck, db]);
  const topBy = (a: Axis) =>
    rows
      .filter((r) => r.axis[a] > 0)
      .sort((x, y) => y.axis[a] - x.axis[a])
      .slice(0, 6);

  return (
    <Side open={!!deck} onClose={onClose} width={620}>
      {deck && st && sc && (
        <div className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <Drawer.Title className="font-display text-2xl font-semibold leading-tight">{deck.name}</Drawer.Title>
              {deck.kind === 'player' && <div className="mt-1 flex items-center gap-2"><RoleBadge sc={sc} big /><button className="text-[11.5px] text-mute underline decoration-dotted" onClick={() => openRoles(deckRole(sc).primary)}>What's this?</button></div>}
              <Drawer.Description className="text-mute text-[12px] mt-0.5">
                {deck.kind === 'horde' ? 'Horde' : 'Player'} deck · {st.total} cards · avg mana value {st.avgMv.toFixed(2)}
              </Drawer.Description>
            </div>
            <div className="flex gap-1.5">
              {!readOnly && <button className="btn" onClick={() => importPdf(deck.id)} title="Read your edited cards from a proxy PDF">Import PDF</button>}
              {!readOnly && <button className="btn" onClick={() => editDeckList(deck.id)}>Edit list</button>}
              <button className="btn btn-ghost" onClick={onClose} aria-label="Close">✕</button>
            </div>
          </div>

          {deck.kind === 'horde' && <CoverSection deck={deck} />}
          <DeckChanges deck={deck} />
          {deck.kind === 'horde' ? (
            <section className="mt-5 rounded-md border border-line bg-bg p-4">
              <div className="label mb-2">Horde difficulty</div>
              <HordeMeter st={st} />
              <p className="text-[11.5px] text-mute mt-3">
                Difficulty = average power ({st.horde!.avgPower.toFixed(2)}) + {db.settings.hordeToughnessWeight} × average toughness ({st.horde!.avgToughness.toFixed(2)}) + {db.settings.hordeEvasionWeight} × evasive power ({st.horde!.evasivePower.toFixed(2)}).
                Evasive power is the power on creatures that get past your blockers — flying, menace, can't be blocked, trample, double strike count fully; deathtouch ¾; first strike ½ — averaged over all creatures.
                Tiers: under 2.5 Easy · under 5 Medium · under 7.75 Hard · Brutal above.
              </p>
              {Object.keys(st.evasionBreakdown).length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-3">
                  {Object.entries(st.evasionBreakdown).map(([k, v]) => (
                    <span key={k} className="chip text-ink capitalize">{k} <b className="font-mono">{v}</b></span>
                  ))}
                </div>
              )}
            </section>
          ) : (
            <section className="mt-5 grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-5 items-center justify-items-center sm:justify-items-stretch rounded-md border border-line bg-bg p-4">
              <MiniRadar s={sc} size={180} fit />
              <RoleScores s={sc} st={st} big />
            </section>
          )}

          <section className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              ['Creatures', st.creatures],
              ['Attackers', st.attackers],
              ['Instants', st.instants],
              ['Sorceries', st.sorceries],
              ['Non-creature permanents', st.noncreaturePerms],
              ['Artifacts', st.artifacts],
              ['Enchantments', st.enchantments],
              ['Lands', st.lands],
              ['Avg power', st.avgPower.toFixed(2)],
              ['Avg toughness', st.avgToughness.toFixed(2)],
              ['Evasive', st.evasive],
              ['Tokens', st.tokens],
            ].map(([k, v]) => (
              <div key={k as string} className="rounded border border-line bg-bg px-2.5 py-2">
                <div className="font-mono text-lg leading-6 tabular">{v}</div>
                <div className="text-[10.5px] text-mute leading-tight">{k}</div>
              </div>
            ))}
          </section>

          <section className="mt-5">
            <div className="label mb-1">Mana curve (non-land)</div>
            <CurveChart st={st} />
          </section>

          <section className="mt-5">
            <div className="label mb-1">Color pips</div>
            <div className="flex h-2.5 rounded-sm overflow-hidden bg-bg">
              {Object.entries(st.colors).map(([c, n]) => n > 0 && <div key={c} style={{ flex: n, background: `var(--m${c === 'C' ? 'C' : c})` }} title={`${c}: ${n}`} />)}
            </div>
          </section>

          {deck.kind === 'player' && (
            <section className="mt-6">
              <div className="label mb-2">How the 100 points were earned</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {AXES.map((a) => (
                  <div key={a} className="rounded-md border border-line bg-bg p-3">
                    <AxisExplain st={st} a={a} share={sc[a]} limit={8} />
                    <ul className="mt-2 border-t border-line pt-1.5">
                      {topBy(a).map((r) => (
                        <li key={r.entry.key}>
                          <button onClick={() => openCard(r.card.key, deck.id)} {...hoverProps(r.card)} className="w-full flex justify-between gap-2 text-left text-[12px] py-0.5 hover:text-accent">
                            <span className="truncate">{r.card.name}</span>
                            <span className="font-mono text-mute text-[11px]">{r.axis[a].toFixed(1)}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="mt-6">
            <div className="label mb-1.5">Role tags in this deck</div>
            <div className="flex flex-wrap gap-1.5">
              {TAGS.filter((t) => st.tagCounts[t.id]).map((t) => (
                <span key={t.id} className="chip text-ink" style={{ borderColor: `color-mix(in srgb, ${AXIS_COLOR[t.axis]} 50%, var(--line))` }}>
                  {t.label} <b className="font-mono">{st.tagCounts[t.id]}</b>
                </span>
              ))}
            </div>
          </section>

          {readOnly ? (
            deck.notes && (
              <section className="mt-6">
                <div className="label">Notes</div>
                <p className="mt-1 text-[13px] whitespace-pre-wrap">{deck.notes}</p>
              </section>
            )
          ) : (
            <section className="mt-6">
              <label className="label" htmlFor="deck-notes">Notes</label>
              <textarea id="deck-notes" className="textarea font-sans text-[13px] h-24 mt-1" defaultValue={deck.notes ?? ''} onBlur={(e) => patchDeck(deck.id, { notes: e.target.value })} />
            </section>
          )}
        </div>
      )}
    </Side>
  );
}

export function CardDrawer({ cardKey, onClose }: { cardKey: string | null; onClose: () => void }) {
  const { db, setOverride, refreshCards, revertCard, readOnly } = useStore();
  const { editCustom, openDeck } = useUI();
  const card = cardKey ? db.cards[cardKey] : undefined;
  const ov = (card && db.overrides[card.key]) ?? { add: [], remove: [] };
  const auto = card ? autoTags(card) : [];
  const tags = card ? cardTags(card, ov) : [];
  const axis = card ? cardAxisScore(card, tags, db.settings.tagWeights) : null;
  const decksWith = card ? db.decks.filter((d) => d.entries.some((e) => e.key === card.key)) : [];

  function toggle(id: string) {
    if (!card) return;
    const on = tags.includes(id);
    const isAuto = auto.includes(id);
    let add = ov.add.filter((x) => x !== id);
    let remove = ov.remove.filter((x) => x !== id);
    if (on) {
      if (isAuto) remove = [...remove, id];
    } else if (!isAuto) add = [...add, id];
    setOverride(card.key, { add, remove });
  }

  return (
    <Side open={!!card} onClose={onClose} width={560}>
      {card && axis && (
        <div className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <Drawer.Title className="font-display text-2xl font-semibold leading-tight flex items-center gap-2 flex-wrap">
                {card.name} <ManaCost cost={card.manaCost} size={16} />
              </Drawer.Title>
              <Drawer.Description className="text-mute text-[12px] mt-0.5">
                {card.typeLine}
                {card.edited ? ' · edited by you' : card.isCustom ? (card.isToken ? ' · token' : ' · custom card') : card.isToken ? ' · token' : ''}
                {card.set ? ` · ${card.set.toUpperCase()}${card.cn ? ' #' + card.cn : ''}` : ''}
              </Drawer.Description>
            </div>
            <button className="btn btn-ghost" onClick={onClose} aria-label="Close">✕</button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[220px_1fr] gap-5 mt-4">
            <div>
              {showsScan(card) ? (
                <img src={card.imageNormal ?? card.imageSmall} width={220} className="rounded-[4.75%/3.5%]" alt={card.name} />
              ) : (
                <CardFace card={card} width={220} />
              )}
              <div className="flex flex-col gap-1.5 mt-3">
                {!readOnly && (
                  <button className="btn btn-primary justify-center" onClick={() => editCustom(card, card.key)}>
                    Edit card
                  </button>
                )}
                {card.edited && !readOnly && (
                  <button className="btn justify-center" onClick={() => revertCard(card.key)} title="Throw away your changes">
                    Revert to Scryfall version
                  </button>
                )}
                {!card.isCustom && !readOnly && <button className="btn justify-center" onClick={() => refreshCards([card.key])}>Refresh from Scryfall</button>}
                {card.scryfallUri && (
                  <a className="btn justify-center" href={card.scryfallUri} target="_blank" rel="noreferrer">Open on Scryfall ↗</a>
                )}
              </div>
            </div>
            <div className="min-w-0">
              <OracleText text={card.oracle || '—'} className="text-[13px]" />
              {(card.power != null || card.loyalty) && (
                <div className="mt-2 font-mono text-[13px]">
                  {card.power != null && `${card.power}/${card.toughness}`} {card.loyalty && `Loyalty ${card.loyalty}`}
                </div>
              )}
              <div className="mt-4 rounded-md border border-line bg-bg p-3">
                <div className="flex justify-between items-baseline mb-2">
                  <span className="label">Role contribution</span>
                  <span className="text-[11px] text-mute">main role: {mainRole({ entry: { key: card.key, name: card.name, qty: 1, section: 'main' }, card, tags, axis })}</span>
                </div>
                {AXES.map((a) => (
                  <div key={a} className="flex items-center gap-2 text-[12px]">
                    <span className="w-24 text-mute">{AXIS_LABEL[a]}</span>
                    <div className="flex-1 h-1.5 bg-surface rounded-sm overflow-hidden">
                      <div className="h-full" style={{ width: `${Math.min(100, axis[a] * 15)}%`, background: AXIS_COLOR[a] }} />
                    </div>
                    <span className="w-8 text-right font-mono">{axis[a].toFixed(1)}</span>
                  </div>
                ))}
              </div>
              <CardChanges card={card} />
              <div className="mt-4">
                <div className="label mb-1.5">{readOnly ? 'Tags' : 'Tags · click to fix'}</div>
                {AXES.map((a) => (
                  <div key={a} className="flex flex-wrap gap-1 mb-1.5">
                    {TAGS.filter((t) => t.axis === a).map((t) => {
                      const on = tags.includes(t.id);
                      const manual = ov.add.includes(t.id) || ov.remove.includes(t.id);
                      return (
                        <button
                          key={t.id}
                          onClick={() => !readOnly && toggle(t.id)}
                          disabled={readOnly}
                          className="chip transition-colors"
                          title={manual ? 'Changed by you' : auto.includes(t.id) ? 'Detected automatically' : 'Not detected'}
                          style={on ? { color: 'var(--ink)', borderColor: AXIS_COLOR[a], background: `color-mix(in srgb, ${AXIS_COLOR[a]} 18%, transparent)` } : { opacity: 0.6 }}
                        >
                          {t.label}
                          {manual && <span className="text-accent">•</span>}
                        </button>
                      );
                    })}
                  </div>
                ))}
                {(ov.add.length > 0 || ov.remove.length > 0) && (
                  <button className="text-[11.5px] text-mute hover:text-accent mt-1" onClick={() => setOverride(card.key, { add: [], remove: [] })}>
                    Reset to automatic tags
                  </button>
                )}
              </div>
              <div className="mt-4">
                <div className="label mb-1">In decks</div>
                <div className="flex flex-wrap gap-1.5">
                  {decksWith.map((d) => (
                    <button key={d.id} className="chip text-ink hover:border-accent" onClick={() => openDeck(d.id)}>
                      {d.name} <b className="font-mono">×{d.entries.filter((e) => e.key === card.key).reduce((s, e) => s + e.qty, 0)}</b>
                    </button>
                  ))}
                  {!decksWith.length && <span className="text-mute text-[12px]">None</span>}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </Side>
  );
}
