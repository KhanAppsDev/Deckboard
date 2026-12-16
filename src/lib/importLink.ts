/**
 * Moxfield (and most deck sites) don't let other websites read their decks,
 * so the import runs as a bookmarklet: on the deck page, in the user's own
 * browser, it reads the deck the same way the Moxfield page does and sends it
 * to Deckboard in the URL hash. Every card carries its exact printing
 * (set + collector number) so tokens like three different "Dinosaur"s stay apart.
 */

export interface ImportPayload {
  name: string;
  list: string;
  source?: string;
  kind?: 'player' | 'horde';
}

export function bookmarkletCode(appUrl: string): string {
  const src = `
(async () => {
  const m = location.pathname.match(/\\/decks\\/([\\w-]+)/);
  if (!/moxfield\\.com$/.test(location.hostname) || !m) { alert('Open a deck on moxfield.com first, then click this bookmark.'); return; }
  try {
    const r = await fetch('https://api2.moxfield.com/v3/decks/all/' + m[1]);
    if (!r.ok) throw new Error('Moxfield said ' + r.status);
    const j = await r.json();
    const L = [];
    const add = (b, h) => {
      const cs = Object.values((j.boards && j.boards[b] && j.boards[b].cards) || {});
      if (!cs.length) return;
      L.push(h);
      for (const c of cs) {
        const k = c.card || {};
        L.push(c.quantity + ' ' + k.name + (k.set && k.cn ? ' (' + String(k.set).toUpperCase() + ') ' + k.cn : ''));
      }
    };
    add('commanders', 'Commander');
    add('companions', 'Companion');
    add('mainboard', 'Deck');
    add('sideboard', 'Sideboard');
    const p = { name: j.name, list: L.join('\\n'), source: location.href };
    const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(p)))).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
    window.open(${JSON.stringify(appUrl)} + '#import=' + b64, '_blank');
  } catch (e) { alert('Deckboard import failed: ' + e.message); }
})();`;
  return 'javascript:' + encodeURIComponent(src.replace(/\n\s*/g, ' ').trim());
}

export function readImportHash(hash: string): ImportPayload | null {
  const m = hash.match(/^#import=([\w-]+)/);
  if (!m) return null;
  try {
    const b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = decodeURIComponent(escape(atob(b64 + '==='.slice((b64.length + 3) % 4))));
    const p = JSON.parse(json);
    if (typeof p.list !== 'string') return null;
    return { name: String(p.name ?? ''), list: p.list, source: p.source, kind: /horde/i.test(p.name ?? '') ? 'horde' : 'player' };
  } catch {
    return null;
  }
}

export const isDeckSiteUrl = (s: string) => /^\s*https?:\/\/(www\.)?(moxfield|archidekt|tappedout|deckstats|mtggoldfish)\.(com|net)\//i.test(s);

export const appUrl = () => (location.protocol.startsWith('http') ? location.origin + location.pathname : 'https://khanappsdev.github.io/Deckboard/');
