import { Bar, BarChart, CartesianGrid, PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from 'recharts';
import NumberFlow from '@number-flow/react';
import type { Axis } from '../lib/types';
import { AXES, AXIS_FULL, AXIS_LABEL } from '../lib/types';
import type { DeckStats } from '../lib/analysis';
import { HORDE_SCALE_MAX, HORDE_TIERS } from '../lib/analysis';

const AXIS_COLOR: Record<Axis, string> = { atk: 'var(--atk)', sup: 'var(--sup)', ctl: 'var(--ctl)', def: 'var(--def)' };
const SHORT: Record<Axis, string> = { atk: 'ATK', sup: 'SUP', ctl: 'SWP', def: 'DEF' };

/** Tiny radar drawn by hand (crisp at small sizes, no layout cost). */
export function MiniRadar({ s: s0, size = 92, color = 'var(--accent)', fit }: { s: Record<Axis, number>; size?: number; color?: string; fit?: boolean }) {
  // fit: stretch so the largest value reaches the edge (for shares that add to 100)
  const top = Math.max(1, ...Object.values(s0));
  const s = fit ? (Object.fromEntries(Object.entries(s0).map(([k, v]) => [k, (v / top) * 100])) as Record<Axis, number>) : s0;
  const c = size / 2;
  const r = c - 21;
  // order: top=atk, right=sup, bottom=def, left=ctl
  const ang: Record<Axis, number> = { atk: -90, sup: 0, def: 90, ctl: 180 };
  const pt = (a: Axis, v: number) => {
    const rad = (ang[a] * Math.PI) / 180;
    return [c + Math.cos(rad) * r * (v / 100), c + Math.sin(rad) * r * (v / 100)];
  };
  const poly = (['atk', 'sup', 'def', 'ctl'] as Axis[]).map((a) => pt(a, Math.max(4, s[a])).join(',')).join(' ');
  return (
    <svg width={size} height={size} className="shrink-0" aria-label={AXES.map((a) => `${AXIS_LABEL[a]} ${s[a]}`).join(', ')}>
      {[33, 66, 100].map((g) => (
        <polygon key={g} points={(['atk', 'sup', 'def', 'ctl'] as Axis[]).map((a) => pt(a, g).join(',')).join(' ')} fill="none" stroke="var(--line)" strokeWidth={1} />
      ))}
      <line x1={c} y1={c - r} x2={c} y2={c + r} stroke="var(--line)" />
      <line x1={c - r} y1={c} x2={c + r} y2={c} stroke="var(--line)" />
      <polygon points={poly} fill={color} fillOpacity={0.28} stroke={color} strokeWidth={1.5} strokeLinejoin="round" />
      {(['atk', 'sup', 'def', 'ctl'] as Axis[]).map((a) => {
        const x = a === 'ctl' ? c - r - 3 : a === 'sup' ? c + r + 3 : c;
        const y = a === 'atk' ? c - r - 7 : a === 'def' ? c + r + 8 : c;
        return (
          <text key={a} x={x} y={y} fontSize={8.5} textAnchor={a === 'ctl' ? 'end' : a === 'sup' ? 'start' : 'middle'} dominantBaseline="middle" fill={AXIS_COLOR[a]} fontFamily="IBM Plex Mono" fontWeight={600}>
            {SHORT[a]}
          </text>
        );
      })}
    </svg>
  );
}

export function AxisBars({ s, big }: { s: Record<Axis, number>; big?: boolean }) {
  return (
    <div className={big ? 'grid grid-cols-1 gap-2' : 'grid grid-cols-1 gap-[3px]'}>
      {AXES.map((a) => (
        <div key={a} className="flex items-center gap-2">
          <span title={AXIS_FULL[a]} className={(big ? 'w-24 text-[12px]' : 'w-7 text-[10px] font-mono') + ' text-mute'}>{big ? AXIS_LABEL[a] : SHORT[a]}</span>
          <div className={'flex-1 rounded-sm bg-bg overflow-hidden ' + (big ? 'h-2.5' : 'h-1.5')}>
            <div className="h-full rounded-sm transition-[width] duration-500" style={{ width: `${s[a]}%`, background: AXIS_COLOR[a] }} />
          </div>
          <NumberFlow value={s[a]} className={'font-mono tabular text-right ' + (big ? 'w-8 text-[13px]' : 'w-6 text-[10.5px]')} />
        </div>
      ))}
    </div>
  );
}

export function MiniCurve({ st, height = 28 }: { st: DeckStats; height?: number }) {
  const max = Math.max(1, ...st.curve.map((b) => b.creature + b.noncreature));
  return (
    <div className="flex items-end gap-[2px]" style={{ height: height + 11 }} title="Mana curve (creature / non-creature)">
      {st.curve.map((b) => (
        <div key={b.mv} className="flex flex-col items-center flex-1 min-w-0">
          <div className="w-full flex flex-col justify-end" style={{ height }}>
            <div className="w-full" style={{ height: (b.noncreature / max) * height, background: 'color-mix(in srgb, var(--ctl) 70%, transparent)' }} />
            <div className="w-full" style={{ height: (b.creature / max) * height, background: 'color-mix(in srgb, var(--atk) 80%, transparent)' }} />
          </div>
          <span className="text-[8.5px] font-mono text-mute leading-[11px]">{b.mv}</span>
        </div>
      ))}
    </div>
  );
}

export function CurveChart({ st, height = 180 }: { st: DeckStats; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={st.curve} margin={{ top: 6, right: 6, bottom: 0, left: -22 }}>
        <CartesianGrid vertical={false} stroke="var(--line)" />
        <XAxis dataKey="mv" stroke="var(--mute)" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
        <YAxis allowDecimals={false} stroke="var(--mute)" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
        <Tooltip cursor={{ fill: 'var(--raised)' }} contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 4, fontSize: 12 }} labelFormatter={(l) => `Mana value ${l}`} />
        <Legend wrapperStyle={{ fontSize: 11 }} iconSize={8} />
        <Bar dataKey="creature" name="Creatures" stackId="a" fill="var(--atk)" fillOpacity={0.85} />
        <Bar dataKey="noncreature" name="Non-creatures" stackId="a" fill="var(--ctl)" fillOpacity={0.8} radius={[2, 2, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

const PALETTE = ['#e0a64b', '#5f9fe0', '#e0664b', '#6cbf7f', '#b88be0', '#d4d06a', '#4fc4c4', '#e07fb0', '#a0a0a0', '#8fd18a', '#e0874b', '#7a8fe0'];
export const deckColor = (i: number) => PALETTE[i % PALETTE.length];

export function OverlayRadar({ series, height = 380 }: { series: { name: string; color: string; s: Record<Axis, number> }[]; height?: number }) {
  const data = AXES.map((a) => ({ axis: AXIS_LABEL[a], ...Object.fromEntries(series.map((x) => [x.name, x.s[a]])) }));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <RadarChart data={data} outerRadius="72%">
        <PolarGrid stroke="var(--line)" />
        <PolarAngleAxis dataKey="axis" tick={{ fill: 'var(--ink)', fontSize: 12 }} />
        <PolarRadiusAxis domain={[0, 'dataMax']} tick={false} axisLine={false} />
        {series.map((x) => (
          <Radar key={x.name} name={x.name} dataKey={x.name} stroke={x.color} fill={x.color} fillOpacity={0.12} strokeWidth={1.75} isAnimationActive={false} />
        ))}
        <Tooltip contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 4, fontSize: 12 }} />
        <Legend wrapperStyle={{ fontSize: 11 }} iconSize={8} />
      </RadarChart>
    </ResponsiveContainer>
  );
}

