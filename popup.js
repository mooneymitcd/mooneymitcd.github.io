'use strict';

// Where games added by people get sent so they can join the shared library.
// Leave empty until the server exists; nothing leaves the browser while it is empty.
const LIBRARY_ENDPOINT = '';

// Footer links. Put your Buy Me a Coffee page in COFFEE_URL.
// Opens a new Gmail message to the developer in a new tab.
const CONTACT_URL = 'https://mail.google.com/mail/?view=cm&fs=1&to=brainbrewdev@gmail.com&su=Brain%20Bru%20suggestion';
const COFFEE_URL = 'https://buymeacoffee.com/yourname';

// Every earlier set of five, oldest first. Undo walks back through it.
const HISTORY_LIMIT = 1000;

// What a new install starts with. null = an empty slot.
const WORDLE = 'https://www.nytimes.com/games/wordle/index.html';
const DEFAULT_URLS = [
  WORDLE,
  'https://krillion.io',
  'https://www.nytimes.com/crosswords/game/mini',
  null,
  null,
];
const DEFAULT_FAVORITES = [WORDLE];
const SLOT_COUNT = 5;   // the starting number of slots; people can add more

// Theme first, synchronously, so the popup never flashes the wrong sky.
const root = document.documentElement;
try { if (localStorage.getItem('bb-theme') === 'dark') root.classList.add('dark'); } catch (e) {}
const SKIES = ['sky', 'blush', 'peach', 'lavender', 'mint', 'sunset'];
try { const k = localStorage.getItem('bb-sky'); if (k && k !== 'sky') root.dataset.sky = k; } catch (e) {}

const hasChrome = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync;

const store = {
  async get(area, keys) {
    if (hasChrome) return chrome.storage[area].get(keys);
    const out = {};
    for (const k of keys) {
      try { const v = localStorage.getItem('bb-' + k); if (v !== null) out[k] = JSON.parse(v); } catch (e) {}
    }
    return out;
  },
  async set(area, obj) {
    if (hasChrome) return chrome.storage[area].set(obj).catch(() => {});
    for (const [k, v] of Object.entries(obj)) {
      try { localStorage.setItem('bb-' + k, JSON.stringify(v)); } catch (e) {}
    }
  },
};

let library = [];
let custom = [];
let slots = [];
let history = [];
let editing = -1;
let favorites = [];   // newest first, until shuffled
let favHistory = [];  // earlier versions of the favorites list, for undo in that view
let view = 'slots';

const $slots = document.getElementById('slots');
const $undo = document.getElementById('undo');
const $wand = document.getElementById('wand');
const $sky = document.getElementById('sky');
const $favs = document.getElementById('favs');
const $more = document.getElementById('more');
const $pick = document.getElementById('pick');
const $pickLink = document.getElementById('pick-link');
let pick = null;   // { date, url, clicked } — one suggested game per day
const $tools = document.querySelector('.tools');

// Read-only window into the popup's state, used by stats.js in the full version.
window.BB = {
  get library() { return library; },
  get custom() { return custom; },
  get slots() { return slots; },
  get favorites() { return favorites; },
  setView(v) { view = v; editing = -1; render(); },
  open: (url) => openGame(url),
  store,
};

function pickGame(g) {
  return { name: g.name, url: g.url, source: g.source || '', category: g.category || '' };
}

function openGame(url) {
  if (typeof chrome !== 'undefined' && chrome.tabs) chrome.tabs.create({ url });
  else window.open(url, '_blank', 'noopener');
}

function remember() {
  history.push(slots.map((g) => (g ? Object.assign({}, g) : null)));
  if (history.length > HISTORY_LIMIT) history.splice(0, history.length - HISTORY_LIMIT);
}

function save() {
  const slotsAt = Date.now();
  // Saved in both places: sync follows the person across computers but has a size limit.
  store.set('sync', { slots, slotsAt });
  store.set('local', { history, slots, slotsAt });
  $undo.disabled = undoEmpty();
}

