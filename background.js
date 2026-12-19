// Problem report (diag.js): first of all, note this script's own errors and answer "are you
// running?", so a browser missing some background feature still reports what failed
const cnoBgErrors = [];
try {
  globalThis.addEventListener('error', (e) => { if (cnoBgErrors.length < 15) cnoBgErrors.push(String((e.error && e.error.message) || e.message).slice(0, 200)); });
  globalThis.addEventListener('unhandledrejection', (e) => { if (cnoBgErrors.length < 15) cnoBgErrors.push(String((e.reason && e.reason.message) || e.reason).slice(0, 200)); });
} catch (e) { /* ignore */ }
if (typeof globalThis.chrome === 'undefined' && typeof globalThis.browser !== 'undefined') { try { globalThis.chrome = globalThis.browser; } catch (e) { /* ignore */ } }
try {
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg && msg.type === 'cno-ping' && sender.id === chrome.runtime.id) { sendResponse({ ok: true, errors: cnoBgErrors.slice() }); return false; }
  });
} catch (e) { cnoBgErrors.push(String(e && e.message || e)); }

// The Firefox build (made by build-firefox.ps1) has a "browser_specific_settings" section in its
// manifest. Firefox gets updates from addons.mozilla.org, so the GitHub update check is off there.
const CNO_IS_FIREFOX_BUILD = !!(chrome.runtime.getManifest().browser_specific_settings);
const CNO_UPDATE_CHECKS_ENABLED = !CNO_IS_FIREFOX_BUILD;
const UPGRADE_MENU_ID = 'cno-upgrade-menu';

const GITHUB_RELEASE_API = 'https://api.github.com/repos/EVsLittleHelper/CNOsLittleHelper/releases/latest';
const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 hours
const UPDATE_ALARM_NAME = 'cno-update-check';

function ensureUpdateAlarm() {
  chrome.alarms.get(UPDATE_ALARM_NAME, (alarm) => {
    if (!alarm) {
      chrome.alarms.create(UPDATE_ALARM_NAME, { periodInMinutes: 24 * 60 });
    }
  });
}

if (CNO_UPDATE_CHECKS_ENABLED) {
  chrome.runtime.onStartup.addListener(() => {
    ensureUpdateAlarm();
    checkLatestRelease();
  });

  chrome.runtime.onInstalled.addListener(() => {
    ensureUpdateAlarm();
    checkLatestRelease();
  });

  // Re-check every 24 hours regardless of whether the browser was restarted.
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === UPDATE_ALARM_NAME) {
      checkLatestRelease(true);
    }
  });

  chrome.contextMenus.onClicked.addListener((info) => {
    if (info.menuItemId === UPGRADE_MENU_ID) {
      // Jump straight to the version / update section of the options page
      chrome.tabs.create({ url: chrome.runtime.getURL('options.html') + '#cno-version-card' });
    }
  });
}

// Allows the extension's own pages (e.g. the options page) to request a fresh check.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.type === 'cno-check-update' && sender.id === chrome.runtime.id &&
      sender.url && sender.url.startsWith(chrome.runtime.getURL(''))) {
    if (!CNO_UPDATE_CHECKS_ENABLED) {
      sendResponse({ ok: false, disabled: true, currentVersion: chrome.runtime.getManifest().version });
      return;
    }
    checkLatestRelease(true).then(sendResponse);
    return true; // keep the channel open for the async response
  }
});

