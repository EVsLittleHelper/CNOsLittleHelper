// ====================================================
// PROBLEM REPORT (loads first, on CNO pages and the settings page)
// Some browsers (Orion and Gear on iPhone) run Chrome/Firefox extensions with only some of their
// features. This file:
//   - lets `chrome.*` fall back to `browser.*` when only that one exists
//   - notes errors from the extension's own scripts, and steps that fail (content.js runAll)
//   - checks the browser features the extension needs (storage, messages, the page bridge,
//     the background script)
//   - on CNO pages, when something is wrong, shows a small bar with "Send report" (opens the
//     Bug form with the report filled in; nothing is sent until the user submits it), Copy and ✕
// The report holds no settings, filters, bets or anything personal: version, browser, which
// features exist, what failed and the page's name.
// ====================================================
(function () {
  if (typeof globalThis.chrome === 'undefined' && typeof globalThis.browser !== 'undefined') {
    try { globalThis.chrome = globalThis.browser; } catch (e) { /* ignore */ }
  }
})();

// Some browsers (Orion on iPhone) may answer extension calls only with a promise and never call
// the callback. Wrap the calls the extension makes with callbacks so the callback runs either way
// (once: browsers that do both still call it a single time).
(function () {
  const wrap = (obj, name) => {
    try {
      const orig = obj && obj[name];
      if (typeof orig !== 'function' || orig.lhWrapped) return;
      const fn = function (...args) {
        const cb = typeof args[args.length - 1] === 'function' ? args[args.length - 1] : null;
        if (!cb) return orig.apply(this, args);
        let done = false;
        const once = (...r) => { if (done) return; done = true; cb(...r); };
        args[args.length - 1] = once;
        const ret = orig.apply(this, args);
        if (ret && typeof ret.then === 'function') ret.then((v) => once(v), () => { /* the callback path reports errors */ });
        return ret;
      };
      fn.lhWrapped = true;
      obj[name] = fn;
    } catch (e) { /* leave it as it is */ }
  };
  try {
    const c = globalThis.chrome;
    if (c && c.storage && c.storage.local) {
      ['get', 'set', 'remove'].forEach(n => wrap(c.storage.local, n));
      // get({ key: default, ... }) (asking with defaults) isn't answered by every browser (Orion on
      // iPhone loaded a key list but never the settings): ask for the keys, then add the defaults
      const area = c.storage.local;
      const get = area.get;
      const byKeys = function (keys, cb) {
        if (!keys || typeof keys !== 'object' || Array.isArray(keys)) return get.apply(this, arguments);
        const defaults = keys;
        const fill = (items) => {
          const out = {};
          Object.keys(defaults).forEach(k => { out[k] = items && items[k] !== undefined ? items[k] : defaults[k]; });
          return out;
        };
        if (typeof cb === 'function') return get.call(this, Object.keys(defaults), (items) => cb(fill(items)));
        const ret = get.call(this, Object.keys(defaults));
        return ret && typeof ret.then === 'function' ? ret.then(fill) : ret;
      };
      byKeys.lhWrapped = true;
      try { area.get = byKeys; } catch (e) { /* leave it */ }
    }
    if (c && c.runtime) wrap(c.runtime, 'sendMessage');
  } catch (e) { /* ignore */ }
})();

// The Bug form. `field` is the form's "entry." number for the report box (from the form's
// "Get pre-filled link"); when empty, Send copies the report and opens the form to paste it.
const CNO_DIAG_FORM = {
  url: 'https://docs.google.com/forms/d/e/1FAIpQLSc3fx8DLCU2kTbFORhZIILXpiWOTJ682rasmEbRidXuiDmFsw/viewform',
  field: '1792263117'
};
const CNO_DIAG_KEY = 'cno_diag_last'; // the last report from a CNO page (for the settings page)

// Was the extension reachable when this page's scripts started? After the extension is reloaded
// or updated, scripts already running in open tabs are cut off from it (every call fails with
// "Extension context invalidated"). That isn't a problem to report: the tab just needs a refresh.
const cnoDiagHadRuntime = (() => { try { return !!(chrome && chrome.runtime && chrome.runtime.id); } catch (e) { return false; } })();
function cnoDiagOrphaned() {
  if (!cnoDiagHadRuntime) return false;
  try { return !(chrome.runtime && chrome.runtime.id); } catch (e) { return true; }
}
const cnoDiagIgnore = (msg) => /extension context invalidated|context invalidated/i.test(String(msg || ''));

