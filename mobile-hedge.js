// Problem report: this file started (diag.js lists the order the browser ran the files in)
try { if (typeof cnoDiag !== 'undefined') cnoDiag.files.push('mobile-hedge'); } catch (e) { /* ignore */ }
// ====================================================
// PHONE LAYOUT: TWO-BET AND PROMO PAGES (Arbitrage, Low Hold, Free Bet, Odds Boost)
// Rows with a hedge bet (Arbitrage, Low Hold, a Hedge profit strategy) are cards with both bets;
// one-bet rows (+EV profit strategy) are cards like Positive EV's. Free Bet / Odds Boost calc
// sheets fill CNO's own (hidden) calc and show its results, so the math matches desktop.
// ----------------------------------------------------
// Each row becomes a card with both bets (name, book, odds). Tapping a card opens a calc sheet:
// a total stake split so both bets pay the same, odds and wagers you can change (changing one
// wager moves the other), the price in % for exchange-style books (from CNO's own price, and
// editable like on desktop), payout / profit / ROI, each book's link and QR, the odds at every
// book, and Copy for Discord. Uses the app screen, chips and filter sheet from mobile.js.
// ====================================================

const LH_HEDGE_PAGES = /\/site\/tools\/(arbitrage|low-hold|free-bet-converter|odds-boost|risk-free-bet|bet-and-get|win-and-get)\.aspx$/i;
const LH_PAGE_LABELS = {
  arbitrage: 'Arbitrage', 'low-hold': 'Low Hold', 'free-bet-converter': 'Free Bet', 'odds-boost': 'Odds Boost',
  'risk-free-bet': 'Risk Free Bet', 'bet-and-get': 'Bet & Get', 'win-and-get': 'Win & Get'
};
// Pages whose calc sheet uses CNO's own calc
function lhPromoPage() { return /^(free-bet-converter|odds-boost|risk-free-bet|bet-and-get|win-and-get)$/.test(lhHedgePage()); }
// The promo bet's starting amount: the filter's Wager when it's set, else the last one used here, else $100
function lhPromoStartWager() {
  if (/^(risk-free-bet|win-and-get)$/.test(lhHedgePage())) { // Bet & Get's reward is a % of any wager
    const w = lhNum((lhF('FilterReward_TextBoxWager') || {}).value);
    if (w > 0) return w;
  }
  return lhPromoWager();
}
function lhHedgePage() {
  const m = location.pathname.match(LH_HEDGE_PAGES);
  return m ? m[1].toLowerCase() : '';
}
const lhHedgeRows = new WeakMap(); // card -> its table row
let lhHedgeSig = '';
let lhHedgeLoaded = false; // CNO has returned results at least once (an empty list is then real)

try {
(function lhHedgeWatchLoad() {
  if (!lhHedgePage()) return;
  let hooked = false;
  const hook = () => {
    if (hooked) return;
    try {
      if (typeof Sys === 'undefined' || !Sys.WebForms) return;
      Sys.WebForms.PageRequestManager.getInstance().add_endRequest(() => { lhHedgeLoaded = true; });
      hooked = true;
    } catch (e) { /* ignore */ }
  };
  hook();
  document.addEventListener('DOMContentLoaded', hook);
  setTimeout(hook, 1500);
  // Content scripts can't see the page's Sys object (Firefox and Chrome keep them apart), so also
  // watch CNO's results panel: its first refresh means results (or CNO's message) are in
  const watch = () => {
    const up = document.querySelector('[id$="UpdatePanelGridView"]');
    if (!up) return;
    new MutationObserver((list, mo) => { lhHedgeLoaded = true; mo.disconnect(); })
      .observe(up, { childList: true, subtree: true, characterData: true });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch); else watch();
  document.addEventListener('lh-cno-end', () => { lhHedgeLoaded = true; }); // page-bridge.js
})();
} catch (e) { if (typeof cnoDiag !== 'undefined') cnoDiag.note('mobile-hedge:41', e); }

// CNO's message in place of results ("Please select a Boost Type...", "Reward textbox cannot be empty")
function lhHedgeError() {
  const el = document.querySelector('[id$="LabelGridViewError"]');
  if (!el || getComputedStyle(el).display === 'none') return '';
  return el.textContent.replace(/\s+/g, ' ').trim();
}

// What to show (and offer) in place of the cards when CNO wants something filled in first
function lhHedgeErrorBox(err) {
  const wrap = lhEl('div', 'lh-cards-empty lh-hedge-err');
  let text = err, label = 'Open filters', act = () => lhOpenFilters();
  if (/boost type/i.test(err)) {
    text = 'Pick a boost type and amount to see conversions.';
    label = 'Set boost';
    act = () => { const chip = document.querySelector('#lh-filter-chips .lh-chip-boost'); if (chip) lhBoostPicker(chip); else lhOpenFilters(); };
  } else if (/sportsbook/i.test(err)) {
    text = 'Pick your sportsbook to see conversions.';
    label = 'Pick sportsbook';
    act = () => {
      const chip = Array.from(document.querySelectorAll('#lh-filter-chips .lh-chip')).find(c => /^Books:/.test(c.textContent));
      if (chip) lhChipPicker(chip, 'book'); else lhOpenFilters(false, 'book');
    };
  } else if (/reward/i.test(err)) {
    text = 'Enter the reward to see conversions.';
    label = 'Set reward';
    act = () => lhOpenFilters(false, 'reward');
  } else if (/wager/i.test(err)) {
    text = 'Enter your wager to see conversions.';
    label = 'Set wager';
    act = () => lhOpenFilters(false, 'wager');
  }
  wrap.appendChild(lhEl('div', '', text));
  const btn = lhEl('button', 'lh-hedge-err-btn', label);
  btn.type = 'button';
  btn.addEventListener('click', act);
  wrap.appendChild(btn);
  return wrap;
}

// The two bets' columns: "Arb Name / Arb Odds / Arb Sportsbook" (or "Low Hold ...", "Promo Bet ...")
// and "Hedge Bet Name / Odds / Sportsbook"
function lhHedgeCols(heads) {
  const aName = heads.findIndex(h => / name$/.test(h) && !h.startsWith('hedge'));
  const pre = aName >= 0 ? heads[aName].replace(/ name$/, '') : '';
  const find = (suffix) => { const i = heads.indexOf(`${pre} ${suffix}`); return i >= 0 ? i : heads.indexOf(suffix); };
  return {
    hedge: heads.indexOf('hedge bet name') >= 0,
    a: { name: aName, odds: find('odds'), book: find('sportsbook') },
    b: { name: heads.indexOf('hedge bet name'), odds: heads.indexOf('hedge bet odds'), book: heads.indexOf('hedge bet sportsbook') }
  };
}

// ---------- Odds Boost: the boost in the filters ----------

function lhBoostNow() {
  if (lhHedgePage() !== 'odds-boost') return null;
  const t = document.querySelector('input[name$="RadioButtonListOddsBoostType"]:checked');
  const type = t ? t.value : 'profit';
  const box = typeof getBoostInputs === 'function' ? getBoostInputs() : {};
  const el = type === 'surge' ? box.odds : box.pct;
  return { type, value: el ? el.value.trim() : '' };
}
const LH_BOOST_ABBR = { profit: 'PB', full: 'FWB', surge: 'OS' };
function lhBoostText(type, value) {
  const v = String(value || '').trim();
  if (!v) return `${LH_BOOST_ABBR[type] || 'PB'}: set boost`;
  if (type === 'surge') { const n = parseFloat(v.replace('+', '')); return `OS ${n > 0 ? '+' : ''}${isFinite(n) ? n : v}`; }
  return `${LH_BOOST_ABBR[type] || 'PB'} +${parseFloat(v)}%`;
}
// The odds with the boost: profit boost on the winnings, full wager boost on the whole return,
// odds surge added to the odds
function lhBoostedOdds(odds, b) {
  if (!b || !b.value) return '';
  const d = cnoSlipDec(String(odds).trim());
  if (!d) return '';
  if (b.type === 'surge') {
    const n = parseFloat(String(b.value).replace('+', ''));
    return isFinite(n) && typeof cnoAddToAmericanOdds === 'function' ? (cnoAddToAmericanOdds(odds, n) || '') : '';
  }
  const pct = parseFloat(b.value) / 100;
  if (!(pct > 0)) return '';
  const nd = b.type === 'full' ? d * (1 + pct) : 1 + (d - 1) * (1 + pct);
  return cnoSlipAmerican(nd);
}

function lhHedgeInfo(row, heads) {
  const cols = lhHedgeCols(heads);
  const at = (i) => (i >= 0 ? row.children[i] : null);
  const text = (n) => cnoCellText(at(heads.indexOf(n)));
  const side = (s) => {
    const oc = at(s.odds), bc = at(s.book);
    const op = lhOddsParts(oc);
    const cents = oc ? ((oc.textContent.match(/([\d.]+)\s*¢/) || [])[1] || '') : '';
    const a = bc && (bc.querySelector('a[href*="deeplink.aspx"]') || bc.querySelector('a[href^="http"]'));
    return {
      name: cnoCellText(at(s.name)), odds: op.odds, liq: op.liq, cents,
      book: cnoCellText(bc), url: a && /^https?:/i.test(a.href) ? a.href : ''
    };
  };
  const dateCell = at(heads.indexOf('date'));
  const dt = dateCell && dateCell.querySelector('datetime');
  const eventCell = at(heads.indexOf('event'));
  const dateRaw = dt ? (dt.dataset.lhOrig || dt.textContent).replace(/\s+/g, ' ').trim() : text('date');
  const second = heads[1] && /%$/.test(heads[1]) && !/^sharp /.test(heads[1]) ? 1 : -1; // not Add Sharp's column
  const fairI = heads.indexOf('fair odds');
  return {
    hedge: cols.hedge, fair: fairI >= 0 ? cnoCellText(row.children[fairI]) : '',
    metric: cnoCellText(row.children[0]), metricHead: heads[0] || '',
    second: second > 0 ? cnoCellText(row.children[1]) : '', secondHead: second > 0 ? heads[1] : '',
    league: text('league'), sport: text('sport'), event: text('event'),
    eventLink: eventCell && eventCell.querySelector('a[href*="game.aspx"]'),
    market: text('market'), dateRaw,
    when: cnoSlipWhenParts({ dateUtc: dt ? (dt.getAttribute('utc') || '') : '', dateText: dateRaw }),
    a: side(cols.a), b: side(cols.b)
  };
}

const lhPct1 = (t) => String(t || '').replace(/(\.\d)\d+%$/, '$1%');

// "+135 +176" (the listed odds crossed out, then the boosted odds)
function lhOddsWithBoost(odds, boost) {
  const el = lhEl('span', 'lh-hleg-odds');
  const boosted = lhBoostedOdds(odds, boost);
  if (boosted) {
    el.appendChild(lhEl('s', 'lh-odds-was', odds));
    el.appendChild(document.createTextNode(boosted));
  } else el.textContent = odds;
  return el;
}