async function checkLatestRelease(force = false) {
  const currentVersion = chrome.runtime.getManifest().version;

  try {
    const data = await chrome.storage.local.get([
      'cno_last_update_check', 'cno_checked_version', 'updateAvailable', 'latestVersion', 'downloadUrl', 'releasePageUrl'
    ]);
    const now = Date.now();

    // The cache is only trusted if it was made by this same installed version; after the
    // extension is updated or its version changes, check GitHub again right away.
    if (!force && data.cno_last_update_check && data.cno_checked_version === currentVersion &&
        (now - data.cno_last_update_check < CHECK_INTERVAL_MS)) {
      const stillAvailable = isVersionHigher(data.latestVersion, currentVersion);
      setBadgeState(stillAvailable);
      return {
        ok: true,
        updateAvailable: stillAvailable,
        latestVersion: data.latestVersion || '',
        currentVersion: currentVersion,
        downloadUrl: data.downloadUrl || '',
        releasePageUrl: data.releasePageUrl || ''
      };
    }

    const response = await fetch(GITHUB_RELEASE_API, {
      headers: { 'Accept': 'application/vnd.github.v3+json' }
    });

    if (!response.ok) return { ok: false, currentVersion: currentVersion };

    const release = await response.json();
    const latestVersion = (release.tag_name || '').replace(/^v/i, '').trim();

    const updateAvailable = isVersionHigher(latestVersion, currentVersion);

    let zipDownloadUrl = release.html_url;
    if (release.assets && release.assets.length > 0) {
      const zipAsset = release.assets.find(a => a.name.endsWith('.zip'));
      if (zipAsset) {
        zipDownloadUrl = zipAsset.browser_download_url;
      }
    }

    await chrome.storage.local.set({
      cno_last_update_check: now,
      cno_checked_version: currentVersion,
      updateAvailable: updateAvailable,
      latestVersion: latestVersion,
      downloadUrl: zipDownloadUrl,
      releasePageUrl: release.html_url
    });

    setBadgeState(updateAvailable);

    return {
      ok: true,
      updateAvailable: updateAvailable,
      latestVersion: latestVersion,
      currentVersion: currentVersion,
      downloadUrl: zipDownloadUrl,
      releasePageUrl: release.html_url
    };
  } catch (err) {
    console.warn('CNO Helper update check error:', err);
    return { ok: false, currentVersion: currentVersion };
  }
}

function isVersionHigher(latest, current) {
  if (!latest || !current) return false;
  const p1 = latest.split('.').map(Number);
  const p2 = current.split('.').map(Number);
  for (let i = 0; i < Math.max(p1.length, p2.length); i++) {
    const v1 = p1[i] || 0;
    const v2 = p2[i] || 0;
    if (v1 > v2) return true;
    if (v1 < v2) return false;
  }
  return false;
}


// Adds/removes "Upgrade to new version" in the toolbar icon's right-click menu
function setUpgradeMenu(hasUpdate) {
  chrome.contextMenus.removeAll(() => {
    if (chrome.runtime.lastError) { /* ignore */ }
    if (hasUpdate) {
      chrome.contextMenus.create({
        id: UPGRADE_MENU_ID,
        title: 'Upgrade to new version',
        contexts: ['action']
      }, () => {
        if (chrome.runtime.lastError) { /* ignore */ }
      });
    }
  });
}


function setBadgeState(hasUpdate) {
  setUpgradeMenu(hasUpdate);
  if (hasUpdate) {
    chrome.action.setBadgeText({ text: 'NEW' });
    chrome.action.setBadgeBackgroundColor({ color: '#e11d48' });
  } else {
    chrome.action.setBadgeText({ text: '' });
  }
}

// The toolbar button (and, on Firefox for Android, the add-on in the Extensions menu) opens Settings
chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL('options.html') });
});

