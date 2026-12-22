'use strict';
// Brain Bru (full version): the stats view. Plays come from background.js, results from reader.js.
{
  const $panel = document.getElementById('stats');
  const $open = document.getElementById('see-stats');
  const PAGE = 5;
  const STEP = 10;
  const shown = { favorites: PAGE, percentile: PAGE };
  let openKey = null;
  let gridScroll = 0;
  let deleteArmed = false;

  const pad = (n) => String(n).padStart(2, '0');
  const keyFor = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const todayKey = () => keyFor(new Date());
  const dayNumber = (k) => Math.floor(Date.parse(k + 'T00:00:00Z') / 86400000);
  const round1 = (n) => Math.round(n * 10) / 10;

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function clock(s) {
    s = Math.round(s);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = pad(s % 60);
    return h ? `${h}:${pad(m)}:${sec}` : `${m}:${sec}`;
  }

  // Each game's score in its own unit: 3/6, X/8, 1:24, 812, 5/5, 3 words, 1 mistake, +2, 78%, $4,200.
  function scoreText(v, unit, better) {
    const n = round1(v);
    const plural = (w) => `${n} ${w}${n === 1 ? '' : 's'}`;
    const of = /^of(\d+)$/.exec(unit || '');
    // X marks a missed puzzle in guess-count games (fewer is better), never an average.
    if (of) return better === 'low' && v > Number(of[1]) && Number.isInteger(v) && Number(of[1]) <= 10 ? `X/${of[1]}` : `${n.toLocaleString('en-US')}/${Number(of[1]).toLocaleString('en-US')}`;
    switch (unit) {
      case 'time': return clock(v);
      case 'stars': return `${n}/5`;
      case 'words': return plural('word');
      case 'guesses': return plural('guess').replace('guesss', 'guesses');
      case 'mistakes': return plural('mistake');
      case 'hints': return plural('hint');
      case 'moves': return plural('move');
      case 'extra': return `+${n}`;
      case 'percent': return `${n}%`;
      case 'money': return '$' + n.toLocaleString('en-US');
      default: return n.toLocaleString('en-US');
    }
  }

  function ordinal(n) {
    n = Math.round(n);
    const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th';
    return n + s;
  }

  // Everything known about each game, from plays and results.
  function build(plays, results) {
    const today = todayKey();
    const t = dayNumber(today);

    const byKey = {};
    const add = (key) => (byKey[key] = byKey[key] || { key, dates: [], results: [] });
    for (const [date, games] of Object.entries(plays)) for (const key of Object.keys(games)) add(key).dates.push(date);
    for (const [date, games] of Object.entries(results)) {
      for (const [key, r] of Object.entries(games)) { add(key).results.push({ date, ...r }); if (!byKey[key].dates.includes(date)) byKey[key].dates.push(date); }
    }

    const names = {};
    for (const g of BB.library) names[String(g.id)] = g;
    for (const g of BB.custom) names['c:' + g.url] = g;

    const list = [];
    for (const info of Object.values(byKey)) {
      const game = names[info.key];
      if (!game) continue;
      const dates = [...new Set(info.dates)].sort();
      const nums = dates.map(dayNumber);
      let run = 0;
      let longest = 0;
      nums.forEach((n, i) => { run = i && n === nums[i - 1] + 1 ? run + 1 : 1; longest = Math.max(longest, run); });
      const last = nums[nums.length - 1];
      const first = nums[0];
      // Each puzzle counts once: a result seen again on a later day (same puzzle number) is skipped.
      const seenPuzzles = new Set();
      const res = info.results.sort((a, b) => (a.date < b.date ? -1 : 1))
        .filter((r) => r.n == null || (!seenPuzzles.has(r.n) && seenPuzzles.add(r.n)));
      const pcts = res.filter((r) => r.pct != null).map((r) => r.pct);
      const scores = res.filter((r) => r.score != null);
      const unit = scores.length ? scores[scores.length - 1].unit : null;
      const better = scores.length ? scores[scores.length - 1].better : null;
      const sv = scores.filter((r) => r.unit === unit).map((r) => r.score);
      const ownList = res.filter((r) => r.own);
      const ownLast = ownList.length ? ownList[ownList.length - 1] : null;
      const own = ownLast ? ownLast.own : null;
      // The game's own streak counts days played outside Brain Bru too; use whichever is higher,
      // so each game shows one current streak and one longest streak.
      const ownFresh = ownLast && dayNumber(ownLast.date) >= t - 1;
      const ownCurrent = ownFresh && own.current != null ? own.current : 0;
      const ownMax = own && own.max != null ? own.max : 0;
      const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
      const places = res.filter((r) => r.rank != null).map((r) => r.rank);
      const placesAll = res.filter((r) => r.rankAll != null).map((r) => r.rankAll);
      const latest = (k) => { for (let i = res.length - 1; i >= 0; i--) if (res[i][k] != null) return res[i][k]; return null; };
      const qs = res.filter((r) => Array.isArray(r.q));
      const qAvg = qs.length ? qs[0].q.map((_, i) => mean(qs.map((r) => r.q[i]).filter((x) => x != null))) : null;
      const vs = {};
      for (const r of res) for (const v of r.vs || []) {
        const e = (vs[v.label] = vs[v.label] || { you: [], avg: [], time: v.time });
        e.you.push(v.you); e.avg.push(v.avg);
      }
      list.push({
        ...game,
        key: info.key,
        total: dates.length,
        last30: nums.filter((n) => n > t - 30).length,
        current: Math.max(last === t || last === t - 1 ? run : 0, ownCurrent),
        longest: Math.max(longest, ownMax, ownCurrent),
        lastDate: dates[dates.length - 1],
        perWeek: dates.length / Math.max(1, (t - first + 1) / 7),

        avgPct: pcts.length ? pcts.reduce((a, b) => a + b, 0) / pcts.length : null,
        bestPct: pcts.length ? Math.max(...pcts) : null,
        unit,
        better,
        avgScore: sv.length ? sv.reduce((a, b) => a + b, 0) / sv.length : null,
        bestScore: sv.length ? (better === 'low' ? Math.min(...sv) : Math.max(...sv)) : null,
        lastScore: sv.length ? sv[sv.length - 1] : null,
        lastPct: pcts.length ? pcts[pcts.length - 1] : null,
        own,
        vs,
        avgPlace: mean(places),
        avgPlaceAll: mean(placesAll),
        elo: latest('elo'),
        pctOf: latest('pctOf'),
        level: latest('level'),
        qAvg,
        res,
        playedToday: dates.includes(today),
        todayRes: info.results.find((r) => r.date === today && (r.score != null || r.pct != null)) || null,
      });
    }
    list.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
    list.forEach((g, i) => (g.rank = i + 1));
    return list;
  }

  // The game's other numbers, by kind: distributions, per round, records, rank, lifetime panel, collection.
  // What each game shows, and in its own words, comes from profiles.json.
  function groups(g) {
    const p = PROFILES[g.key] || {};
    const ms = p.metrics || [];
    const own = g.own || {};
    const x = own.x || {};
    const res = g.res;
    const n = (v) => (typeof v === 'number' ? round1(v).toLocaleString('en-US') : String(v));
    const out = [];

    for (const m of ms.filter((m) => m.type === 'dist')) {
      let counts = own.d && own.d[m.id];
      if (!counts) {
        counts = m.buckets.map(() => 0);
        const last = m.buckets.length - 1;
        const hasX = m.buckets[last] === 'X';
        const put = (v) => { const i = hasX && v >= last ? last : v; if (i >= 0 && i <= last) counts[i]++; };
        for (const r of res) {
          if (m.how === 'score' && r.score != null && r.unit === g.unit) put(Math.round(r.score) - m.lo);
          else if (m.how === 'roundsMax' && Array.isArray(r.q)) put(r.q.some((v) => v == null) ? last : Math.max(...r.q) - m.lo);
          else if (r.b && r.b[m.id] != null) {
            const v = r.b[m.id];
            if (Array.isArray(v)) v.forEach((c, i) => (counts[i] += c)); else put(v);
          }
        }
        if (!counts.some(Boolean)) continue;
      }
      out.push([m.label, m.buckets.map((b, i) => [b, n(counts[i] || 0)])]);
    }

    if (g.qAvg) {
      const rm = ms.find((m) => m.type === 'round');
      const labels = rm ? rm.labels : g.qAvg.map((_, i) => 'Round ' + (i + 1));
      out.push([rm ? rm.label : 'Rounds', g.qAvg.map((v, i) => [labels[i] || 'Round ' + (i + 1), v == null ? '–' : rm && rm.time ? clock(v) : n(v)])]);
    }

    const records = [];
    for (const m of ms.filter((m) => m.type === 'rec')) {
      let v = x[m.id];
      if (v == null && m.count) {
        const c = m.count;
        if (c.score != null) { const rs = res.filter((r) => r.score != null && r.unit === g.unit); if (rs.length) v = rs.filter((r) => r.score === c.score).length; }
        else if (c.bucket) { const [id, lo, hi] = c.bucket; const rs = res.filter((r) => r.b && r.b[id] != null); if (rs.length) v = rs.filter((r) => r.b[id] >= lo && r.b[id] <= hi).length; }
        else if (c.word && res.length) v = res.filter((r) => r.w && r.w[m.id]).length;
      }
      if (v != null) records.push([m.label, n(v)]);
    }
    out.push(['Records', records]);

    const rank = [];
    if (g.bestPct != null) rank.push(['Best percentile', ordinal(g.bestPct)]);
    if (g.avgPlace != null) rank.push(['Average global rank', '#' + Math.round(g.avgPlace).toLocaleString('en-US')]);
    if (g.avgPlaceAll != null) rank.push(['All-time rank', '#' + Math.round(g.avgPlaceAll).toLocaleString('en-US')]);
    const mean = (a) => a.reduce((s, y) => s + y, 0) / a.length;
    for (const [label, v] of Object.entries(g.vs)) {
      const f = (k) => (v.time ? clock(k) : String(round1(k)));
      rank.push([label[0].toUpperCase() + label.slice(1) + ' vs average', `${f(mean(v.you))} · avg ${f(mean(v.avg))}`]);
    }
    out.push(['Rank', rank]);

    const life = [];
    const known = { won: own.won, elo: g.elo, lv: g.level };
    for (const m of ms.filter((m) => m.type === 'life')) {
      const v = x[m.id] != null ? x[m.id] : known[m.id];
      if (v != null) life.push([m.label, n(v)]);
    }
    const has = (id) => ms.some((m) => m.type === 'life' && m.id === id);
    if (!has('won') && own.won != null) life.push(['Games won', n(own.won)]);
    if (!has('elo') && g.elo != null) life.push(['Elo', n(g.elo)]);
    if (!has('lv') && g.level != null) life.push(['Level', n(g.level)]);
    out.push(['Lifetime', life]);

    const coll = [];
    for (const m of ms.filter((m) => m.type === 'coll')) {
      const v = x[m.id];
      if (Array.isArray(v)) coll.push([m.label, v[1] ? `${n(v[0])} of ${n(v[1])}` : n(v[0])]);
      else if (v != null) coll.push([m.label, n(v)]);
    }
    out.push(['Collection', coll]);
    return out;
  }

  function details(g, count) {
    const box = el('div', 'st-more');
    const rows = [];
    const row = (label, value) => rows.push([label, value]);
    const date = new Date(g.lastDate + 'T12:00:00');
    row('Total plays', String(g.total));
    row('Last 30 days', String(g.last30));
    row('Current streak', String(g.current));
    row('Longest streak', String(g.longest));
    row('Last played', date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
    row('Plays per week', String(round1(g.perWeek)));
    row('Rank among your games', `${g.rank} of ${count}`);
    // The standard rows, the same for every game and in this order. A dash: the game doesn't give that number.
    const dash = '–';
    const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
    row('Percentile', g.lastPct != null ? ordinal(g.lastPct) + (g.pctOf ? ' · ' + g.pctOf : '') : dash);
    row('Average percentile', g.avgPct != null ? ordinal(g.avgPct) : dash);
    row('Last score', g.lastScore != null ? scoreText(g.lastScore, g.unit, g.better) : dash);
    // The game's own lifetime average and best come first: they cover every game, not only tracked days.
    const ownScore = (v) => (g.unit ? scoreText(v, g.unit, g.better) : String(round1(v)));
    row('Average score', g.own && g.own.avg != null ? ownScore(g.own.avg) : g.avgScore != null ? scoreText(g.avgScore, g.unit, g.better) : dash);
    row('Best result', g.own && g.own.best != null ? ownScore(g.own.best) : g.bestScore != null ? scoreText(g.bestScore, g.unit, g.better) : dash);
    row('Win rate', g.own && g.own.win != null ? g.own.win + '%' : dash);
    row('All-time plays', g.own && g.own.played != null ? g.own.played.toLocaleString('en-US') : dash);
    const list = (pairs) => {
      const dl = el('dl', 'st-dl');
      for (const [k, v] of pairs) dl.append(el('dt', '', k), el('dd', '', v));
      return dl;
    };
    box.append(list(rows));
    // Below the standard rows: every other number the game shows, one small heading per kind.
    for (const [heading, pairs] of groups(g)) if (pairs.length) box.append(el('p', 'st-dh', heading), list(pairs));
    return box;
  }

  // A game as a tile: name, today's result large ("—" if not played today), one line under it.
  function tile(g, sub) {
    const b = el('button', 'st-tile');
    b.type = 'button';
    b.title = g.name;
    const r = g.todayRes;
    let big = '—';
    if (r && r.score != null) big = scoreText(r.score, r.unit, r.better);
    else if (r && r.pct != null) big = ordinal(r.pct);
    else if (g.playedToday) big = 'Played';
    const value = el('span', 'st-big' + (big === '—' ? ' none' : big === 'Played' ? ' word' : ''), big);
    b.append(el('span', 'st-name', g.name), value, el('span', 'st-sub', sub(g)));
    b.addEventListener('click', () => { gridScroll = $panel.scrollTop; openKey = g.key; render(); });
    return b;
  }

  function section(id, title, games, sub) {
    if (!games.length) return null;
    const s = el('section', 'st-sec');
    s.append(el('h2', 'st-h', title));
    const grid = el('div', 'st-tiles');
    for (const g of games.slice(0, shown[id])) grid.append(tile(g, sub));
    s.append(grid);
    if (games.length > shown[id]) {
      const more = el('button', 'st-link st-showmore', 'Show more');
      more.type = 'button';
      more.addEventListener('click', () => { shown[id] += STEP; render(); });
      s.append(more);
    }
    return s;
  }

  // Today, across your starred games: how many you've played, and your average percentile today.
  function headline(games, plays) {
    const today = todayKey();
    const keyOf = (url) => {
      const lib = BB.library.find((x) => x.url === url);
      return lib ? String(lib.id) : 'c:' + url;
    };
    const played = new Set(Object.keys(plays[today] || {}));
    const favs = BB.favorites.map((f) => keyOf(f.url));
    const box = el('div', 'st-today');
    box.append(el('p', 'st-kicker', 'Today'));
    const big = favs.length
      ? `${favs.filter((k) => played.has(k)).length} of ${favs.length} played`
      : `${played.size} played`;
    box.append(el('p', 'st-headline', big));
    const pcts = games.map((g) => g.todayRes && g.todayRes.pct).filter((v) => v != null);
    if (pcts.length) box.append(el('p', 'st-deck', `Average ${ordinal(pcts.reduce((a, b) => a + b, 0) / pcts.length)} percentile`));
    return box;
  }

  // A game's own page: every number for it, with a way back to the tiles.
  function gamePage(g, count) {
    const page = el('div', 'st-page');
    const head = el('div', 'st-pagehead');
    const back = el('button', 'st-back');
    back.type = 'button';
    back.setAttribute('aria-label', 'Back to stats');
    back.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5"/></svg>';
    back.addEventListener('click', () => { openKey = null; render(true); });
    head.append(back, el('h2', 'st-title', g.name));
    page.append(head, details(g, count));
    return page;
  }

  function offView() {
    const box = el('div', 'st-off');
    const site = window.BBSite;
    if (site && !site.connected) {
      box.append(el('p', 'st-lead', 'Track your games with the Brain Bru extension for Chrome. Your stats show here and stay in your browser.'));
      if (site.storeUrl) {
        const get = el('a', 'st-btn', 'Add to Chrome');
        get.href = site.storeUrl;
        get.target = '_blank';
        get.rel = 'noopener';
        box.append(get);
      }
      return box;
    }
    box.append(el('p', 'st-lead', 'Track your games. Brain Bru reads only the game sites in your library, and your stats are saved in your Chrome profile.'));
    const on = el('button', 'st-btn', 'Turn on');
    on.type = 'button';
    on.addEventListener('click', site ? () => site.openStats() : turnOn);
    box.append(on);
    return box;
  }

  function origins() {
    const set = new Set();
    for (const g of BB.library.concat(BB.custom)) {
      try { set.add(new URL(g.url).origin + '/*'); } catch (e) {}
    }
    return [...set];
  }

  // Chrome's permission prompt closes this popup, so the code after request() may never run.
  // The pending flag lets background.js start tracking the moment access is granted.
  async function turnOn() {
    await chrome.storage.local.set({ trackingPending: true });
    const granted = await chrome.permissions.request({ origins: origins() }).catch(() => false);
    if (granted) await startTracking();
    else await chrome.storage.local.remove('trackingPending');
    render();
  }

  async function startTracking() {
    const { since } = await chrome.storage.local.get('since');
    await chrome.storage.local.set({ tracking: true, since: since || todayKey() });
    await chrome.storage.local.remove('trackingPending');
    chrome.runtime.sendMessage({ type: 'tracking' }).catch(() => {});
  }

  async function turnOff() {
    await chrome.storage.local.set({ tracking: false });
    chrome.runtime.sendMessage({ type: 'tracking' }).catch(() => {});
    await chrome.permissions.remove({ origins: origins() }).catch(() => {});
    render();
  }

  async function exportStats() {
    const { plays = {}, results = {} } = await chrome.storage.local.get(['plays', 'results']);
    const name = (key) => (key.startsWith('c:') ? key.slice(2) : (BB.library.find((x) => String(x.id) === key) || { name: key }).name);
    const q = (s) => `"${String(s).replace(/"/g, '""')}"`;
    const rows = ['date,game,visits,percentile,score,unit,rank,players,by question'];
    const dates = [...new Set(Object.keys(plays).concat(Object.keys(results)))].sort();
    for (const date of dates) {
      const keys = new Set(Object.keys(plays[date] || {}).concat(Object.keys(results[date] || {})));
      for (const key of keys) {
        const r = (results[date] || {})[key] || {};
        rows.push([date, q(name(key)), (plays[date] || {})[key] || 0, r.pct ?? '', r.score ?? '', r.unit ?? '', r.rank ?? '', r.of ?? '', q((r.q || []).join(' '))].join(','));
      }
    }
    const a = el('a');
    a.href = URL.createObjectURL(new Blob([rows.join('\n') + '\n'], { type: 'text/csv' }));
    a.download = 'brain-bru-stats-' + todayKey() + '.csv';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  async function deleteAll(btn) {
    if (!deleteArmed) {
      deleteArmed = true;
      btn.textContent = 'Click again to delete';
      setTimeout(() => { deleteArmed = false; btn.textContent = 'Delete all stats'; }, 4000);
      return;
    }
    deleteArmed = false;
    await chrome.storage.local.remove(['plays', 'results', 'since']);
    const synced = await chrome.storage.sync.get(null);
    await chrome.storage.sync.remove(Object.keys(synced).filter((k) => /^bb[prcxom]:|^bbsince$/.test(k))).catch(() => {});
    await turnOff();
  }

  function settingsRow() {
    const row = el('div', 'st-settings');
    const mk = (label, fn) => {
      const b = el('button', 'st-link', label);
      b.type = 'button';
      b.addEventListener('click', () => fn(b));
      return b;
    };
    if (window.BBSite) row.append(mk('Export', exportStats), el('span', 'st-dot', '·'), mk('Settings', () => window.BBSite.openStats()));
    else row.append(mk('Export', exportStats), el('span', 'st-dot', '·'), mk('Delete all stats', deleteAll), el('span', 'st-dot', '·'), mk('Turn off', turnOff));
    return row;
  }

  let PROFILES = null;
  async function render(backToGrid) {
    if (!window.chrome || !chrome.storage) return;
    if (!PROFILES) PROFILES = await fetch('profiles.json').then((r) => r.json()).catch(() => ({}));
    let { tracking, plays = {}, results = {}, since, trackingPending } = await chrome.storage.local.get(['tracking', 'plays', 'results', 'since', 'trackingPending']);
    if (!window.BBSite && !tracking && trackingPending && await chrome.permissions.contains({ origins: origins() }).catch(() => false)) {
      await startTracking();
      tracking = true;
    }
    const scroll = $panel.scrollTop;
    $panel.textContent = '';
    if (!tracking) { $panel.append(offView()); return; }

    const games = build(plays, results);
    if (!games.length) {
      $panel.append(el('p', 'st-lead', 'Play a game to start your stats.'), settingsRow());
      return;
    }
    const n = games.length;
    const open = openKey && games.find((g) => g.key === openKey);
    if (open) { $panel.append(gamePage(open, n)); $panel.scrollTop = 0; return; }
    openKey = null;
    const byPct = games.filter((g) => g.avgPct != null).sort((a, b) => b.avgPct - a.avgPct);

    $panel.append(headline(games, plays));
    for (const s of [
      section('favorites', 'Favorites', games, (g) => `${g.total} ${g.total === 1 ? 'play' : 'plays'}`),
      section('percentile', 'Highest percentile', byPct, (g) => `${ordinal(g.avgPct)} avg`),
    ]) if (s) $panel.append(s);

    if (since) {
      const d = new Date(since + 'T12:00:00');
      $panel.append(el('p', 'st-since', 'Counting since ' + d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })));
    }
    $panel.append(settingsRow());
    $panel.scrollTop = backToGrid === true ? gridScroll : scroll;
  }

  async function onGameAdded(url) {
    if (!window.chrome || !chrome.storage || window.BBSite) return;
    const { tracking } = await chrome.storage.local.get('tracking');
    if (!tracking) return;
    try { await chrome.permissions.request({ origins: [new URL(url).origin + '/*'] }); } catch (e) {}
  }

  $open.addEventListener('click', (e) => {
    e.preventDefault();
    openKey = null;
    shown.favorites = shown.percentile = PAGE;
    BB.setView('stats');
  });

  // The daily pick, from what you play: the categories you've played most in the last 90 days weigh
  // more, games played in the last 30 days are left out, and the choice is fixed for the day.
  // Needs stats on and at least 7 days of plays; otherwise the popup keeps its rotation.
  async function choosePick(list, today) {
    if (!window.chrome || !chrome.storage) return null;
    const { tracking, plays = {} } = await chrome.storage.local.get(['tracking', 'plays']);
    const t = dayNumber(today);
    const days = Object.keys(plays).filter((d) => dayNumber(d) > t - 90);
    if (!tracking || days.length < 7) return null;
    const byId = {};
    for (const g of BB.library) byId[String(g.id)] = g;
    const weight = {};
    const recent = new Set();
    for (const d of days) {
      for (const key of Object.keys(plays[d])) {
        const g = byId[key];
        if (!g) continue;
        weight[g.category] = (weight[g.category] || 0) + 1;
        if (dayNumber(d) > t - 30) recent.add(g.url);
      }
    }
    const pool = list.filter((g) => !recent.has(g.url));
    if (!pool.length) return null;
    // A category you play all the time weighs 7 times as much per game as one you never play.
    const total = Object.values(weight).reduce((a, b) => a + b, 0);
    const w = pool.map((g) => 1 + 6 * ((weight[g.category] || 0) / total));
    // A random number fixed by the date: the same pick all day.
    let x = (t * 2654435761) >>> 0;
    x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
    let r = (x / 4294967296) * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < pool.length; i++) { r -= w[i]; if (r < 0) return pool[i]; }
    return pool[pool.length - 1];
  }

  window.BBStats = { render, onGameAdded, choosePick };

  // popup.html#stats (the extension's stats in a tab) and brainbru.me/#stats open on the stats view.
  if (location.hash === '#stats') {
    const go = () => (BB.library.length ? $open.click() : setTimeout(go, 50));
    go();
  }
}
