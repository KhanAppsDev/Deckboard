// Weekly card data from Scryfall's bulk export (https://scryfall.com/docs/api/bulk-data).
// Run by the deploy workflow at most once a week (cached between runs), so the site
// searches its own copy instead of asking Scryfall for every Brainstorm query.
// Writes public/data/cards.json (trimmed Oracle Cards) and public/data/meta.json.
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';

const OUT = 'public/data';
const HEADERS = { 'User-Agent': 'Deckboard/1.0 (personal deck tool; github.com/KhanAppsDev/Deckboard)', Accept: 'application/json' };

if (existsSync(`${OUT}/meta.json`) && process.env.FORCE !== '1') {
  const m = JSON.parse(readFileSync(`${OUT}/meta.json`, 'utf8'));
  if (Date.now() - m.fetched < 7 * 24 * 3600 * 1000) {
    console.log(`card data from ${new Date(m.fetched).toISOString()} is under a week old: keeping it`);
    process.exit(0);
  }
}

let list, all;
try {
  const getJson = async (u) => {
    const r = await fetch(u, { headers: HEADERS });
    const text = await r.text();
    if (!r.ok || text.startsWith('<')) throw new Error(`${u} → ${r.status} ${text.slice(0, 200).replace(/\s+/g, ' ')}`);
    return JSON.parse(text);
  };
  list = await getJson('https://api.scryfall.com/bulk-data/oracle-cards').catch(async (e) => {
    console.warn(e.message);
    return (await getJson('https://api.scryfall.com/bulk-data')).data.find((x) => x.type === 'oracle_cards');
  });
  // the download link's field name: download_uri in the docs; find it by shape in case it moves
  // Scryfall now serves bulk files as gzipped JSON lines (jsonl_download_uri); older docs say download_uri (one JSON array)
  const link = list.jsonl_download_uri ?? list.download_uri ?? Object.values(list).find((v) => typeof v === 'string' && /^https:\/\/data\.scryfall\.io\/.+\.json/.test(v));
  console.log(`bulk entry fields: ${Object.keys(list).join(', ')}`);
  console.log(`downloading ${list.name ?? list.type}, ${list.size ? (list.size / 1e6).toFixed(0) + ' MB' : 'size unknown'}, updated ${list.updated_at}: ${link}`);
  const r = await fetch(link, { headers: HEADERS });
  if (!r.ok) throw new Error(`${link} → ${r.status}`);
  let buf = Buffer.from(await r.arrayBuffer());
  if (buf[0] === 0x1f && buf[1] === 0x8b) buf = (await import('node:zlib')).gunzipSync(buf);
  const text = buf.toString('utf8').trim();
  all = text.startsWith('[') ? JSON.parse(text) : text.split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
  if (!Array.isArray(all)) throw new Error(`expected a list of cards, got ${Object.keys(all).slice(0, 8).join(', ')}`);
} catch (e) {
  // Scryfall unreachable: keep last week's copy rather than failing the deploy
  console.warn('bulk download failed:', e.message);
  // never fail the deploy over it: the site falls back to asking Scryfall directly, and the next daily run tries again
  process.exit(0);
}

// images: https://cards.scryfall.io/<size>/<face>/a/b/<id>.jpg?<stamp>  →  keep "<face>/a/b/<id>.jpg?<stamp>"
const img = (u) => (u?.normal ? u.normal.replace(/^https:\/\/cards\.scryfall\.io\/normal\//, '') : undefined);
const face = (f) => ({ n: f.name, m: f.mana_cost || undefined, t: f.type_line, o: f.oracle_text || undefined, c: f.colors, p: f.power, d: f.toughness, l: f.loyalty, i: img(f.image_uris), f: f.flavor_text || undefined });
const cards = [];
for (const c of all) {
  if (!c.games?.includes('paper')) continue;
  if (['funny', 'memorabilia', 'minigame'].includes(c.set_type) && c.layout !== 'token') continue;
  if (['art_series', 'emblem', 'planar', 'scheme', 'vanguard'].includes(c.layout)) continue;
  cards.push({
    id: c.id,
    n: c.name,
    m: c.mana_cost || undefined,
    v: c.cmc,
    t: c.type_line,
    o: c.oracle_text || undefined,
    p: c.power,
    d: c.toughness,
    l: c.loyalty,
    c: c.colors,
    ci: c.color_identity,
    k: c.keywords?.length ? c.keywords : undefined,
    y: c.layout,
    r: c.rarity,
    s: c.set,
    cn: c.collector_number,
    e: c.edhrec_rank,
    i: img(c.image_uris),
    f: c.flavor_text || undefined,
    cf: c.card_faces?.map(face),
  });
}
mkdirSync(OUT, { recursive: true });
writeFileSync(`${OUT}/cards.json`, JSON.stringify(cards));
writeFileSync(`${OUT}/meta.json`, JSON.stringify({ fetched: Date.now(), scryfall: list.updated_at, n: cards.length }));
if (process.env.GITHUB_OUTPUT) (await import('node:fs')).appendFileSync(process.env.GITHUB_OUTPUT, 'updated=1\n');
console.log(`wrote ${cards.length} cards, ${(JSON.stringify(cards).length / 1e6).toFixed(1)} MB`);
