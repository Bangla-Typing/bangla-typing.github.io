const $ = s => document.querySelector(s);
const IMG = 'https://images.prothomalo.com/';
const SITE = 'https://www.prothomalo.com';
const PAGE = 50;
const FIELDS = 'id,slug,headline,sections,published-at,hero-image-s3-key,author-name';

/* ---------- storage and preferences ---------- */
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const prefs = Object.assign(
  { theme: 'auto', size: 19, leading: '1.85', font: 'serif', images: true, swipe: true, engine: 'auto', voice: '', rate: 1, api: '' },
  load('palo.prefs', {}));
const read = new Set(load('palo.read', []));
const FONTS = { serif: '"Noto Serif Bengali",serif', sans: '"Noto Sans Bengali",sans-serif', hind: '"Hind Siliguri",sans-serif', system: 'system-ui,sans-serif' };
const api = () => (prefs.api || SITE).replace(/\/+$/, '') + '/api/v1/';

/* ---------- icons ---------- */
const P = {
  search: 'M11 19a8 8 0 1 1 0-16 8 8 0 0 1 0 16zM21 21l-4.3-4.3', refresh: 'M20 11a8 8 0 1 0-2 5.3M20 4v7h-7',
  menu: 'M4 7h16M4 12h16M4 17h16', back: 'M19 12H5M12 19l-7-7 7-7', prev: 'M15 18l-6-6 6-6', next: 'M9 18l6-6-6-6',
  listen: 'M11 5 6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14', play: 'M7 4l13 8-13 8z', pause: 'M8 5v14M16 5v14', stop: 'M6 6l12 12M18 6 6 18',
};
const icon = n => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${P[n]}"/></svg>`;
$('#searchBtn').innerHTML = icon('search'); $('#refreshBtn').innerHTML = icon('refresh'); $('.bar-row [data-open]').innerHTML = icon('menu');
[['#backBtn', 'back'], ['#prevBtn', 'prev'], ['#listenBtn', 'listen'], ['#nextBtn', 'next'], ['.dock [data-open]', 'menu']]
  .forEach(([s, n]) => $(s + ' .ic').innerHTML = icon(n));
$('#ttsBack').innerHTML = icon('prev'); $('#ttsFwd').innerHTML = icon('next'); $('#ttsStop').innerHTML = icon('stop');