// One-bet card (+EV profit strategy): like Positive EV's, without the slip button
function lhBuildSingleCard(row, info) {
  const card = lhEl('div', 'lh-card lh-hcard lh-scard');
  card.setAttribute('role', 'button');
  card.tabIndex = 0;
  lhHedgeRows.set(card, row);
  const left = lhEl('div', 'lh-hcard-metric');
  const m = parseFloat(info.metric);
  left.appendChild(lhEl('div', `lh-card-ev${isFinite(m) && m < 0 ? ' lh-neg' : ''}`, lhPct1(info.metric)));
  if (info.second) left.appendChild(lhEl('div', 'lh-hcard-metric2', `${info.secondHead.replace(/%$/, '').toUpperCase()} ${lhPct1(info.second)}`));
  const scLine = typeof cnoScCardLine === 'function' ? cnoScCardLine(row) : null; // Add Sharp: "Sharp 3.9%"
  if (scLine) left.appendChild(scLine);
  card.appendChild(left);

  const main = lhEl('div', 'lh-card-main');
  const price = lhEl('div', 'lh-card-odds');
  const priceLine = lhEl('div', 'lh-card-price');
  priceLine.appendChild(lhOddsWithBoost(info.a.odds, lhBoostNow()));
  price.appendChild(priceLine);
  const bookRow = lhEl('div', 'lh-card-bookrow');
  if (info.a.liq) bookRow.appendChild(lhEl('span', 'lh-card-liq', info.a.liq));
  bookRow.appendChild(lhBookChip(info.a.book));
  price.appendChild(bookRow);
  main.appendChild(price);
  const bet = lhEl('div', 'lh-card-bet');
  bet.appendChild(lhEl('span', 'lh-card-name', lhShortBet(info.a.name)));
  main.appendChild(bet);
  if (info.market) main.appendChild(lhEl('div', 'lh-card-sub lh-card-mkt', info.market));
  main.appendChild(lhCardGameLine(info));
  card.appendChild(main);
  card.addEventListener('click', () => lhOpenHedgeSheet(card));
  card.addEventListener('keydown', (e) => { if (e.key === 'Enter') lhOpenHedgeSheet(card); });
  return card;
}

// "NFL: Eagles @ Cardinals  Sun 1:00 PM" (full event where it fits; lhFitCardEvents decides)
function lhCardGameLine(info) {
  const ap = cnoApEventPair(info.event, info.league); // with AP ranks for college games
  const short = ap.short || info.event;
  const full = ap.full || short;
  const lg = lhShortLeague(info.league);
  const game = lhEl('div', 'lh-card-sub lh-card-game');
  const evEl = lhEl('span', 'lh-card-event', lg && full ? `${lg}: ${full}` : (lg || full));
  evEl.dataset.full = evEl.textContent;
  evEl.dataset.short = lg && short ? `${lg}: ${short}` : (lg || short);
  game.appendChild(evEl);
  const when = [info.when.day, info.when.time].filter(Boolean).join(' ');
  if (when) game.appendChild(lhEl('span', `lh-card-when${cnoWhenDayClass(info.when)}`, when));
  return game;
}

function lhBuildHedgeCard(row, info) {
  const card = lhEl('div', 'lh-card lh-hcard');
  card.setAttribute('role', 'button');
  card.tabIndex = 0;
  lhHedgeRows.set(card, row);

  const left = lhEl('div', 'lh-hcard-metric');
  const m = parseFloat(info.metric);
  left.appendChild(lhEl('div', `lh-card-ev${isFinite(m) && m < 0 ? ' lh-neg' : ''}`, lhPct1(info.metric)));
  if (info.second) left.appendChild(lhEl('div', 'lh-hcard-metric2', `${info.secondHead.replace(/%$/, '').toUpperCase()} ${lhPct1(info.second)}`));
  card.appendChild(left);

  const main = lhEl('div', 'lh-card-main');
  if (info.market) main.appendChild(lhEl('div', 'lh-card-sub lh-card-mkt lh-hcard-mkt', info.market));
  const ap = cnoApEventPair(info.event, info.league); // with AP ranks for college games
  const short = ap.short || info.event;
  const full = ap.full || short;
  const lg = lhShortLeague(info.league);
  const game = lhEl('div', 'lh-card-sub lh-card-game');
  const evEl = lhEl('span', 'lh-card-event', lg && full ? `${lg}: ${full}` : (lg || full));
  evEl.dataset.full = evEl.textContent;
  evEl.dataset.short = lg && short ? `${lg}: ${short}` : (lg || short);
  game.appendChild(evEl);
  const when = [info.when.day, info.when.time].filter(Boolean).join(' ');
  if (when) game.appendChild(lhEl('span', `lh-card-when${cnoWhenDayClass(info.when)}`, when));
  main.appendChild(game);

  const boost = lhBoostNow();
  [info.a, info.b].forEach((s, i) => {
    const leg = lhEl('div', 'lh-hleg');
    leg.appendChild(lhEl('span', 'lh-hleg-name', lhShortBet(s.name)));
    if (s.liq) leg.appendChild(lhEl('span', 'lh-card-liq', s.liq));
    leg.appendChild(lhBookChip(s.book));
    leg.appendChild(lhOddsWithBoost(s.odds, i === 0 ? boost : null));
    main.appendChild(leg);
  });
  card.appendChild(main);

  card.addEventListener('click', () => lhOpenHedgeSheet(card));
  card.addEventListener('keydown', (e) => { if (e.key === 'Enter') lhOpenHedgeSheet(card); });
  return card;
}

function processMobileHedgeCards() {
  const page = lhHedgePage();
  if (!page) return;
  const html = document.documentElement;
  const table = document.getElementById(LH_EV_TABLE_ID);
  const hasTable = !!(table && table.querySelector('thead'));
  const err = hasTable ? '' : lhHedgeError();
  const noRes = !hasTable && !!(table && /no results/i.test(table.textContent)); // a fresh load with nothing found
  const on = lhMobileOn() && (hasTable || lhHedgeLoaded || noRes || !!err);
  html.classList.toggle('lh-ev-page', on);
  html.classList.toggle('lh-app-on', on);
  html.classList.toggle('lh-hedge-page', on);
  html.classList.toggle('lh-promo-page', on && lhPromoPage());
  if (!on) {
    if (!lhMobileOn()) {
      document.getElementById('lh-app')?.remove();
      document.getElementById('lh-filters')?.remove();
      if (table) table.classList.remove('lh-cards-table');
      lhHedgeSig = '';
    }
    return;
  }
  if (table) table.classList.add('lh-cards-table');
  const scroll = lhEnsureApp();
  let box = document.getElementById('lh-ev-cards');
  if (!box || box.parentNode !== scroll) {
    if (box) box.remove();
    box = lhEl('div');
    box.id = 'lh-ev-cards';
    scroll.appendChild(box);
    lhHedgeSig = '';
    lhSwipeArea(box, '.lh-card', {
      left: (card, peek) => {
        if (peek) return { cls: 'actions', label: 'Calc' };
        lhOpenHedgeSheet(card);
        return true;
      }
    });
  }
  lhSyncFilterChips();
  html.classList.remove('lh-booting'); // the phone screen is up
  lhSyncAppNote(box);
  lhTidyCalcPopup();
  lhSyncHedgeNote(box, hasTable ? table : null);

  const heads = hasTable ? cnoSlipHeads(table) : [];
  const rows = hasTable ? Array.from(table.querySelectorAll('tbody > tr:not(.footable-row-detail)'))
    .filter(r => r.children.length >= 3 && getComputedStyle(r).display !== 'none') : [];
  const b = lhBoostNow();
  const sig = `${typeof apRankingsMap !== 'undefined' ? apRankingsMap.size : 0}#${userSettings.enableApRankings ? 1 : 0}#${err}#${heads.join(',')}#${b ? b.type + b.value : ''}#${rows.length}#` + rows.map(r => r.textContent).join('~');
  if (sig === lhHedgeSig) return;
  lhHedgeSig = sig;

  const frag = document.createDocumentFragment();
  rows.forEach(row => {
    const info = lhHedgeInfo(row, heads);
    frag.appendChild(info.hedge ? lhBuildHedgeCard(row, info) : lhBuildSingleCard(row, info));
  });
  if (!rows.length) frag.appendChild(err ? lhHedgeErrorBox(err) : lhEl('div', 'lh-cards-empty', 'No bets match these filters.'));
  box.replaceChildren(frag);
  lhFitCardEvents(box);
  setTimeout(() => lhFitCardEvents(box), 400);
  try { document.fonts.ready.then(() => lhFitCardEvents(box)); } catch (e) { /* ignore */ }
}

// Hedge books picked and fewer than 5 bets left: CNO's result count may be cutting the list short
function lhSyncHedgeNote(box, table) {
  const sel = lhHedgeSelection();
  const left = table ? table.querySelectorAll('tbody > tr:not(.footable-row-detail):not(.cno-hedge-hidden)').length : 0;
  let note = document.getElementById('lh-hedge-note');
  if (!sel || left >= 5) { if (note) note.remove(); return; }
  if (!note || note.parentNode !== box.parentNode) {
    if (note) note.remove();
    note = lhEl('div');
    note.id = 'lh-hedge-note';
    box.parentNode.insertBefore(note, box);
  }
  const t = `Only ${left} ${left === 1 ? 'bet' : 'bets'} left with these hedge books. CNO only sends its top results, so raise Result count (Filters › Advanced) to see more.`;
  if (note.textContent !== t) note.textContent = t;
}

// ---------- chips: Low Hold's Books / Hedge ----------