const cnoDiag = {
  files: ['diag'],     // the extension's files, in the order the browser ran them ("x end" = finished)
  errors: [],          // { where, msg, at }
  bg: null,            // background check: { ok, errors } or { ok: false, why }
  started: Date.now(),
  note(where, err) {
    const msg = String((err && (err.message || err.reason)) || err || 'unknown').slice(0, 300);
    if (cnoDiagIgnore(msg) || cnoDiagOrphaned()) return; // the extension was reloaded: not a problem
    if (this.errors.some(x => x.where === where && x.msg === msg)) return;
    if (this.errors.length >= 25) return;
    this.errors.push({ where, msg, at: Math.round((Date.now() - this.started) / 1000) });
    if (typeof cnoDiagChanged === 'function') cnoDiagChanged();
  }
};

// Uncaught errors and rejections from the extension's scripts (not CNO's own page code)
(function () {
  const ours = (file) => !file || !/^https?:/i.test(file);
  try {
    window.addEventListener('error', (e) => {
      if (!ours(e.filename)) return;
      if (/^Script error\.?$/i.test(e.message || '') && !e.error) return; // another site's script (no details)
      // A harmless browser notice (a layout settled over several frames), not an error
      if (/ResizeObserver loop/i.test(e.message || '')) return;
      const f = (e.filename || '').split('/').pop();
      cnoDiag.note(f ? `${f}:${e.lineno || '?'}` : 'script', e.error || e.message);
    });
    window.addEventListener('unhandledrejection', (e) => cnoDiag.note('promise', e.reason));
  } catch (e) { /* ignore */ }
})();

function cnoDiagApi() {
  const c = typeof chrome !== 'undefined' ? chrome : null;
  const has = (fn) => { try { return !!fn(); } catch (e) { return false; } };
  return {
    'runtime': has(() => c.runtime && c.runtime.id),
    'storage.local': has(() => c.storage.local.get),
    'storage.onChanged': has(() => c.storage.onChanged.addListener),
    'runtime.sendMessage': has(() => c.runtime.sendMessage),
    'getManifest': has(() => c.runtime.getManifest().version)
  };
}

// Ask the background script whether it's running (and what failed there). Chrome puts the
// background to sleep and restarts it, so one missed answer means little: try 3 times, 2 s apart,
// and only report it when all of them fail.
function cnoDiagPingBg(tries = 3) {
  return cnoDiagPingOnce().then(v => {
    if (v.ok || tries <= 1) { cnoDiag.bg = v; return v; }
    return new Promise(r => setTimeout(r, 2000)).then(() => cnoDiagPingBg(tries - 1));
  });
}
function cnoDiagPingOnce() {
  return new Promise(resolve => {
    let done = false;
    const end = (v) => { if (!done) { done = true; resolve(v); } };
    setTimeout(() => end({ ok: false, why: 'no answer' }), 4000);
    try {
      chrome.runtime.sendMessage({ type: 'cno-ping' }, (r) => {
        const le = chrome.runtime.lastError;
        if (le) end({ ok: false, why: le.message || 'error' });
        else end(r && r.ok ? { ok: true, errors: r.errors || [] } : { ok: false, why: 'no answer' });
      });
    } catch (e) { end({ ok: false, why: String(e && e.message || e) }); }
  });
}

