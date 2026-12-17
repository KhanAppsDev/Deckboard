/**
 * Reads a PDF of printed proxy cards (one picture per card, e.g. from an MTG proxy maker),
 * reads each card's text with OCR, and suggests which deck card each one replaces.
 *
 * The PDF reader (pdf.js) and OCR engine (tesseract.js) are hosted with the site under
 * vendor/ and only load when you import a PDF.
 */
import type { Card, Deck, DB } from './types';
import { normName } from './cardutil';

/* ---------------- loading the libraries ---------------- */

const vendor = () => new URL('vendor/', document.baseURI).href;

let pdfjsP: Promise<any> | null = null;
function loadPdfjs() {
  pdfjsP ??= import(/* @vite-ignore */ vendor() + 'pdf.min.mjs').then((m) => {
    m.GlobalWorkerOptions.workerSrc = vendor() + 'pdf.worker.min.mjs';
    return m;
  });
  return pdfjsP;
}

let tessP: Promise<any> | null = null;
function loadTesseract(): Promise<any> {
  tessP ??= new Promise((res, rej) => {
    if ((window as any).Tesseract) return res((window as any).Tesseract);
    const s = document.createElement('script');
    s.src = vendor() + 'tesseract/tesseract.min.js';
    s.onload = () => res((window as any).Tesseract);
    s.onerror = () => rej(new Error('Could not load the text reader'));
    document.head.appendChild(s);
  });
  return tessP;
}

/* ---------------- geometry of a standard modern card frame (fractions of the card) ---------------- */

type Box = [x0: number, y0: number, x1: number, y1: number];
export const FRAME = {
  art: [0.075, 0.112, 0.925, 0.555] as Box,
  title: [0.07, 0.04, 0.935, 0.1] as Box,
  cost: [0.55, 0.045, 0.935, 0.095] as Box,
  type: [0.065, 0.556, 0.875, 0.622] as Box,
  text: [0.07, 0.618, 0.935, 0.925] as Box,
  pt: [0.785, 0.893, 0.93, 0.943] as Box,
  credit: [0.045, 0.926, 0.6, 0.978] as Box,
};

/* ---------------- step 1: pull the card pictures out of the PDF ---------------- */

export interface Scan {
  id: number;
  page: number;
  /** the card at reading resolution */
  canvas: HTMLCanvasElement;
  thumb: string;
  /** tiny grayscale fingerprint, to spot duplicate cards (e.g. 9 Islands) */
  print: Uint8Array;
  /** small color fingerprint, to recognize an untouched Scryfall picture */
  look: Uint8Array;
  /** from a Card Conjurer file: only the art, not a full card picture */
  artOnly?: string;
}

const OPS_SAVE = 10, OPS_RESTORE = 11, OPS_TRANSFORM = 12, OPS_PAINT_IMAGE = 85;

function mul(m: number[], n: number[]): number[] {
  return [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
}

function getObj(page: any, name: string): Promise<any> {
  const store = name.startsWith('g_') ? page.commonObjs : page.objs;
  return new Promise((res) => {
    try {
      store.get(name, res);
    } catch {
      res(null);
    }
  });
}

function imageToCanvas(img: any): HTMLCanvasElement | null {
  if (!img) return null;
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const g = c.getContext('2d')!;
  if (img.bitmap) {
    g.drawImage(img.bitmap, 0, 0);
    return c;
  }
  if (img.data) {
    const n = img.width * img.height;
    const out = new ImageData(img.width, img.height);
    const d = img.data as Uint8ClampedArray;
    if (d.length === n * 4) out.data.set(d);
    else if (d.length === n * 3) for (let i = 0; i < n; i++) (out.data[i * 4] = d[i * 3]), (out.data[i * 4 + 1] = d[i * 3 + 1]), (out.data[i * 4 + 2] = d[i * 3 + 2]), (out.data[i * 4 + 3] = 255);
    else return null;
    g.putImageData(out, 0, 0);
    return c;
  }
  return null;
}

function scaleTo(src: CanvasImageSource & { width: number; height: number }, w: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const s = Math.min(1, w / src.width);
  c.width = Math.round(src.width * s);
  c.height = Math.round(src.height * s);
  const g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

function fingerprint(c: HTMLCanvasElement): Uint8Array {
  const t = document.createElement('canvas');
  t.width = 16;
  t.height = 22;
  const g = t.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(c, 0, 0, 16, 22);
  const d = g.getImageData(0, 0, 16, 22).data;
  const out = new Uint8Array(16 * 22);
  for (let i = 0; i < out.length; i++) out[i] = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 3;
  return out;
}

/** 16×22 color thumbnail of a whole card picture (corners and border included, like Scryfall's images). */
export function colorPrint(src: CanvasImageSource): Uint8Array {
  const t = document.createElement('canvas');
  t.width = 16;
  t.height = 22;
  const g = t.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, 16, 22);
  const d = g.getImageData(0, 0, 16, 22).data;
  const out = new Uint8Array(16 * 22 * 3);
  for (let i = 0; i < 16 * 22; i++) (out[i * 3] = d[i * 4]), (out[i * 3 + 1] = d[i * 4 + 1]), (out[i * 3 + 2] = d[i * 4 + 2]);
  return out;
}
const lookDist = (a: Uint8Array, b: Uint8Array) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
  return s / a.length;
};

const lookCache = new Map<string, Promise<Uint8Array | null>>();
/** The color fingerprint of a card's own picture (Scryfall's, or the one you saved). Null if it can't be read. */
function cardLook(c: Card): Promise<Uint8Array | null> {
  return urlLook(c.imageSmall ?? c.imageNormal);
}
export function urlLook(url?: string): Promise<Uint8Array | null> {
  if (!url) return Promise.resolve(null);
  if (!lookCache.has(url))
    lookCache.set(
      url,
      new Promise((res) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          try {
            res(colorPrint(img));
          } catch {
            res(null); // the picture's server didn't allow reading it
          }
        };
        img.onerror = () => res(null);
        img.src = url;
      }),
    );
  return lookCache.get(url)!;
}

/**
 * Untouched cards in proxy PDFs are usually Scryfall's own picture, pixel for pixel.
 * Compare each scan with every candidate card's picture: a near-exact match identifies the card for certain.
 */