export function HordeMeter({ st, compact }: { st: DeckStats; compact?: boolean }) {
  const h = st.horde!;
  const pct = Math.min(100, (h.score / HORDE_SCALE_MAX) * 100);
  const tierColor = { Easy: 'var(--sup)', Medium: 'var(--def)', Hard: 'var(--accent)', Brutal: 'var(--atk)' }[h.tier] ?? 'var(--accent)';
  return (
    <div className="w-full">
      <div className="flex items-baseline justify-between">
        <span className="font-display text-[15px] font-semibold" style={{ color: tierColor }}>
          {h.tier}
        </span>
        <span className="font-mono text-[12px] tabular">
          <NumberFlow value={Math.round(h.score * 100) / 100} format={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }} />
        </span>
      </div>
      <div className="relative h-1.5 rounded-sm bg-bg mt-1 overflow-hidden">
        <div className="absolute inset-y-0 left-0 rounded-sm transition-[width] duration-500" style={{ width: `${pct}%`, background: tierColor }} />
        {HORDE_TIERS.slice(0, 3).map((t) => (
          <div key={t.label} className="absolute inset-y-0 w-px bg-surface" style={{ left: `${(t.max / HORDE_SCALE_MAX) * 100}%` }} />
        ))}
      </div>
      {!compact && (
        <div className="mt-1.5 grid grid-cols-3 gap-x-2 text-[11px] text-mute">
          <span title="Average creature power">
            Pow <b className="text-ink font-mono">{h.avgPower.toFixed(1)}</b>
          </span>
          <span title="Average creature toughness">
            Tou <b className="text-ink font-mono">{h.avgToughness.toFixed(1)}</b>
          </span>
          <span title="Power on creatures that are hard to block or punish blocks (flying, menace, trample, deathtouch, first strike…), per creature">
            Evasive <b className="text-ink font-mono">{h.evasivePower.toFixed(2)}</b>
          </span>
        </div>
      )}
    </div>
  );
}