// The hedge books to choose from (the extension's hedge sportsbook picker, else the book list)
function lhHedgeBookNames() {
  const picker = typeof getLowHoldHedgeBookPicker === 'function' ? getLowHoldHedgeBookPicker() : null;
  if (picker) return getPickerChecks(picker).map(c => c.value);
  const sel = lhBookSelect();
  return sel ? Array.from(sel.options).map(o => o.text.replace(/\s+/g, ' ').trim()).filter(n => n && !/^all$/i.test(n)) : [];
}
function lhHedgeSelection() {
  if (typeof cnoHedgeBookFilter !== 'undefined' && cnoHedgeBookFilter && cnoHedgeBookFilter.length) return cnoHedgeBookFilter.slice();
  return null;
}
function lhHedgeChipText(sel) {
  if (!sel || !sel.length) return 'Hedge: All';
  return sel.length <= 2 ? `Hedge: ${sel.map(lhBookCode).join(', ')}` : `Hedge: ${sel.length} books`;
}
// Pick the hedge books (several). The rows are hidden right away (no Update needed).
function lhSetHedgeBooks(sel) {
  const list = sel && sel.length ? sel : null;
  if (typeof syncLowHoldHedgeBookPicker === 'function') syncLowHoldHedgeBookPicker(list);
  if (typeof setHedgeBookFilterList === 'function') setHedgeBookFilterList(list);
  lhSyncFilterChips();
}
function lhHedgePicker(anchor) {
  const names = lhHedgeBookNames();
  if (!names.length) return;
  const cur = lhHedgeSelection();
  const chosen = new Set(cur || names);
  lhCloseChipMenu();
  const m = lhEl('div');
  m.id = 'lh-chipmenu';
  m.classList.add('lh-chippicker', 'lh-multipick');
  const btns = [];
  // Select all / Clear all (picking none also means every book)
  const all = lhEl('button', 'lh-chipmenu-btn lh-chipmenu-all');
  all.type = 'button';
  const note = lhEl('div', 'lh-chipmenu-note');
  const sync = () => {
    btns.forEach(([b, n]) => b.classList.toggle('lh-on', chosen.has(n)));
    const everything = chosen.size === names.length;
    all.textContent = everything ? 'Clear all' : 'Select all';
    note.textContent = chosen.size === 0 ? 'None picked: every hedge book shows.' : everything ? 'All picked: every hedge book shows.' : `${chosen.size} of ${names.length} picked.`;
  };
  all.addEventListener('click', (e) => {
    e.stopPropagation();
    if (chosen.size === names.length) chosen.clear(); else names.forEach(n => chosen.add(n));
    sync();
  });
  m.appendChild(note);
  m.appendChild(all);
  names.forEach(n => {
    const b = lhEl('button', 'lh-chipmenu-btn', n);
    b.type = 'button';
    b.addEventListener('click', (e) => { e.stopPropagation(); if (chosen.has(n)) chosen.delete(n); else chosen.add(n); sync(); });
    btns.push([b, n]);
    m.appendChild(b);
  });
  const done = lhEl('button', 'lh-chipmenu-done', 'Done');
  done.type = 'button';
  done.addEventListener('click', (e) => {
    e.stopPropagation();
    lhCloseChipMenu();
    const sel = chosen.size === 0 || chosen.size === names.length ? null : names.filter(n => chosen.has(n));
    lhSetHedgeBooks(sel);
  });
  m.appendChild(done);
  sync();
  document.body.appendChild(m);
  const r = anchor.getBoundingClientRect();
  const vw = window.visualViewport ? window.visualViewport.width : window.innerWidth;
  m.style.left = `${Math.max(8, Math.min(r.left, vw - m.offsetWidth - 8))}px`;
  m.style.top = `${r.bottom + 6}px`;
}

// ---------- the calc sheet ----------

