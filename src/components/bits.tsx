import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Card } from '../lib/types';
import { symbolUrl } from '../lib/scryfall';
import { artFor, showsScan } from '../lib/cardutil';
import { useStore } from '../lib/store';

export function ManaCost({ cost, size = 13 }: { cost: string; size?: number }) {
  const syms = cost.match(/\{[^}]+\}/g) ?? [];
  if (!syms.length) return null;
  return (
    <span className="inline-flex items-center gap-[1px] shrink-0">
      {syms.map((s, i) => {
        const inner = s.slice(1, -1);
        return <img key={i} src={symbolUrl(inner)} alt={s} width={size} height={size} draggable={false} className="block" onError={(e) => ((e.currentTarget.style.display = 'none'))} />;
      })}
    </span>
  );
}

/** Renders oracle text with inline mana symbols. */
export function OracleText({ text, className = '' }: { text: string; className?: string }) {
  const parts = text.split(/(\{[^}]+\})/g);
  return (
    <div className={'whitespace-pre-wrap leading-[1.45] ' + className}>
      {parts.map((p, i) =>
        /^\{[^}]+\}$/.test(p) ? <img key={i} src={symbolUrl(p.slice(1, -1))} alt={p} className="inline-block align-[-2px] mx-[1px]" width={12} height={12} /> : <span key={i}>{p}</span>,
      )}
    </div>
  );
}

/** Text-rendered card for custom cards (or when no image). */
export function CardFace({ card, width = 250 }: { card: Card; width?: number }) {
  const stripe = card.types.includes('Land') ? 'var(--mL)' : card.colors.length > 1 ? 'var(--mM)' : card.colors.length ? `var(--m${card.colors[0]})` : 'var(--mC)';
  const style: CSSProperties = { width, aspectRatio: '63 / 88', borderColor: stripe };
  return (
    <div className="rounded-lg border-[5px] bg-[#f1ead7] text-[#1c1a14] flex flex-col overflow-hidden shadow-2xl" style={style}>
      <div className="flex items-center justify-between gap-1 px-2 py-1 bg-[#e3d8bb] border-b border-black/20">
        <span className="font-display font-semibold text-[13px] leading-tight truncate">{card.name}</span>
        <ManaCost cost={card.manaCost} size={12} />
      </div>
      <ArtBox card={card} stripe={stripe} />
      <div className="px-2 py-0.5 text-[11px] font-semibold bg-[#e3d8bb] border-y border-black/20 truncate">{card.typeLine}</div>
      <OracleText text={card.oracle} className="px-2 py-1 text-[10.5px] flex-[1.2] overflow-hidden" />
      <div className="flex justify-between items-center px-2 pb-1 text-[10px]">
        <span className="opacity-60">{card.isToken ? 'Token' : card.edited ? 'Edited' : 'Custom'}</span>
        {(card.power != null || card.toughness != null) && (
          <span className="font-bold text-[12px] px-1.5 rounded bg-[#e3d8bb] border border-black/20">
            {card.power}/{card.toughness}
          </span>
        )}
        {card.loyalty && <span className="font-bold">◆ {card.loyalty}</span>}
      </div>
    </div>
  );
}

/* ---------- Hover preview (follows cursor) ---------- */

type HoverState = { card: Card; x: number; y: number } | null;
const listeners = new Set<(s: HoverState) => void>();
let current: HoverState = null;
export const hover = {
  show(card: Card, x: number, y: number) {
    current = { card, x, y };
    listeners.forEach((l) => l(current));
  },
  move(x: number, y: number) {
    if (!current) return;
    current = { ...current, x, y };
    listeners.forEach((l) => l(current));
  },
  hide() {
    current = null;
    listeners.forEach((l) => l(null));
  },
};

export function hoverProps(card: Card | undefined) {
  if (!card) return {};
  // mouse only: on touch screens a tap opens the card panel instead
  return {
    onPointerEnter: (e: React.PointerEvent) => e.pointerType === 'mouse' && hover.show(card, e.clientX, e.clientY),
    onPointerMove: (e: React.PointerEvent) => e.pointerType === 'mouse' && hover.move(e.clientX, e.clientY),
    onPointerLeave: () => hover.hide(),
    onPointerDown: () => hover.hide(),
  };
}