export async function matchPictures(scans: Scan[], ids: number[], cards: Card[], onProgress?: (done: number, total: number) => void): Promise<Map<number, string>> {
  const looks: { key: string; look: Uint8Array }[] = [];
  let done = 0;
  const queue = [...cards];
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      for (let c = queue.shift(); c; c = queue.shift()) {
        const l = await cardLook(c);
        if (l) looks.push({ key: c.key, look: l });
        onProgress?.(++done, cards.length);
      }
    }),
  );
  const out = new Map<number, string>();
  for (const id of ids) {
    let best: { key: string; d: number } | null = null;
    let second = Infinity;
    for (const l of looks) {
      const d = lookDist(scans[id].look, l.look);
      if (!best || d < best.d) (second = best?.d ?? Infinity), (best = { key: l.key, d });
      else if (d < second) second = d;
    }
    // the same picture lands around 5-10 (resizing and JPEG noise); different cards 20+. Require a clear winner.
    if (best && best.d < 14 && second - best.d >= 6) out.set(id, best.key);
  }
  return out;
}

/** What a recognized, untouched card "reads" as: its own data. */
export function readingOf(c: Card): Reading {
  return { name: c.name, typeLine: c.typeLine, rules: c.oracle, flavor: '', power: c.power, toughness: c.toughness, credit: { raw: '' }, frame: null };
}

/** Are two card pictures the same image (Scryfall's vs your saved copy of it)? null if either can't be read. */
export async function sameImage(a?: string, b?: string): Promise<boolean | null> {
  if (!a || !b) return null;
  if (a === b) return true;
  const [x, y] = await Promise.all([urlLook(a), urlLook(b)]);
  if (!x || !y) return null;
  return lookDist(x, y) < 14;
}

/**
 * Rules text in today's wording, for comparing an old printing with current Oracle text:
 * "comes into play" / "enters the battlefield" → "enters", "spells you play" → "spells you cast",
 * "remove … from the game" → "exile", the card's name → "~", and so on.
 */