function icon(paths, size) {
  return `<svg viewBox="0 0 ${size} ${size}" aria-hidden="true">${paths}</svg>`;
}
const X_ICON = icon('<path d="M3 3l6 6M9 3l-6 6"/>', 12);
const STAR_ICON = icon('<path d="M8.00 1.90 10.17 5.62 14.37 6.53 11.50 9.74 11.94 14.02 8.00 12.29 4.06 14.02 4.50 9.74 1.63 6.53 5.83 5.62z"/>', 16);

function isFav(url) {
  return favorites.some((f) => f.url === url);
}

function rememberFavs() {
  favHistory.push(favorites.map((f) => Object.assign({}, f)));
  if (favHistory.length > HISTORY_LIMIT) favHistory.splice(0, favHistory.length - HISTORY_LIMIT);
}

function saveFavs() {
  store.set('local', { favorites, favHistory });
  store.set('sync', { favorites }); // kept by Chrome if the extension is removed and installed again
}

function toggleFav(game) {
  rememberFavs();
  if (isFav(game.url)) favorites = favorites.filter((f) => f.url !== game.url);
  else favorites.unshift(Object.assign(pickGame(game), { at: Date.now() }));
  saveFavs();
  render();
}

function starButton(game) {
  const b = document.createElement('button');
  const on = isFav(game.url);
  b.className = on ? 'fav on' : 'fav';
  b.type = 'button';
  b.setAttribute('aria-label', (on ? 'Unfavorite ' : 'Favorite ') + game.name);
  b.setAttribute('aria-pressed', String(on));
  b.innerHTML = STAR_ICON;
  b.addEventListener('click', () => toggleFav(game));
  return b;
}

// A game's mark on its tile: one or two letters from its name ("The Mini" M, "Spelling Bee" SB, MapTap MT).
function markOf(name) {
  const words = name.replace(/^the\s+/i, '').split(/[\s:\-–]+/).filter(Boolean);
  if (!words.length) return '?';
  if (/^\d/.test(words[0])) return words[0].slice(0, 3);
  if (words.length === 1) {
    const caps = words[0].match(/[A-Z]/g) || [];
    return caps.length >= 2 ? (caps[0] + caps[1]) : words[0][0].toUpperCase();
  }
  return (words[0][0] + words[1][0]).toUpperCase();
}

function tileFace(mark, name) {
  const m = document.createElement('span');
  m.className = 'mk';
  m.textContent = mark;
  const n = document.createElement('span');
  n.className = 'tn';
  n.textContent = name;
  return [m, n];
}

// Each tile shows the game's own icon, loaded from its site. The page's own icon (found by the
// background for sites Brain Bru may read) comes first, then the site's touch icon and favicon.
// The letters stay if none of them loads.
let icons = {};
let iconsDirty = {};
let iconsTimer = 0;
const ICON_RETRY = 7 * 864e5;

function siteIcons(url) {
  let u;
  try { u = new URL(url); } catch { return []; }
  if (!/^https?:$/.test(u.protocol)) return [];
  return [u.origin + '/apple-touch-icon.png', u.origin + '/favicon.ico'];
}

function saveIcon(url, src, own) {
  iconsDirty[url] = src ? { s: src, t: Date.now() } : { s: '', t: Date.now(), o: own || '' };
  clearTimeout(iconsTimer);
  iconsTimer = setTimeout(async () => {
    const dirty = iconsDirty;
    iconsDirty = {};
    const { icons: now = {} } = await chrome.storage.local.get('icons');
    for (const [k, v] of Object.entries(dirty)) {
      const cur = now[k];
      // A page icon from the background is kept while it still loads.
      if (cur && cur.p && cur.s === v.s) continue;
      now[k] = v;
    }
    icons = now;
    chrome.storage.local.set({ icons: now });
  }, 300);
}