export function HoverLayer() {
  const [s, setS] = useState<HoverState>(null);
  const { db } = useStore();
  const w = db.settings.hoverSize;
  useEffect(() => {
    listeners.add(setS);
    // scrolling moves cards out from under a still pointer without a "leave" event: close the preview
    const hide = () => hover.hide();
    window.addEventListener('scroll', hide, { capture: true, passive: true });
    window.addEventListener('wheel', hide, { passive: true });
    window.addEventListener('blur', hide);
    return () => {
      listeners.delete(setS);
      window.removeEventListener('scroll', hide, { capture: true });
      window.removeEventListener('wheel', hide);
      window.removeEventListener('blur', hide);
    };
  }, []);
  if (!s) return null;
  const h = w * (88 / 63);
  const left = s.x + 24 + w > window.innerWidth ? s.x - w - 24 : s.x + 24;
  const top = Math.max(8, Math.min(window.innerHeight - h - 8, s.y - h / 3));
  const img = showsScan(s.card) ? s.card.imageNormal ?? s.card.imageSmall : undefined;
  return (
    <div className="fixed z-[100] pointer-events-none" style={{ left, top }}>
      {img ? <img src={img} width={w} height={h} className="rounded-[4.75%/3.5%] shadow-2xl bg-raised" alt={s.card.name} /> : <CardFace card={s.card} width={w} />}
    </div>
  );
}

/* ---------- Card image tile (visual/stacks) ---------- */
export function CardTile({ card, qty, dim, onClick, width = 146 }: { card: Card; qty?: number; dim?: boolean; onClick?: () => void; width?: number }) {
  const img = showsScan(card) ? card.imageSmall : undefined;
  return (
    <button onClick={onClick} {...hoverProps(card)} className="relative block shrink-0 transition-opacity text-left" style={{ width, opacity: dim ? 0.18 : 1 }}>
      {img ? (
        <img src={img} loading="lazy" width={width} className="rounded-[4.75%/3.5%] block bg-raised" style={{ aspectRatio: '146/204' }} alt={card.name} />
      ) : card.isCustom ? (
        <CardFace card={card} width={width} />
      ) : (
        <div className="rounded-md border border-dashed border-line bg-surface p-2 text-[11px] text-mute" style={{ aspectRatio: '146/204' }}>
          {card.name}
          <div className="mt-1 text-atk">Not found</div>
        </div>
      )}
      {qty && qty > 1 ? <span className="absolute top-1 right-1 rounded bg-black/80 text-ink text-[11px] px-1 font-mono">×{qty}</span> : null}
    </button>
  );
}

export function useDebounced<T>(v: T, ms = 150): T {
  const [d, setD] = useState(v);
  const t = useRef<number>();
  useEffect(() => {
    window.clearTimeout(t.current);
    t.current = window.setTimeout(() => setD(v), ms);
    return () => window.clearTimeout(t.current);
  }, [v, ms]);
  return d;
}

/**
 * The illustration box of a text-framed card. Whole-card pictures are cropped to
 * just their art: Scryfall's art crop when the picture came from Scryfall, otherwise
 * the standard card frame's art window (about 7.5–92.5% across, 11–55.5% down).
 */
function ArtBox({ card, stripe }: { card: Card; stripe: string }) {
  const { src, crop } = artFor(card);
  return (
    <div className="relative mx-1.5 mt-1.5 mb-1 rounded-sm overflow-hidden shrink-0" style={{ aspectRatio: '1.37', background: `linear-gradient(135deg, ${stripe}, #2b2820)` }}>
      {src &&
        (crop ? (
          <img src={src} alt="" className="absolute max-w-none" style={{ width: '117.65%', left: '-8.82%', top: '-24.8%' }} />
        ) : (
          <img src={src} alt="" className="absolute inset-0 w-full h-full object-cover" />
        ))}
    </div>
  );
}