// Lets the content script's "CNO LH Options" button open the options page in a new tab
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // "Open both bets" (calc popups): each bet in its own tab. Opened from here, so the browser's
  // pop-up blocker doesn't stop the second one. Only from the extension's own pages / CNO tabs,
  // only web links, at most two.
  if (msg && msg.type === 'cno-open-bets' && sender.id === chrome.runtime.id && Array.isArray(msg.urls)) {
    const urls = msg.urls.filter(u => typeof u === 'string' && /^https?:\/\//i.test(u)).slice(0, 2);
    const at = sender.tab && typeof sender.tab.index === 'number' ? sender.tab.index : undefined;
    urls.forEach((url, i) => {
      const opts = { url, active: i === 0 };
      if (at !== undefined) opts.index = at + 1 + i;
      if (sender.tab && sender.tab.id !== undefined) opts.openerTabId = sender.tab.id;
      try {
        const p = chrome.tabs.create(opts);
        if (p && p.catch) p.catch(() => chrome.tabs.create({ url, active: i === 0 }));
      } catch (e) { chrome.tabs.create({ url, active: i === 0 }); }
    });
    sendResponse({ ok: urls.length > 0 });
  }
  // sameTab (phone layout): open in the CNO tab itself, so the page's ← comes back to CNO
  const openPage = (path) => {
    const url = chrome.runtime.getURL(path);
    if (msg.sameTab && sender.tab && sender.tab.id !== undefined) {
      try {
        const p = chrome.tabs.update(sender.tab.id, { url });
        if (p && p.catch) p.catch(() => chrome.tabs.create({ url }));
        return;
      } catch (e) { /* fall through */ }
    }
    chrome.tabs.create({ url });
  };
  if (msg && msg.type === 'cno-open-options' && sender.id === chrome.runtime.id) openPage('options.html' + (msg.section && /^[a-z]+$/.test(msg.section) ? `#${msg.section}` : ''));
  if (msg && msg.type === 'cno-open-transfer' && sender.id === chrome.runtime.id) openPage('transfer.html' + (msg.tab === 'share' ? '#share' : ''));
  if (msg && msg.type === 'cno-open-sharps' && sender.id === chrome.runtime.id) openPage('sharp-books.html');
  if (msg && msg.type === 'cno-open-devig-plus' && sender.id === chrome.runtime.id) {
    // query: a bet (CNO's Devigger parameters) from a link; active false: a background tab
    const q = typeof msg.query === 'string' && /^\?[^\s#]{1,8000}$/.test(msg.query) ? msg.query : '';
    if (!q || msg.sameTab) openPage(`devig-plus.html${q}`);
    else {
      const opts = { url: chrome.runtime.getURL(`devig-plus.html${q}`), active: msg.active !== false };
      if (sender.tab && sender.tab.index !== undefined) opts.index = sender.tab.index + 1;
      if (sender.tab && sender.tab.id !== undefined) opts.openerTabId = sender.tab.id;
      try {
        const p = chrome.tabs.create(opts);
        if (p && p.catch) p.catch(() => chrome.tabs.create({ url: opts.url, active: opts.active }));
      } catch (e) { chrome.tabs.create({ url: opts.url, active: opts.active }); }
    }
  }
  // Close a tab left stuck on CNO's sportsbook redirect page after the book's app opened (Firefox Android)
  if (msg && msg.type === 'cno-close-leftover' && sender.id === chrome.runtime.id && sender.tab
      && /^https?:\/\/([^/]*\.)?crazyninjaodds\.com\/site\/redirect\/deeplink\.aspx/i.test(sender.url || '')) {
    const t = sender.tab;
    try {
      if (t.openerTabId != null) chrome.tabs.update(t.openerTabId, { active: true }, () => void chrome.runtime.lastError);
      chrome.tabs.remove(t.id, () => void chrome.runtime.lastError);
    } catch (e) { /* ignore */ }
  }
});

// ====================================================
// NEW DEFAULT SHARP BOOK SETS, ON UPDATE
// After the extension updates, read the defaults sheet and add any default set (sport or league +
// market type + market) that's new since the last check. A combination the user already has is
// never changed, and defaults offered before (even ones the user later deleted) aren't added
// again. What was added is noted for the Set Up Sharp Books page (with Undo) and the Options page.
// ====================================================

const CNO_BG_SHARP_CONFIG_KEY = 'sharpBookConfig';
const CNO_BG_SHARP_OFFERED_KEY = 'cno_sharp_defaults_offered'; // [set ids] defaults already offered
const CNO_BG_SHARP_ADDED_KEY = 'cno_sharp_defaults_added';     // { at, version, sets: [...] } last batch added
// The book sheet, read here for an extension page that couldn't read it itself (Firefox on Android
// gave the Settings page a "NetworkError"). Only this one sheet's address.
const CNO_BG_BOOKS_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vTS09M-p05Qs9ZTzM2VtV5S7g9i9HA3Fw7XqwH_Sv7h8xYwyoixibXoCxPx46Ojxex0l76o5oAEJuWe/pub?gid=83233817&single=true&output=csv';
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== 'cno-fetch-books' || sender.id !== chrome.runtime.id) return;
  fetch(CNO_BG_BOOKS_URL, { cache: 'no-store' })
    .then(r => { if (!r.ok) throw new Error(`the sheet answered ${r.status}`); return r.text(); })
    .then(text => sendResponse({ ok: true, text }), (e) => sendResponse({ ok: false, error: String(e && e.message || e) }));
  return true;
});