function addIcon(mk, url, own) {
  const known = icons[url];
  // A failed lookup is not retried until ICON_RETRY passes, unless the game's own icon changed.
  if (known && !known.s && (known.o || '') === (own || '') && Date.now() - known.t < ICON_RETRY) return;
  const list = siteIcons(url);
  // The icon found on the game's own page when it was added to the library.
  if (own && /^https:\/\//.test(own)) list.unshift(...[own].filter((s) => !list.includes(s)));
  if (known && known.s) list.unshift(...[known.s].filter((s) => !list.includes(s)));
  if (!list.length) return;
  const img = document.createElement('img');
  img.alt = '';
  img.referrerPolicy = 'no-referrer';
  img.decoding = 'async';
  let i = 0;
  const next = () => {
    if (i >= list.length) { saveIcon(url, null, own); return; }
    img.src = list[i++];
  };
  img.onerror = next;
  img.onload = () => {
    if (img.naturalWidth < 16) { next(); return; }
    mk.textContent = '';
    mk.classList.add('icon', img.naturalWidth >= 96 ? 'big' : 'small');
    mk.append(img);
    if (!known || known.s !== img.src) saveIcon(url, img.src);
  };
  next();
}

function gameLink(game) {
  const a = document.createElement('a');
  a.className = 'tl';
  a.href = game.url;
  a.title = game.name;
  const face = tileFace(markOf(game.name), game.name);
  addIcon(face[0], game.url, (library.find((x) => x.url === game.url) || game).icon);
  a.append(...face);
  a.addEventListener('click', (e) => { e.preventDefault(); openGame(game.url); });
  return a;
}

function renderFavs() {
  $slots.textContent = '';
  for (const game of favorites) {
    const li = document.createElement('li');
    li.className = 'slot';
    const rm = document.createElement('button');
    rm.className = 'remove';
    rm.type = 'button';
    rm.setAttribute('aria-label', 'Remove ' + game.name + ' from favorites');
    rm.innerHTML = X_ICON;
    rm.addEventListener('click', () => {
      rememberFavs();
      favorites = favorites.filter((f) => f.url !== game.url);
      saveFavs();
      render();
    });
    li.append(gameLink(game), starButton(game), rm);
    $slots.append(li);
  }
}

function shuffleFavs() {
  if (favorites.length < 2) return;
  const before = favorites.map((f) => f.url).join('|');
  let next = favorites.slice();
  for (let tries = 0; tries < 10; tries++) {
    for (let k = next.length - 1; k > 0; k--) {
      const j = Math.floor(Math.random() * (k + 1));
      [next[k], next[j]] = [next[j], next[k]];
    }
    if (next.map((f) => f.url).join('|') !== before) break;
  }
  rememberFavs();
  favorites = next;
  saveFavs();
  render();
}

function undoEmpty() {
  return view === 'favs' ? favHistory.length === 0 : history.length === 0;
}


function render() {
  const inFavs = view === 'favs';
  const inStats = view === 'stats';
  // The stats view exists only in the full version (stats.js); Lite never sets view to 'stats'.
  document.body.classList.toggle('in-stats', inStats);
  $favs.setAttribute('aria-pressed', String(inFavs || inStats));
  $favs.setAttribute('aria-label', inFavs || inStats ? 'Home' : 'Favorites');
  if (inStats) {
    $more.hidden = true;
    $pick.hidden = true;
    if (window.BBStats) window.BBStats.render();
    return;
  }
  $slots.classList.toggle('favs-list', inFavs);
  $slots.classList.add('grid');
  // Three rows of four tiles show at once; more than that scrolls.
  $slots.classList.toggle('scroll', (inFavs ? favorites.length : slots.length + 1) > 12);
  $more.hidden = inFavs;
  renderPick();
  $undo.disabled = undoEmpty();
  if (inFavs) { renderFavs(); return; }
  $slots.textContent = '';
  slots.forEach((game, i) => {
    const li = document.createElement('li');
    li.className = 'slot';

    if (game) {
      const a = gameLink(game);

      const rm = document.createElement('button');
      rm.className = 'remove';
      rm.type = 'button';
      rm.setAttribute('aria-label', 'Remove ' + game.name);
      rm.innerHTML = X_ICON;
      rm.addEventListener('click', () => {
        remember();
        slots[i] = null;
        save();
        render();
      });
      li.append(a, starButton(game), rm);
    } else if (editing === i) {
      li.classList.add('finding');
      li.append(finder(i));
    } else {
      const add = document.createElement('button');
      add.className = 'add';
      add.type = 'button';
      add.append(...tileFace('+', '\u00a0'));
      add.setAttribute('aria-label', 'Add a game');
      add.addEventListener('click', () => { editing = i; render(); });
      li.append(add);
      if (slots.length > SLOT_COUNT) {
        const rm = document.createElement('button');
        rm.className = 'remove';
        rm.type = 'button';
        rm.setAttribute('aria-label', 'Remove this slot');
        rm.innerHTML = X_ICON;
        rm.addEventListener('click', () => {
          remember();
          slots.splice(i, 1);
          editing = -1;
          save();
          render();
        });
        li.append(rm);
      }
    }
    $slots.append(li);
  });
  const last = document.createElement('li');
  last.className = 'slot more-tile';
  last.append($more);
  $slots.append(last);
  $undo.disabled = undoEmpty();
  const q = $slots.querySelector('.finder input');
  if (q) q.focus();
}

function search(q) {
  q = q.trim().toLowerCase();
  if (!q) return [];
  const taken = new Set(slots.filter(Boolean).map((g) => g.url));
  const scored = [];
  for (const g of custom.concat(library)) {
    if (taken.has(g.url)) continue;
    const name = g.name.toLowerCase();
    const extra = ((g.source || '') + ' ' + (g.category || '')).toLowerCase();
    let s;
    if (name.startsWith(q)) s = 0;
    else if (name.split(/[\s-]+/).some((w) => w.startsWith(q))) s = 1;
    else if (name.includes(q)) s = 2;
    else if (extra.includes(q)) s = 3;
    else continue;
    scored.push([s, g.tier || 3, g]);
  }
  scored.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const seen = new Set();
  return scored.map((x) => x[2]).filter((g) => !seen.has(g.url) && seen.add(g.url)).slice(0, 6);
}

function toUrl(text) {
  let t = text.trim();
  if (!t || /\s/.test(t)) return null;
  if (!/^https?:\/\//i.test(t)) t = 'https://' + t;
  try {
    const u = new URL(t);
    return u.hostname.includes('.') ? u.href : null;
  } catch (e) {
    return null;
  }
}

function nameFromUrl(url) {
  const host = new URL(url).hostname.replace(/^www\./, '');
  const base = host.split('.')[0];
  return base.charAt(0).toUpperCase() + base.slice(1);
}

function finder(i) {
  const wrap = document.createElement('div');
  wrap.className = 'finder';

  const q = document.createElement('input');
  q.type = 'text';
  q.placeholder = 'Search games';
  q.setAttribute('aria-label', 'Search games');
  q.autocomplete = 'off';
  q.spellcheck = false;

  const link = document.createElement('input');
  link.type = 'url';
  link.placeholder = 'Paste a link';
  link.setAttribute('aria-label', 'Paste a link');
  link.hidden = true;

  const list = document.createElement('ul');
  list.className = 'results';

  let matches = [];
  let active = 0;

  function fill(g) {
    remember();
    slots[i] = pickGame(g);
    editing = -1;
    save();
    render();
  }

  function addCustom(name, url) {
    const g = { name: name || nameFromUrl(url), url, source: '', category: '', custom: true };
    custom = [g].concat(custom.filter((c) => c.url !== url));
    store.set('local', { custom });
    store.set('sync', { custom });
    if (LIBRARY_ENDPOINT) {
      fetch(LIBRARY_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: g.name, url: g.url }),
      }).catch(() => {});
    }
    if (window.BBStats) window.BBStats.onGameAdded(url);
    fill(g);
  }

  function draw() {
    list.textContent = '';
    matches.forEach((g, n) => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      if (n === active) b.className = 'active';
      const name = document.createElement('span');
      name.textContent = g.name;
      const meta = document.createElement('span');
      meta.className = 'meta';
      meta.textContent = g.source || g.category || '';
      b.append(name, meta);
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', () => fill(g));
      li.append(b);
      list.append(li);
    });
    const typed = q.value.trim();
    link.hidden = !(typed && matches.length === 0 && !toUrl(typed));
    reveal();
  }

  // In a scrolling slot list the dropdown can sit below the visible area: scroll just enough to
  // show it, without ever pushing the search box itself out of view.
  function reveal() {
    requestAnimationFrame(() => {
      const box = q.closest('li');
      if (!box || $slots.scrollHeight <= $slots.clientHeight) return;
      const view = $slots.getBoundingClientRect();
      const r = box.getBoundingClientRect();
      if (r.bottom > view.bottom) $slots.scrollTop += Math.min(r.bottom - view.bottom, r.top - view.top);
      else if (r.top < view.top) $slots.scrollTop -= view.top - r.top;
    });
  }

  q.addEventListener('input', () => {
    matches = search(q.value);
    active = 0;
    draw();
  });

  q.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' && matches.length) { active = (active + 1) % matches.length; draw(); e.preventDefault(); }
    else if (e.key === 'ArrowUp' && matches.length) { active = (active - 1 + matches.length) % matches.length; draw(); e.preventDefault(); }
    else if (e.key === 'Enter') {
      if (matches[active]) fill(matches[active]);
      else {
        const url = toUrl(q.value);
        if (url) addCustom('', url);
        else if (!link.hidden) link.focus();
      }
    } else if (e.key === 'Escape') { editing = -1; render(); }
  });

  link.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const url = toUrl(link.value);
      if (url) addCustom(q.value.trim(), url);
      else link.select();
    } else if (e.key === 'Escape') { editing = -1; render(); }
  });

  wrap.append(q, link, list);
  return wrap;
}