// Where the extension's start-up got to on this page (for the report)
function cnoDiagState() {
  const html = document.documentElement;
  const table = document.getElementById('ContentPlaceHolderMain_ContentPlaceHolderRight_GridView1');
  const touch = (() => { try { return matchMedia('(hover: none) and (pointer: coarse)').matches; } catch (e) { return 'n/a'; } })();
  return {
    // (each try: Orion runs all files as one script, where typeof on a later file's let throws)
    settings: (() => { try { return typeof userSettingsLoaded !== 'undefined' ? !!userSettingsLoaded : 'n/a'; } catch (e) { return 'not yet'; } })(),
    slip: (() => { try { return typeof cnoSlipLoaded !== 'undefined' ? !!cnoSlipLoaded : 'n/a'; } catch (e) { return 'not yet'; } })(),
    runs: cnoDiag.runs || 0,
    layoutSetting: (() => { try { return (typeof userSettings !== 'undefined' && userSettings.layoutMode) || '?'; } catch (e) { return '?'; } })(),
    phone: html.classList.contains('lh-mobile'),
    phoneScreen: html.classList.contains('lh-app-on'),
    table: table ? (table.querySelector('thead') ? 'yes' : 'no header') : 'none',
    filterReady: !!document.querySelector('.cno-ready'),
    hidden: `${document.hidden}/${document.visibilityState}`,
    screen: `${window.innerWidth}x${window.innerHeight}, screen ${screen.width}x${screen.height}, touch ${touch}, dpr ${window.devicePixelRatio}`,
    classes: Array.from(html.classList).filter(c => /^(lh|cno)-/.test(c)).join(' ')
  };
}

function cnoDiagOnCno() { return /(^|\.)crazyninja(odds|mike)\.com$/i.test(location.hostname); }

// What's wrong, as short lines (empty = all good)
function cnoDiagProblems() {
  const out = [];
  if (cnoDiagOrphaned()) return out; // the extension was reloaded or updated since this tab loaded
  const api = cnoDiagApi();
  Object.entries(api).forEach(([k, v]) => { if (!v) out.push(`missing: ${k}`); });
  if (cnoDiagOnCno() && /crazyninjaodds\.com$/i.test(location.hostname)) {
    const br = document.documentElement.getAttribute('data-lh-bridge');
    if (!br) out.push('page bridge did not run');
  }
  if (cnoDiag.bg && !cnoDiag.bg.ok) out.push(`background: ${cnoDiag.bg.why}`);
  // Start-up that stalled without an error (checked once the page has had time)
  if (cnoDiagOnCno() && Date.now() - cnoDiag.started > 9000) {
    const st = cnoDiagState();
    if (st.settings === false) out.push("start-up: settings never loaded");
    if ((cnoDiag.boot || []).some(b => /using defaults/.test(b)) && !(cnoDiag.boot || []).includes('settings loaded')) out.push('start-up: saved settings never arrived (running with defaults)');
    if (!st.runs) out.push('start-up: page steps never ran');
    if (document.querySelector('.accordionContent') && !st.filterReady && st.settings === true) out.push('start-up: filter panel never set up');
    if (st.phone && !st.phoneScreen && st.table === 'yes' && /\/site\/tools\//i.test(location.pathname)) out.push('start-up: phone layout on, but the phone screen was never built');
  }
  if (cnoDiag.bg && cnoDiag.bg.ok) (cnoDiag.bg.errors || []).forEach(x => out.push(`background error: ${x}`));
  cnoDiag.errors.forEach(x => out.push(`error (${x.where}, ${x.at}s): ${x.msg}`));
  return out;
}

function cnoDiagReport() {
  let ver = '?';
  try { ver = chrome.runtime.getManifest().version; } catch (e) { /* ignore */ }
  const api = cnoDiagApi();
  const br = document.documentElement.getAttribute('data-lh-bridge') || 'no';
  const phone = document.documentElement.classList.contains('lh-mobile') ? 'phone' : 'desktop';
  const page = cnoDiagOnCno() ? location.pathname.split('/').pop() || '/' : 'settings page';
  const lines = [
    `CNO's Little Helper problem report`,
    `Version: ${ver}`,
    `Browser: ${navigator.userAgent}`,
    `Page: ${page} (${phone} layout)`,
    `Features: ${Object.entries(api).map(([k, v]) => `${k} ${v ? 'ok' : 'MISSING'}`).join(', ')}`,
    cnoDiagOnCno() ? `Page bridge: ${br}` : '',
    cnoDiagOnCno() ? `State: ${Object.entries(cnoDiagState()).map(([k, v]) => `${k}=${v}`).join('; ')}` : '',
    cnoDiagOnCno() ? `Start-up: ${(cnoDiag.boot || []).join(' > ') || 'nothing recorded'}` : '',
    cnoDiagOnCno() ? `Files: ${cnoDiag.files.join(', ')}` : '',
    `Background: ${cnoDiag.bg ? (cnoDiag.bg.ok ? 'ok' : cnoDiag.bg.why) : 'not checked'}`,
    'Problems:'
  ].filter(Boolean);
  const probs = cnoDiagProblems();
  (probs.length ? probs : ['none found']).forEach(p => lines.push(`- ${p}`));
  let txt = lines.join('\n');
  if (txt.length > 1800) txt = txt.slice(0, 1800) + '\n(cut short)';
  return txt;
}

function cnoDiagCopy(text) {
  try { if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).then(() => true, () => cnoDiagCopyOld(text)); } catch (e) { /* fall through */ }
  return Promise.resolve(cnoDiagCopyOld(text));
}
function cnoDiagCopyOld(text) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;left:-9999px;top:0;';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove(); return ok;
  } catch (e) { return false; }
}