const LH_HEDGE_WAGER_KEY = 'lh_hedge_wager'; // the first bet's last wager (this browser session)
function lhHedgeWager() {
  try { const v = parseFloat(sessionStorage.getItem(LH_HEDGE_WAGER_KEY)); if (v > 0) return v; } catch (e) { /* ignore */ }
  return 100;
}
function lhHedgeWagerSave(v) {
  try { if (v > 0) sessionStorage.setItem(LH_HEDGE_WAGER_KEY, String(Math.round(v * 100) / 100)); } catch (e) { /* ignore */ }
}
const lhMoney = (n) => (isFinite(n) ? (Math.round(n * 100) / 100).toFixed(2) : '');
const lhMoneyShow = (n) => (isFinite(n) ? cnoFmtMoney(Math.round(n * 100) / 100) : '—');
const lhNum = (v) => parseFloat(String(v || '').replace(/[^0-9.\-]/g, ''));
// A $ amount for a wager box: thousands commas (3,992.53), shown except while you're typing in it
const lhMoneyBox = (n) => (isFinite(n) ? (Math.round(n * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '');
try {
  document.addEventListener('focusin', (e) => {
    const t = e.target;
    if (t && t.classList && t.classList.contains('lh-in-wager')) t.value = String(t.value).replace(/,/g, '');
  });
  document.addEventListener('focusout', (e) => {
    const t = e.target;
    if (!t || !t.classList || !t.classList.contains('lh-in-wager')) return;
    const n = lhNum(t.value);
    if (isFinite(n) && String(t.value).trim()) t.value = lhMoneyBox(n);
  });
} catch (e) { /* ignore */ }

function lhOpenHedgeSheet(card, rowArg) {
  const row = rowArg || lhHedgeRows.get(card); // rowArg: the desktop calc popup opens it from a table row
  if (!row || !row.isConnected) return;
  const info = lhHedgeInfo(row, cnoSlipHeads(row.closest('table')));
  if (lhPromoPage()) {
    // +EV profit strategy: the same Calc+ as Positive EV, with the page's promo filled in (phone and
    // desktop); a hedge strategy keeps the promo sheet with both bets
    const preset = lhDeskCalcPreset(row);
    if (preset) lhOpenActions(null, row, preset);
    else lhOpenPromoSheet(row, info);
    return;
  }
  document.getElementById('lh-actions')?.remove();

  const wrap = lhEl('div', 'lh-sheet-wrap');
  wrap.id = 'lh-actions';
  const sheet = lhEl('div', 'lh-sheet lh-bet-sheet lh-hedge-sheet');
  sheet.setAttribute('role', 'dialog');
  wrap.appendChild(sheet);
  wrap.addEventListener('click', (e) => { if (e.target === wrap) lhCloseActions(); });

  // ---- The market and the game ----
  const top = lhEl('div', 'lh-sheet-top');
  top.appendChild(lhEl('div', 'lh-sheet-grab'));
  const title = lhEl('div', 'lh-sheet-title');
  title.appendChild(lhEl('div', 'lh-sheet-name', info.market || info.a.name));
  title.appendChild(lhEl('div', 'lh-sheet-sub', [LH_PAGE_LABELS[lhHedgePage()] || '', lhShortLeague(info.league)].filter(Boolean).join(' · ')));
  const game = lhEl('div', 'lh-sheet-sub lh-bet-game');
  const evName = cnoApEventPair(info.event, info.league).full;
  if (info.eventLink) {
    const a = lhEl('a', 'lh-bet-event', `${evName}\u00a0↗`);
    a.href = info.eventLink.href;
    a.target = '_blank';
    a.rel = 'noopener';
    a.title = 'Open the game page';
    game.appendChild(a);
  } else game.appendChild(lhEl('span', 'lh-bet-event', evName));
  const whenTxt = [info.when.day, info.when.time].filter(Boolean).join(' ');
  if (whenTxt) game.appendChild(lhEl('span', `lh-card-when lh-bet-when${cnoWhenDayClass(info.when)}`, whenTxt));
  title.appendChild(game);
  top.appendChild(title);
  sheet.appendChild(top);
  lhPullToClose(top, () => sheet, () => true, lhCloseActions);

  // ---- Open both bets ----
  if (info.a.url && info.b.url) {
    const row = lhEl('div', 'lh-hedge-bothrow');
    const both = lhEl('button', 'lh-hedge-both');
    both.type = 'button';
    both.innerHTML = CNO_SLIP_OPEN_SVG;
    const bothLabel = lhEl('span', '', 'Open both bets');
    both.insertBefore(bothLabel, both.firstChild);
    both.addEventListener('click', (e) => {
      e.stopPropagation();
      cnoOpenBothBets(both, [info.a, info.b].map(s => ({ url: s.url, book: lhBookCode(s.book) })), (t) => { bothLabel.textContent = t; });
    });
    row.appendChild(both);
    sheet.appendChild(row);
  }

  // ---- The two bets ----
  const sides = [info.a, info.b].map((s, i) => {
    const box = lhEl('div', 'lh-hside');
    const head = lhEl('div', 'lh-hside-head');
    head.appendChild(lhEl('div', 'lh-hside-name', s.name));
    const right = lhEl('div', 'lh-bet-headright');
    if (s.url && typeof openQrPopup === 'function') {
      const qr = lhEl('button', 'lh-bet-qr');
      qr.type = 'button';
      qr.title = 'QR code for this bet';
      qr.setAttribute('aria-label', 'QR code');
      qr.innerHTML = CNO_SLIP_QR_SVG;
      qr.addEventListener('click', (e) => { e.stopPropagation(); openQrPopup(s.url, cnoSlipBookDisplay(s.book), { event: info.event, betName: s.name, odds: odds.value.trim() }); });
      right.appendChild(qr);
    }
    if (s.url) {
      const open = lhEl('a', 'lh-bet-open');
      open.href = s.url;
      if (!cnoIsIos()) open.target = '_blank'; // iPhone: same tab, so the book's app opens
      open.rel = 'noopener';
      open.title = `Open this bet at ${cnoSlipBookDisplay(s.book)}`;
      open.appendChild(lhEl('span', '', lhBookCode(s.book)));
      open.insertAdjacentHTML('beforeend', CNO_SLIP_OPEN_SVG);
      right.appendChild(open);
    } else {
      right.appendChild(lhEl('span', 'lh-card-book', lhBookCode(s.book)));
    }
    head.appendChild(right);
    box.appendChild(head);

    const fields = lhEl('div', 'lh-hside-fields');
    const odds = lhInput(s.odds, { placeholder: '-110' });
    fields.appendChild(lhField('Odds', odds));
    // % for exchange-style books, editable. It starts from the odds CNO shows, which already take
    // the exchange's fee off (Novig +180 is 35.7%, though its price is 35¢), so the two always agree;
    // starting from the ¢ price would drop the fee once either box is edited
    let pct = null;
    if (s.cents || lhIsPctBook(s.book)) {
      const start = americanToPercentage(s.odds) || '';
      pct = lhInput(start ? `${parseFloat(start)}` : '', { mode: 'decimal', placeholder: '50' });
      fields.appendChild(lhField('%', pct));
      fields.classList.add('lh-has-pct');
    }
    const wager = lhInput('', { mode: 'decimal', placeholder: '0.00' });
    wager.classList.add('lh-in-wager'); // shaded: the box you're most likely to change
    fields.appendChild(lhField('Wager ($)', wager));
    box.appendChild(fields);
    const payout = lhEl('div', 'lh-hside-pay');
    box.appendChild(payout);
    // Exchanges show how much is available at this price ("$71"): say so when the wager is more
    const liqMax = s.liq ? parseFloat(String(s.liq).replace(/[^0-9.]/g, '')) : NaN;
    const liqNote = lhEl('div', 'lh-hside-liq');
    liqNote.hidden = true;
    box.appendChild(liqNote);
    sheet.appendChild(box);
    return { s, odds, pct, wager, payout, liqMax, liqNote };
  });

  const tiles = lhEl('div', 'lh-bet-tiles lh-hedge-tiles');
  const tile = (label) => {
    const t = lhEl('div', 'lh-bet-tile');
    t.appendChild(lhEl('div', 'lh-bet-tile-label', label));
    const v = lhEl('div', 'lh-bet-tile-value', '—');
    t.appendChild(v);
    tiles.appendChild(t);
    return { t, v };
  };
  const tCost = tile('Total'), tPay = tile('Payout'), tProfit = tile('Profit'), tRoi = tile('ROI');
  sheet.appendChild(tiles);

  // ---- The math: both bets pay the same. The first bet's wager starts at $100 (or the last one
  // you used); changing either wager moves the other, changing the odds moves the second ----
  const st = { w: [lhHedgeWager(), 0] };
  const dec = (i) => cnoSlipDec(sides[i].odds.value.trim());
  const balance = () => {
    const d0 = dec(0), d1 = dec(1);
    if (!d0 || !d1 || !(st.w[0] > 0)) return;
    st.w[1] = st.w[0] * d0 / d1;
  };
  const fromWager = (i) => {
    const v = lhNum(sides[i].wager.value), di = dec(i), dj = dec(1 - i);
    if (!(v > 0) || !di || !dj) return;
    st.w[i] = v;
    st.w[1 - i] = v * di / dj;
    lhHedgeWagerSave(st.w[0]);
  };
  const draw = () => {
    const d = [dec(0), dec(1)];
    sides.forEach((x, i) => {
      if (document.activeElement !== x.wager) x.wager.value = st.w[i] > 0 ? lhMoneyBox(st.w[i]) : '';
      x.payout.textContent = d[i] && st.w[i] > 0 ? `Pays ${lhMoneyShow(st.w[i] * d[i])}` : '';
      const over = x.liqMax > 0 && st.w[i] > x.liqMax + 0.005;
      x.liqNote.hidden = !over;
      if (over) x.liqNote.textContent = `Only ${lhMoneyShow(x.liqMax)} is available at ${lhBookCode(x.s.book)} at this price; the rest may fill at worse odds.`;
    });
    const pays = d[0] && d[1] ? Math.min(st.w[0] * d[0], st.w[1] * d[1]) : NaN;
    const cost = st.w[0] + st.w[1];
    const profit = pays - cost, roi = cost > 0 ? profit / cost : NaN;
    tCost.v.textContent = cost > 0 ? lhMoneyShow(cost) : '—';
    tPay.v.textContent = isFinite(pays) ? lhMoneyShow(pays) : '—';
    tProfit.v.textContent = isFinite(profit) ? lhMoneyShow(profit) : '—';
    tRoi.v.textContent = isFinite(roi) ? `${(roi * 100).toFixed(2)}%` : '—';
    [tProfit, tRoi].forEach(t => {
      t.t.classList.toggle('lh-pos', isFinite(profit) && profit > 0.004);
      t.t.classList.toggle('lh-neg', isFinite(profit) && profit < -0.004);
    });
  };
  sides.forEach((x, i) => {
    x.wager.addEventListener('input', () => { fromWager(i); draw(); });
    x.odds.addEventListener('input', () => {
      if (x.pct && document.activeElement !== x.pct) { const p = americanToPercentage(x.odds.value.trim()); x.pct.value = p ? `${parseFloat(p)}` : ''; }
      balance();
      draw();
    });
    if (x.pct) {
      x.pct.addEventListener('input', () => {
        const am = percentageToAmerican(String(x.pct.value).replace('%', '').trim());
        if (!am) return;
        x.odds.value = am;
        balance();
        draw();
      });
    }
    // Leaving a box: show it tidied
    x.wager.addEventListener('blur', draw);
  });
  balance();
  draw();

  // ---- This line's odds by book ----
  if (info.eventLink && typeof cnoMarketOdds === 'function') {
    const box = lhEl('div', 'lh-bet-mkt');
    box.appendChild(lhMktLabel(info.eventLink));
    const body = lhEl('div', 'cno-sharp-loading', 'Loading odds…');
    box.appendChild(body);
    sheet.appendChild(box);
    const load = (fresh) => {
      body.replaceChildren(document.createTextNode('Loading odds…'));
      cnoMarketOdds(info.eventLink.href, info.a.book, fresh, 'sheet').then(d => {
        if (!box.isConnected) return;
        box.replaceChildren(lhMktLabel(info.eventLink), cnoMarketOddsView(d, { limit: 5, fv: true, hedgeBook: info.b.book, onRefresh: () => load(true) }));
      }).catch(err => { if (box.isConnected) body.replaceChildren(cnoMarketOddsError(err, () => load(true))); });
    };
    load(false);
  }

  const act = (label, icon, fn, cls, keepOpen) => {
    const b = lhEl('button', `lh-sheet-btn${cls ? ` ${cls}` : ''}`);
    b.type = 'button';
    b.innerHTML = `<span class="lh-sheet-ico">${icon}</span>`;
    b.appendChild(lhEl('span', 'lh-sheet-btn-text', label));
    b.addEventListener('click', (e) => { e.stopPropagation(); if (!keepOpen) lhCloseActions(); fn(b); });
    return b;
  };

  // ---- Copy for Discord (stakes per $100 on the first bet, as on desktop) ----
  if (typeof cnoTwoSideShareText === 'function') {
    const more = lhEl('div', 'lh-bet-more');
    more.appendChild(cnoDiscordCopyHold(act(cnoDiscordCopyLabel(), cnoIconSvg('discord', 16), (btn) => {
      const text = cnoDiscordFit(() => cnoTwoSideShareText({
        event: info.event, market: info.market, dateText: info.dateRaw,
        sides: sides.map(x => ({ book: cnoSlipBookDisplay(x.s.book), name: x.s.name, odds: x.odds.value.trim(), url: x.s.url }))
      }));
      const label = btn.querySelector('.lh-sheet-btn-text');
      const done = (ok) => { label.textContent = ok ? 'Copied ✓' : 'Copy failed'; setTimeout(() => { if (label.isConnected) label.textContent = cnoDiscordCopyLabel(); }, 1600); };
      if (!text) { done(false); return; }
      try { navigator.clipboard.writeText(text).then(() => { done(true); cnoOpenDiscordChannel(); }, () => done(false)); } catch (err) { done(false); }
    }, 'lh-sheet-small', true)));
    sheet.appendChild(more);
  }

  // ---- Filter to this ----
  const filters = [];
  if (info.eventLink && lhF('TextBoxEventNameContains')) filters.push(['Event', () => applyEventFilter(getCleanEventText(info.eventLink))]);
  if (info.market && lhF('TextBoxMarketNameContains')) filters.push(['Market', () => setTextFilterAndUpdate('TextBoxMarketNameContains', `"${info.market}"`)]);
  if (info.league && lhF('DropDownListLeague')) filters.push(['League', () => applyDropdownFilter('DropDownListLeague', 'League', info.league)]);
  if (info.a.book && lhBookSelect()) filters.push(['Sportsbook', () => applySportsbookFilter(info.a.book)]);
  if (filters.length) {
    sheet.appendChild(lhEl('div', 'lh-sheet-label', 'Filter to this'));
    const chips = lhEl('div', 'lh-sheet-chips');
    filters.forEach(([label, fn]) => chips.appendChild(act(label, LH_ICONS.filter, fn, 'lh-sheet-chip')));
    sheet.appendChild(chips);
  }

  document.body.appendChild(wrap);
  lhFitToScreen(wrap);
  requestAnimationFrame(() => wrap.classList.add('lh-open'));
}

// ====================================================
// FREE BET / ODDS BOOST: CALC SHEETS ON CNO'S OWN CALC
// Opening a sheet opens CNO's calc for the row (kept out of sight on these pages, content.css);
// what's typed in the sheet goes into CNO's calc and its results are shown, so the math is CNO's.
// ====================================================

const lhCnoIn = (suffix) => document.querySelector(`[id$="TextBoxPopupCalc_${suffix}"]`);
const lhCnoText = (id) => { const el = document.getElementById(id); return el ? el.textContent.replace(/\s+/g, ' ').trim() : ''; };
const lhCnoNum = (id) => lhNum(lhCnoText(id));
function lhCnoSet(suffix, value) {
  const el = lhCnoIn(suffix);
  if (!el) return;
  el.value = value;
  el.dispatchEvent(new Event('change', { bubbles: true })); // CNO's onchange recalculates
}
// Opens CNO's calc for this row (out of sight); false if the row has no Calc button
function lhCnoOpenCalc(row) {
  const btn = row.querySelector('input[type="button"][value^="Calc"]');
  if (!btn) return false;
  btn.click();
  const a = document.activeElement;
  if (a && a.closest && a.closest('[id$="PanelPopupCalc"]')) a.blur(); // no keyboard for a hidden box
  return true;
}
const LH_PROMO_WAGER_KEY = 'lh_promo_wager_'; // + page: the first bet's last amount (this session)
function lhPromoWager() {
  try { const v = parseFloat(sessionStorage.getItem(LH_PROMO_WAGER_KEY + lhHedgePage())); if (v > 0) return v; } catch (e) { /* ignore */ }
  return 100;
}
function lhPromoWagerSave(v) {
  try { if (v > 0) sessionStorage.setItem(LH_PROMO_WAGER_KEY + lhHedgePage(), String(Math.round(v * 100) / 100)); } catch (e) { /* ignore */ }
}

// Sheet frame shared by the promo sheets: header (market, page, game link), returns { wrap, sheet }
function lhPromoSheetFrame(info) {
  document.getElementById('lh-actions')?.remove();
  const wrap = lhEl('div', 'lh-sheet-wrap');
  wrap.id = 'lh-actions';
  const sheet = lhEl('div', 'lh-sheet lh-bet-sheet lh-hedge-sheet');
  sheet.setAttribute('role', 'dialog');
  wrap.appendChild(sheet);
  wrap.addEventListener('click', (e) => { if (e.target === wrap) lhCloseActions(); });
  const top = lhEl('div', 'lh-sheet-top');
  top.appendChild(lhEl('div', 'lh-sheet-grab'));
  const title = lhEl('div', 'lh-sheet-title');
  title.appendChild(lhEl('div', 'lh-sheet-name', info.hedge ? (info.market || info.a.name) : info.a.name));
  const boost = lhBoostNow();
  const label = LH_PAGE_LABELS[lhHedgePage()] + (boost && boost.value ? ` (${lhBoostText(boost.type, boost.value)})` : '');
  title.appendChild(lhEl('div', 'lh-sheet-sub', [info.hedge ? '' : info.market, label, lhShortLeague(info.league)].filter(Boolean).join(' · ')));
  const game = lhEl('div', 'lh-sheet-sub lh-bet-game');
  const evName = cnoApEventPair(info.event, info.league).full;
  if (info.eventLink) {
    const a = lhEl('a', 'lh-bet-event', `${evName}\u00a0↗`);
    a.href = info.eventLink.href;
    a.target = '_blank';
    a.rel = 'noopener';
    game.appendChild(a);
  } else game.appendChild(lhEl('span', 'lh-bet-event', evName));
  const whenTxt = [info.when.day, info.when.time].filter(Boolean).join(' ');
  if (whenTxt) game.appendChild(lhEl('span', `lh-card-when lh-bet-when${cnoWhenDayClass(info.when)}`, whenTxt));
  title.appendChild(game);
  top.appendChild(title);
  sheet.appendChild(top);
  lhPullToClose(top, () => sheet, () => true, lhCloseActions);
  return { wrap, sheet };
}
function lhSheetAct(label, icon, fn, cls, keepOpen) {
  const b = lhEl('button', `lh-sheet-btn${cls ? ` ${cls}` : ''}`);
  b.type = 'button';
  b.innerHTML = `<span class="lh-sheet-ico">${icon}</span>`;
  b.appendChild(lhEl('span', 'lh-sheet-btn-text', label));
  b.addEventListener('click', (e) => { e.stopPropagation(); if (!keepOpen) lhCloseActions(); fn(b); });
  return b;
}
// QR + book button for a bet
function lhBookButtons(s, info, oddsOf) {
  const right = lhEl('div', 'lh-bet-headright');
  if (s.url && typeof openQrPopup === 'function') {
    const qr = lhEl('button', 'lh-bet-qr');
    qr.type = 'button';
    qr.title = 'QR code for this bet';
    qr.setAttribute('aria-label', 'QR code');
    qr.innerHTML = CNO_SLIP_QR_SVG;
    qr.addEventListener('click', (e) => { e.stopPropagation(); openQrPopup(s.url, cnoSlipBookDisplay(s.book), { event: info.event, betName: s.name, odds: oddsOf() }); });
    right.appendChild(qr);
  }
  if (s.url) {
    const open = lhEl('a', 'lh-bet-open');
    open.href = s.url;
    if (!cnoIsIos()) open.target = '_blank'; // iPhone: same tab, so the book's app opens
    open.rel = 'noopener';
    open.title = `Open this bet at ${cnoSlipBookDisplay(s.book)}`;
    open.appendChild(lhEl('span', '', lhBookCode(s.book)));
    open.insertAdjacentHTML('beforeend', CNO_SLIP_OPEN_SVG);
    right.appendChild(open);
  } else right.appendChild(lhEl('span', 'lh-card-book', lhBookCode(s.book)));
  return right;
}
// Odds box (+ a % box for books priced in %), wired to onOdds(newOdds)
function lhOddsFields(s, onOdds) {
  const odds = lhInput(s.odds, { placeholder: '-110' });
  const out = { odds, pct: null, fields: [lhField('Odds', odds)] };
  if (s.cents || lhIsPctBook(s.book)) {
    const start = s.cents || americanToPercentage(s.odds) || '';
    out.pct = lhInput(start ? `${parseFloat(start)}` : '', { mode: 'decimal', placeholder: '50' });
    out.fields.push(lhField('%', out.pct));
    out.pct.addEventListener('input', () => {
      const am = percentageToAmerican(String(out.pct.value).replace('%', '').trim());
      if (!am) return;
      odds.value = am;
      onOdds(am);
    });
  }
  odds.addEventListener('input', () => {
    if (out.pct && document.activeElement !== out.pct) { const p = americanToPercentage(odds.value.trim()); out.pct.value = p ? `${parseFloat(p)}` : ''; }
    onOdds(odds.value.trim());
  });
  return out;
}
function lhOddsAtEveryBook(sheet, info, hedgeBook) {
  if (!info.eventLink || typeof cnoMarketOdds !== 'function') return;
  const box = lhEl('div', 'lh-bet-mkt');
  box.appendChild(lhMktLabel(info.eventLink));
  const body = lhEl('div', 'cno-sharp-loading', 'Loading odds…');
  box.appendChild(body);
  sheet.appendChild(box);
  const load = (fresh) => {
    body.replaceChildren(document.createTextNode('Loading odds…'));
    cnoMarketOdds(info.eventLink.href, info.a.book, fresh, 'sheet').then(d => {
      if (!box.isConnected) return;
      box.replaceChildren(lhMktLabel(info.eventLink), cnoMarketOddsView(d, { limit: 5, fv: true, hedgeBook, onRefresh: () => load(true) }));
    }).catch(err => { if (box.isConnected) body.replaceChildren(cnoMarketOddsError(err, () => load(true))); });
  };
  load(false);
}
function lhFilterToThis(sheet, info) {
  const filters = [];
  if (info.eventLink && lhF('TextBoxEventNameContains')) filters.push(['Event', () => applyEventFilter(getCleanEventText(info.eventLink))]);
  if (info.market && lhF('TextBoxMarketNameContains')) filters.push(['Market', () => setTextFilterAndUpdate('TextBoxMarketNameContains', `"${info.market}"`)]);
  if (!info.hedge && info.a.name && lhF('TextBoxBetNameContains')) filters.push(['Name', () => setTextFilterAndUpdate('TextBoxBetNameContains', `"${extractBetNameForFilter(info.a.name)}"`)]);
  if (info.league && lhF('DropDownListLeague')) filters.push(['League', () => applyDropdownFilter('DropDownListLeague', 'League', info.league)]);
  if (info.a.book && lhBookSelect()) filters.push(['Sportsbook', () => applySportsbookFilter(info.a.book)]);
  if (filters.length) {
    sheet.appendChild(lhEl('div', 'lh-sheet-label', 'Filter to this'));
    const chips = lhEl('div', 'lh-sheet-chips');
    filters.forEach(([label, fn]) => chips.appendChild(lhSheetAct(label, LH_ICONS.filter, fn, 'lh-sheet-chip')));
    sheet.appendChild(chips);
  }
  lhExcludeThis(sheet, { eventLink: info.eventLink, market: info.market, betName: info.hedge ? '' : info.a.name, league: info.league }, lhSheetAct);
}
function lhShowSheet(wrap) {
  document.body.appendChild(wrap);
  lhFitToScreen(wrap);
  requestAnimationFrame(() => wrap.classList.add('lh-open'));
}

function lhOpenPromoSheet(row, info) {
  if (!lhCnoOpenCalc(row)) return;
  if (info.hedge) lhOpenPromoHedgeSheet(row, info);
  else lhOpenPromoEvSheet(row, info);
}

// ---- Hedge profit strategy: the promo bet and the hedge ----
function lhOpenPromoHedgeSheet(row, info) {
  const page = lhHedgePage();
  const { wrap, sheet } = lhPromoSheetFrame(info);
  if (info.a.url && info.b.url) {
    const r = lhEl('div', 'lh-hedge-bothrow');
    const both = lhEl('button', 'lh-hedge-both');
    both.type = 'button';
    both.innerHTML = CNO_SLIP_OPEN_SVG;
    const bothLabel = lhEl('span', '', 'Open both bets');
    both.insertBefore(bothLabel, both.firstChild);
    both.addEventListener('click', (e) => {
      e.stopPropagation();
      cnoOpenBothBets(both, [info.a, info.b].map(s => ({ url: s.url, book: lhBookCode(s.book) })), (t) => { bothLabel.textContent = t; });
    });
    r.appendChild(both);
    sheet.appendChild(r);
  }

  const res = { hW: NaN };
  const read = () => {
    res.hW = lhCnoNum('SpanPopupCalc_HedgeTab_Hedge_Wager');
    res.aPay = lhCnoNum('PopupCalc_HedgeTab_Primary_Payout');
    res.bPay = lhCnoNum('PopupCalc_HedgeTab_Hedge_Payout');
    res.aCost = lhCnoNum('PopupCalc_HedgeTab_Primary_Cost');
    res.bCost = lhCnoNum('PopupCalc_HedgeTab_Hedge_Cost');
    res.aProfit = lhCnoNum('PopupCalc_HedgeTab_Primary_Profit');
    res.bProfit = lhCnoNum('PopupCalc_HedgeTab_Hedge_Profit');
    res.conv = lhCnoText('PopupCalc_HedgeTab_Primary_Conversion');
    res.aReward = lhCnoText('PopupCalc_HedgeTab_Primary_Reward');
    res.bReward = lhCnoText('PopupCalc_HedgeTab_Hedge_Reward');
    res.boosted = page === 'odds-boost' ? lhCnoText('SpanPopupCalc_HedgeTab_Primary_BoostedOdds') : '';
  };
  const sides = [info.a, info.b].map((s, i) => {
    const box = lhEl('div', 'lh-hside');
    const head = lhEl('div', 'lh-hside-head');
    const nm = lhEl('div', 'lh-hside-name', s.name);
    if (i === 0 && page === 'free-bet-converter') nm.appendChild(lhEl('span', 'lh-hside-tag', 'free bet'));
    head.appendChild(nm);
    const x = { s, box };
    head.appendChild(lhBookButtons(s, info, () => x.f.odds.value.trim()));
    box.appendChild(head);
    const fields = lhEl('div', 'lh-hside-fields');
    x.f = lhOddsFields(s, (v) => { lhCnoSet(i === 0 ? 'HedgeTab_Primary_BetOdds' : 'HedgeTab_Hedge_BetOdds', v); refresh(); });
    x.f.fields.forEach(f => fields.appendChild(f));
    if (x.f.pct) fields.classList.add('lh-has-pct');
    x.wager = lhInput('', { mode: 'decimal', placeholder: '0.00' });
    x.wager.classList.add('lh-in-wager');
    fields.appendChild(lhField(i === 0 ? (page === 'free-bet-converter' ? 'Free bet ($)' : 'Wager ($)') : 'Hedge ($)', x.wager));
    box.appendChild(fields);
    x.note = lhEl('div', 'lh-hside-pay');
    box.appendChild(x.note);
    sheet.appendChild(box);
    return x;
  });

  const tiles = lhEl('div', 'lh-bet-tiles lh-hedge-tiles');
  const tile = (label) => {
    const t = lhEl('div', 'lh-bet-tile');
    t.appendChild(lhEl('div', 'lh-bet-tile-label', label));
    const v = lhEl('div', 'lh-bet-tile-value', '—');
    t.appendChild(v);
    tiles.appendChild(t);
    return { t, v };
  };
  const convPage = page !== 'odds-boost';
  const tCost = tile('Total'), tPay = tile('Payout'), tProfit = tile('Profit'), tConv = tile(convPage ? 'Conversion' : 'ROI');
  sheet.appendChild(tiles);

  let aW = lhPromoStartWager();
  const draw = () => {
    if (document.activeElement !== sides[0].wager) sides[0].wager.value = lhMoneyBox(aW);
    if (document.activeElement !== sides[1].wager) sides[1].wager.value = res.hW > 0 ? lhMoneyBox(res.hW) : '';
    const reward = (t) => (/\d/.test(t || '') && lhNum(t) !== 0 ? `+ reward ${t}` : '');
    sides[0].note.textContent = [res.boosted && /[+-]\d/.test(res.boosted) ? `Boosted to ${res.boosted}` : '', isFinite(res.aPay) ? `Pays ${lhMoneyShow(res.aPay)}` : '', reward(res.aReward)].filter(Boolean).join(' · ');
    sides[1].note.textContent = [isFinite(res.bPay) ? `Pays ${lhMoneyShow(res.bPay)}` : '', reward(res.bReward)].filter(Boolean).join(' · ');
    const cost = (res.aCost || 0) + (res.bCost || 0);
    const profit = Math.min(isFinite(res.aProfit) ? res.aProfit : Infinity, isFinite(res.bProfit) ? res.bProfit : Infinity);
    const pays = Math.min(isFinite(res.aPay) ? res.aPay : Infinity, isFinite(res.bPay) ? res.bPay : Infinity);
    tCost.v.textContent = cost > 0 ? lhMoneyShow(cost) : '—';
    tPay.v.textContent = isFinite(pays) ? lhMoneyShow(pays) : '—';
    tProfit.v.textContent = isFinite(profit) ? lhMoneyShow(profit) : '—';
    tConv.v.textContent = convPage ? (res.conv || '—') : (cost > 0 && isFinite(profit) ? `${(profit / cost * 100).toFixed(2)}%` : '—');
    [tProfit, tConv].forEach(t => {
      t.t.classList.toggle('lh-pos', isFinite(profit) && profit > 0.004);
      t.t.classList.toggle('lh-neg', isFinite(profit) && profit < -0.004);
    });
  };
  const refresh = () => { read(); draw(); };
  sides[0].wager.addEventListener('input', () => {
    const v = lhNum(sides[0].wager.value);
    if (!(v > 0)) return;
    aW = v;
    lhPromoWagerSave(v);
    lhCnoSet('HedgeTab_Primary_Wager', lhMoney(v));
    refresh();
  });
  // The hedge wager moves the first one: find the promo wager that gives this hedge (CNO's hedge
  // grows with the wager, though not always in step when the reward is a dollar amount)
  sides[1].wager.addEventListener('input', () => {
    const target = lhNum(sides[1].wager.value);
    if (!(target > 0) || !(res.hW > 0) || !(aW > 0)) return;
    let x0 = aW, h0 = res.hW;
    let x1 = target * aW / res.hW;
    for (let k = 0; k < 6 && x1 > 0; k++) {
      lhCnoSet('HedgeTab_Primary_Wager', lhMoney(x1));
      read();
      const h1 = res.hW;
      if (!(h1 > 0) || Math.abs(h1 - target) < 0.005) break;
      const x2 = h1 !== h0 ? x1 + (target - h1) * (x1 - x0) / (h1 - h0) : x1 * target / h1;
      x0 = x1; h0 = h1; x1 = x2;
    }
    if (!(x1 > 0)) return;
    aW = x1;
    lhPromoWagerSave(aW);
    lhCnoSet('HedgeTab_Primary_Wager', lhMoney(aW));
    refresh();
  });
  sides.forEach(x => x.wager.addEventListener('blur', draw));
  lhCnoSet('HedgeTab_Primary_Wager', lhMoney(aW));
  refresh();

  lhOddsAtEveryBook(sheet, info, info.b.book);
  if (typeof cnoPromoHedgeShareText === 'function') {
    const more = lhEl('div', 'lh-bet-more');
    more.appendChild(cnoDiscordCopyHold(lhSheetAct(cnoDiscordCopyLabel(), cnoIconSvg('discord', 16), (btn) => {
      read();
      const boost = lhBoostNow();
      const text = cnoDiscordFit(() => cnoPromoHedgeShareText({
        kind: page === 'free-bet-converter' ? 'free' : page === 'odds-boost' ? 'boost' : 'promo',
        title: LH_PAGE_LABELS[page], reward: res.aReward,
        boostLabel: boost && boost.value ? lhBoostText(boost.type, boost.value) : '',
        event: info.event, market: info.market, dateText: info.dateRaw,
        a: { book: cnoSlipBookDisplay(info.a.book), name: info.a.name, odds: sides[0].f.odds.value.trim(), boosted: /[+-]\d/.test(res.boosted) ? res.boosted : '', url: info.a.url, stake: aW },
        b: { book: cnoSlipBookDisplay(info.b.book), name: info.b.name, odds: sides[1].f.odds.value.trim(), url: info.b.url, stake: res.hW },
        profit: Math.min(res.aProfit, res.bProfit), cost: (res.aCost || 0) + (res.bCost || 0), conv: res.conv
      }));
      const label = btn.querySelector('.lh-sheet-btn-text');
      const done = (ok) => { label.textContent = ok ? 'Copied ✓' : 'Copy failed'; setTimeout(() => { if (label.isConnected) label.textContent = cnoDiscordCopyLabel(); }, 1600); };
      if (!text) { done(false); return; }
      try { navigator.clipboard.writeText(text).then(() => { done(true); cnoOpenDiscordChannel(); }, () => done(false)); } catch (err) { done(false); }
    }, 'lh-sheet-small', true)));
    sheet.appendChild(more);
  }
  lhFilterToThis(sheet, info);
  lhShowSheet(wrap);
}

// ---- +EV profit strategy: one bet ----
function lhOpenPromoEvSheet(row, info) {
  const page = lhHedgePage();
  const { wrap, sheet } = lhPromoSheetFrame(info);
  const popup = document.querySelector('[id$="PanelPopupCalc"]');
  const box = lhEl('div', 'lh-hside');
  const head = lhEl('div', 'lh-hside-head');
  head.appendChild(lhEl('div', 'lh-hside-name', info.a.book ? cnoSlipBookDisplay(info.a.book) : ''));
  let f = null;
  head.appendChild(lhBookButtons(info.a, info, () => f.odds.value.trim()));
  box.appendChild(head);
  const fields = lhEl('div', 'lh-hside-fields');
  f = lhOddsFields(info.a, (v) => { lhCnoSet('EVTab_BetOdds', v); refresh(); });
  f.fields.forEach(x => fields.appendChild(x));
  if (f.pct) fields.classList.add('lh-has-pct');
  // Risk Free Bet / Win & Get: the wager (a dollar reward depends on it). Bet & Get's reward is a %
  // of the wager, so its EV doesn't depend on it: no box (CNO's calc just needs one)
  if (lhCnoIn('EVTab_Wager') && page === 'bet-and-get') {
    if (!(lhNum(lhCnoIn('EVTab_Wager').value) > 0)) lhCnoSet('EVTab_Wager', '100');
  } else if (lhCnoIn('EVTab_Wager')) {
    const w = lhInput(lhMoneyBox(lhPromoStartWager()), { mode: 'decimal', placeholder: '100' });
    w.classList.add('lh-in-wager');
    fields.appendChild(lhField('Wager ($)', w));
    lhCnoSet('EVTab_Wager', lhMoney(lhNum(w.value))); // CNO's box: no commas
    w.addEventListener('input', () => {
      const v = lhNum(w.value);
      if (!(v > 0)) return;
      lhPromoWagerSave(v);
      lhCnoSet('EVTab_Wager', lhMoney(v));
      refresh();
    });
  }
  box.appendChild(fields);
  const note = lhEl('div', 'lh-hside-pay');
  box.appendChild(note);
  sheet.appendChild(box);

  const tiles = lhEl('div', 'lh-bet-tiles');
  const tile = (label) => {
    const t = lhEl('div', 'lh-bet-tile');
    t.appendChild(lhEl('div', 'lh-bet-tile-label', label));
    const v = lhEl('div', 'lh-bet-tile-value', '—');
    t.appendChild(v);
    tiles.appendChild(t);
    return { t, v };
  };
  const tEv = tile(page === 'free-bet-converter' ? 'Conversion' : 'EV%'), tFair = tile('Fair'), tKelly = tile('Kelly');
  const rewardOf = () => lhCnoText('PopupCalc_EVTab_Reward');
  sheet.appendChild(tiles);

  // Your sharps (where a sharp set covers the bet): the promo's EV with their fair chance. The
  // promo's value comes from CNO's own numbers (its EV at its fair chance), so it matches CNO's.
  const promoCalc = () => {
    const d = cnoSlipDec(String(f.odds.value).trim());
    const evC = parseFloat(lhCnoText('PopupCalc_EVTab_EVPercentage')) / 100;
    const fo = lhCnoText('PopupCalc_EVTab_FairOdds');
    const pC = /[+-]?\d{3}/.test(fo) ? cnoAmericanToProb(extractAmericanOdds(fo)) : parseFloat(lhCnoText('PopupCalc_EVTab_FairPercentage')) / 100;
    const base = (p) => p * d - 1;
    let evFromP = () => NaN;
    if (page === 'free-bet-converter') evFromP = (p) => p * (d - 1);
    else if (d > 1 && pC > 0 && pC < 1 && isFinite(evC)) {
      if (page === 'bet-and-get') { const A = evC - base(pC); evFromP = (p) => base(p) + A; }              // reward either way
      else if (page === 'risk-free-bet') { const r = (evC - base(pC)) / (1 - pC); evFromP = (p) => base(p) + (1 - p) * r; } // refund on a loss
      else { const B = (evC - base(pC)) / pC; evFromP = (p) => base(p) + p * B; }                           // Win & Get, Odds Boost: on a win
    }
    return { evFromP, promo: page === 'free-bet-converter' ? 'free' : 'boost', bd: d, conv: 0 };
  };
  const cmp = lhEl('div', 'lh-evcmp');
  const cmpRow = (name, sub, cls) => {
    const tr = lhEl('div', `lh-evcmp-row${cls ? ` ${cls}` : ''}`);
    const who = lhEl('div', 'lh-evcmp-who');
    who.appendChild(lhEl('div', 'lh-evcmp-name', name));
    const subEl = lhEl('div', 'lh-evcmp-sub', sub || '');
    who.appendChild(subEl);
    const fair = lhEl('div', 'lh-evcmp-num', '—');
    const ev = lhEl('div', 'lh-evcmp-num lh-evcmp-ev', '—');
    const qk = lhEl('div', 'lh-evcmp-num lh-evcmp-qk', '—');
    tr.append(who, fair, ev, qk);
    cmp.appendChild(tr);
    return { tr, who, name: who.firstChild, sub: subEl, fair, ev, qk };
  };
  let sharps = null;
  const calcBtn = row.querySelector('input[type="button"][value^="Calc"]');
  if (calcBtn) {
    sheet.appendChild(cmp); // in place first: the sharps' detail goes right after it
    sharps = lhSharpsRow(cmp, cmpRow, { calc: calcBtn }, promoCalc, () => refresh());
    if (!sharps) cmp.remove();
  }
  const refresh = () => {
    const ev = lhCnoText('PopupCalc_EVTab_EVPercentage');
    const n = parseFloat(ev);
    tEv.v.textContent = ev || '—';
    tEv.t.classList.toggle('lh-pos', page !== 'free-bet-converter' && n > 0);
    tEv.t.classList.toggle('lh-neg', page !== 'free-bet-converter' && n < 0);
    const fairOdds = lhCnoText('PopupCalc_EVTab_FairOdds');
    const fairPct = lhCnoText('PopupCalc_EVTab_FairPercentage');
    // Some pages (Bet & Get) give only the fair %: show it as American odds, the % beside it
    const fp = parseFloat(fairPct) / 100;
    const fairAm = /[+-]?\d{3}/.test(fairOdds) ? fairOdds
      : (fp > 0 && fp < 1 ? (() => { const v = Math.round(cnoProbToAmericanNum(fp)); return v > 0 ? `+${v}` : String(v); })() : '');
    tFair.v.textContent = fairAm ? (fairPct && !/[+-]?\d{3}/.test(fairOdds) ? `${fairAm} · ${lhPct1(fairPct)}` : fairAm) : (fairPct || '—');
    if (sharps) sharps.draw(promoCalc());
    tKelly.v.textContent = lhCnoText('PopupCalc_EVTab_KellyWager') || '—';
    const boosted = page === 'odds-boost' ? lhCnoText('SpanPopupCalc_EVTab_BoostedOdds') : '';
    const rw = rewardOf();
    note.textContent = [/[+-]\d/.test(boosted) ? `Boosted to ${boosted}` : '', /\d/.test(rw) ? `Reward ${rw}` : ''].filter(Boolean).join(' · ');
    if (popup && typeof updateDeviggerLink === 'function') { try { updateDeviggerLink(popup); } catch (e) { /* ignore */ } }
  };
  refresh();

  const main = lhEl('div', 'lh-bet-main');
  const devig = () => { const a = popup && popup.querySelector('a.cno-devigger-btn:not(.cno-calc-sharp-btn)'); return a ? a.href : ''; };
  if (devig()) main.appendChild(lhSheetAct('Devigger', cnoIconSvg('devig', 18), () => { refresh(); const u = devig(); if (u) window.open(u, '_blank', 'noopener'); }, '', true));
  if (main.childNodes.length) sheet.appendChild(main);
  lhOddsAtEveryBook(sheet, info, '');
  // Copy for Discord: the desktop calc's own button (in CNO's hidden calc), with the odds typed here
  const more = lhEl('div', 'lh-bet-more');
  more.appendChild(cnoDiscordCopyHold(lhSheetAct(cnoDiscordCopyLabel(), cnoIconSvg('discord', 16), (btn) => {
    refresh();
    const share = popup && popup.querySelector('.cno-calc-share-btn');
    const label = btn.querySelector('.lh-sheet-btn-text');
    label.textContent = share ? 'Copied ✓' : 'Copy failed';
    setTimeout(() => { if (label.isConnected) label.textContent = cnoDiscordCopyLabel(); }, 1600);
    if (share) share.click();
  }, 'lh-sheet-small', true)));
  sheet.appendChild(more);
  lhFilterToThis(sheet, info);
  lhShowSheet(wrap);
}

// ====================================================
// ODDS BOOST: THE BOOST CHIP'S PICKER
// Type (PB / FWB / OS) and amount; picking a type fills in its default. "Set default" saves the
// amount for that type (the same defaults as the desktop's "Set default | Clear").
// ====================================================

function lhApplyBoost(type, value) {
  const radio = document.querySelector(`input[name$="RadioButtonListOddsBoostType"][value="${type}"]`);
  if (radio && !radio.checked) radio.click(); // CNO switches the % / odds box
  const box = typeof getBoostInputs === 'function' ? getBoostInputs() : {};
  const el = type === 'surge' ? box.odds : box.pct;
  if (el) lhSetVal(el, value);
  if (typeof syncBoostUIState === 'function') syncBoostUIState(getFilterAccordionContainer() || document);
}
function lhBoostPicker(anchor) {
  const now = lhBoostNow() || { type: 'profit', value: '' };
  let type = now.type;
  lhCloseChipMenu();
  const m = lhEl('div');
  m.id = 'lh-chipmenu';
  m.classList.add('lh-chippicker', 'lh-boostpick');
  m.addEventListener('pointerdown', (e) => e.stopPropagation());
  m.appendChild(lhEl('div', 'lh-chipmenu-head', 'Boost type'));
  // Small pills (PB · FWB · OS); the chosen type's full name beside them
  const seg = lhEl('div', 'lh-boost-pills');
  const btns = {};
  const typeName = lhEl('span', 'lh-boost-typename');
  [['profit', 'PB'], ['full', 'FWB'], ['surge', 'OS']].forEach(([v, t]) => {
    const b = lhEl('button', 'lh-boost-pill', t);
    b.type = 'button';
    b.title = cnoBoostTypeName(v);
    b.addEventListener('click', (e) => { e.stopPropagation(); setType(v); });
    btns[v] = b;
    seg.appendChild(b);
  });
  seg.appendChild(typeName);
  m.appendChild(seg);
  const amt = lhInput('', { mode: 'decimal' });
  amt.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); apply(); } });
  const amtField = lhField('Amount', amt);
  m.appendChild(amtField);
  const defLine = lhEl('div', 'lh-chipmenu-note');
  m.appendChild(defLine);
  const syncDef = () => {
    const d = cnoBoostDefaultFor(type);
    defLine.replaceChildren(document.createTextNode(d ? `Default: ${cnoBoostAmountText(type, d)} · ` : 'No default · '));
    const set = lhEl('button', 'lh-link', 'Set default');
    set.type = 'button';
    set.addEventListener('click', (e) => {
      e.stopPropagation();
      const v = amt.value.trim();
      if (!v) { lhToast('Enter an amount first.'); return; }
      cnoSaveBoostDefault(type, v, () => { syncDef(); lhToast(`Default ${cnoBoostTypeName(type)}: ${cnoBoostAmountText(type, v)}`); });
    });
    defLine.appendChild(set);
    if (d) {
      defLine.appendChild(document.createTextNode(' · '));
      const clr = lhEl('button', 'lh-link', 'Clear');
      clr.type = 'button';
      clr.addEventListener('click', (e) => { e.stopPropagation(); cnoSaveBoostDefault(type, '', () => { syncDef(); lhToast(`${cnoBoostTypeName(type)} default cleared.`); }); });
      defLine.appendChild(clr);
    }
  };
  const setType = (v) => {
    type = v;
    Object.entries(btns).forEach(([k, b]) => b.classList.toggle('lh-on', k === v));
    typeName.textContent = cnoBoostTypeName(v);
    amt.value = v === now.type && now.value ? now.value : (cnoBoostDefaultFor(v) || '');
    amt.placeholder = v === 'surge' ? '+200' : '30';
    amtField.querySelector('.lh-label').textContent = v === 'surge' ? 'Add to the odds' : 'Boost %';
    syncDef();
  };
  const apply = () => {
    lhCloseChipMenu();
    const v = amt.value.trim();
    if (!v) { lhToast('Enter a boost amount.'); return; }
    lhApplyBoost(type, v);
    triggerFilterUpdate(getFilterAccordionContainer() || document);
    lhSyncFilterChips();
  };
  const go = lhEl('button', 'lh-chipmenu-done', 'Apply');
  go.type = 'button';
  go.addEventListener('click', (e) => { e.stopPropagation(); apply(); });
  m.appendChild(go);
  setType(type);
  document.body.appendChild(m);
  const r = anchor.getBoundingClientRect();
  const vw = window.visualViewport ? window.visualViewport.width : window.innerWidth;
  m.style.left = `${Math.max(8, Math.min(r.left, vw - m.offsetWidth - 8))}px`;
  m.style.top = `${r.bottom + 6}px`;
}