/* ---------- helpers ---------- */
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) n.setAttribute(k, v);
  n.append(...kids.filter(Boolean));
  return n;
}
let toastTimer;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 3500);
}
async function getJSON(url) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 12000);
  try {
    const r = await fetch(url, { signal: c.signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}
const imgURL = (key, w) => key ? IMG + encodeURI(key) + `?w=${w}&auto=format%2Ccompress` : '';
const rel = new Intl.RelativeTimeFormat('bn', { numeric: 'auto' });
function ago(ms) {
  const m = Math.round((ms - Date.now()) / 60000);
  if (m > -60) return rel.format(m, 'minute');
  if (m > -1440) return rel.format(Math.round(m / 60), 'hour');
  return new Date(ms).toLocaleDateString('bn-BD', { day: 'numeric', month: 'long' });
}

/* ---------- data ---------- */
const stories = new Map();   // id -> slim story
let section = '', shown = 60, liveOffset = 0, liveDone = false, pendingDays = [], query = null;

const slim = s => ({
  id: s.id, slug: s.slug, headline: s.headline, at: s.at ?? s['published-at'] ?? s['last-published-at'],
  img: s.img ?? s['hero-image-s3-key'], author: s.author ?? s['author-name'],
  section: s.section ?? s.sections?.[0]?.['display-name'] ?? s.sections?.[0]?.name ?? '',
});
const add = arr => (arr || []).forEach(s => { if (s?.id && s.slug && s.headline) stories.set(s.id, slim(s)); });
const sorted = () => [...stories.values()].sort((a, b) => b.at - a.at);

async function loadLive() {
  const d = await getJSON(`${api()}stories?limit=${PAGE}&offset=${liveOffset}&fields=${FIELDS}`);
  const got = d.stories || [];
  liveOffset += got.length;            // the server may return fewer than we ask for
  liveDone = !got.length;
  add(got);
}
async function loadArchiveDay() {
  const day = pendingDays.shift();
  if (day) add((await getJSON(`data/${day}.json`)).stories);
}

async function refresh() {
  $('#status').textContent = 'Loading latest news…';
  liveOffset = 0; liveDone = false;
  let archiveAt = 0;
  const archive = (async () => {
    const index = await getJSON('data/index.json?t=' + Math.floor(Date.now() / 3e5));
    archiveAt = index.updated;
    pendingDays = index.days.map(d => d.date);
    await loadArchiveDay(); await loadArchiveDay();
    render();
  })();
  const live = loadLive().then(render);
  const [a, l] = await Promise.allSettled([archive, live]);
  if (!stories.size) add(load('palo.list', []));
  save('palo.list', sorted().slice(0, 150));
  render();
  $('#status').textContent =
    l.status === 'fulfilled' ? 'Updated just now · live'
    : a.status === 'fulfilled' ? `Saved archive, collected ${ago(archiveAt)} (live feed unreachable)`
    : stories.size ? 'Offline. Showing saved headlines.'
    : 'Could not load news. Open Menu → Data source and tap "Test connection".';
}

/* ---------- list ---------- */
const current = () => (query ?? sorted()).filter(s => !section || s.section === section);
let sectionsSignature = '';
function renderChips() {
  const count = {};
  for (const s of stories.values()) if (s.section) count[s.section] = (count[s.section] || 0) + 1;
  const names = Object.keys(count).sort((a, b) => count[b] - count[a]).slice(0, 14);
  if (section && !names.includes(section)) names.push(section);
  const sig = names.join() + section;
  if (sig === sectionsSignature) return;
  sectionsSignature = sig;
  $('#chips').replaceChildren(...['', ...names].map(n => {
    const b = el('button', { 'aria-pressed': n === section }, n || 'সব খবর');
    b.onclick = () => { section = n; shown = 60; render(); scrollTo(0, 0); };
    return b;
  }));
}
function render() {
  renderChips();
  const all = current();
  let day = '';
  const nodes = [];
  for (const s of all.slice(0, shown)) {
    const d = new Date(s.at).toLocaleDateString('bn-BD', { weekday: 'long', day: 'numeric', month: 'long' });
    if (d !== day && !query) nodes.push(el('h3', { class: 'day' }, day = d));
    nodes.push(el('a', { class: 'item' + (read.has(s.id) ? ' read' : ''), href: '#/a/' + s.slug },
      el('div', {}, el('h2', {}, s.headline), el('small', {}, [s.section, ago(s.at)].filter(Boolean).join(' · '))),
      prefs.images && s.img && el('img', { src: imgURL(s.img, 240), alt: '', loading: 'lazy', width: 96, height: 72 })));
  }
  if (!nodes.length && stories.size) nodes.push(el('p', { class: 'status' }, 'কিছু পাওয়া যায়নি।'));
  $('#list').replaceChildren(...nodes);
  $('#moreBtn').hidden = !!query || (all.length <= shown && liveDone && !pendingDays.length);
}
$('#moreBtn').onclick = async e => {
  e.target.disabled = true;
  shown += 60;
  try {
    if (current().length < shown) {
      const tasks = [];
      if (pendingDays.length) tasks.push(loadArchiveDay());
      if (!liveDone) tasks.push(loadLive());
      const res = await Promise.allSettled(tasks);
      if (res.length && res.every(r => r.status === 'rejected')) toast('Could not load older news.');
    }
    render();
  } finally { e.target.disabled = false; }
};

/* ---------- search ---------- */
$('#searchBtn').onclick = () => { $('#searchForm').hidden = false; $('#searchInput').focus(); };
$('#searchClose').onclick = () => { $('#searchForm').hidden = true; $('#searchInput').value = ''; query = null; render(); };
$('#searchForm').onsubmit = async e => {
  e.preventDefault();
  const q = $('#searchInput').value.trim();
  if (!q) return;
  $('#searchInput').blur(); section = '';
  const local = sorted().filter(s => s.headline.toLowerCase().includes(q.toLowerCase()));
  query = local; shown = 60; render();
  try {
    const d = await getJSON(`${api()}search?q=${encodeURIComponent(q)}&limit=40`);
    const found = (d.results?.stories || []).map(slim);
    add(found);
    query = [...new Map([...local, ...found].map(s => [s.id, s])).values()].sort((a, b) => b.at - a.at);
    render();
  } catch { toast('Live search unavailable. Showing matches from loaded news.'); }
};

/* ---------- article ---------- */
const ALLOWED = new Set(['P', 'B', 'STRONG', 'I', 'EM', 'A', 'UL', 'OL', 'LI', 'BR', 'H2', 'H3', 'BLOCKQUOTE']);
/* Rebuild API HTML from an allow-list, so nothing from the network can run */
function clean(html) {
  const doc = new DOMParser().parseFromString(html || '', 'text/html');
  const walk = node => [...node.childNodes].flatMap(c => {
    if (c.nodeType === 3) return [c.textContent];
    if (c.nodeType !== 1 || /^(SCRIPT|STYLE|IFRAME|OBJECT|TEMPLATE)$/.test(c.tagName)) return [];
    if (!ALLOWED.has(c.tagName)) return walk(c);
    const n = el(c.tagName.toLowerCase());
    const href = c.getAttribute('href');
    if (c.tagName === 'A' && /^https?:\/\//i.test(href || '')) { n.href = href; n.target = '_blank'; n.rel = 'noopener noreferrer'; }
    n.append(...walk(c));
    return [n];
  });
  return walk(doc.body);
}
function element(e) {
  if (e.type === 'image' && e['image-s3-key']) {
    return prefs.images ? [el('figure', {},
      el('img', { src: imgURL(e['image-s3-key'], 800), alt: e.title || '', loading: 'lazy' }),
      e.title && el('figcaption', {}, new DOMParser().parseFromString(e.title, 'text/html').body.textContent))] : [];
  }
  if (e.type === 'title') return e.text ? [el('h2', {}, ...clean(e.text).map(n => n.textContent ?? n))] : [];
  if (e.type === 'composite') return Object.values(e['story-elements'] || {}).flatMap(element);
  if (e.type === 'text' && e.text) {
    const nodes = clean(e.text);
    return e.subtype === 'blockquote' || e.subtype === 'quote' ? [el('blockquote', {}, ...nodes)] : nodes;
  }
  const link = e.url || e['embed-url'];
  return /^https?:\/\//.test(link || '') ? [el('p', {}, el('a', { href: link, target: '_blank', rel: 'noopener noreferrer' }, 'ভিডিও বা অন্য কনটেন্ট খুলুন ↗'))] : [];
}

let article = null, listY = 0, opening = 0;
async function openArticle(slug) {
  const token = ++opening;
  TTS.stop();
  if ($('#reader').hidden) listY = scrollY;
  $('#home').hidden = true; $('#reader').hidden = false; document.body.classList.add('reading');
  const meta = sorted().find(s => s.slug === slug) || { slug, headline: '' };
  article = meta;
  const url = `${SITE}/${slug}`;
  $('#originalBtn').href = url;
  const box = $('#article');
  box.replaceChildren(el('h1', {}, meta.headline), el('p', { class: 'meta' }, 'Loading…'));
  scrollTo(0, 0); $('#dock').classList.remove('away'); updateNav();
  try {
    const { story } = await getJSON(`${api()}stories-by-slug?slug=${encodeURIComponent(slug)}`);
    if (token !== opening) return;
    article = { ...meta, ...slim(story) };
    const body = (story.cards || []).flatMap(c => c['story-elements'] || []).flatMap(element);
    const paragraphs = body.map(n => typeof n === 'string' ? (n.trim() ? el('p', {}, n) : null) : n).filter(Boolean);
    const hero = story['hero-image-s3-key'];
    box.replaceChildren(
      el('p', { class: 'kicker' }, article.section),
      el('h1', {}, story.headline),
      el('p', { class: 'meta' }, [article.author, new Date(article.at).toLocaleString('bn-BD', { dateStyle: 'long', timeStyle: 'short' })].filter(Boolean).join(' · ')),
      ...(prefs.images && hero ? [el('figure', {}, el('img', { src: imgURL(hero, 800), alt: '' }))] : []),
      ...(paragraphs.length ? paragraphs : [el('p', {}, 'এই খবরের পূর্ণ লেখা পাওয়া যায়নি। Menu → Original')]));
    read.add(article.id); save('palo.read', [...read].slice(-1500));
  } catch {
    if (token !== opening) return;
    box.replaceChildren(el('h1', {}, meta.headline),
      el('p', {}, 'Could not load this article.'),
      el('p', {}, el('a', { href: url, target: '_blank', rel: 'noopener' }, 'মূল সাইটে পড়ুন ↗')));
  }
  updateNav(); onScroll();
}
function neighbour(d) {
  const list = current();
  const at = list.findIndex(s => s.slug === article?.slug);
  return at < 0 ? null : list[at + d];
}
function updateNav() { $('#prevBtn').disabled = !neighbour(-1); $('#nextBtn').disabled = !neighbour(1); }
function go(d) {
  const s = neighbour(d);
  if (!s) return toast(d > 0 ? 'No more articles' : 'This is the newest');
  history.replaceState(history.state, '', '#/a/' + s.slug);
  openArticle(s.slug);
}
$('#prevBtn').onclick = () => go(-1);
$('#nextBtn').onclick = () => go(1);
$('#backBtn').onclick = () => history.state?.fromList ? history.back() : (history.replaceState(null, '', location.pathname), route());
addEventListener('click', e => {       // remember that we came from the list, for Back
  const a = e.target.closest('a.item');
  if (!a) return;
  e.preventDefault();
  history.pushState({ fromList: true }, '', a.getAttribute('href'));
  route();
});
function route() {
  const slug = location.hash.startsWith('#/a/') && location.hash.slice(4);
  if ($('#settings').open) $('#settings').close();
  if (slug) return openArticle(slug);
  opening++; TTS.stop(); article = null;
  $('#reader').hidden = true; $('#home').hidden = false; document.body.classList.remove('reading');
  render(); scrollTo(0, listY);
}
addEventListener('popstate', route);

/* ---------- scroll: hide bars, progress ---------- */
let lastY = 0, lastScrollAt = 0;
function onScroll() {
  const y = scrollY, down = y > lastY;
  if (Math.abs(y - lastY) > 8 || y < 60) {
    const nearEnd = innerHeight + y > document.body.scrollHeight - 120;
    $('#appbar').classList.toggle('away', down && y > 120);
    $('#dock').classList.toggle('away', down && y > 120 && !nearEnd);
    lastY = y;
  }
  const max = document.documentElement.scrollHeight - innerHeight;
  $('#progress').style.width = max > 0 ? Math.min(100, y / max * 100) + '%' : '0';
}
addEventListener('scroll', () => { lastScrollAt = Date.now(); onScroll(); }, { passive: true });

/* ---------- swipe: deliberate sideways gestures only ---------- */
let g = null;
const hint = $('#swipeHint');
const endSwipe = () => { g = null; hint.className = 'swipe-hint'; };
const reader = $('#reader');
reader.addEventListener('touchstart', e => {
  endSwipe();
  const t = e.touches[0];
  if (!prefs.swipe || e.touches.length !== 1 || e.target.closest('.dock, table, pre')) return;
  if (t.clientX < 30 || t.clientX > innerWidth - 30) return;   // system back gesture zone
  if (Date.now() - lastScrollAt < 300) return;                 // finger is stopping a fling
  if (String(getSelection())) return;
  g = { x: t.clientX, y: t.clientY, at: Date.now(), locked: false, dx: 0, drift: 0 };
}, { passive: true });
reader.addEventListener('touchmove', e => {
  if (!g) return;
  if (e.touches.length !== 1) return endSwipe();
  const t = e.touches[0], dx = t.clientX - g.x, dy = t.clientY - g.y;
  g.dx = dx; g.drift = Math.max(g.drift, Math.abs(dy));
  if (!g.locked) {
    if (Math.hypot(dx, dy) < 12) return;
    if (Math.abs(dx) < Math.abs(dy) * 2) return endSwipe();    // it's a scroll: ignore the whole gesture
    g.locked = true;
  }
  if (g.drift > 60) return endSwipe();
  const s = neighbour(dx < 0 ? 1 : -1);
  if (!s || Math.abs(dx) < 40) { hint.className = 'swipe-hint'; return; }
  hint.textContent = dx < 0 ? 'পরের খবর →' : '← আগের খবর';
  hint.className = `swipe-hint show ${dx < 0 ? 'next' : 'prev'} ${Math.abs(dx) > threshold() ? 'ready' : ''}`;
}, { passive: true });
const threshold = () => Math.min(180, Math.max(100, innerWidth * .3));
reader.addEventListener('touchend', () => {
  const s = g; endSwipe();
  if (s && s.locked && Math.abs(s.dx) > threshold() && Math.abs(s.dx) > s.drift * 2.5 && Date.now() - s.at < 700) go(s.dx < 0 ? 1 : -1);
});
reader.addEventListener('touchcancel', endSwipe);
addEventListener('keydown', e => {
  if ($('#reader').hidden || $('#settings').open || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'ArrowRight') go(1);
  if (e.key === 'ArrowLeft') go(-1);
  if (e.key === 'Escape') $('#backBtn').click();
});

/* ---------- listen ---------- */
function speechParts() {
  return [...$('#article').querySelectorAll('h1,h2,h3,p:not(.kicker):not(.meta),li,blockquote')]
    .filter(n => !n.parentElement.closest('li,blockquote') && n.textContent.trim())
    .map(n => ({ text: /[।?!.]\s*$/.test(n.textContent) ? n.textContent : n.textContent + '।', el: n }));
}
function ttsCallbacks() {
  return {
    state(s, i, n, engine) {
      $('#player').hidden = s === 'idle';
      $('#ttsToggle').innerHTML = icon(s === 'playing' ? 'pause' : 'play');
      $('#ttsInfo').textContent = `${i + 1} / ${n} · ${engine === 'online' ? 'online' : 'device'} voice`;
      $('#ttsRate').textContent = prefs.rate + '×';
      if (s === 'idle') document.querySelector('.speaking')?.classList.remove('speaking');
    },
    chunk(c) {
      document.querySelector('.speaking')?.classList.remove('speaking');
      if (!c.el) return;
      c.el.classList.add('speaking');
      const r = c.el.getBoundingClientRect();
      if ((r.top < 0 || r.bottom > innerHeight - 150) && Date.now() - lastScrollAt > 3000) c.el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    },
    error: toast,
  };
}
$('#listenBtn').onclick = () => {
  if (TTS.state !== 'idle') return TTS.toggle();
  const parts = speechParts();
  if (parts.length < 2) return toast('Article is still loading.');
  TTS.start(parts, prefs, ttsCallbacks());
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: article.headline, artist: 'Lite Palo' });
    navigator.mediaSession.setActionHandler('play', TTS.toggle);
    navigator.mediaSession.setActionHandler('pause', TTS.toggle);
  }
};
$('#testVoice').onclick = () => TTS.start([{ text: 'আমার সোনার বাংলা। এটি কণ্ঠ পরীক্ষা।' }], prefs, ttsCallbacks());
$('#ttsToggle').onclick = TTS.toggle;
$('#ttsBack').onclick = () => TTS.skip(-1);
$('#ttsFwd').onclick = () => TTS.skip(1);
$('#ttsStop').onclick = TTS.stop;
$('#ttsRate').onclick = () => {
  const steps = [1, 1.2, 1.4, 1.7, .8];
  setPref('rate', steps[(steps.indexOf(prefs.rate) + 1) % steps.length]);
  $('#ttsRate').textContent = prefs.rate + '×';
  TTS.rate(prefs.rate);
};
function voiceList() {
  const v = TTS.voices;
  $('#voiceSelect').replaceChildren(el('option', { value: '' }, v.length ? 'Automatic' : 'No Bangla voice found'),
    ...v.map(x => el('option', { value: x.voiceURI }, `${x.name} (${x.lang})`)));
  $('#voiceSelect').value = prefs.voice;
  $('#voiceNote').textContent = v.length
    ? 'A Bangla voice is available on this device.'
    : 'No Bangla voice on this device, so Auto uses the online voice (unofficial Google endpoint; article text is sent to Google). For an offline voice: Android → install/update "Speech Services by Google" and download Bangla. Windows → Microsoft Edge has Bangla voices.';
}

