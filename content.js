// Problem report: this file started (diag.js lists the order the browser ran the files in)
try { if (typeof cnoDiag !== 'undefined') cnoDiag.files.push('content'); } catch (e) { /* ignore */ }

// The page steps and their runner come first, before anything that could stop this file partway
// (the start-up watchdog in diag.js can then still run them)
// Each step on its own: one that throws (a page CNO changed, a missing element) must not stop
// the rest, or the phone screen could stay on its loading cover
const CNO_RUN_STEPS = [
  () => processUpdateBannerAlert(),
  () => restyleFilterPanel(),
  () => syncBoostUIState(getFilterAccordionContainer() || document),
  () => addGameDeviggerCheckbox(),
  () => processDeviggerMethodParam(),
  () => processDeskCalcFlag(),
  () => setupGameRightClickDevigger(),
  () => processOddsTable(),
  () => processCalcPopup(),
  () => processCalcBookLinks(),
  () => processCalcDualQr(),
  () => processLowHoldShare(),
  () => processEvBetSlip(),
  () => processSharpColumn(),
  () => processMobileEvCards(),
  () => processMobileHedgeCards(),
  () => processMobileGamesList(),
  () => processMobileMarkets(),
  () => processMobileGame(),
  () => processMobilePlainBar(),
  () => processPevTitle(),
  () => processDeviggerQrButton(),
  () => processNslMenuLink(),
  () => processInjuryBadges(),
  () => processPlayerTableRefreshTimestamp(),
  () => processAPRankings(),
  () => processMLBWeatherBadges(),
  () => processNoticeDismiss(),
  () => processAccordionPanes(),
  () => applyModernUiClass(),
  () => processModernSpacing(),
  () => processPendingFilterApply(),
  () => processEventFilterIcons(),
  () => processEventInjuryIcons(),
  () => processRowPopupsStillValid(),
  () => processCellFilterIcons(),
  () => processSportsbookQrButtons(),
  () => processMainTableModern(),
  () => processHedgeBookFilter(),
  () => processInjuredRowExclusion(),
  () => processExcludePlayerUnders(),
  () => processMultiLeagueFilter(),
  () => processMlbWeatherFilter(),
  () => processHiddenRowsNote(),
  () => processUnusedExtraColumn(),
  () => processGameBookColumns(),
  () => processGameHeaderFilterMenus(),
  () => processGameColFilter(),
  () => processRowStriping(),
  () => processGameTableModern(),
  () => processGameAvgColumn(),
  () => processDateDaysColor(),
  () => processBooksColor(),
  () => processGameRowOrdering(),
  () => processGameFocusRow(),
  () => processGameQrButtons(),
  () => processGameFilterLayout(),
  () => processPageHeaderLayout(),
  () => processGameHeaderWidths(),
  () => processCalcButtons(),
  () => processBoostDefaultOnLoad(),
  () => processLiqDefaultOnLoad(),
  () => processBoostAutoFocus(),
];
const cnoRunErrors = new Map(); // step -> last message (logged once per new message)
// The half-second loop runs the steps only when something changed: the page (CNO or the
// extension), a click, typing, scrolling, a setting. Otherwise every 2.5 seconds as a backstop
// (clocks, timers). The steps' own changes mark it once more; a pass that changes nothing ends it.
let cnoDirty = true, cnoLastRun = 0;
try {
  new MutationObserver(() => { cnoDirty = true; }).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true });
} catch (e) { /* no observer: the backstop still runs */ }
['click', 'input', 'change', 'keyup', 'scroll', 'resize', 'touchend'].forEach(t => {
  try { window.addEventListener(t, () => { cnoDirty = true; }, { capture: true, passive: true }); } catch (e) { /* ignore */ }
});
try { chrome.storage.onChanged.addListener(() => { cnoDirty = true; }); } catch (e) { /* ignore */ }
function runAll() {
  cnoDirty = false;
  cnoLastRun = Date.now();
  if (typeof cnoDiag !== 'undefined') cnoDiag.runs = (cnoDiag.runs || 0) + 1;
  CNO_RUN_STEPS.forEach((step, i) => {
    try { step(); } catch (e) {
      const msg = String(e && e.message || e);
      if (cnoRunErrors.get(i) !== msg) {
        cnoRunErrors.set(i, msg);
        console.warn(`CNO's Little Helper: step ${i + 1} failed:`, e);
        if (typeof cnoDiag !== 'undefined') cnoDiag.note(`step ${i + 1}`, e);
      }
    }
  });
}
// ====================================================
// RUNNER & INITIALIZATION
// ====================================================