// ====================================================
// DESKTOP CALC POPUP (setting "Use the new Calc popup (desktop)", on by default)
// On desktop, Calc on Positive EV and the two-bet / promo pages opens the phone's calc sheet in a
// laptop layout instead of CNO's calc: the bet and its numbers on the left, the odds by book
// on the right. Same builders as the phone (lhOpenActions / lhOpenHedgeSheet), so the math is the
// same; promo pages still fill CNO's own calc (kept out of sight). "CNO's original calc" opens
// CNO's. The Devigger / Sharp FV hover buttons next to Calc are hidden while this is on.
// ====================================================
function lhDeskCalcPage() {
  if (/\/site\/tools\/positive-ev\.aspx$/i.test(location.pathname)) return 'ev';
  return lhHedgePage() ? 'hedge' : '';
}
function lhDeskCalcOn() {
  return !lhMobileOn() && !!lhDeskCalcPage() && !(typeof userSettings !== 'undefined' && userSettings.deskCalc === false);
}
let lhDeskCalcPass = false; // our own Calc clicks (promo pages fill CNO's calc; "CNO's original calc")
function lhDeskCalcClosed() {
  document.documentElement.classList.remove('lh-desk-calc-open');
  // Promo pages: CNO's calc was opened out of sight to do the math; close it too
  const close = document.querySelector('[id$="PanelPopupCalc"] [id$="btnClose"]');
  const popup = document.querySelector('[id$="PanelPopupCalc"]');
  if (close && popup && popup.offsetParent !== null && !lhDeskCalcPass) { lhDeskCalcPass = true; try { close.click(); } finally { lhDeskCalcPass = false; } }
}
function lhDeskCalcOpen(row) {
  const kind = lhDeskCalcPage();
  document.documentElement.classList.add('lh-desk-calc-open');
  lhDeskCalcPass = true;
  try {
    const preset = lhDeskCalcPreset(row);
    if (kind === 'ev') lhOpenActions(null, row);
    else if (preset) lhOpenActions(null, row, preset); // Free Bet / Odds Boost (+EV): the EV calc with the promo filled in
    else lhOpenHedgeSheet(null, row);
  } catch (e) {
    if (typeof cnoDiag !== 'undefined') cnoDiag.note('desk-calc', e);
  } finally { lhDeskCalcPass = false; }
  // The builders add the sheet straight away (promo pages may take a moment)
  let tries = 0;
  const go = () => {
    const wrap = document.getElementById('lh-actions');
    if (wrap && !wrap.classList.contains('lh-desk-calc')) { lhDeskCalcLayout(wrap, row); return; }
    if (++tries < 40) setTimeout(go, 50);
    else document.documentElement.classList.remove('lh-desk-calc-open');
  };
  go();
}
// Free Bet and Odds Boost (profit boost) rows without a hedge: the Positive EV calc, with the
// promo set to Free bet or Profit boost and its amount filled in (null: use the page's own sheet)
// Bet & Get and Win & Get rows too, with the reward's worth per $1 from the page's Reward / Wager and
// conversion; Odds Boost rows as Profit boost, Odds Surge or Full wager boost, whichever the page uses
function lhDeskCalcPreset(row) {
  const page = lhHedgePage();
  if (!/^(free-bet-converter|odds-boost|risk-free-bet|bet-and-get|win-and-get)$/.test(page)) return null;
  const table = row.closest('table');
  if (!table || lhHedgeCols(cnoSlipHeads(table)).hedge) return null;
  if (page === 'free-bet-converter') return { promo: 'free' };
  if (page === 'odds-boost') {
    const b = lhBoostNow();
    const type = (b && b.type) || 'profit';
    return { promo: type === 'surge' ? 'surge' : type === 'full' ? 'full' : 'boost', value: b ? b.value : '' };
  }
  const frac = typeof cnoPromoReturnFrac === 'function' ? cnoPromoReturnFrac() : NaN;
  // Risk Free Bet: the refund's worth (Reward × the free credit conversion, e.g. 100% × 70% = 70%)
  return { promo: page === 'risk-free-bet' ? 'risk' : page === 'bet-and-get' ? 'betget' : 'winget', value: frac > 0 ? `${Math.round(frac * 10000) / 100}%` : '' };
}
// Both bets' QR codes side by side (desktop hedge popup)
function lhQrBoth(items) {
  if (typeof closeQrPopup === 'function') closeQrPopup();
  const overlay = lhEl('div');
  overlay.id = 'cno-qr-overlay';
  overlay.className = 'lh-qr-both';
  const box = lhEl('div', 'lh-qr-both-box');
  items.forEach(it => {
    const col = lhEl('div', 'lh-qr-both-col');
    col.appendChild(lhEl('div', 'lh-qr-both-book', it.book));
    col.appendChild(lhEl('div', 'lh-qr-both-bet', [it.name, it.odds].filter(Boolean).join('  ')));
    const q = lhEl('div');
    q.innerHTML = typeof buildQrSvg === 'function' ? (buildQrSvg(it.url) || '') : '';
    col.appendChild(q);
    box.appendChild(col);
  });
  box.appendChild(lhEl('div', 'lh-qr-both-hint', 'Scan each with your phone. Click or press any key to close.'));
  overlay.appendChild(box);
  document.body.appendChild(overlay);
  setTimeout(() => {
    if (!overlay.isConnected || typeof onQrPopupDismiss !== 'function') return;
    document.addEventListener('mousedown', onQrPopupDismiss, true);
    document.addEventListener('keydown', onQrPopupDismiss, true);
  }, 0);
}
// Two-bet popups (Arbitrage, Low Hold, Hedge strategy): both bets side by side, big numbers under
// them, then the odds by book, all in one scrolling column
function lhDeskHedgeLayout(sheet, top, row) {
  const body = lhEl('div', 'lh-desk-hedge');
  const pair = lhEl('div', 'lh-desk-pair');
  const tools = lhEl('div', 'lh-desk-toptools');
  if (top) top.appendChild(tools);
  // Under the numbers: the odds by book (only as wide as it needs), and beside it Copy for
  // Discord, Filter to this and the other links
  const lower = lhEl('div', 'lh-desk-lower');
  const aside = lhEl('div', 'lh-desk-aside');
  let seenMkt = false;
  Array.from(sheet.children).forEach(ch => {
    if (ch === top) return;
    if (ch.classList.contains('lh-hedge-bothrow')) { Array.from(ch.children).forEach(b => tools.appendChild(b)); ch.remove(); return; }
    if (ch.classList.contains('lh-hside')) { if (!pair.parentNode) body.appendChild(pair); pair.appendChild(ch); return; }
    if (ch.classList.contains('lh-bet-mkt')) { seenMkt = true; if (!lower.parentNode) body.appendChild(lower); lower.insertBefore(ch, lower.firstChild); return; }
    if (seenMkt) { aside.appendChild(ch); return; }
    body.appendChild(ch);
  });
  if (lower.parentNode) lower.appendChild(aside); else { body.appendChild(lower); lower.appendChild(aside); }
  body.lhAside = aside;
  // QR for both bets
  const sides = Array.from(pair.querySelectorAll('.lh-hside'));
  const items = sides.map(sd => {
    const a = sd.querySelector('.lh-bet-open');
    const m = a ? String(a.title || '').match(/ at (.+)$/) : null;
    const nameEl = sd.querySelector('.lh-hside-name');
    const oddsIn = sd.querySelector('.lh-hside-fields .lh-in');
    return a ? { url: a.href, book: m ? m[1] : '', name: nameEl ? nameEl.textContent.trim() : '', oddsIn } : null;
  });
  if (items.length === 2 && items.every(Boolean)) {
    const qb = lhEl('button', 'lh-desk-qrboth', 'QR both');
    qb.type = 'button';
    qb.title = "Both bets' QR codes";
    qb.addEventListener('click', (e) => { e.stopPropagation(); lhQrBoth(items.map(it => Object.assign({}, it, { odds: it.oddsIn ? it.oddsIn.value.trim() : '' }))); });
    tools.insertBefore(qb, tools.firstChild);
  }
  // Every book in the table (the popup scrolls)
  const showAll = () => body.querySelectorAll('.cno-mkt-more').forEach(b => b.click());
  showAll();
  new MutationObserver(showAll).observe(body, { childList: true, subtree: true });
  sheet.appendChild(body);
  new MutationObserver(list => list.forEach(m => m.addedNodes.forEach(n => {
    if (n.nodeType === 1 && n.parentNode === sheet && n !== body && n !== top) body.appendChild(n);
  }))).observe(sheet, { childList: true });
  return body;
}
// The phone sheet -> two columns: everything on the left, the odds by book on the right
function lhDeskCalcLayout(wrap, row) {
  wrap.classList.add('lh-desk-calc');
  const sheet = wrap.querySelector('.lh-sheet');
  if (!sheet) return;
  const top = sheet.querySelector(':scope > .lh-sheet-top');
  const x = lhEl('button', 'lh-desk-close', '✕');
  x.type = 'button';
  x.title = 'Close (Esc)';
  x.addEventListener('click', (e) => { e.stopPropagation(); lhCloseActions(); });
  if (top) top.appendChild(x);
  // Two bets: their own layout
  if (sheet.querySelectorAll(':scope > .lh-hside').length === 2) {
    wrap.classList.add('lh-desk-twobet');
    const body = lhDeskHedgeLayout(sheet, top, row);
    sheet.querySelectorAll('.lh-bet-open').forEach(a => {
      const m = String(a.title || '').match(/ at (.+)$/);
      const sp = a.querySelector('span');
      if (m && sp) sp.textContent = m[1];
    });
    const orig2 = lhEl('button', 'lh-desk-orig', "CNO's original calc");
    orig2.type = 'button';
    orig2.addEventListener('click', (e) => {
      e.stopPropagation();
      const btn = row && row.isConnected ? row.querySelector('input[type="button"][value^="Calc"]') : null;
      lhCloseActions();
      document.documentElement.classList.remove('lh-desk-calc-open');
      if (!btn) return;
      lhDeskCalcPass = true;
      try { btn.click(); } finally { lhDeskCalcPass = false; }
    });
    (body.lhAside || body).appendChild(orig2);
    return;
  }
  const cols = lhEl('div', 'lh-desk-cols');
  const left = lhEl('div', 'lh-desk-left');
  const right = lhEl('div', 'lh-desk-right');
  Array.from(sheet.children).forEach(ch => {
    if (ch === top) return;
    (ch.classList.contains('lh-bet-mkt') ? right : left).appendChild(ch);
  });
  if (!right.childElementCount) right.appendChild(lhEl('div', 'lh-desk-empty', 'No odds from other books for this bet.'));
  // CNO's own calculator, still one click away
  const orig = lhEl('button', 'lh-desk-orig', "CNO's original calc");
  orig.type = 'button';
  orig.addEventListener('click', (e) => {
    e.stopPropagation();
    const btn = row && row.isConnected ? row.querySelector('input[type="button"][value^="Calc"]') : null;
    lhCloseActions();
    document.documentElement.classList.remove('lh-desk-calc-open');
    if (!btn) return;
    lhDeskCalcPass = true;
    try { btn.click(); } finally { lhDeskCalcPass = false; }
  });
  left.appendChild(orig);
  cols.append(left, right);
  sheet.appendChild(cols);
  // Every book, no "Show all books" (the column scrolls)
  const showAll = () => right.querySelectorAll('.cno-mkt-more').forEach(b => b.click());
  showAll();
  new MutationObserver(showAll).observe(right, { childList: true, subtree: true });
  // The book buttons at the top: the book's full name, not its code
  sheet.querySelectorAll('.lh-bet-open').forEach(a => {
    const m = String(a.title || '').match(/ at (.+)$/);
    const sp = a.querySelector('span');
    if (m && sp) sp.textContent = m[1];
  });
  // Anything the builders add later (notes, sharps detail) still lands in the left column
  new MutationObserver(list => list.forEach(m => m.addedNodes.forEach(n => {
    if (n.nodeType === 1 && n.parentNode === sheet && n !== cols && n !== top) (n.classList.contains('lh-bet-mkt') ? right : left).appendChild(n);
  }))).observe(sheet, { childList: true });
}
try {
  // Calc on a results row: ours instead of CNO's (capture, before CNO's own onclick)
  document.addEventListener('click', (e) => {
    if (lhDeskCalcPass || e.button !== 0 || !lhDeskCalcOn()) return;
    const btn = e.target && e.target.closest ? e.target.closest('input[type="button"][value^="Calc"]') : null;
    const row = btn && btn.closest('#ContentPlaceHolderMain_ContentPlaceHolderRight_GridView1 tr');
    if (!row) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    lhDeskCalcOpen(row);
  }, true);
} catch (e) { if (typeof cnoDiag !== 'undefined') cnoDiag.note('desk-calc', e); }
// Runs with the other steps: hides the Devigger / Sharp FV hover buttons while this is on
function processDeskCalcFlag() {
  const on = lhDeskCalcOn();
  document.documentElement.classList.toggle('lh-desk-calc-on', on);
  // The button reads "Calc+" while it opens the new popup ("Calc" again when that's turned off)
  const table = document.getElementById('ContentPlaceHolderMain_ContentPlaceHolderRight_GridView1');
  if (!table) return;
  const want = on ? 'Calc+' : 'Calc';
  table.querySelectorAll('input[type="button"][value^="Calc"]').forEach(b => {
    if (/^Calc\+?$/.test(b.value) && b.value !== want) { b.value = want; b.title = on ? "CNO's Little Helper calculator (CNO's original is linked inside)" : ''; }
  });
}

// Problem report: this file ran to the end
try { if (typeof cnoDiag !== 'undefined') cnoDiag.files.push('mobile-hedge end'); } catch (e) { /* ignore */ }