/* ---------- menu and settings ---------- */
function applyPrefs() {
  const root = document.documentElement;
  root.dataset.theme = prefs.theme;
  root.style.setProperty('--size', prefs.size + 'px');
  root.style.setProperty('--leading', prefs.leading);
  root.style.setProperty('--font', FONTS[prefs.font]);
  $('meta[name=theme-color]').content = getComputedStyle(root).getPropertyValue('--bg').trim();
  $('#sizeOut').textContent = prefs.size + 'px';
  $('#rateOut').textContent = prefs.rate + '×';
  document.querySelectorAll('.seg[data-pref] button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === String(prefs[b.parentElement.dataset.pref])));
  document.querySelectorAll('input[data-pref],select[data-pref]').forEach(n => {
    if (n.type === 'checkbox') n.checked = prefs[n.dataset.pref];
    else if (n !== document.activeElement) n.value = prefs[n.dataset.pref];
  });
}
function setPref(k, v) { prefs[k] = v; save('palo.prefs', prefs); applyPrefs(); }
document.querySelectorAll('.seg button').forEach(b => b.onclick = e => { e.preventDefault(); setPref(b.parentElement.dataset.pref, b.dataset.v); });
// stop a tap on a row label from "clicking" its first segment button
document.querySelectorAll('label.row').forEach(l => l.addEventListener('click', e => { if (e.target === l) e.preventDefault(); }));
document.querySelectorAll('input[data-pref],select[data-pref]').forEach(n => n.addEventListener(n.type === 'range' ? 'input' : 'change', () => {
  const k = n.dataset.pref;
  setPref(k, n.type === 'checkbox' ? n.checked : n.type === 'range' ? Number(n.value) : n.value.trim());
  if (k === 'rate') TTS.rate(prefs.rate);
  if (k === 'engine' || k === 'voice') TTS.stop();
  if (k === 'images' && !article) render();
  if (k === 'api') refresh();
}));
const sheet = $('#settings');
document.querySelectorAll('[data-open=settings]').forEach(b => b.onclick = () => { $('#articleActions').hidden = !article; voiceList(); sheet.showModal(); });
sheet.addEventListener('click', e => { if (e.target === sheet || e.target.closest('[data-close]')) sheet.close(); });

const articleText = () => speechParts().map(p => p.el.textContent).join('\n\n') + `\n\n${SITE}/${article.slug}`;
$('#copyBtn').onclick = async () => {
  try { await navigator.clipboard.writeText(articleText()); toast('Copied'); } catch { toast('Copy is not allowed in this browser'); }
  sheet.close();
};
$('#shareBtn').onclick = async () => {
  const data = { title: article.headline, url: `${SITE}/${article.slug}` };
  sheet.close();
  if (navigator.share) navigator.share(data).catch(() => {});
  else { await navigator.clipboard?.writeText(data.url); toast('Link copied'); }
};
$('#pdfBtn').onclick = () => { sheet.close(); setTimeout(print, 100); };

$('#testApi').onclick = async () => {
  const out = $('#apiResult'), lines = [];
  const test = async (name, path, count) => {
    try { lines.push(`✓ ${name}: ${count(await getJSON(path))}`); }
    catch (e) { lines.push(`✗ ${name}: ${e.message}`); }
    out.textContent = lines.join('\n');
  };
  out.textContent = 'Testing…';
  await test('Live list (asked for 100)', `${api()}stories?limit=100&fields=id`, d => `got ${d.stories.length}`);
  await test('Sections', `${api()}config`, d => `${d.sections.length} sections`);
  await test('Saved archive', 'data/index.json', d => `${d.days.length} days, updated ${ago(d.updated)}`);
  if (lines[0].startsWith('✗')) out.textContent += '\n\n"Failed to fetch" usually means the browser blocked the request (CORS). See README → proxy.';
};

/* ---------- start ---------- */
$('#refreshBtn').onclick = () => { query = null; refresh(); };
applyPrefs();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyPrefs);
TTS.loadVoices(voiceList);
history.scrollRestoration = 'manual';
add(load('palo.list', []));
route();
refresh().then(() => article && updateNav());
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