// Send = open the Bug form with the report in it (the user reviews and submits)
function cnoDiagSend(text) {
  if (CNO_DIAG_FORM.field) {
    const u = `${CNO_DIAG_FORM.url}?usp=pp_url&entry.${CNO_DIAG_FORM.field}=${encodeURIComponent(text)}`;
    window.open(u, '_blank', 'noopener');
    return Promise.resolve('opened');
  }
  return cnoDiagCopy(text).then(ok => { window.open(CNO_DIAG_FORM.url, '_blank', 'noopener'); return ok ? 'copied' : 'opened'; });
}

// ---------- start-up watchdog (CNO pages) ----------
// If 4 seconds after load the settings were never even asked for and the page steps aren't
// running (a browser that ran the files out of order, or stopped one partway), start them here.
(function () {
  if (!cnoDiagOnCno()) return;
  setTimeout(() => {
    try {
      const asked = (cnoDiag.boot || []).length > 0;
      let loaded = false;
      try { loaded = typeof userSettingsLoaded !== 'undefined' && userSettingsLoaded; } catch (e) { /* not declared yet (Orion) */ }
      if (!asked && !loaded && typeof refreshUserSettings === 'function') {
        if (typeof cnoBootMark === 'function') cnoBootMark('watchdog: starting settings');
        refreshUserSettings(() => {
          try { if (typeof processAccordionPanes === 'function') processAccordionPanes(); if (typeof applyModernUiClass === 'function') applyModernUiClass(); } catch (e) { cnoDiag.note('watchdog', e); }
          try { if (typeof loadAPRankings === 'function') loadAPRankings(); } catch (e) { /* ignore */ }
          try { if (typeof runAll === 'function') runAll(); } catch (e) { cnoDiag.note('watchdog', e); }
        });
      }
      // The half-second loop: if it hasn't ticked in the last 2 seconds, run the steps from here
      // (it ticks every half second but runs the steps only when the page changed)
      const beat = () => (cnoDiag.ticks || 0) + (cnoDiag.runs || 0);
      let last = beat();
      setInterval(() => {
        const now = beat();
        if (now === last && !document.hidden && typeof runAll === 'function') {
          if (!cnoDiag.watchLoop) { cnoDiag.watchLoop = true; if (typeof cnoBootMark === 'function') cnoBootMark('watchdog: running the page steps'); }
          try { runAll(); } catch (e) { /* noted per step */ }
        }
        last = beat();
      }, 2000);
    } catch (e) { cnoDiag.note('watchdog', e); }
  }, 4000);
})();

