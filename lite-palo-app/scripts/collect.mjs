// Collects headlines from Prothom Alo and merges them into one JSON file per day.
// Usage: node scripts/collect.mjs data
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';

const dir = process.argv[2] || 'data';
const API = process.env.API_BASE || 'https://www.prothomalo.com';
const FIELDS = 'id,slug,headline,sections,published-at,hero-image-s3-key,author-name';
const KEEP_DAYS = 7;
const MAX_PAGES = 20;

const dhakaDay = ms => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(ms);
const readJSON = async (f, fallback) => { try { return JSON.parse(await readFile(f, 'utf8')); } catch { return fallback; } };

await mkdir(dir, { recursive: true });
const days = new Map();   // date -> Map(id -> story)
for (const f of await readdir(dir)) {
  const m = f.match(/^(\d{4}-\d\d-\d\d)\.json$/);
  if (m) days.set(m[1], new Map((await readJSON(`${dir}/${f}`, { stories: [] })).stories.map(s => [s.id, s])));
}
const known = new Set([...days.values()].flatMap(d => [...d.keys()]));
const oldest = Date.now() - KEEP_DAYS * 864e5;

let offset = 0, added = 0, quiet = 0;
for (let page = 0; page < MAX_PAGES; page++) {
  const res = await fetch(`${API}/api/v1/stories?limit=100&offset=${offset}&fields=${FIELDS}`,
    { headers: { 'User-Agent': 'lite-palo-reader (personal news reader)' }, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`Prothom Alo API returned HTTP ${res.status}`);
  const list = (await res.json()).stories || [];
  if (!list.length) break;
  offset += list.length;

  let fresh = 0;
  for (const s of list) {
    const at = s['published-at'];
    if (!s.id || !s.slug || !s.headline || !at || at < oldest) continue;
    if (!known.has(s.id)) { fresh++; added++; known.add(s.id); }
    const day = dhakaDay(at);
    if (!days.has(day)) days.set(day, new Map());
    days.get(day).set(s.id, {
      id: s.id, slug: s.slug, headline: s.headline, at, img: s['hero-image-s3-key'], author: s['author-name'],
      section: s.sections?.[0]?.['display-name'] || s.sections?.[0]?.name || '',
    });
  }
  // Updated stories can reorder the feed, so wait for two pages with nothing new before stopping.
  quiet = fresh ? 0 : quiet + 1;
  console.log(`page ${page + 1}: ${list.length} stories, ${fresh} new`);
  if (quiet >= 2) break;
  await new Promise(r => setTimeout(r, 1000));   // be polite
}

const index = [];
for (const date of [...days.keys()].sort().reverse()) {
  if (date < dhakaDay(oldest)) { await rm(`${dir}/${date}.json`, { force: true }); continue; }
  const stories = [...days.get(date).values()].sort((a, b) => b.at - a.at);
  await writeFile(`${dir}/${date}.json`, JSON.stringify({ stories }));
  index.push({ date, count: stories.length });
}
if (!index.length) throw new Error('No stories collected. The API response format may differ.');
await writeFile(`${dir}/index.json`, JSON.stringify({ updated: Date.now(), days: index }));
console.log(`added ${added}; ${index.map(d => `${d.date}: ${d.count}`).join(', ')}`);