// Leftover "Object moved" tab: when a sportsbook link (CNO's deeplink redirect) opens the book's app,
// Firefox on Android leaves the new tab stuck on the redirect page. If this page is still that stub
// shortly after loading (the app took the link), close it and go back to the tab it came from.
// When the book opens as a website instead, the tab moves on and this never runs.
// iPhone / iPad: the same stuck page can show (a book link opened in a new tab, e.g. from CNO's own
// page). There the app opens only from a tap, so turn CNO's tiny "here" link into a big button.
function cnoIosStuckButton() {
  if (!/\/site\/redirect\/deeplink\.aspx$/i.test(location.pathname) || !document.body) return;
  const txt = (document.body.innerText || '').trim();
  const here = document.querySelector('a[href]');
  if (!/^Object moved/i.test(txt) || txt.length > 200 || !here) return;
  let host = '';
  try { host = new URL(here.href).hostname.replace(/^(www|sportsbook|sports)\./i, ''); } catch (e) { /* ignore */ }
  const wrap = document.createElement('div');
  wrap.className = 'cno-ios-stuck';
  const btn = document.createElement('a');
  btn.href = here.href;
  btn.className = 'cno-ios-stuck-btn';
  btn.textContent = 'Open the bet at the sportsbook';
  const sub = document.createElement('div');
  sub.className = 'cno-ios-stuck-sub';
  sub.textContent = host ? `Opens ${host} (its app, if installed)` : 'Opens the sportsbook (its app, if installed)';
  wrap.appendChild(btn);
  wrap.appendChild(sub);
  document.body.textContent = '';
  document.body.appendChild(wrap);
}
if (/\/site\/redirect\/deeplink\.aspx$/i.test(location.pathname) && cnoIsIos()) {
  const go = () => setTimeout(cnoIosStuckButton, 400);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go, { once: true });
  else go();
} else if (/\/site\/redirect\/deeplink\.aspx$/i.test(location.pathname)) {
  const cnoLeftoverCheck = () => setTimeout(() => {
    if (!/\/site\/redirect\/deeplink\.aspx$/i.test(location.pathname)) return;
    const txt = ((document.body && document.body.innerText) || '').trim();
    if (!/^Object moved/i.test(txt) || txt.length > 200) return;
    try { chrome.runtime.sendMessage({ type: 'cno-close-leftover' }); } catch (e) { /* ignore */ }
  }, 1500);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', cnoLeftoverCheck, { once: true });
  else cnoLeftoverCheck();
}

try {
  refreshUserSettings(() => {
    try { processAccordionPanes(); applyModernUiClass(); } catch (e) { if (typeof cnoDiag !== 'undefined') cnoDiag.note('start-up', e); }
    const safe = (f) => { try { return Promise.resolve(f()).catch(() => {}); } catch (e) { return Promise.resolve(); } };
    Promise.all([safe(loadAllInjuryData), safe(loadAPRankings), safe(loadMLBWeatherData), safe(loadMarketSheetsData)]).then(() => {
      runAll();
      try { scheduleNextInjuryDataLoad(); } catch (e) { /* ignore */ }
    });
  });
} catch (e) {
  // Whatever happens above, the rest of this file (the half-second loop) must still run
  if (typeof cnoDiag !== 'undefined') cnoDiag.note('start-up', e);
}

setInterval(() => {
  if (userSettings.enableApRankings) loadAPRankings();
}, AP_CACHE_TTL_MS);

setInterval(() => {
  if (userSettings.enableMlbWeather) loadMLBWeatherData();
}, WEATHER_CACHE_TTL_MS);

setInterval(() => {
  loadMarketSheetsData();
}, MARKET_CACHE_TTL_MS);



// Every half second while the tab is visible; a background tab waits and catches up the moment
// it's shown again
// A page that says it's hidden still runs if the browser draws a frame for it: Orion on iPhone may
// report the page as hidden while you're looking at it (the loop then never ran). A truly hidden
// tab draws no frames, so it still waits. One frame request at a time.
let cnoFrameWait = false;
setInterval(() => {
  if (typeof cnoDiag !== 'undefined') cnoDiag.ticks = (cnoDiag.ticks || 0) + 1; // the watchdog's heartbeat
  if (!cnoDirty && Date.now() - cnoLastRun < 2500) return; // nothing changed
  if (!document.hidden) { runAll(); return; }
  if (cnoFrameWait) return;
  cnoFrameWait = true;
  try { requestAnimationFrame(() => { cnoFrameWait = false; runAll(); }); } catch (e) { cnoFrameWait = false; }
}, 500);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && typeof userSettingsLoaded !== 'undefined' && userSettingsLoaded) runAll();
});

// Run as soon as the page has been read in full (the filter panel waits for that), instead of
// waiting for the next half-second tick
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => { if (userSettingsLoaded) runAll(); });
}

// Desktop Update: CNO empties the results while it fetches new ones, which shrank the page and
// pulled the footer up into view for a moment. Keep the page at its height until the new results
// are in (then let it settle to the new height).
let lhHoldTimer = null;
document.addEventListener('lh-cno-begin', () => {
  try {
    if (document.documentElement.classList.contains('lh-mobile')) return;
    const main = document.querySelector('layout-body-main-right');
    if (!main) return;
    clearTimeout(lhHoldTimer);
    main.style.minHeight = main.offsetHeight + 'px';
    lhHoldTimer = setTimeout(() => { main.style.minHeight = ''; }, 15000); // never stuck
  } catch (e) { /* ignore */ }
});
document.addEventListener('lh-cno-end', () => {
  const main = document.querySelector('layout-body-main-right');
  if (!main || !main.style.minHeight) return;
  clearTimeout(lhHoldTimer);
  lhHoldTimer = setTimeout(() => { main.style.minHeight = ''; }, 700); // after the extension has redrawn the table
});

// CNO finished getting new results (page-bridge.js passes it on): run straight away
document.addEventListener('lh-cno-end', () => {
  const targetTable = document.getElementById('ContentPlaceHolderMain_ContentPlaceHolderRight_GridView1');
  if (targetTable) delete targetTable.dataset.hasRightClick;
  if (typeof userSettingsLoaded === 'undefined' || userSettingsLoaded) runAll();
});

if (typeof Sys !== 'undefined' && Sys.WebForms && Sys.WebForms.PageRequestManager) {
  Sys.WebForms.PageRequestManager.getInstance().add_endRequest(() => {
    const targetTable = document.getElementById('ContentPlaceHolderMain_ContentPlaceHolderRight_GridView1');
    if (targetTable) delete targetTable.dataset.hasRightClick;
    runAll();
  });
}

// Problem report: this file ran to the end
try { if (typeof cnoDiag !== 'undefined') cnoDiag.files.push('content end'); } catch (e) { /* ignore */ }