// ---------- the bar on CNO pages ----------
let cnoDiagChanged = null;
(function () {
  if (!cnoDiagOnCno()) return;
  let ready = false;
  const dismissKey = 'lh_diag_dismissed';
  const sig = () => cnoDiagProblems().join('|');
  const save = () => {
    const rep = cnoDiagReport();
    try { chrome.storage.local.set({ [CNO_DIAG_KEY]: { at: Date.now(), report: rep } }); } catch (e) { /* ignore */ }
    try { localStorage.setItem(CNO_DIAG_KEY, JSON.stringify({ at: Date.now(), report: rep })); } catch (e) { /* ignore */ }
  };
  const show = () => {
    if (!ready || !document.body) return;
    const probs = cnoDiagProblems();
    let bar = document.getElementById('lh-diag-bar');
    if (!probs.length) { if (bar) bar.remove(); return; }
    save();
    let dismissed = '';
    try { dismissed = localStorage.getItem(dismissKey) || ''; } catch (e) { /* ignore */ }
    if (dismissed === sig()) { if (bar) bar.remove(); return; }
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'lh-diag-bar';
      bar.setAttribute('role', 'status');
      const t = document.createElement('span');
      t.className = 'lh-diag-text';
      t.textContent = "⚠ Little Helper had a problem";
      const send = document.createElement('button');
      send.type = 'button'; send.className = 'lh-diag-send'; send.textContent = 'Send report';
      send.addEventListener('click', () => cnoDiagSend(cnoDiagReport()).then(r => {
        t.textContent = r === 'copied' ? 'Report copied: paste it into the form' : 'Thanks: submit the form that opened';
      }));
      const copy = document.createElement('button');
      copy.type = 'button'; copy.className = 'lh-diag-copy'; copy.textContent = 'Copy';
      copy.addEventListener('click', () => cnoDiagCopy(cnoDiagReport()).then(ok => { t.textContent = ok ? 'Report copied' : "Couldn't copy"; }));
      const x = document.createElement('button');
      x.type = 'button'; x.className = 'lh-diag-x'; x.textContent = '✕'; x.title = 'Hide';
      x.addEventListener('click', () => { try { localStorage.setItem(dismissKey, sig()); } catch (e) { /* ignore */ } bar.remove(); });
      bar.append(t, send, copy, x);
      document.body.appendChild(bar);
    }
    // Under the phone's top bar when there is one
    const top = document.getElementById('lh-topbar');
    const r = top && top.getBoundingClientRect();
    bar.style.top = r && r.height ? `${Math.round(r.bottom)}px` : '0px';
  };
  cnoDiagChanged = () => { if (ready) setTimeout(show, 0); };
  // Cut off by a reload / update of the extension: swap the problem bar (if any) for a notice to
  // refresh the page. Styled inline: the extension's stylesheet may be gone from this tab by now.
  const reloadTimer = setInterval(() => {
    if (!cnoDiagOrphaned()) return;
    clearInterval(reloadTimer);
    const old = document.getElementById('lh-diag-bar');
    if (old) old.remove();
    if (!document.body || document.getElementById('lh-reload-bar')) return;
    const bar = document.createElement('div');
    bar.id = 'lh-reload-bar';
    bar.setAttribute('role', 'status');
    const top = document.getElementById('lh-topbar');
    const r = top && top.getBoundingClientRect();
    bar.style.cssText = `position:fixed; left:0; right:0; top:${r && r.height ? Math.round(r.bottom) : 0}px; z-index:2147483000; display:flex; align-items:center; gap:8px; padding:6px 10px; background:#eff6ff; border-bottom:1px solid #93c5fd; color:#1e3a8a; font:600 13px/1.3 system-ui,-apple-system,'Segoe UI',sans-serif; box-shadow:0 1px 4px rgba(0,0,0,0.08);`;
    const t = document.createElement('span');
    t.style.cssText = 'flex:1 1 auto; min-width:0;';
    t.textContent = "\u2139 CNO's Little Helper was updated. Refresh this page to keep using it.";
    const go = document.createElement('button');
    go.type = 'button';
    go.textContent = 'Refresh page';
    go.style.cssText = 'flex:0 0 auto; border:1px solid #2563eb; background:#2563eb; color:#fff; border-radius:6px; padding:5px 10px; font:inherit; cursor:pointer; min-height:32px;';
    go.addEventListener('click', () => location.reload());
    const x = document.createElement('button');
    x.type = 'button';
    x.textContent = '\u2715';
    x.title = 'Hide';
    x.style.cssText = 'flex:0 0 auto; border:0; background:transparent; color:#1e3a8a; padding:5px 6px; font:inherit; cursor:pointer;';
    x.addEventListener('click', () => bar.remove());
    bar.append(t, go, x);
    document.body.appendChild(bar);
  }, 2000);
  // Give the page time to settle before judging; the background check runs alongside (a browser
  // that never answers it still gets the bar)
  setTimeout(() => {
    ready = true;
    show();
    save(); // a report on every visit: Settings > Send Problem Report includes the latest one
    cnoDiagPingBg().then(() => { show(); save(); });
  }, 10000);
})();
