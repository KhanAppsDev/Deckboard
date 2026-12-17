import * as Tooltip from '@radix-ui/react-tooltip';
import type { Axis } from '../lib/types';
import { AXES, AXIS_FULL, AXIS_LABEL } from '../lib/types';
import { AXIS_BASELINE, BODY_W, POWER_W, TAG_BY_ID, TOUGH_W, type DeckStats } from '../lib/analysis';

export const AXIS_COLOR: Record<Axis, string> = { atk: 'var(--atk)', sup: 'var(--sup)', ctl: 'var(--ctl)', def: 'var(--def)' };
const SHORT: Record<Axis, string> = { atk: 'ATK', sup: 'SUP', ctl: 'SWP', def: 'DEF' };

const STAT_LABEL: Record<string, string> = {
  __power: `Creature power (×${POWER_W} each)`,
  __toughness: `Creature toughness (×${TOUGH_W} each)`,
  __bodies: `Creature count (+${BODY_W} each)`,
};

export function contributors(st: DeckStats, a: Axis) {
  return Object.entries(st.contrib[a])
    .filter(([, v]) => v > 0.005)
    .sort((x, y) => y[1] - x[1])
    .map(([k, v]) => ({
      key: k,
      label: STAT_LABEL[k] ?? TAG_BY_ID[k]?.label ?? k,
      cards: k.startsWith('__') ? null : st.contribCards[k] ?? 0,
      points: v,
    }));
}

/** Explanation shown on hover (desktop) and in the deck panel. */
export function AxisExplain({ st, a, share, limit = 6 }: { st: DeckStats; a: Axis; share: number; limit?: number }) {
  const rows = contributors(st, a);
  const raw = st.raw[a];
  return (
    <div className="text-[12px] leading-snug">
      <div className="font-semibold" style={{ color: AXIS_COLOR[a] }}>
        {AXIS_FULL[a].split(':')[0]} {share} <span className="text-mute font-normal">of this deck's 100 points{a === 'ctl' ? ' · clears the extra mobs' : ''}</span>
      </div>
      {rows.length ? (
        <table className="w-full mt-1.5 tabular">
          <tbody>
            {rows.slice(0, limit).map((r) => (
              <tr key={r.key}>
                <td className="pr-2 py-[1px]">
                  {r.label}
                  {r.cards != null && <span className="text-mute"> · {r.cards} card{r.cards === 1 ? '' : 's'}</span>}
                </td>
                <td className="text-right font-mono">+{r.points.toFixed(1)}</td>
              </tr>
            ))}
            {rows.length > limit && (
              <tr>
                <td className="text-mute py-[1px]">{rows.length - limit} more</td>
                <td className="text-right font-mono text-mute">+{rows.slice(limit).reduce((s, r) => s + r.points, 0).toFixed(1)}</td>
              </tr>
            )}
          </tbody>
        </table>
      ) : (
        <p className="text-mute mt-1">Nothing in this deck scores here.</p>
      )}
      <p className="text-mute mt-1.5 text-[11px]">
        Raw {raw.toFixed(1)} points per 10 non-land cards; a typical deck gets {AXIS_BASELINE[a].toFixed(1)}. Each axis is divided by its typical value, then the four are split
        into 100.
      </p>
    </div>
  );
}

function Tip({ children, content }: { children: React.ReactNode; content: React.ReactNode }) {
  return (
    <Tooltip.Root delayDuration={150}>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content side="right" sideOffset={8} collisionPadding={8} className="z-[120] max-w-[300px] rounded-md border border-line bg-surface p-2.5 shadow-2xl">
          {content}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

/** Stacked 100% bar + the four numbers, each with a hover explanation. */
export function RoleScores({ s, st, big }: { s: Record<Axis, number>; st: DeckStats; big?: boolean }) {
  return (
    <div className="w-full">
      <div className={'flex w-full overflow-hidden rounded-sm ' + (big ? 'h-3' : 'h-2')} aria-hidden>
        {AXES.map((a) => (
          <div key={a} className="h-full transition-[flex-grow] duration-500" style={{ flexGrow: s[a], flexBasis: 0, background: AXIS_COLOR[a] }} />
        ))}
      </div>
      <div className={'grid grid-cols-4 gap-1 ' + (big ? 'mt-2' : 'mt-1.5')}>
        {AXES.map((a) => (
          <Tip key={a} content={<AxisExplain st={st} a={a} share={s[a]} />}>
            <button type="button" className="rounded-sm bg-bg/60 py-0.5 text-center cursor-help hover:bg-raised" style={{ background: 'rgba(0,0,0,.25)' }}>
              <div className={'font-mono tabular leading-4 ' + (big ? 'text-[16px]' : 'text-[13px]')} style={{ color: AXIS_COLOR[a] }}>
                {s[a]}
              </div>
              <div className="text-[9px] uppercase tracking-[0.06em] text-mute leading-3">{big ? AXIS_LABEL[a] : SHORT[a]}</div>
            </button>
          </Tip>
        ))}
      </div>
    </div>
  );
}

export const TooltipProvider = Tooltip.Provider;