function shuffle() {
  const pool = library.filter((g) => g.tier === 1);
  const current = slots.filter(Boolean).map((g) => g.url).sort().join('|');
  let picks;
  for (let tries = 0; tries < 10; tries++) {
    const copy = pool.slice();
    picks = [];
    while (picks.length < slots.length && copy.length) {
      picks.push(copy.splice(Math.floor(Math.random() * copy.length), 1)[0]);
    }
    if (picks.map((g) => g.url).sort().join('|') !== current) break;
  }
  remember();
  slots = picks.map(pickGame);
  editing = -1;
  save();
  render();
}

function todayKey() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function inSlots(url) {
  return slots.some((g) => g && g.url === url);
}

// One pick per day, walking the library in its "pick" order: the games with a site-matched style
// come first. Games already in this person's favorites or slots are left out of their list.
const PICK_START = Date.UTC(2026, 11, 9);
async function choosePick() {
  const today = todayKey();
  if (pick && pick.date === today) return;
  const list = library
    .filter((g) => !isFav(g.url) && !inSlots(g.url))
    .sort((a, b) => (a.pick ?? 9999) - (b.pick ?? 9999));
  if (!list.length) { pick = null; return; }
  const day = Math.floor((Date.parse(today + 'T00:00:00Z') - PICK_START) / 86400000);
  // Full version with stats on: a pick from the kinds of games you play (stats.js). Otherwise the rotation.
  const smart = window.BBStats && window.BBStats.choosePick ? await window.BBStats.choosePick(list, today).catch(() => null) : null;
  const g = smart || list[((day % list.length) + list.length) % list.length];
  pick = { date: today, url: g.url, clicked: false };
  store.set('local', { pick });
}