export function modernize(text: string, name = ''): string {
  let t = text.toLowerCase().replace(/\([^)]*\)/g, ' ');
  const nm = name.toLowerCase().split(' // ')[0];
  if (nm) t = t.split(nm).join('~');
  return t
    .replace(/\bthis (creature|enchantment|artifact|land|spell|card|permanent|equipment|aura|vehicle)\b/g, '~')
    .replace(/enters the battlefield|comes into play|enters play/g, 'enters')
    .replace(/\bput into (a|your|its owner's) graveyard from (the battlefield|play)/g, 'dies')
    .replace(/\binto play\b/g, 'onto the battlefield')
    .replace(/\b(in|from) play\b/g, '$1 the battlefield')
    .replace(/\bremoved? (.{1,40}?) from the game\b/g, 'exile $1')
    .replace(/\bspells you play\b/g, 'spells you cast')
    .replace(/\bless to play\b/g, 'less to cast')
    .replace(/\bplay (it|that card|them) without paying/g, 'cast $1 without paying')
    .replace(/\bunder your control\b|\byou control\b/g, ' ')
    .replace(/\bunless\b/g, 'unless')
    .replace(/\{(\d+|x)\}/g, '$1')
    .replace(/\{t\}|©|@/g, 't')
    .replace(/[^a-z0-9~+\-/ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** How much of a's text appears in b (1 = all of it): lets a trailing flavor paragraph not count as a change. */
export function covered(a: string, b: string): number {
  const big = (s: string) => {
    const m = new Map<string, number>();
    const t = ' ' + s + ' ';
    for (let i = 0; i < t.length - 1; i++) m.set(t.slice(i, i + 2), (m.get(t.slice(i, i + 2)) ?? 0) + 1);
    return m;
  };
  const A = big(a), B = big(b);
  let hit = 0, n = 0;
  for (const [k, v] of A) (n += v), (hit += Math.min(v, B.get(k) ?? 0));
  return n ? hit / n : 1;
}

/** Same rules, maybe in older wording or with flavor text read in. */
export function sameRules(oldText: string, newText: string, name = '', newName = name): boolean {
  const a = modernize(oldText, name), b = modernize(newText, newName);
  if (!a && !b) return true;
  if (similar(a, b) >= 0.88) return true;
  // all the original rules are there, and whatever's extra reads like flavor text (no rules words in it)
  if (covered(a, b) < 0.9) return false;
  const RULES = /\b(target|draw|draws|counter|damage|creature|creatures|player|opponent|untap|tap|sacrifice|destroy|exile|gain|gains|lose|loses|cast|token|mana|enters|dies|attack|attacks|block|blocks|card|cards|life|turn|spell|spells|control|controls|ability|power|toughness|graveyard|library|hand|battlefield)\b/;
  const extra = newText.split(/\n+/).map((p) => modernize(p, newName)).filter((p) => p && covered(p, a) < 0.85);
  return extra.every((p) => !RULES.test(p));
}

export function samePicture(a: Uint8Array, b: Uint8Array) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
  return s / a.length < 4;
}

const READ_W = 1400;
const cardShaped = (w: number, h: number) => w > 150 && h > 200 && w / h > 0.66 && w / h < 0.76;

export async function extractScans(file: File, onProgress: (msg: string, frac: number) => void): Promise<Scan[]> {
  const pdfjs = await loadPdfjs();
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const scans: Scan[] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    onProgress(`Finding cards on page ${p} of ${pdf.numPages}`, (p - 1) / pdf.numPages);
    const page = await pdf.getPage(p);
    const ops = await page.getOperatorList();
    // walk the drawing commands, keeping the transform, to know where each picture lands
    let ctm = [1, 0, 0, 1, 0, 0];
    const stack: number[][] = [];
    const placed: { name: string; m: number[] }[] = [];
    for (let i = 0; i < ops.fnArray.length; i++) {
      const fn = ops.fnArray[i];
      if (fn === OPS_SAVE) stack.push(ctm);
      else if (fn === OPS_RESTORE) ctm = stack.pop() ?? [1, 0, 0, 1, 0, 0];
      else if (fn === OPS_TRANSFORM) ctm = mul(ctm, ops.argsArray[i]);
      else if (fn === OPS_PAINT_IMAGE) placed.push({ name: ops.argsArray[i][0], m: ctm });
    }
    let rendered: HTMLCanvasElement | null = null;
    for (const { name, m } of placed) {
      let cv = imageToCanvas(await getObj(page, name));
      if (cv && !cardShaped(cv.width, cv.height)) continue;
      if (!cv) {
        // couldn't get the picture itself: cut it out of a rendered page
        const vp = page.getViewport({ scale: 3 });
        if (!rendered) {
          rendered = document.createElement('canvas');
          rendered.width = vp.width;
          rendered.height = vp.height;
          await page.render({ canvasContext: rendered.getContext('2d')!, viewport: vp }).promise;
        }
        const [x0, y0] = vp.convertToViewportPoint(m[4], m[5]);
        const [x1, y1] = vp.convertToViewportPoint(m[4] + m[0] + m[2], m[5] + m[1] + m[3]);
        const w = Math.abs(x1 - x0), h = Math.abs(y1 - y0);
        if (!cardShaped(w, h)) continue;
        cv = document.createElement('canvas');
        cv.width = w;
        cv.height = h;
        cv.getContext('2d')!.drawImage(rendered, Math.min(x0, x1), Math.min(y0, y1), w, h, 0, 0, w, h);
      }
      const canvas = scaleTo(cv, READ_W);
      scans.push({ id: scans.length, page: p, canvas, thumb: scaleTo(canvas, 160).toDataURL('image/jpeg', 0.8), print: fingerprint(canvas), look: colorPrint(canvas) });
    }
    page.cleanup();
  }
  await pdf.destroy();
  return scans;
}

/* ---------------- step 2: read each card ---------------- */

export interface Reading {
  name: string;
  typeLine: string;
  rules: string;
  flavor: string;
  power?: string;
  toughness?: string;
  /** exact mana cost, when the source has it (Card Conjurer files) */
  manaCost?: string;
  /** colors read from the card frame: W/U/B/R/G letters, 'gold' (multicolor), 'C' (artifact/colorless), or null if unsure */
  frame?: string[] | 'gold' | null;
  /** the small print at the bottom left: rarity, collector number, set, and the original card's name */
  credit: { raw: string; set?: string; cn?: string; original?: string };
}

export interface Reader {
  read: (scan: Scan, knownTypes: Set<string>, knownWords?: Map<string, string>) => Promise<Reading>;
  close: () => Promise<void>;
}

export async function makeReader(onProgress?: (msg: string) => void): Promise<Reader> {
  const T = await loadTesseract();
  onProgress?.('Loading the text reader');
  const base = vendor() + 'tesseract/';
  const worker = await T.createWorker('eng', 1, { workerPath: base + 'worker.min.js', corePath: base, langPath: base + 'lang', gzip: true });
  const rect = (cv: HTMLCanvasElement, [x0, y0, x1, y1]: Box) => ({ left: Math.round(x0 * cv.width), top: Math.round(y0 * cv.height), width: Math.round((x1 - x0) * cv.width), height: Math.round((y1 - y0) * cv.height) });
  const rec = async (cv: HTMLCanvasElement, box: Box, psm: string, whitelist = '') => {
    await worker.setParameters({ tessedit_pageseg_mode: psm, tessedit_char_whitelist: whitelist, preserve_interword_spaces: '0' });
    return (await worker.recognize(cv, { rectangle: rect(cv, box) })).data;
  };

  return {
    async read(scan, knownTypes, knownWords) {
      const cv = scan.canvas;
      const W = cv.width;

      // name: read the title bar twice (as is, and cleaned up to black-on-white), keep the more confident read,
      // then fix single misread words against words that appear on real cards
      await worker.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '', preserve_interword_spaces: '0' });
      const raw = titleFrom((await worker.recognize(cv, { rectangle: rect(cv, FRAME.title) })).data, W);
      const clean = titleCanvas(cv);
      const proc = titleFrom((await worker.recognize(clean.canvas)).data, W * clean.scale);
      let best = proc.conf > raw.conf + 3 || !raw.name ? proc : raw;
      // one read cut a letter or word off the other: keep the fuller one
      const [lr, lp] = [raw.name.toLowerCase(), proc.name.toLowerCase()];
      if (lr && lp && lr !== lp) {
        // only when the extra bit is letters joined to a word ("Companionshi" + "p", "oils" ← "Sp"), not stray symbols ("1l", "BE 2d")
        const extra = (long: string, short: string) => (long.startsWith(short) ? long.slice(short.length) : long.slice(0, long.length - short.length));
        const ok = (x: string) => /^[a-z'’-]{1,3}$/.test(x);
        if ((lr.startsWith(lp) || lr.endsWith(lp)) && ok(extra(lr, lp))) best = raw;
        else if ((lp.startsWith(lr) || lp.endsWith(lr)) && ok(extra(lp, lr))) best = proc;
      }
      const name = fixWords(best.name, knownWords);
      // a class explainer card ("Archer Class"): text in a right-hand column, "Role — Support" along the bottom
      if (isClassTitle(name)) {
        const role = (await rec(cv, [0.06, 0.852, 0.8, 0.9], '7')).text.replace(/[\r\n]+/g, ' ').replace(/[^A-Za-z —-]/g, '').replace(/\s+[-–—]+\s*/, ' — ').trim();
        const col = await rec(cv, [0.5, 0.09, 0.945, 0.85], '6');
        const lines: { text: string; y: number; h: number }[] = (col.lines ?? []).map((l: any) => ({ text: l.text, y: l.bbox.y0, h: l.bbox.y1 - l.bbox.y0 }));
        return { name, typeLine: role || 'Role', rules: joinLines(lines), flavor: '', credit: { raw: '' }, frame: null };
      }
      const ty = await rec(cv, FRAME.type, '7');
      const typeLine = cleanType(ty.text, knownTypes);

      // rules text: blank the P/T box, then split off flavor text at the thin rule line
      const isCreature = /creature|vehicle/i.test(typeLine);
      const tc = document.createElement('canvas');
      tc.width = cv.width;
      tc.height = cv.height;
      const g = tc.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(cv, 0, 0);
      const ruleY = findRule(g, cv.width, cv.height);
      if (isCreature) {
        const [x0, y0, x1, y1] = FRAME.pt;
        g.fillStyle = '#eee';
        g.fillRect((x0 - 0.01) * W, (y0 - 0.006) * cv.height, (x1 - x0 + 0.03) * W, (y1 - y0 + 0.04) * cv.height);
      }
      const tx = await rec(tc, FRAME.text, '6');
      const lines: { text: string; y: number; h: number }[] = (tx.lines ?? []).map((l: any) => ({ text: l.text, y: l.bbox.y0, h: l.bbox.y1 - l.bbox.y0 }));
      const ruleAt = ruleY == null ? Infinity : ruleY * cv.height;
      let rules = tapSymbols(joinLines(lines.filter((l) => l.y < ruleAt)));
      let flavor = joinLines(lines.filter((l) => l.y >= ruleAt));
      if (!flavor) [rules, flavor] = splitQuotedFlavor(rules);

      let power: string | undefined, toughness: string | undefined;
      if (isCreature) {
        const pt = await rec(cv, FRAME.pt, '7', '0123456789/*X+-');
        const m = pt.text.replace(/\s/g, '').match(/^(\d{1,2}|\*|X)\/(\d{1,2}|\*|X)$/);
        if (m) [power, toughness] = [m[1], m[2]];
      }

      const cr = await rec(cv, FRAME.credit, '6');
      const credit = parseCredit(cr.text);
      return { name, typeLine, rules, flavor, power, toughness, credit, frame: frameColors(cv) };
    },
    close: () => worker.terminate(),
  };
}

/** Frame colors of modern proxies, sampled on the side borders. */
const FRAME_RGB: [string, number[]][] = [
  ['W', [214, 203, 162]], ['U', [60, 158, 208]], ['U', [62, 132, 186]], ['U', [70, 145, 230]], ['B', [62, 58, 56]], ['R', [204, 84, 58]], ['G', [44, 128, 78]], ['gold', [202, 178, 92]], ['C', [148, 170, 177]],
];
function sideColor(g: CanvasRenderingContext2D, x0: number, x1: number, y0: number, y1: number): string | null {
  const d = g.getImageData(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0)).data;
  const ch: number[][] = [[], [], []];
  for (let i = 0; i < d.length; i += 4 * 7) for (let k = 0; k < 3; k++) ch[k].push(d[i + k]);
  const med = ch.map((v) => v.sort((a, b) => a - b)[v.length >> 1]);
  let best: string | null = null, bd = 40;
  for (const [l, c] of FRAME_RGB) {
    const dist = Math.hypot(med[0] - c[0], med[1] - c[1], med[2] - c[2]);
    if (dist < bd) (bd = dist), (best = l);
  }
  return best;
}
/** The card's colors from its frame: both side borders must read clearly (hybrid frames split left/right). */
export function frameColors(cv: HTMLCanvasElement): Reading['frame'] {
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  const W = cv.width, H = cv.height;
  const l = sideColor(g, Math.round(0.035 * W), Math.round(0.06 * W), Math.round(0.2 * H), Math.round(0.5 * H));
  const r = sideColor(g, Math.round(0.94 * W), Math.round(0.965 * W), Math.round(0.2 * H), Math.round(0.5 * H));
  if (!l || !r) return null;
  if (l === r) return l === 'gold' ? 'gold' : l === 'C' ? [] : [l];
  if (l === 'gold' || r === 'gold' || l === 'C' || r === 'C') return null;
  return [l, r];
}