const CNO_BG_SHARP_DEFAULTS_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vTS09M-p05Qs9ZTzM2VtV5S7g9i9HA3Fw7XqwH_Sv7h8xYwyoixibXoCxPx46Ojxex0l76o5oAEJuWe/pub?gid=1989758400&single=true&output=csv';

function cnoBgCsvLine(line) {
  const out = [];
  let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out.map(v => v.trim());
}
function cnoBgMarketType(v) {
  const t = String(v || '').toLowerCase().replace(/[^a-z]/g, '');
  if (t === 'player' || t === 'players') return 'player';
  if (t === 'nonplayer' || t === 'nonplayers') return 'nonplayer';
  return 'all';
}
function cnoBgNumber(v) { const n = parseFloat(String(v == null ? '' : v).replace(/[$,%\s]/g, '')); return isFinite(n) ? n : null; }
function cnoBgSetId(s) { return `${String(s.key).toLowerCase()}|${cnoBgMarketType(s.marketType)}|${String(s.market || '').trim().toLowerCase()}`; }

// Same reading as the sharp books page (config.js parseSharpDefaultsCsv)
function cnoBgParseDefaults(text) {
  const lines = String(text || '').split(/\r?\n/).filter(l => l.trim());
  if (lines.length < 2) return [];
  const header = cnoBgCsvLine(lines[0]).map(h => h.toLowerCase().replace(/[^a-z]/g, ''));
  const col = (n) => header.indexOf(n);
  const iKey = col('sportorleague'), iBook = col('sportsbook'), iMode = col('averageorweighted');
  const iPct = col('percentage'), iLiq = col('minimumliquidity'), iType = col('markettype'), iMarket = col('market');
  if (iKey === -1 || iBook === -1) return [];
  const sets = [];
  lines.slice(1).forEach(l => {
    const c = cnoBgCsvLine(l);
    const key = (c[iKey] || '').trim();
    const code = (c[iBook] || '').trim().toUpperCase();
    if (!key || !code) return;
    const marketType = cnoBgMarketType(iType === -1 ? '' : c[iType]);
    const market = iMarket === -1 ? '' : String(c[iMarket] || '').trim();
    let set = sets.find(s => cnoBgSetId(s) === cnoBgSetId({ key, marketType, market }));
    if (!set) {
      set = { key: key.toLowerCase() === 'all' ? 'All' : key, marketType, mode: /^w/i.test(iMode === -1 ? '' : (c[iMode] || '')) ? 'weighted' : 'average', books: [] };
      if (market) set.market = market;
      sets.push(set);
    }
    if (set.books.some(b => b.code === code)) return;
    const book = { code };
    const w = iPct === -1 ? null : cnoBgNumber(c[iPct]);
    const liq = iLiq === -1 ? null : cnoBgNumber(c[iLiq]);
    if (w !== null) book.weight = w;
    if (liq !== null) book.minLiq = liq;
    set.books.push(book);
  });
  return sets;
}

