import { createContext, useContext } from 'react';
import type { Axis, Card, DeckKind } from './types';

export interface UI {
  openDeck: (id: string) => void;
  openCard: (key: string, deckId?: string) => void;
  editDeckList: (id: string | null, kind?: DeckKind) => void;
  editCustom: (card: Partial<Card> | null, renameFrom?: string) => void;
  setFilter: (q: string) => void;
  setTab: (t: Tab) => void;
  openSettings: () => void;
  openCommand: () => void;
  importPdf: (deckId?: string | null) => void;
  /** pick deck covers out of a PDF: for one deck, or for all of them */
  pickCovers: (deckId?: string | null, files?: File[]) => void;
  openRoles: (a?: Axis) => void;
  startDeck: (p: { name: string; kind: DeckKind; list: string }) => void;
}
export type Tab = 'board' | 'analysis' | 'cards' | 'compare' | 'brainstorm';

export const UICtx = createContext<UI | null>(null);
export const useUI = () => {
  const u = useContext(UICtx);
  if (!u) throw new Error('no ui');
  return u;
};
