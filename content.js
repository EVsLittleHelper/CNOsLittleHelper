// ====================================================
// RUNNER & INITIALIZATION
// ====================================================

// Leftover "Object moved" tab: when a sportsbook link (CNO's deeplink redirect) opens the book's app,
// Firefox on Android leaves the new tab stuck on the redirect page. If this page is still that stub
// shortly after loading (the app took the link), close it and go back to the tab it came from.
// When the book opens as a website instead, the tab moves on and this never runs.
if (/\/site\/redirect\/deeplink\.aspx$/i.test(location.pathname)) {
  const cnoLeftoverCheck = () => setTimeout(() => {
    if (!/\/site\/redirect\/deeplink\.aspx$/i.test(location.pathname)) return;
    const txt = ((document.body && document.body.innerText) || '').trim();
    if (!/^Object moved/i.test(txt) || txt.length > 200) return;
    try { chrome.runtime.sendMessage({ type: 'cno-close-leftover' }); } catch (e) { /* ignore */ }
  }, 1500);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', cnoLeftoverCheck, { once: true });
  else cnoLeftoverCheck();
}

refreshUserSettings(() => {
  processAccordionPanes();
  applyModernUiClass();
  Promise.all([loadAllInjuryData(), loadAPRankings(), loadMLBWeatherData(), loadMarketSheetsData()]).then(() => {
    runAll();
    scheduleNextInjuryDataLoad();
  });
});

setInterval(() => {
  if (userSettings.enableApRankings) loadAPRankings();
}, AP_CACHE_TTL_MS);

setInterval(() => {
  if (userSettings.enableMlbWeather) loadMLBWeatherData();
}, WEATHER_CACHE_TTL_MS);

setInterval(() => {
  loadMarketSheetsData();
}, MARKET_CACHE_TTL_MS);

// Each step on its own: one that throws (a page CNO changed, a missing element) must not stop
// the rest, or the phone screen could stay on its loading cover
const CNO_RUN_STEPS = [
  () => processUpdateBannerAlert(),
  () => restyleFilterPanel(),
  () => syncBoostUIState(getFilterAccordionContainer() || document),
  () => addGameDeviggerCheckbox(),
  () => setupGameRightClickDevigger(),
  () => processOddsTable(),
  () => processCalcPopup(),
  () => processCalcBookLinks(),
  () => processCalcDualQr(),
  () => processLowHoldShare(),
  () => processEvBetSlip(),
  () => processMobileEvCards(),
  () => processMobileHedgeCards(),
  () => processMobileGamesList(),
  () => processMobileMarkets(),
  () => processMobileGame(),
  () => processMobilePlainBar(),
  () => processPevTitle(),
  () => processDeviggerQrButton(),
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
  () => processGameRowOrdering(),
  () => processGameFocusRow(),
  () => processGameQrButtons(),
  () => processGameFilterLayout(),
  () => processPageHeaderLayout(),
  () => processGameHeaderWidths(),
  () => processCalcButtons(),
  () => processBoostDefaultOnLoad(),
  () => processBoostAutoFocus(),
];
const cnoRunErrors = new Map(); // step -> last message (logged once per new message)
function runAll() {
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

// Every half second while the tab is visible; a background tab waits and catches up the moment
// it's shown again
setInterval(() => { if (!document.hidden) runAll(); }, 500);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && typeof userSettingsLoaded !== 'undefined' && userSettingsLoaded) runAll();
});

// Run as soon as the page has been read in full (the filter panel waits for that), instead of
// waiting for the next half-second tick
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => { if (userSettingsLoaded) runAll(); });
}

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