'use strict';
// brainbru.me: runs the Brain Bru extension's own home and stats pages as a website.
// This file stands in for the Chrome extension APIs those pages use. Your home screen
// (slots, favorites, theme) is kept in this browser; stats come from the Brain Bru
// extension, if it is installed, as a read-only copy that never leaves the browser.
(() => {
  // The extension IDs that may answer. The first is the load-unpacked build (fixed by its key).
  // Add the Chrome Web Store ID here once the listing is live.
  const EXTENSION_IDS = ['lbkldhopmbiaeflekflbgoihphegaaif'];
  // The Chrome Web Store page for "Add to Chrome". Leave empty until the listing is live.
  const STORE_URL = '';

  const STATS_KEYS = ['tracking', 'plays', 'results', 'since', 'trackingPending'];
  const native = window.chrome && window.chrome.runtime && typeof window.chrome.runtime.sendMessage === 'function' ? window.chrome.runtime : null;
  const listeners = [];
  let stats = { tracking: false, plays: {}, results: {}, since: null };
  let extId = null;

  function ask(id, msg) {
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(null), 1500);
      try {
        native.sendMessage(id, msg, (reply) => {
          clearTimeout(timer);
          void native.lastError;  // an ID with no extension behind it: reads the error so Chrome doesn't log it
          resolve(reply || null);
        });
      } catch (e) { clearTimeout(timer); resolve(null); }
    });
  }

  async function connect() {
    if (!native) return;
    for (const id of extId ? [extId] : EXTENSION_IDS) {
      const r = await ask(id, { type: 'stats' });
      if (r && r.ok) {
        const before = JSON.stringify(stats);
        extId = id;
        stats = { tracking: r.tracking, plays: r.plays || {}, results: r.results || {}, since: r.since || null };
        window.BBSite.connected = true;
        return before !== JSON.stringify(stats);
      }
    }
    return false;
  }
  const ready = connect().catch(() => {});

  // Your stats change while you play in other tabs: refresh when you come back.
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible') return;
    const changed = await connect().catch(() => false);
    if (changed && document.body.classList.contains('in-stats') && window.BBStats) window.BBStats.render();
  });

  const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
  const load = (area, k) => { try { const v = localStorage.getItem(`bbru:${area}:${k}`); return v === null ? undefined : JSON.parse(v); } catch (e) { return undefined; } };
  const keep = (area, k, v) => { try { localStorage.setItem(`bbru:${area}:${k}`, JSON.stringify(v)); } catch (e) {} };
  const drop = (area, k) => { try { localStorage.removeItem(`bbru:${area}:${k}`); } catch (e) {} };
  const allKeys = (area) => {
    const out = [];
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith(`bbru:${area}:`)) out.push(k.slice(area.length + 6)); } } catch (e) {}
    return out;
  };
  const read = (area, k) => (area === 'local' && STATS_KEYS.includes(k) ? clone(stats[k]) : load(area, k));

  const area = (name) => ({
    async get(keys) {
      await ready;
      const out = {};
      if (keys == null) keys = allKeys(name).concat(name === 'local' ? STATS_KEYS : []);
      if (typeof keys === 'string') keys = [keys];
      if (Array.isArray(keys)) { for (const k of keys) { const v = read(name, k); if (v !== undefined && v !== null) out[k] = v; } }
      else for (const [k, d] of Object.entries(keys)) { const v = read(name, k); out[k] = v === undefined ? d : v; }
      return out;
    },
    async set(obj) {
      const changes = {};
      for (const [k, v] of Object.entries(obj)) {
        if (name === 'local' && STATS_KEYS.includes(k)) continue;  // stats are the extension's to change
        changes[k] = { oldValue: load(name, k), newValue: clone(v) };
        keep(name, k, v);
      }
      for (const fn of listeners) { try { fn(changes, name); } catch (e) {} }
    },
    async remove(keys) { for (const k of [].concat(keys)) if (!(name === 'local' && STATS_KEYS.includes(k))) drop(name, k); },
  });

  window.BBSite = {
    connected: false,
    storeUrl: STORE_URL,
    openStats: () => { if (extId) ask(extId, { type: 'openStats' }); },
  };

  window.chrome = {
    storage: { local: area('local'), sync: area('sync'), onChanged: { addListener: (fn) => listeners.push(fn) } },
    permissions: { contains: async () => false, request: async () => false, remove: async () => true },
    runtime: { sendMessage: async () => {}, getURL: (p) => p, id: 'brainbru.me' },
    tabs: { create: ({ url }) => { window.open(url, '_blank', 'noopener'); } },
  };
})();
