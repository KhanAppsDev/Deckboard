# Deckboard

A CubeCobra-style board for comparing several Magic decks at once: player decks scored on attacking, supporting, controlling and defending, and horde decks rated for difficulty.

The build produces **one self-contained `dist/index.html`**. Download it, double-click it, and it runs from your desktop. Card data and images come from Scryfall when you add a deck.

## Use

- **+ Deck**: paste a list (`1 Sol Ring`, `1x Sol Ring`, Arena/MTGO exports). Horde tokens can be typed inline: `40 Zombie Token 2/2`, `10 Bat Token 1/1 flying`.
- Cards Scryfall can't find show in red. Click one to enter its stats as a **custom card** (mana cost, type line, P/T, rules text, optional image).
- **Board**: views List / Visual / Stacks / Curve, grouping (type, mana value, color, creature/non-creature, main role, power) and ordering.
- **Filter** (`/` to focus): `t:creature mv<=2`, `o:draw`, `kw:flying`, `tag:removal`, `tag:atk`, `c:r`, `is:custom`, `-t:land`, `OR`.
- **Analysis**: a sortable table of every deck, an overlay radar chart, and card types by deck.
- **Compare**: two decks side by side, with the cards only in A, in both, and only in B.
- **Cards**: the library of every card, with custom cards, cards not found and cards whose tags you edited.
- Click any card to see its role contribution and fix its tags. Your fixes apply everywhere.
- **Ctrl K**: search decks, cards and actions.
- **Settings**: link a save file (Chrome/Edge auto-save to it), export/import backups, tag weights, horde evasion weight, relative or absolute score scale.

## Scoring

Each card gets role tags from its keywords and rules text (e.g. evasion, haste, removal, wipe, counterspell, card draw, ramp, tokens, lifegain, fog, blocker body). Each tag adds its weight to one axis. Creatures also add 0.35 × power to Attacking and 0.25 × toughness to Defending. Deck totals are averaged per 10 non-land cards, then scaled 0–100, either against your best deck (relative) or on a fixed scale (absolute).

Horde difficulty = average creature power × (1 + evasion weight × share of evasive creatures). Under 2.5 is Easy, under 3.5 Medium, under 4.5 Hard, and anything higher Brutal.

## Develop

```
npm install
npm run dev     # live dev server
npm run build   # writes dist/index.html
```

Stack: Vite, React, Tailwind, Radix (dialogs, menus), Vaul (drawers), cmdk (command menu), Sonner (toasts), NumberFlow (animated scores), Recharts, idb-keyval. `vite-plugin-singlefile` inlines everything into one HTML file.