async function cnoSyncNewSharpDefaults() {
  let defaults;
  try {
    const r = await fetch(CNO_BG_SHARP_DEFAULTS_URL, { cache: 'no-store' });
    if (!r.ok) return;
    defaults = cnoBgParseDefaults(await r.text());
  } catch (e) { return; } // try again on the next update
  if (!defaults.length) return;
  const d = await chrome.storage.local.get([CNO_BG_SHARP_CONFIG_KEY, CNO_BG_SHARP_OFFERED_KEY]);
  const config = d[CNO_BG_SHARP_CONFIG_KEY];
  const offeredList = Array.isArray(d[CNO_BG_SHARP_OFFERED_KEY]) ? d[CNO_BG_SHARP_OFFERED_KEY] : null;
  const offered = new Set(offeredList || []);
  const allIds = defaults.map(cnoBgSetId);
  const out = { [CNO_BG_SHARP_OFFERED_KEY]: Array.from(new Set([...offered, ...allIds])) };

  // Not set up yet: the first setup starts from the whole sheet anyway
  if (config && Array.isArray(config.sets)) {
    const have = new Set(config.sets.map(cnoBgSetId));
    // First run of this check: anything not in the user's setup counts as new
    const fresh = defaults.filter(s => !have.has(cnoBgSetId(s)) && (offeredList === null || !offered.has(cnoBgSetId(s))));
    if (fresh.length) {
      out[CNO_BG_SHARP_CONFIG_KEY] = Object.assign({}, config, { sets: config.sets.concat(fresh) });
      out[CNO_BG_SHARP_ADDED_KEY] = { at: Date.now(), version: chrome.runtime.getManifest().version, sets: fresh };
    }
  }
  await chrome.storage.local.set(out);
}

chrome.runtime.onInstalled.addListener((details) => {
  if (details && details.reason === 'update') cnoSyncNewSharpDefaults();
});

// ====================================================
// CNO SETTINGS FOR BACKUP / RESTORE
// The backup page asks for CNO's Settings to be read or restored; it's done by the content script
// in a crazyninjaodds.com tab (so CNO's sign-in goes with the requests). Uses an open CNO tab when
// there is one, otherwise opens CNO's Settings page in the background and closes it afterwards.
// ====================================================
const CNO_SETTINGS_PAGE = 'https://crazyninjaodds.com/site/account/settings.aspx';

function cnoWaitTabLoaded(tabId, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { chrome.tabs.onUpdated.removeListener(onUpd); reject(new Error('CNO took too long to load')); }, timeoutMs);
    const onUpd = (id, info) => {
      if (id !== tabId || info.status !== 'complete') return;
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(onUpd);
      resolve();
    };
    chrome.tabs.onUpdated.addListener(onUpd);
    chrome.tabs.get(tabId, (t) => { if (t && t.status === 'complete') { clearTimeout(timer); chrome.tabs.onUpdated.removeListener(onUpd); resolve(); } });
  });
}

function cnoAskTab(tabId, payload) {
  return new Promise((resolve) => {
    chrome.tabs.sendMessage(tabId, payload, (res) => {
      if (chrome.runtime.lastError) resolve(null); else resolve(res);
    });
  });
}

async function cnoRunCnoSettings(op, saved) {
  const payload = { type: 'cno-cno-settings-run', op, saved };
  const tabs = await new Promise(r => chrome.tabs.query({ url: ['*://crazyninjaodds.com/*', '*://*.crazyninjaodds.com/*'] }, r));
  for (const t of tabs || []) {
    if (t.status !== 'complete') continue;
    const res = await cnoAskTab(t.id, payload);
    if (res) return res;
  }
  // None open (or none answering): open CNO's Settings page in the background
  const tab = await new Promise(r => chrome.tabs.create({ url: CNO_SETTINGS_PAGE, active: false }, r));
  try {
    await cnoWaitTabLoaded(tab.id, 30000);
    let res = null;
    for (let i = 0; i < 10 && !res; i++) { // the content script may need a moment
      res = await cnoAskTab(tab.id, payload);
      if (!res) await new Promise(r => setTimeout(r, 500));
    }
    return res || { ok: false, error: "couldn't talk to the CNO page" };
  } finally {
    try { chrome.tabs.remove(tab.id); } catch (e) { /* ignore */ }
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== 'cno-cno-settings' || sender.id !== chrome.runtime.id) return;
  if (!sender.url || !sender.url.startsWith(chrome.runtime.getURL(''))) return; // extension pages only
  cnoRunCnoSettings(msg.op, msg.saved).then(sendResponse, (e) => sendResponse({ ok: false, error: e.message || String(e) }));
  return true;
});