function pickGameObj() {
  return pick && (library.find((g) => g.url === pick.url) || custom.find((g) => g.url === pick.url));
}

// Shows a game's name in a version of its own site's lettering, when games.json has a "look" for it.
// look: font (CSS family), weight, color, bg, italic, upper, lower, tracking, size, display (text to show),
//       accent {start, end, color}, tiles [colors], stroke, shadow, underline
function styleName(el, game) {
  const look = game.look;
  el.textContent = '';
  el.removeAttribute('style');
  el.className = '';
  if (!look) { el.textContent = game.name; return; }
  let text = look.display || game.name;
  if (look.upper) text = text.toUpperCase();
  if (look.lower) text = text.toLowerCase();
  const dark = root.classList.contains('dark');
  const s = el.style;
  el.className = 'styled';
  s.fontFamily = look.font;
  s.fontWeight = look.weight || 700;
  s.color = look.color;
  if (look.italic) s.fontStyle = 'italic';
  if (look.tracking) s.letterSpacing = look.tracking;
  if (look.size) s.fontSize = (14 * look.size) + 'px';
  if (look.stroke) { s.webkitTextStroke = '1px ' + look.stroke; s.paintOrder = 'stroke fill'; }
  if (look.shadow) s.textShadow = '1.5px 1.5px 0 ' + look.shadow;
  if (look.bg) { el.classList.add('chip'); s.background = look.bg; }
  else if (dark && !look.tiles) { el.classList.add('chip'); s.background = '#F4F3F1'; } // keep brand ink readable at night
  if (look.underline) { el.classList.add('ul'); s.borderBottomColor = look.underline; }
  if (look.tiles) {
    [...text].forEach((ch, n) => {
      const t = document.createElement('span');
      t.className = 'tile';
      if (ch === ' ') { t.classList.add('gap'); } else { t.textContent = ch; t.style.background = look.tiles[n % look.tiles.length]; }
      el.append(t);
    });
    return;
  }
  const a = look.accent;
  if (a) {
    const mid = document.createElement('span');
    mid.style.color = a.color;
    mid.textContent = text.slice(a.start, a.end);
    el.append(text.slice(0, a.start), mid, text.slice(a.end));
  } else {
    el.textContent = text;
  }
}