/** Does the frame disagree with the original card's colors? Returns the new colors, or 'gold' when it's multicolor but we can't tell which. */
export function colorChange(r: Reading, c: Card): string[] | 'gold' | null {
  const f = r.frame;
  if (f == null || c.types.includes('Land')) return null;
  // colorless artifacts often come in old or textured frames that read as a color
  if (!c.colors.length && c.types.includes('Artifact')) return null;
  const orig = [...c.colors].sort().join('');
  if (f === 'gold') return c.colors.length >= 2 ? null : 'gold';
  const now = [...f].sort().join('');
  // artifacts in a color keep a colored frame on some proxies; only flag clear disagreements
  return now === orig ? null : f;
}

/** Swap a mono-colored cost to the new color: {4}{G} → {4}{W}. Anything messier stays as is. */
export function swapCost(cost: string, from: string[], to: string[]): string | null {
  if (from.length !== 1 || to.length !== 1) return null;
  return cost.replace(new RegExp(`\\{${from[0]}\\}`, 'g'), `{${to[0]}}`).replace(new RegExp(`${from[0]}/P`, 'g'), `${to[0]}/P`);
}

/** Pick the card name out of an OCR'd title bar: words from the left until the gap before the mana cost. */
function titleFrom(t: any, W: number): { name: string; conf: number } {
  const looksWord = (w: string) => /[aeiouyAEIOUY0-9]/.test(w) && /^[A-Za-z0-9,'’!?&.:"“”()-]+$/.test(w) && !/^[a-z]{1,2}$/.test(w);
  const words = (t.words ?? [])
    .map((w: any) => ({ ...w, text: w.text.replace(/^[^A-Za-z0-9"“]+|[^A-Za-z0-9!?)'’,:]+$/g, '') }))
    .filter((w: any) => w.text)
    .sort((a: any, b: any) => a.bbox.x0 - b.bbox.x0)
    .reduce((out: any[], w: any) => {
      // a word split by a misread letter ("S oils") is two pieces almost touching
      const prev = out.at(-1);
      if (prev && /^[a-z]/.test(w.text) && /^[A-Z]$/.test(prev.text) && w.bbox.x0 - prev.bbox.x1 < 0.012 * W) (prev.text += w.text), (prev.bbox = { ...prev.bbox, x1: w.bbox.x1 });
      else out.push(w);
      return out;
    }, []);
  while (words.length > 1 && !looksWord(words[0].text)) words.shift(); // specks of the frame on the left
  const kept: any[] = [];
  let lastX = -1;
  for (const w of words) {
    if (lastX >= 0 && w.bbox.x0 - lastX > 0.035 * W) break; // the gap before the mana cost
    kept.push(w);
    lastX = w.bbox.x1;
  }
  while (kept.length > 1 && (!looksWord(kept.at(-1)!.text) || /^(\d{1,2}|[A-Z])$/.test(kept.at(-1)!.text))) kept.pop(); // misread mana symbols
  const name = cleanName(kept.map((w) => w.text).join(' '));
  const conf = kept.length ? kept.reduce((s, w) => s + (w.confidence ?? 0), 0) / kept.length : 0;
  return { name, conf };
}

/** The title bar cut out, enlarged, and turned into crisp dark text on white (colored and textured bars read much better). */
function titleCanvas(cv: HTMLCanvasElement): { canvas: HTMLCanvasElement; scale: number } {
  const [x0, y0, x1, y1] = FRAME.title;
  const sw = (x1 - x0) * cv.width, sh = (y1 - y0) * cv.height;
  const scale = Math.max(1, 120 / sh);
  const c = document.createElement('canvas');
  c.width = Math.round(sw * scale);
  c.height = Math.round(sh * scale);
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(cv, x0 * cv.width, y0 * cv.height, sw, sh, 0, 0, c.width, c.height);
  const img = g.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  const lum = new Uint8Array(d.length / 4);
  const hist = new Array(256).fill(0);
  for (let i = 0; i < lum.length; i++) {
    lum[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    hist[lum[i]]++;
  }
  // Otsu's threshold
  let sum = 0, sumB = 0, wB = 0, best = 0, th = 128;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  for (let i = 0; i < 256; i++) {
    wB += hist[i];
    if (!wB) continue;
    const wF = lum.length - wB;
    if (!wF) break;
    sumB += i * hist[i];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const v = wB * wF * (mB - mF) ** 2;
    if (v > best) (best = v), (th = i);
  }
  // text is the minority: if most pixels are dark, the text is light, so flip
  let dark = 0;
  for (let i = 0; i < lum.length; i++) if (lum[i] < th) dark++;
  const flip = dark > lum.length / 2;
  for (let i = 0; i < lum.length; i++) {
    const on = flip ? lum[i] >= th : lum[i] < th;
    const v = on ? 0 : 255;
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v;
    d[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return { canvas: c, scale };
}

/**
 * Fix single misread words ("Gaurdian" → "Guardian") using words that appear in real card names and rules text.
 * Only snaps when exactly one known word is that close, and leaves made-up names alone otherwise.
 */
export function fixWords(name: string, known?: Map<string, string>): string {
  if (!known || !known.size) return name;
  return name
    .split(' ')
    .map((w) => {
      const core = w.replace(/[^A-Za-z'’-]/g, '');
      if (core.length < 4 || known.has(core.toLowerCase())) return w;
      const lw = core.toLowerCase();
      const near: string[] = [];
      for (const k of known.keys()) {
        if (Math.abs(k.length - lw.length) > 1 || k[0] !== lw[0] && k.slice(-1) !== lw.slice(-1)) continue;
        if (editDist(lw, k) === 1) near.push(k);
        if (near.length > 1) break;
      }
      if (near.length !== 1) return w;
      const fixed = known.get(near[0])!;
      const cased = /^[A-Z]/.test(core) ? fixed[0].toUpperCase() + fixed.slice(1) : fixed;
      return w.replace(core, cased);
    })
    .join(' ');
}

/** Words that appear on cards you have, for fixWords. */
export function cardWords(cards: Card[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const c of cards)
    for (const w of (c.name + ' ' + c.typeLine + ' ' + c.oracle).match(/[A-Za-z][A-Za-z'’-]{3,}/g) ?? []) {
      const k = w.toLowerCase();
      if (!m.has(k)) m.set(k, w.toLowerCase());
    }
  return m;
}

/** Find the thin flavor-text divider: a long, faint, unbroken horizontal line inside the text box. */
function findRule(g: CanvasRenderingContext2D, W: number, H: number): number | null {
  const x0 = Math.round(0.12 * W), x1 = Math.round(0.88 * W);
  const y0 = Math.round(0.655 * H), y1 = Math.round(0.905 * H);
  const d = g.getImageData(x0, y0, x1 - x0, y1 - y0).data;
  const w = x1 - x0;
  const lum = (i: number) => (d[i] + d[i + 1] + d[i + 2]) / 3;
  // background brightness: median of a sample
  const sample: number[] = [];
  for (let i = 0; i < d.length; i += 4 * 97) sample.push(lum(i));
  sample.sort((a, b) => a - b);
  const bg = sample[Math.floor(sample.length / 2)];
  const rows: number[] = [];
  for (let r = 0; r < y1 - y0; r++) {
    let best = 0, cur = 0;
    for (let c = 0; c < w; c++) {
      if (lum((r * w + c) * 4) < bg - 15) best = Math.max(best, ++cur);
      else cur = 0;
    }
    if (best > 0.45 * w) rows.push(r);
  }
  if (!rows.length) return null;
  // the first thin band (a real divider is only a few pixels tall)
  let start = rows[0], end = rows[0];
  for (let i = 1; i <= rows.length; i++) {
    if (i < rows.length && rows[i] - end <= 2) end = rows[i];
    else {
      if (end - start + 1 <= Math.max(3, 0.005 * H)) return (y0 + (start + end) / 2) / H;
      if (i < rows.length) start = end = rows[i];
    }
  }
  return null;
}

/** Older frames have no divider: flavor text is the closing quote and its "—Name" attribution. */
export function splitQuotedFlavor(rules: string): [string, string] {
  const paras = rules.split('\n');
  for (let i = 1; i < paras.length; i++) {
    if (/^["'“‘]/.test(paras[i]) || /^[—-]\s?[A-Z]/.test(paras[i])) return [paras.slice(0, i).join('\n'), paras.slice(i).join('\n')];
  }
  return [rules, ''];
}

/** The tap symbol reads as ©, @, e…; costs before it as plain numbers. */
export function tapSymbols(t: string) {
  return t
    .replace(/(^|\n|, ?|")(?:[©@®&]|\(?[eGQ]\)?|ⓒ)\s?:/g, '$1{T}:')
    .replace(/(^|\n)(\d{1,2}|X), (?=\{T\}|Sacrifice|Discard|Exile|Tap|Pay|Remove|Return)/g, '$1{$2}, ');
}

function cleanName(s: string) {
  return s
    .replace(/[\r\n]+/g, ' ')
    .replace(/^[^A-Za-z0-9]+/, '')
    .replace(/[^A-Za-z0-9!?)'’]+$/, '')
    .replace(/\s+/g, ' ')
    .replace(/’/g, "'")
    .trim();
}

const BASE_TYPES = ['Legendary', 'Basic', 'Snow', 'World', 'Token', 'Artifact', 'Creature', 'Enchantment', 'Instant', 'Sorcery', 'Land', 'Planeswalker', 'Battle', 'Kindred', 'Tribal', 'Equipment', 'Aura', 'Vehicle', 'Saga', 'Class', 'Room', 'Food', 'Treasure', 'Clue'];

function editDist(a: string, b: string) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}

/** Type lines use a small vocabulary, so snap misread words ("EIf") to known types ("Elf"). */
export function cleanType(s: string, known: Set<string>) {
  const vocab = [...new Set([...BASE_TYPES, ...known])];
  const line = s
    .replace(/[\r\n]+/g, ' ')
    .replace(/^[^A-Za-z]+/, '')
    .replace(/[^A-Za-z]+$/, '')
    .replace(/\s+[-–—~=]+\s+/, ' — ');
  const parts = line.split(' ');
  // the set symbol on the right reads as a stray short word or symbols
  while (parts.length > 1) {
    const w = parts.at(-1)!;
    if (!/^[A-Za-z'’-]+$/.test(w) || (w.length <= 3 && !vocab.some((v) => v.toLowerCase() === w.toLowerCase()))) parts.pop();
    else break;
  }
  return parts
    .map((w) => {
      if (w === '—' || !/^[A-Za-z'’-]+$/.test(w)) return w;
      if (vocab.includes(w)) return w;
      let best = w, bd = 99;
      for (const v of vocab) {
        const d = editDist(w.toLowerCase(), v.toLowerCase());
        if (d < bd) (bd = d), (best = v);
      }
      return bd <= (w.length > 5 ? 2 : 1) ? best : w;
    })
    .join(' ')
    .trim();
}

/** Join OCR lines into paragraphs, dropping frame specks. */
function joinLines(lines: { text: string; y: number; h: number }[]) {
  const out: string[] = [];
  let prevBottom = -1, para = '';
  for (const l of lines) {
    const t = l.text
      .replace(/[\r\n]+/g, ' ')
      .replace(/^[\s|!\\/_~—-]+(?=[A-Za-z0-9({"“+•])/, '')
      .replace(/[\s|\\_~—-]+$/, '')
      .replace(/’/g, "'")
      .replace(/[“”]/g, '"')
      .trim();
    if ((t.match(/[A-Za-z0-9]/g) ?? []).length < 2) continue;
    const gap = prevBottom < 0 ? 0 : l.y - prevBottom;
    if (para && gap > 0.6 * l.h) {
      out.push(para);
      para = '';
    }
    para = para ? (para.endsWith('-') ? para.slice(0, -1) + t : para + ' ' + t) : t;
    prevBottom = l.y + l.h;
  }
  if (para) out.push(para);
  return out.join('\n');
}

/** "R 042s Icy Blast / PKTK • EN ✒ LAKE HURWITZ" → set, number and original name */
export function parseCredit(raw: string): Reading['credit'] {
  const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean);
  const out: Reading['credit'] = { raw: lines.join(' / ') };
  const l1 = lines[0] ?? '';
  const m = l1.match(/^[A-Z]\s*([0-9OoIl]{2,4}[a-z★]?)\b\s*(.*)$/);
  if (m) {
    out.cn = m[1].replace(/[Oo]/g, '0').replace(/[Il]/g, '1').replace(/^0+(?=\d)/, '');
    const orig = m[2].replace(/[^A-Za-z0-9 ,'’!&.:-]+/g, ' ').replace(/\s+/g, ' ').trim();
    if ((orig.match(/[A-Za-z]/g) ?? []).length >= 3 && /[A-Za-z]{3}/.test(orig)) out.original = orig.replace(/’/g, "'");
  }
  const s = (lines[1] ?? '').match(/^([A-Z0-9]{3,5})\b/);
  if (s) out.set = s[1].toLowerCase();
  return out;
}

/* ---------------- step 3: match to deck cards ---------------- */

function bigrams(s: string) {
  const t = ' ' + normName(s).replace(/[^a-z0-9 ]/g, '') + ' ';
  const m = new Map<string, number>();
  for (let i = 0; i < t.length - 1; i++) m.set(t.slice(i, i + 2), (m.get(t.slice(i, i + 2)) ?? 0) + 1);
  return m;
}
export function similar(a: string, b: string) {
  if (!a || !b) return 0;
  const A = bigrams(a), B = bigrams(b);
  let inter = 0, na = 0, nb = 0;
  for (const v of A.values()) na += v;
  for (const v of B.values()) nb += v;
  for (const [k, v] of A) inter += Math.min(v, B.get(k) ?? 0);
  return (2 * inter) / (na + nb || 1);
}
const simple = (s: string) => normName(s).replace(/[^a-z0-9 ]/g, '').trim();

export interface Guess {
  key: string;
  score: number;
  why: string;
}

/** How well one read card fits one deck card, with the reason. */
export function fit(r: Reading, c: Card): Guess {
  const names = c.name.split(' // ');
  const guesses: Guess[] = [];
  const set = (c.set ?? '').toLowerCase();
  const cn = (c.cn ?? '').replace(/^0+(?=\d)/, '').toLowerCase();
  if (r.credit.set && r.credit.cn && set && cn && r.credit.set.replace(/^p(?=[a-z0-9]{3}$)/, '') === set.replace(/^p(?=[a-z0-9]{3}$)/, '') && r.credit.cn.toLowerCase() === cn)
    guesses.push({ key: c.key, score: 0.97, why: `same printing (${r.credit.set.toUpperCase()} ${r.credit.cn})` });
  if (r.credit.original) {
    const o = r.credit.original;
    let s = Math.max(...names.map((n) => similar(o, n)));
    const so = simple(o);
    if (so.length >= 4 && names.some((n) => simple(n).startsWith(so) || so.includes(simple(n)))) s = Math.max(s, 0.9);
    guesses.push({ key: c.key, score: s * 0.96, why: `small print names "${o}"` });
  }
  // same rules text (a renamed card you didn't rewrite), with matching cost and type
  if (r.rules && c.oracle) {
    const tx = similar(modernize(r.rules, r.name), modernize(c.oracle, c.name));
    const bonus = (r.manaCost && r.manaCost === c.manaCost ? 0.06 : 0) + (similar(r.typeLine, c.typeLine) > 0.9 ? 0.04 : 0);
    if (tx > 0.5) guesses.push({ key: c.key, score: Math.min(0.95, tx * 0.85 + bonus), why: tx > 0.9 ? 'same rules text' : 'similar rules text' });
  }
  const st = Math.max(...names.map((n) => similar(r.name, n)));
  guesses.push({ key: c.key, score: st, why: st > 0.97 ? 'same name' : `name looks like "${c.name}"` });
  const best = guesses.sort((a, b) => b.score - a.score)[0];
  // type line agreement nudges close calls
  const ts = similar(r.typeLine, c.typeLine);
  return { ...best, score: Math.min(0.99, best.score + 0.06 * (ts - 0.5)) };
}

const splitTypes = (tl: string) => tl.split(/\s+[—-]\s+/)[0].split(' ').filter((w) => ['Artifact', 'Creature', 'Enchantment', 'Instant', 'Sorcery', 'Land', 'Planeswalker', 'Battle'].includes(w));

/** "How to Play" cards: a horde's cover ("Horde: Swarming Chaos") or the general rules card ("Horde MtG"). */
/** "Archer Class": the explainer card for a player deck's class. */
export const isClassTitle = (name: string) => /class\s*$/i.test(name.trim()) && name.trim().split(/\s+/).length <= 4;

export function coverKind(r: Reading): 'cover' | 'rules' | null {
  if (isClassTitle(r.name)) return 'cover';
  if (!/how\s*to\s*play/i.test(r.typeLine + ' ' + r.name)) return null;
  // the general card is just "Horde MtG"; a horde's own cover is "Horde: <its name>"
  return /^horde\s*:?\s*(mtg)?\s*$/i.test(r.name) || !/^horde\b/i.test(r.name) ? 'rules' : 'cover';
}

/** Which horde deck a cover belongs to: the creature types it lists ("60 x 1/1 Goblin") against each deck's cards. */
export function coverFit(r: Reading, decks: Deck[], db: DB): { id: string; score: number }[] {
  const text = (r.name + ' ' + r.rules + ' ' + r.flavor).toLowerCase();
  const words = new Set(text.match(/[a-z]+/g) ?? []);
  const sing = (w: string) => w.replace(/ies$/, 'y').replace(/(?<=[^s])s$/, '');
  if (isClassTitle(r.name)) {
    // a class card goes on the player deck of that class: by name ("Archer Class" → Archer), else by what the text talks about
    const cls = sing(r.name.trim().replace(/\s*class\s*$/i, '').toLowerCase());
    return decks
      .filter((d) => d.kind === 'player')
      .map((d) => {
        const n = sing(d.name.toLowerCase().replace(/\s*\(.*\)$/, '').trim());
        let s = n === cls ? 10 : 0;
        for (const w of words) if (n.length >= 4 && (w === n || sing(w) === n || (n.length >= 6 && w.startsWith(n)))) s += 2;
        return { id: d.id, score: s };
      })
      .sort((a, b) => b.score - a.score);
  }
  return decks
    .filter((d) => d.kind === 'horde')
    .map((d) => {
      const types = new Map<string, number>();
      for (const e of d.entries) {
        const c = db.cards[e.key];
        for (const t of c?.subtypes ?? []) types.set(t.toLowerCase(), (types.get(t.toLowerCase()) ?? 0) + e.qty);
      }
      let s = 0;
      for (const n of d.name.toLowerCase().split(/\s+/)) if (words.has(n) || words.has(sing(n))) s += 3;
      for (const [t, q] of types) if (words.has(t) || [...words].some((w) => sing(w) === t)) s += 1 + Math.log10(1 + q);
      return { id: d.id, score: s };
    })
    .sort((a, b) => b.score - a.score);
}

export function isBasic(r: Reading) {
  return /\bbasic\b/i.test(r.typeLine) || /^(plains|island|swamp|mountain|forest|wastes)$/i.test(r.name);
}

export interface Plan {
  scan: number;
  /** other scans that are the same picture (e.g. extra copies) */
  copies: number[];
  reading: Reading;
  guesses: Guess[];
  /** chosen deck card key, or null for none */
  match: string | null;
  /** add: not in the deck yet; add it as a new card */
  kind: 'edited' | 'same' | 'basic' | 'none' | 'cover' | 'rules' | 'add';
  /** recognized by its picture (untouched card) */
  picture?: boolean;
  /** for a horde cover: the horde deck it goes on */
  coverDeck?: string | null;
  /** what changed versus the matched card */
  changes: string[];
  use: boolean;
}

export function deckCards(deck: Deck, db: DB): Card[] {
  const seen = new Set<string>();
  const out: Card[] = [];
  for (const e of deck.entries) {
    const c = db.cards[e.key];
    if (c && !seen.has(c.key)) seen.add(c.key), out.push(c);
  }
  return out;
}

export function diff(r: Reading, c: Card): string[] {
  const ch: string[] = [];
  if (similar(r.name, c.name) < 0.95) ch.push('name');
  if (r.typeLine && similar(r.typeLine, c.typeLine) < 0.85) ch.push('type');
  // old printings say things the old way ("comes into play", "spells you play"); flavor text may have been read in too
  if (r.rules && !sameRules(c.oracle, r.rules, c.name, r.name)) ch.push('text');
  if (r.power && c.power != null && (r.power !== c.power || r.toughness !== c.toughness)) ch.push('P/T');
  if (r.manaCost != null && r.manaCost.replace(/\s/g, '') !== c.manaCost.replace(/\s/g, '')) ch.push('cost');
  else if (r.manaCost == null && colorChange(r, c)) ch.push('colors');
  return ch;
}

/** Score every deck card for every scan, then hand out matches best-first so no card is used twice. */
export function plan(readings: Map<number, Reading>, groups: Map<number, number[]>, cards: Card[], decks: Deck[] = [], db?: DB, pictures: Map<number, string> = new Map()): Plan[] {
  const plans: Plan[] = [];
  const deckKeys = new Set(cards.map((c) => c.key));
  for (const [id, r] of readings) {
    // same picture as the card's own: certain, and unchanged
    const pk = pictures.get(id);
    if (pk && deckKeys.has(pk)) {
      plans.push({ scan: id, copies: groups.get(id) ?? [], reading: r, guesses: [{ key: pk, score: 0.995, why: 'same picture as the card in your deck' }], match: pk, kind: 'same', changes: [], use: false, picture: true });
      continue;
    }
    const ck = coverKind(r);
    if (ck) {
      const best = ck === 'cover' && db ? coverFit(r, decks, db)[0] : undefined;
      const coverDeck = best && best.score > 0 ? best.id : null;
      plans.push({ scan: id, copies: groups.get(id) ?? [], reading: r, guesses: [], match: null, kind: ck, coverDeck, changes: [], use: ck === 'rules' || !!coverDeck });
      continue;
    }
    const guesses = cards.map((c) => fit(r, c)).sort((a, b) => b.score - a.score).slice(0, 8);
    plans.push({ scan: id, copies: groups.get(id) ?? [], reading: r, guesses, match: null, kind: 'none', changes: [], use: false });
  }
  const taken = new Set<string>(plans.filter((p) => p.picture).map((p) => p.match!));
  const pairs = plans.filter((p) => !p.picture && !isBasic(p.reading) && p.kind !== 'cover' && p.kind !== 'rules').flatMap((p) => p.guesses.map((g) => ({ p, g })));
  pairs.sort((a, b) => b.g.score - a.g.score);
  for (const { p, g } of pairs) {
    if (p.match || taken.has(g.key) || g.score < 0.45) continue;
    p.match = g.key;
    taken.add(g.key);
  }
  // leftovers: if only a few deck cards are still free, suggest one of the same card type
  for (const p of plans) {
    if (p.match || p.picture || isBasic(p.reading) || p.kind === 'cover' || p.kind === 'rules') continue;
    const ty = splitTypes(p.reading.typeLine);
    const free = cards.filter((c) => !taken.has(c.key) && !/\bbasic\b/i.test(c.typeLine));
    const same = free.filter((c) => c.types.some((t) => ty.includes(t)));
    const pick = same.length === 1 ? same[0] : free.length === 1 ? free[0] : null;
    if (!pick) continue;
    const g: Guess = { key: pick.key, score: 0.5, why: same.length === 1 ? `the only ${ty.join(' ').toLowerCase()} left unmatched` : 'the only deck card left unmatched' };
    p.guesses = [g, ...p.guesses.filter((x) => x.key !== pick.key)];
    p.match = pick.key;
    taken.add(pick.key);
  }
  const byKey = new Map(cards.map((c) => [c.key, c]));
  for (const p of plans) {
    if (p.kind === 'cover' || p.kind === 'rules' || p.picture) continue;
    // a near miss of the matched card's own name is a misread, not a rename: use the real name
    const c = byKey.get(p.match ?? '');
    if (c && p.reading.name !== c.name && similar(p.reading.name, c.name) >= 0.8) p.reading = { ...p.reading, name: c.name };
    settle(p, byKey.get(p.match ?? ''));
    if (confidence(p) < 0.6) p.use = false;
  }
  return plans;
}

export function settle(p: Plan, c: Card | undefined) {
  const ck = coverKind(p.reading);
  if (ck) {
    p.kind = ck;
    return;
  }
  if (isBasic(p.reading)) {
    p.kind = 'basic';
    p.use = false;
    p.changes = [];
    return;
  }
  if (!c) {
    p.kind = 'none';
    p.use = false;
    p.changes = [];
    return;
  }
  p.changes = diff(p.reading, c);
  p.kind = p.changes.length ? 'edited' : 'same';
  p.use = p.kind === 'edited';
}

export function confidence(p: Plan): number {
  return p.guesses.find((g) => g.key === p.match)?.score ?? 0;
}

/** Which deck do these cards belong to? */
export function bestDeck(readings: Reading[], decks: Deck[], db: DB): { id: string; score: number }[] {
  return decks
    .map((d) => {
      const cards = deckCards(d, db);
      let s = 0;
      for (const r of readings) if (!isBasic(r) && !coverKind(r)) s += Math.max(0, ...cards.map((c) => fit(r, c).score));
      return { id: d.id, score: s / Math.max(1, readings.length) };
    })
    .sort((a, b) => b.score - a.score);
}

/* ---------------- step 4: images for the new card ---------------- */

export function cardImages(scan: Scan): { cover?: string; normal?: string; small?: string; art: string } {
  if (scan.artOnly) return { art: scan.artOnly };
  const cv = scan.canvas;
  const jpeg = (c: HTMLCanvasElement, q = 0.85) => c.toDataURL('image/jpeg', q);
  const [x0, y0, x1, y1] = FRAME.art;
  const art = document.createElement('canvas');
  const w = (x1 - x0) * cv.width, h = (y1 - y0) * cv.height;
  const s = Math.min(1, 520 / w);
  art.width = Math.round(w * s);
  art.height = Math.round(h * s);
  const g = art.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(cv, x0 * cv.width, y0 * cv.height, w, h, 0, 0, art.width, art.height);
  return { cover: jpeg(scaleTo(cv, 680), 0.86), normal: jpeg(scaleTo(cv, 488)), small: jpeg(scaleTo(cv, 292), 0.82), art: jpeg(art) };
}

/** Group duplicate pictures; returns representative id → other ids */
export function groupCopies(scans: Scan[]): Map<number, number[]> {
  const groups = new Map<number, number[]>();
  const reps: Scan[] = [];
  for (const s of scans) {
    const rep = reps.find((r) => samePicture(r.print, s.print));
    if (rep) groups.get(rep.id)!.push(s.id);
    else reps.push(s), groups.set(s.id, []);
  }
  return groups;
}

/* ---------------- Card Conjurer saved cards ---------------- */

/** Card Conjurer's text codes → plain text: {i}{/i}, {flavor}, {lns}, {bar}, font and size codes. */
function ccText(s: string): { text: string; flavor: string } {
  let t = (s ?? '').replace(/\{(lns|line|bar|divider)\}/gi, '\n').replace(/\/\/\//g, '{flavor}').replace(/\/\//g, '\n');
  let flavor = '';
  const fi = t.search(/\{(flavor|oldflavor)\}/i);
  if (fi >= 0) (flavor = t.slice(fi)), (t = t.slice(0, fi));
  const clean = (x: string) =>
    x
      .replace(/\{\/?[a-z][a-z0-9.\-]*\}/gi, (m) => (/^\{(\d+|[wubrgcxyzsqt]|[wubrg2]\/[wubrgp]|e|chaos|untap|tk|planeswalker|pw)\}$/i.test(m) ? m.toUpperCase() : ''))
      .replace(/[ \t]+/g, ' ')
      .replace(/\n\s+/g, '\n')
      .trim();
  return { text: clean(t), flavor: clean(flavor) };
}

/** Read a "saved-cards.cardconjurer" file (Card Conjurer › Import/Save › Download all saved cards): exact text, cost and art. */
export async function readCardConjurer(file: File): Promise<{ scans: Scan[]; readings: Map<number, Reading> }> {
  const raw = JSON.parse(await file.text());
  const items: { key: string; data: any }[] = Array.isArray(raw) ? raw.map((x: any) => (x && x.data ? x : { key: x?.text?.title?.text ?? '', data: x })) : [{ key: raw?.text?.title?.text ?? '', data: raw }];
  const scans: Scan[] = [];
  const readings = new Map<number, Reading>();
  for (const { key, data } of items) {
    const t = data?.text ?? {};
    const name = ccText(t.title?.text ?? key).text.replace(/\n/g, ' ');
    if (!name) continue;
    const rules = ccText(t.rules?.text ?? '');
    const pt = ccText(t.pt?.text ?? '').text.match(/^(\S+)\s*\/\s*(\S+)$/);
    const mana = ccText(t.mana?.text ?? '').text.replace(/\s/g, '').toUpperCase();
    const art: string | undefined = typeof data.artSource === 'string' && !/blank\.png$/.test(data.artSource) ? data.artSource : undefined;
    const thumbC = document.createElement('canvas');
    thumbC.width = 160;
    thumbC.height = 117;
    let thumb = '';
    let artUrl = art ?? '';
    if (art) {
      // keep the art small enough to store: re-encode it as a 520px JPEG when the browser can read it
      await new Promise<void>((res) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          try {
            const w = Math.min(520, img.naturalWidth), h = Math.round((img.naturalHeight / img.naturalWidth) * w);
            const c = document.createElement('canvas');
            c.width = w;
            c.height = h;
            c.getContext('2d')!.drawImage(img, 0, 0, w, h);
            artUrl = c.toDataURL('image/jpeg', 0.85);
            thumbC.getContext('2d')!.drawImage(img, 0, 0, 160, 117);
            thumb = thumbC.toDataURL('image/jpeg', 0.8);
          } catch {
            thumb = art;
          }
          res();
        };
        img.onerror = () => res();
        img.src = art.startsWith('/') ? 'https://cardconjurer.app' + art : art;
      });
    }
    const id = scans.length;
    scans.push({ id, page: 0, canvas: thumbC, thumb, print: new Uint8Array(352), look: new Uint8Array(1056).map((_, i) => (i * 37 + id * 101) % 256), artOnly: artUrl || undefined });
    readings.set(id, { name, typeLine: ccText(t.type?.text ?? '').text.replace(/\n/g, ' ').replace(/\s+-\s+/, ' — '), rules: rules.text, flavor: rules.flavor, power: pt?.[1], toughness: pt?.[2], manaCost: mana || undefined, credit: { raw: '' }, frame: null });
  }
  return { scans, readings };
}