function renderPick() {
  const game = pickGameObj();
  if (!game || view !== 'slots') { $pick.hidden = true; return; }
  $pick.hidden = false;
  styleName($pickLink, game);
  $pickLink.href = game.url;
}

$pickLink.addEventListener('click', (e) => {
  e.preventDefault();
  const game = pickGameObj();
  if (!game) return;
  pick.clicked = true;
  store.set('local', { pick });
  renderPick();
  openGame(game.url);
});


$more.addEventListener('click', () => {
  remember();
  slots.push(null);
  editing = slots.length - 1;
  save();
  render();
  $slots.scrollTop = $slots.scrollHeight;
});

$wand.addEventListener('click', () => (view === 'favs' ? shuffleFavs() : shuffle()));

$favs.addEventListener('click', () => {
  view = view === 'slots' ? 'favs' : 'slots';
  editing = -1;
  render();
});

$undo.addEventListener('click', () => {
  if (view === 'favs') {
    if (!favHistory.length) return;
    favorites = favHistory.pop();
    saveFavs();
    render();
    return;
  }
  if (!history.length) return;
  slots = history.pop();
  editing = -1;
  save();
  render();
});

function setSkyLabel() {
  $sky.setAttribute('aria-label', root.classList.contains('dark') ? 'Light mode' : 'Dark mode');
}
document.getElementById('paint').addEventListener('click', () => {
  const now = root.dataset.sky || 'sky';
  const next = SKIES[(SKIES.indexOf(now) + 1) % SKIES.length];
  if (next === 'sky') delete root.dataset.sky; else root.dataset.sky = next;
  try { localStorage.setItem('bb-sky', next); } catch (e) {}
  store.set('sync', { sky: next });
});

$sky.addEventListener('click', () => {
  const dark = root.classList.toggle('dark');
  renderPick();
  try { localStorage.setItem('bb-theme', dark ? 'dark' : 'light'); } catch (e) {}
  store.set('sync', { theme: dark ? 'dark' : 'light' });
  setSkyLabel();
});

document.addEventListener('mousedown', (e) => {
  if (editing < 0) return;
  const open = $slots.children[editing];
  if (open && !open.contains(e.target)) {
    const add = e.target.closest && e.target.closest('.add');
    editing = add ? Array.prototype.indexOf.call($slots.children, add.parentElement) : -1;
    render();
  }
});

function ordinal(n) {
  const t = n % 100;
  if (t >= 11 && t <= 13) return n + 'th';
  return n + ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');
}

function showDate() {
  const now = new Date();
  const day = now.toLocaleDateString('en-US', { weekday: 'long' });
  const month = now.toLocaleDateString('en-US', { month: 'long' });
  const el = document.getElementById('date');
  el.textContent = `${day}, ${month} ${ordinal(now.getDate())}`;
  el.dateTime = now.toISOString().slice(0, 10);
  // Roll over at midnight if the page stays open.
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  setTimeout(showDate, next - now + 500);
}

function footerLinks() {
  for (const [id, url] of [['contact', CONTACT_URL], ['coffee', COFFEE_URL]]) {
    const a = document.getElementById(id);
    a.href = url;
    a.addEventListener('click', (e) => {
      e.preventDefault();
      if (url.startsWith('mailto:')) window.open(url);
      else openGame(url);
    });
  }
}

async function start() {
  setSkyLabel();
  showDate();
  footerLinks();
  library = await fetch('games.json').then((r) => r.json());
  const [synced, local] = await Promise.all([
    store.get('sync', ['slots', 'slotsAt', 'theme', 'sky', 'favorites', 'custom']),
    store.get('local', ['custom', 'history', 'favorites', 'favHistory', 'slots', 'slotsAt', 'pick', 'icons']),
  ]);
  // After a reinstall the local copy is empty, so fall back to the synced one.
  if (!Array.isArray(local.custom) && Array.isArray(synced.custom)) store.set('local', { custom: synced.custom });
  if (!Array.isArray(local.favorites) && Array.isArray(synced.favorites)) local.favorites = synced.favorites;
  custom = local.custom || synced.custom || [];
  icons = local.icons && typeof local.icons === 'object' ? local.icons : {};
  history = Array.isArray(local.history) ? local.history : [];
  favHistory = Array.isArray(local.favHistory) ? local.favHistory : [];
  if (Array.isArray(local.favorites)) {
    favorites = local.favorites;
  } else {
    favorites = DEFAULT_FAVORITES.map((url) => library.find((x) => x.url === url))
      .filter(Boolean)
      .map((g) => Object.assign(pickGame(g), { at: Date.now() }));
    store.set('local', { favorites });
  }

  if (synced.sky && SKIES.includes(synced.sky)) {
    if (synced.sky === 'sky') delete root.dataset.sky; else root.dataset.sky = synced.sky;
    try { localStorage.setItem('bb-sky', synced.sky); } catch (e) {}
  }
  if (synced.theme) {
    root.classList.toggle('dark', synced.theme === 'dark');
    try { localStorage.setItem('bb-theme', synced.theme); } catch (e) {}
    setSkyLabel();
  }

  const okSync = Array.isArray(synced.slots) && synced.slots.length > 0;
  const okLocal = Array.isArray(local.slots) && local.slots.length > 0;
  if (okSync && (!okLocal || (synced.slotsAt || 0) >= (local.slotsAt || 0))) {
    slots = synced.slots;
  } else if (okLocal) {
    slots = local.slots;
  } else {
    slots = DEFAULT_URLS.map((url) => {
      const g = url && library.find((x) => x.url === url);
      return g ? pickGame(g) : null;
    });
  }
  pick = local.pick || null;
  await choosePick();
  render();
  findPageIcons();
}

// Ask the background for each tile's own page icon, then redraw when new ones arrive.
function findPageIcons() {
  const urls = [...slots, ...favorites].filter(Boolean).map((g) => g.url);
  if (urls.length) chrome.runtime.sendMessage({ type: 'icons', urls }).catch(() => {});
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes.icons) return;
  const next = changes.icons.newValue || {};
  const fresh = Object.keys(next).some((k) => next[k].p && (!icons[k] || icons[k].s !== next[k].s));
  icons = next;
  if (fresh && editing < 0) render();
});

start();
