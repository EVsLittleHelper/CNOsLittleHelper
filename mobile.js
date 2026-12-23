// Problem report: this file started (diag.js lists the order the browser ran the files in)
try { if (typeof cnoDiag !== 'undefined') cnoDiag.files.push('mobile'); } catch (e) { /* ignore */ }
// ====================================================
// PHONE LAYOUT (html.lh-mobile, switched on in config.js)
// Positive EV: the results table is hidden and each row is shown as a compact card. A card reads
// everything from its (hidden) row, so CNO's Calc popup and the extension's popups still work
// from the row. Tap a card for its actions; the + / checkmark adds it to the EV Bet Slip.
// ====================================================

const LH_EV_TABLE_ID = 'ContentPlaceHolderMain_ContentPlaceHolderRight_GridView1';
let lhCardsSig = '';
const lhCardRows = new WeakMap(); // card -> its table row

function lhMobileOn() {
  return document.documentElement.classList.contains('lh-mobile');
}

function lhEl(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
}

function lhRowInfo(row, heads) {
  // Promo pages name the bet's columns "Free Bet Odds", "Boost Bet Sportsbook"...
  const cellAt = (n) => {
    let i = heads.indexOf(n);
    if (i < 0) i = heads.findIndex(h => h.endsWith(` ${n}`) && !h.startsWith('hedge'));
    return i >= 0 ? row.children[i] : null;
  };
  // Promo pages give CNO's fair win chance (EV Hit%) instead of fair odds
  const hitCell = heads.indexOf('fair odds') < 0 ? cellAt('ev hit%') : null;
  const hitP = hitCell ? parseFloat(cnoCellText(hitCell)) / 100 : NaN;
  const hitFair = hitP > 0 && hitP < 1 ? (() => { const v = Math.round(cnoProbToAmericanNum(hitP)); return v > 0 ? `+${v}` : String(v); })() : '';
  const text = (n) => { const c = cellAt(n); return c ? cnoCellText(c) : ''; };
  const dateCell = cellAt('date');
  const dt = dateCell && dateCell.querySelector('datetime');
  const eventCell = cellAt('event');
  return {
    ev: cnoCellText(row.children[0]),
    league: text('league'),
    sport: text('sport'),
    event: text('event'),
    eventLink: eventCell && eventCell.querySelector('a[href*="game.aspx"]'),
    market: text('market'),
    betName: text('bet name'),
    odds: lhOddsParts(cellAt('odds')),
    book: text('sportsbook'),
    fair: text('fair odds') || hitFair,
    books: text('books'),
    dateUtc: dt ? (dt.getAttribute('utc') || '') : '',
    when: cnoSlipWhenParts({
      dateUtc: dt ? (dt.getAttribute('utc') || '') : '',
      dateText: dt ? (dt.dataset.lhOrig || dt.textContent).replace(/\s+/g, ' ').trim() : text('date')
    }),
    badge: row.querySelector('.cno-injury-badge'),
    calc: row.querySelector('input[type="button"][value^="Calc"]'),
    bookUrl: (() => {
      const c = cellAt('sportsbook');
      const a = c && (c.querySelector('a[href*="deeplink.aspx"]') || c.querySelector('a[href^="http"]'));
      return a && /^https?:/i.test(a.href) ? a.href : '';
    })(),
    dateRaw: dt ? (dt.dataset.lhOrig || dt.textContent).replace(/\s+/g, ' ').trim() : text('date'),
    lineId: cnoSlipRowLineId(row, heads)
  };
}

// Book short codes (DK, FD, PP...) from the sportsbooks sheet, read once
// (the sheet's codes are also kept here, for before the sheet has been read)
const LH_BOOK_CODES_DEFAULT = {
  'FanDuel': 'FD', 'FanDuel YourWay': 'FDYW', 'DraftKings': 'DK', 'Caesars': 'CZR', 'BetMGM': 'MGM', 'BetMGM (ON)': 'MGM-ON',
  'BetRivers': 'BR', 'Bally Bet': 'BB', 'theScore Bet': 'TSB', 'Bet365': 'B365', 'PointsBet': 'PB', 'Fanatics': 'FN',
  'Hard Rock': 'HR', 'Hard Rock (FL)': 'HR-FL', 'Hard Rock (IL)': 'HR-IL', 'Hard Rock (OH)': 'HR-OH', 'Hard Rock (ON)': 'HR-ON',
  'Fliff': 'FL', 'Bovada': 'BV', 'BetOnline': 'BO', 'Circa Sports (NV)': 'CS', 'Pinnacle': 'PN', 'ProphetX': 'PX', 'Novig': 'NV',
  'Kalshi': 'KI', 'Kambi': 'KM', 'PrizePicks (5/6 Leg Flex)': 'PPF', 'PrizePicks (2 Leg Power)': 'PPP'
};
const LH_PCT_CODES_DEFAULT = ['PX', 'NV', 'KI', 'KM'];
const lhBookCodes = new Map();
const lhPctCodes = new Set(LH_PCT_CODES_DEFAULT);
const lhBookNorm = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '');
function lhLoadBookCodes() {
  const fill = (list) => {
    lhBookCodes.clear();
    Object.entries(LH_BOOK_CODES_DEFAULT).forEach(([full, code]) => lhBookCodes.set(lhBookNorm(full), code));
    Object.entries(typeof BOOK_HEADER_FULLNAME_MAP !== 'undefined' ? BOOK_HEADER_FULLNAME_MAP : {}).forEach(([code, full]) => lhBookCodes.set(lhBookNorm(full), code));
    (list || []).forEach(b => lhBookCodes.set(lhBookNorm(b.fullName), b.shortCode));
    if (list && list.length) {
      lhPctCodes.clear();
      list.forEach(b => { if (b.isPercentage) lhPctCodes.add(b.shortCode.toUpperCase()); });
    }
    lhCardsSig = '';
    // lhHedgeSig is declared in mobile-hedge.js, which runs later. In Orion all files are one script,
    // so touching it (even with typeof) before then throws: just skip it until it exists.
    try { lhHedgeSig = ''; } catch (e) { /* not declared yet */ }
    document.getElementById('lh-filter-chips')?.setAttribute('data-sig', '');
  };
  fill([]);
  try {
    chrome.storage.local.get([CNO_BOOKS_CACHE_KEY], (d) => {
      const list = parseBooksCsv(d && d[CNO_BOOKS_CACHE_KEY]);
      if (list.length) fill(list);
      else if (typeof loadBooksList === 'function') loadBooksList(fill); // never read yet: get it now
    });
    chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch[CNO_BOOKS_CACHE_KEY]) fill(parseBooksCsv(ch[CNO_BOOKS_CACHE_KEY].newValue)); });
  } catch (e) { /* ignore */ }
}
try {
if (/(^|\.)crazyninjaodds\.com$/i.test(location.hostname)) lhLoadBookCodes();
} catch (e) { if (typeof cnoDiag !== 'undefined') cnoDiag.note('mobile:97', e); }

// "DraftKings" -> "DK" (the sportsbooks sheet's short codes)
function lhBookCode(name) {
  const plain = cnoSlipBookDisplay(name);
  const code = lhBookCodes.get(lhBookNorm(name)) || lhBookCodes.get(lhBookNorm(plain));
  if (code) return code;
  // Not on the sheet: "SomeBook" -> "SB", "Some Book" -> "SB", "Fliff" -> "Fliff"
  const words = plain.split(/\s+/).filter(Boolean);
  if (words.length > 1) return words.map(w => w[0]).join('').toUpperCase().slice(0, 4);
  const caps = plain.match(/[A-Z]/g);
  if (caps && caps.length >= 2) return caps.join('').slice(0, 4);
  return plain.length <= 8 ? plain : plain.slice(0, 3).toUpperCase();
}
// Books priced in % on the sheet (ProphetX, Novig, Kalshi, Kambi)
function lhIsPctBook(name) {
  return lhPctCodes.has(lhBookCode(name).toUpperCase());
}
// The book's name for a card: state lists dropped ("Hard Rock (AZ, CO...)" -> "Hard Rock"), other
// notes kept ("PrizePicks (5/6 Leg Flex)"), which then usually shows as its code
function lhBookFull(name) {
  return String(name || '').replace(/\s*\((?:[A-Z]{2})(?:,\s*[A-Z]{2})*\)\s*$/, '').trim();
}
// A card's book chip: the full name, or the code where it doesn't fit (lhFitBookChips)
function lhBookChip(name) {
  const chip = lhEl('span', 'lh-card-book', lhBookFull(name));
  chip.title = name;
  chip.dataset.full = lhBookFull(name);
  chip.dataset.short = lhBookCode(name);
  return chip;
}

// Odds cell -> { odds: "-116", liq: "$512" } ("-116 ($512 @ 52¢)" on exchanges, "-110 ($2,000)"
// on liquidity books; the price in cents isn't shown on the cards)
function lhOddsParts(cell) {
  if (!cell) return { odds: '', liq: '' };
  const o = cell.querySelector('.lh-odds');
  if (o) {
    const l = cell.querySelector('.lh-liq');
    return { odds: o.textContent.trim(), liq: l ? l.textContent.trim() : '' };
  }
  const t = cnoCellText(cell);
  const m = t.match(/([+-]\d+)\s*\(\s*(\$[\d,]+)/);
  if (m) return { odds: m[1], liq: m[2] };
  const a = t.match(/[+-]\d+/);
  return { odds: a ? a[0] : t, liq: '' };
}

// "Bundesliga (Germany)" -> "Bundesliga", "Premier League (England)" -> "EPL"
const LH_LEAGUE_SHORT = {
  'premier league': 'EPL', 'champions league': 'UCL', 'europa league': 'UEL', 'europa conference league': 'UECL',
  'major league soccer': 'MLS', 'english premier league': 'EPL'
};
function lhShortLeague(league) {
  const plain = String(league || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
  return LH_LEAGUE_SHORT[plain.toLowerCase()] || plain;
}

// "Brandt Clarke Under 0.5" -> "Brandt Clarke u0.5" (more of the name fits on a card)
function lhShortBet(name) {
  return String(name || '').replace(/\b(Over|Under)\s+(\d[\d.]*)/gi, (m, w, n) => `${w[0].toLowerCase()}${n}`);
}

function lhToggleSlip(row) {
  const table = row.closest('table');
  if (!table) return;
  const id = cnoSlipRowLineId(row, cnoSlipHeads(table));
  if (id && cnoSlipHas(id)) { cnoSlipRemove(id); return Promise.resolve(); }
  const leg = cnoSlipLegFromRow(row);
  if (!leg) { cnoSlipToast("Couldn't read this bet's odds or link."); return Promise.resolve(); }
  return cnoSlipToggle(leg);
}

function lhBuildCard(row, info) {
  const on = !!info.lineId && cnoSlipHas(info.lineId);
  const card = lhEl('div', 'lh-card');
  card.setAttribute('role', 'button');
  card.tabIndex = 0;
  if (on) card.classList.add('lh-card-on');
  lhCardRows.set(card, row);

  const evNum = parseFloat(info.ev);
  const evBox = lhEl('div', `lh-card-ev${isFinite(evNum) && evNum < 0 ? ' lh-neg' : ''}`, info.ev.replace(/(\.\d)\d+%$/, '$1%'));
  const scLine = typeof cnoScCardLine === 'function' ? cnoScCardLine(row) : null; // Add Sharp: "Sharp 3.9%"
  if (scLine) evBox.appendChild(scLine);
  card.appendChild(evBox);

  const main = lhEl('div', 'lh-card-main');
  const bet = lhEl('div', 'lh-card-bet');
  if (info.badge) {
    const b = info.badge.cloneNode(true);
    b.classList.add('lh-card-badge');
    bet.appendChild(b);
  }
  bet.appendChild(lhEl('span', 'lh-card-name', lhShortBet(info.betName)));
  main.appendChild(bet);
  if (info.market) main.appendChild(lhEl('div', 'lh-card-sub lh-card-mkt', info.market));
  // The full event when it fits on the line, otherwise "CLE @ CHI" (lhFitCardEvents decides)
  const ap = cnoApEventPair(info.event, info.league); // with AP ranks for college games
  const short = ap.short || info.event;
  const full = ap.full || short;
  const lg = lhShortLeague(info.league);
  const game = lhEl('div', 'lh-card-sub lh-card-game');
  const evEl = lhEl('span', 'lh-card-event', lg && full ? `${lg}: ${full}` : (lg || full));
  evEl.dataset.full = evEl.textContent;
  evEl.dataset.short = lg && short ? `${lg}: ${short}` : (lg || short);
  game.appendChild(evEl);
  // Same game as a bet in the slip (not the slip's own bet): gray text and an SGP tag
  if (!on && cnoSlip.legs.length && typeof cnoSlipGameKey === 'function'
      && cnoSlipGameKeys().has(cnoSlipGameKey({ gameUrl: info.eventLink ? info.eventLink.href : '', event: info.event, dateUtc: info.dateUtc || '', dateText: info.dateRaw || '' }))) {
    card.classList.add('lh-card-samegame');
    game.appendChild(cnoSgpTag('cno-sgp-tag lh-card-sgp'));
  }
  const when = [info.when.day, info.when.time].filter(Boolean).join(' ');
  if (when) game.appendChild(lhEl('span', `lh-card-when${cnoWhenDayClass(info.when)}`, when));
  main.appendChild(game);

  const price = lhEl('div', 'lh-card-odds');
  const priceLine = lhEl('div', 'lh-card-price');
  const nBooks = parseInt(info.books, 10);
  if (nBooks > 0) {
    const lv = cnoBooksLevel(nBooks);
    const c = lhEl('span', `lh-card-nbooks${lv ? ` lh-books-${lv}` : ''}`, String(nBooks));
    c.title = `${nBooks} books`;
    priceLine.appendChild(c);
  }
  priceLine.appendChild(document.createTextNode(info.odds.odds));
  price.appendChild(priceLine);
  // The book chip, with the liquidity (exchanges, Pinnacle...) to its left
  const bookRow = lhEl('div', 'lh-card-bookrow');
  if (info.odds.liq) bookRow.appendChild(lhEl('span', 'lh-card-liq', info.odds.liq));
  bookRow.appendChild(lhBookChip(info.book));
  price.appendChild(bookRow);
  main.insertBefore(price, main.firstChild);
  card.appendChild(main);

  if (info.lineId) {
    const add = lhEl('button', `lh-card-add${on ? ' lh-on' : ''}`);
    add.type = 'button';
    add.title = on ? 'In your EV Bet Slip (tap to remove)' : 'Add to EV Bet Slip';
    add.setAttribute('aria-label', add.title);
    add.innerHTML = on ? CNO_SLIP_CHECK_SVG : CNO_SLIP_PLUS_SVG;
    add.addEventListener('click', (e) => { e.stopPropagation(); lhToggleSlip(row); });
    card.appendChild(add);
  } else {
    card.appendChild(lhEl('span', 'lh-card-add-gap'));
  }

  // Optional ⋯ (Settings › Phone layout): the same actions as a tap or a swipe to the left
  if (userSettings.phoneCardMenuBtn) {
    const more = lhEl('button', 'lh-card-more', '\u22ef');
    more.type = 'button';
    more.title = 'Calc, QR, Devigger';
    more.setAttribute('aria-label', more.title);
    more.addEventListener('click', (e) => { e.stopPropagation(); lhOpenActions(card); });
    card.appendChild(more);
  }
  card.addEventListener('click', (e) => {
    if (e.target.closest('.cno-injury-badge, .lh-card-add, .lh-card-more')) return;
    lhOpenActions(card);
  });
  card.addEventListener('keydown', (e) => { if (e.key === 'Enter') lhOpenActions(card); });
  return card;
}

// The cards' quick "anything changed?" check: a count that goes up whenever the results table
// changes (rows, text, classes such as the hidden-row ones)
let lhCardsVer = 0, lhCardsQuick = '', lhCardsObs = null, lhCardsObsTable = null;
function lhWatchCardsTable(table) {
  if (lhCardsObsTable === table) return;
  if (lhCardsObs) lhCardsObs.disconnect();
  lhCardsObs = null;
  lhCardsObsTable = table;
  lhCardsVer++;
  if (!table || typeof MutationObserver === 'undefined') return;
  lhCardsObs = new MutationObserver(() => { lhCardsVer++; });
  lhCardsObs.observe(table, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'style'] });
}

// CNO has run a search on this page (page-bridge.js): after that, a missing table means no results
let lhEvLoaded = false;
try {
document.addEventListener('lh-cno-end', () => { lhEvLoaded = true; });
} catch (e) { if (typeof cnoDiag !== 'undefined') cnoDiag.note('mobile:272', e); }
function processMobileEvCards() {
  if (typeof lhHedgePage === 'function' && lhHedgePage()) return; // Arbitrage / Low Hold: mobile-hedge.js
  if (typeof lhGamePage === 'function' && (lhGamePage() || lhGamesListPage() || lhMarketsPage())) return; // Game Odds, Markets: mobile-game.js
  const table = document.getElementById(LH_EV_TABLE_ID);
  const hasTable = !!(table && table.querySelector('thead'));
  // No results: CNO swaps the table for "Returned no results" (a table with no header, or none at
  // all). Stay on the phone screen and show the empty state instead of falling back to CNO's page.
  const noResults = !hasTable && ((table && /no results/i.test(table.textContent)) || lhEvLoaded
    || (typeof lhHedgeError === 'function' && !!lhHedgeError()));
  const on = lhMobileOn() && cnoSlipOnPage() && (hasTable || noResults) && cnoSlipLoaded;
  document.documentElement.classList.toggle('lh-ev-page', !!on);
  document.documentElement.classList.toggle('lh-app-on', !!on);
  if (!on) {
    document.getElementById('lh-app')?.remove();
    document.getElementById('lh-filters')?.remove();
    if (table) table.classList.toggle('lh-cards-table', false);
    lhCardsSig = '';
    return;
  }
  if (table) table.classList.toggle('lh-cards-table', true);
  const scroll = lhEnsureApp();
  let box = document.getElementById('lh-ev-cards');
  if (!box || box.parentNode !== scroll) {
    if (box) box.remove();
    box = lhEl('div');
    box.id = 'lh-ev-cards';
    scroll.appendChild(box);
    lhCardsSig = '';
    lhSwipeCards(box);
  }
  lhSyncFilterChips();
  if (document.documentElement.classList.contains('lh-booting')) document.documentElement.classList.remove('lh-booting'); // the phone screen is up
  lhSyncAppNote(box);
  lhTidyCalcPopup();
  lhFitSlipDock();

  let evErr = !hasTable && typeof lhHedgeError === 'function' ? lhHedgeError() : '';
  if (/no results/i.test(evErr)) evErr = ''; // just empty, not a problem to fix
  // Nothing in the table (or anything else the cards show) has changed since the cards were drawn:
  // skip reading every row again (this runs every half second)
  lhWatchCardsTable(hasTable ? table : null);
  const quick = `${lhCardsVer}#${document.documentElement.className}#${typeof apRankingsMap !== 'undefined' ? apRankingsMap.size : 0}#${userSettings.enableApRankings ? 1 : 0}#${evErr}#${cnoSlip.legs.map(l => l.lineId).join(',')}#${userSettings.phoneCardMenuBtn ? 1 : 0}#${userSettings.booksColor}${userSettings.booksColorLevel}#${userSettings.dateDaysColor}`;
  if (lhCardsSig && quick === lhCardsQuick) return;
  lhCardsQuick = quick;
  const heads = hasTable ? cnoSlipHeads(table) : [];
  const rows = hasTable ? Array.from(table.tBodies[0] ? table.tBodies[0].rows : [])
    .filter(r => !r.classList.contains('footable-row-detail') && r.children.length >= 3 && getComputedStyle(r).display !== 'none') : [];
  const sig = `${typeof apRankingsMap !== 'undefined' ? apRankingsMap.size : 0}#${userSettings.enableApRankings ? 1 : 0}#${evErr}#${heads.join(',')}#${cnoSlip.legs.map(l => l.lineId).join(',')}#${rows.length}#` +
    rows.map(r => `${r.textContent}|${r.querySelector('.cno-injury-badge') ? 1 : 0}`).join('~');
  if (sig + (userSettings.phoneCardMenuBtn ? '#more' : '') === lhCardsSig) return;
  lhCardsSig = sig + (userSettings.phoneCardMenuBtn ? '#more' : '');

  const frag = document.createDocumentFragment();
  rows.forEach(row => frag.appendChild(lhBuildCard(row, lhRowInfo(row, heads))));
  if (!rows.length) frag.appendChild(evErr && typeof lhHedgeErrorBox === 'function' ? lhHedgeErrorBox(evErr) : lhEl('div', 'lh-cards-empty', 'No bets match these filters.'));
  box.replaceChildren(frag);
  if (rows.length) lhTourMaybe();
  lhFitCardEvents(box);
  // Again once the layout and fonts have settled (text widths change when the font arrives)
  setTimeout(() => lhFitCardEvents(box), 400);
  try { document.fonts.ready.then(() => lhFitCardEvents(box)); } catch (e) { /* ignore */ }
}

// ---------- the actions sheet ----------

const LH_ICONS = {
  calc: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8.5 11.5h0M12 11.5h0M15.5 11.5h0M8.5 15h0M12 15h0M15.5 15h0"/></svg>',
  filter: EVENT_FILTER_ICON_SVG.replace(/width="15" height="15"/, 'width="16" height="16"')
};

// Fit a full-screen layer to what's actually on screen. The site's pages are wider than a phone,
// which can make the browser's layout wider than the screen (and "fixed" layers with it).
// While the keyboard is up (a text box has focus and the screen got shorter), keep the full
// height: the keyboard then covers the bottom of a sheet instead of squeezing it, so nothing
// jumps as the keyboard comes and goes.
let lhFullH = { w: 0, h: 0 };
function lhTyping() {
  const a = document.activeElement;
  return !!(a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'submit'].includes(a.type))));
}
function lhScreenHeight(vv) {
  if (Math.abs(vv.width - lhFullH.w) > 1) lhFullH = { w: vv.width, h: vv.height }; // turned the phone
  if (lhTyping() && vv.height < lhFullH.h) return lhFullH.h;
  lhFullH.h = Math.max(vv.height, lhTyping() ? lhFullH.h : 0);
  return lhFullH.h;
}
function lhFitToScreen(el) {
  const vv = window.visualViewport;
  if (!el || !el.isConnected) return;
  if (!vv) { el.style.cssText = ''; return; }
  const h = lhScreenHeight(vv);
  // A zoomed page (pinch, or a page the browser opened zoomed out): the layer is drawn at the
  // screen's size anyway, so it doesn't come out tiny or huge
  const s = vv.scale || 1;
  // Not zoomed: the screen is the layout viewport, so the layer sits at 0,0. (iPhone browsers such
  // as Orion can report a visual-viewport offset there anyway, which pushed the bet sheet's layer
  // down the screen: its top part out of reach, the odds table at the bottom only by scrolling.)
  const zoomed = Math.abs(s - 1) > 0.01;
  el.style.left = `${zoomed ? vv.offsetLeft : 0}px`;
  el.style.top = `${lhTyping() ? (parseFloat(el.style.top) || 0) : (zoomed ? vv.offsetTop : 0)}px`;
  el.style.width = `${vv.width * s}px`;
  el.style.height = `${h * s}px`;
  el.style.right = 'auto';
  el.style.bottom = 'auto';
  el.style.transformOrigin = '0 0';
  el.style.transform = Math.abs(s - 1) > 0.01 ? `scale(${1 / s})` : '';
}

// The box being typed in: once the keyboard is up, scroll it into the part of the sheet that's
// still visible (above the keyboard)
try {
document.addEventListener('focusin', (e) => {
  const t = e.target;
  if (!lhMobileOn() || !t || !t.closest || !t.closest('#lh-filters, #lh-actions') || !lhTyping()) return;
  setTimeout(() => {
    const vv = window.visualViewport;
    if (!vv || document.activeElement !== t) return;
    const box = t.closest('.lh-fsheet-body') || t.closest('.lh-sheet');
    if (!box) return;
    const r = t.getBoundingClientRect();
    const visTop = vv.offsetTop + 8, visBottom = vv.offsetTop + vv.height - 12;
    if (r.bottom > visBottom) box.scrollTop += r.bottom - visBottom + 8;
    else if (r.top < visTop) box.scrollTop -= visTop - r.top + 8;
  }, 350);
});
} catch (e) { if (typeof cnoDiag !== 'undefined') cnoDiag.note('mobile:373', e); }
// Full-screen popups from the rest of the extension (Save / Saved filters, market search, confirms)
const lhFitted = new Set();
function lhFitOpenLayers() {
  lhFitSlipDock();
  lhFitWidth(document.getElementById('lh-app'));
  lhFitToScreen(document.getElementById('lh-nav'));
  lhFitToScreen(document.getElementById('lh-actions'));
  lhFitToScreen(document.getElementById('lh-filters'));
  lhFitted.forEach(el => { if (el.isConnected) lhFitToScreen(el); else lhFitted.delete(el); });
}
function lhWatchBody() {
  if (!document.body) { setTimeout(lhWatchBody, 50); return; }
  new MutationObserver((list) => {
    if (!lhMobileOn()) return;
    list.forEach(m => m.addedNodes.forEach(n => {
      if (n.nodeType !== 1 || n.id === 'lh-actions' || n.id === 'lh-filters') return;
      if (n.style.position === 'fixed' && (n.style.width === '100vw' || n.style.height === '100vh')) {
        lhFitted.add(n);
        lhFitToScreen(n);
      }
    }));
  }).observe(document.body, { childList: true });
}
try {
lhWatchBody();
} catch (e) { if (typeof cnoDiag !== 'undefined') cnoDiag.note('mobile:410', e); }
// --lh-vh: the visible screen height for the sheets' max heights in content.css (iPhone's vh is
// taller than what's visible). Kept at the full height while the keyboard is up, like the sheets.
function lhSetVh() {
  try {
    const vv = window.visualViewport;
    if (!vv || !lhMobileOn()) { document.documentElement.style.removeProperty('--lh-vh'); return; }
    document.documentElement.style.setProperty('--lh-vh', `${Math.round(lhScreenHeight(vv))}px`);
  } catch (e) { /* ignore */ }
}
try {
if (window.visualViewport) {
  lhSetVh();
  window.visualViewport.addEventListener('resize', lhSetVh);
  window.addEventListener('orientationchange', () => setTimeout(lhSetVh, 300));
  setInterval(lhSetVh, 1500); // phone layout switching on/off, toolbars settling
  window.visualViewport.addEventListener('resize', lhFitOpenLayers);
  window.visualViewport.addEventListener('scroll', lhFitOpenLayers);
}
} catch (e) { if (typeof cnoDiag !== 'undefined') cnoDiag.note('mobile:411', e); }

function lhCloseActions() {
  const s = document.getElementById('lh-actions');
  if (!s) return;
  try { cnoGameCancel('sheet'); } catch (e) { /* ignore */ } // its reads still waiting aren't sent
  if (s.classList.contains('lh-desk-calc') && typeof lhDeskCalcClosed === 'function') lhDeskCalcClosed();
  s.classList.remove('lh-open');
  setTimeout(() => s.remove(), 180);
}
try {
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') lhCloseActions(); });
} catch (e) { if (typeof cnoDiag !== 'undefined') cnoDiag.note('mobile:422', e); }

function lhOpenActions(card, rowArg, preset) {
  const row = rowArg || lhCardRows.get(card); // rowArg: the desktop calc popup opens it from a table row
  if (!row || !row.isConnected) return;
  const table = row.closest('table');
  const heads = cnoSlipHeads(table);
  const info = lhRowInfo(row, heads);
  document.getElementById('lh-actions')?.remove();
  if (typeof cnoSlipKellyLoad === 'function') cnoSlipKellyLoad();

  const wrap = lhEl('div', 'lh-sheet-wrap');
  wrap.id = 'lh-actions';
  const sheet = lhEl('div', 'lh-sheet lh-bet-sheet');
  sheet.setAttribute('role', 'dialog');
  wrap.appendChild(sheet);
  wrap.addEventListener('click', (e) => { if (e.target === wrap) lhCloseActions(); });

  // ---- The bet, and a button that opens it at the book ----
  const top = lhEl('div', 'lh-sheet-top');
  top.appendChild(lhEl('div', 'lh-sheet-grab'));
  const headRow = lhEl('div', 'lh-bet-head');
  const title = lhEl('div', 'lh-sheet-title');
  const name = lhEl('div', 'lh-sheet-name');
  if (info.badge) { const b = info.badge.cloneNode(true); b.classList.add('lh-card-badge'); name.appendChild(b); }
  name.appendChild(document.createTextNode(info.betName));
  title.appendChild(name);
  title.appendChild(lhEl('div', 'lh-sheet-sub', [info.market, lhShortLeague(info.league)].filter(Boolean).join(' · ')));
  // The full event, linking to its game page (CNO's normal page, new tab)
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
  headRow.appendChild(title);
  const headRight = lhEl('div', 'lh-bet-headright');
  headRow.appendChild(headRight);
  // A small QR, well clear of the book button
  if (info.bookUrl && typeof openQrPopup === 'function') {
    const qr = lhEl('button', 'lh-bet-qr');
    qr.type = 'button';
    qr.title = 'QR code for this bet';
    qr.setAttribute('aria-label', 'QR code');
    qr.innerHTML = CNO_SLIP_QR_SVG;
    qr.addEventListener('click', (e) => { e.stopPropagation(); openQrPopup(info.bookUrl, cnoSlipBookDisplay(info.book), { event: info.event, betName: info.betName, odds: info.odds.odds }); });
    headRight.appendChild(qr);
  }
  if (info.bookUrl) {
    const open = lhEl('a', 'lh-bet-open');
    open.href = info.bookUrl;
    if (!cnoIsIos()) open.target = '_blank'; // iPhone: same tab, so the book's app opens
    open.rel = 'noopener';
    open.title = `Open this bet at ${cnoSlipBookDisplay(info.book)}`;
    open.appendChild(lhEl('span', '', lhBookCode(info.book)));
    open.insertAdjacentHTML('beforeend', CNO_SLIP_OPEN_SVG);
    headRight.appendChild(open);
  } else {
    headRight.appendChild(lhEl('span', 'lh-card-book', lhBookCode(info.book)));
  }
  top.appendChild(headRow);
  sheet.appendChild(top);
  lhPullToClose(top, () => sheet, () => true, lhCloseActions);

  // ---- Odds and profit boost (change them and the numbers follow) ----
  const inputs = lhEl('div', 'lh-pair');
  const oddsIn = lhInput(info.odds.odds, { placeholder: '-110' });
  oddsIn.dataset.lhCalc = '1';
  const boostIn = lhInput('', { placeholder: '0%' });
  boostIn.autocomplete = 'off';
  boostIn.dataset.lhCalc = '1';
  // Books priced in % (exchanges): a % box next to the odds; typing either one updates the other
  let pctIn = null;
  if (typeof lhIsPctBook === 'function' && lhIsPctBook(info.book) && typeof americanToPercentage === 'function') {
    const start = americanToPercentage(info.odds.odds);
    pctIn = lhInput(start ? `${parseFloat(start)}` : '', { mode: 'decimal', placeholder: '50' });
    pctIn.classList.add('lh-pct-in');
    const oddsRow = lhEl('div', 'lh-in-row lh-odds-pct-row');
    oddsRow.appendChild(oddsIn);
    oddsRow.appendChild(pctIn);
    oddsRow.appendChild(lhEl('span', 'lh-pct-sign', '%'));
    inputs.appendChild(lhField('Odds', oddsRow));
  } else inputs.appendChild(lhField('Odds', oddsIn));
  // Promo: Profit boost / Odds Surge / Full wager boost / Free bet / Risk-free / Bet & Get / Win & Get
  // (the same choices and math as the EV Bet Slip: cnoPromoApply)
  const promoSel = lhEl('select', 'lh-in lh-promo-sel');
  CNO_PROMO_OPTS.forEach(([v, t]) => { const o = lhEl('option', '', t); o.value = v; promoSel.appendChild(o); });
  const promoBox = lhClearable(boostIn);
  const promoRow = lhEl('div', 'lh-in-row lh-promo-row');
  promoRow.appendChild(promoSel);
  promoRow.appendChild(promoBox);
  const promoExtra = lhEl('span', 'lh-promo-extra');
  promoRow.appendChild(promoExtra);
  const promoField = lhField('Promo', promoRow);
  inputs.appendChild(promoField);
  sheet.appendChild(inputs);
  let promo = 'boost';
  const promoVals = {}; // what's typed for each promo
  const promoUi = () => {
    boostIn.value = promoVals[promo] || '';
    boostIn.placeholder = cnoPromoPlaceholder(promo);
    promoBox.hidden = promo === 'free';
    promoExtra.replaceChildren(...(promo === 'free' ? [] : cnoPromoExtras(promo, boostIn, () => draw())));
    if (promoBox.lhSync) promoBox.lhSync();
  };
  // The desktop calc popup on the promo pages: the promo already filled in
  if (preset && preset.promo) {
    promo = preset.promo;
    promoSel.value = promo;
    const pv = cnoPromoEval(promo, preset.value);
    if (isFinite(pv) && pv !== 0) promoVals[promo] = cnoPromoFmt(promo, pv);
  }
  promoUi();
  promoSel.addEventListener('change', () => {
    promoVals[promo] = boostIn.value;
    promo = promoSel.value;
    promoUi();
    draw();
  });
  // Leaving the box: "70%*35%" or ".245" shows as "24.5%", a surge as "+100"
  boostIn.addEventListener('change', () => {
    const v = cnoPromoEval(promo, boostIn.value);
    if (isFinite(v)) boostIn.value = cnoPromoFmt(promo, v);
    promoVals[promo] = boostIn.value;
    if (promoBox.lhSync) promoBox.lhSync();
    draw();
  });

  // ---- CNO and your sharps side by side, then Kelly and bet size ----
  const cmp = lhEl('div', 'lh-evcmp');
  const cmpRow = (name, sub, cls) => {
    const tr = lhEl('div', `lh-evcmp-row${cls ? ` ${cls}` : ''}`);
    const who = lhEl('div', 'lh-evcmp-who');
    who.appendChild(lhEl('div', 'lh-evcmp-name', name));
    const subEl = lhEl('div', 'lh-evcmp-sub', sub || '');
    who.appendChild(subEl);
    const fair = lhEl('div', 'lh-evcmp-num', '—');
    const ev = lhEl('div', 'lh-evcmp-num lh-evcmp-ev', '—');
    const qk = lhEl('div', 'lh-evcmp-num lh-evcmp-qk', '—'); // desktop calc popup only (content.css)
    tr.appendChild(who); tr.appendChild(fair); tr.appendChild(ev); tr.appendChild(qk);
    cmp.appendChild(tr);
    return { tr, who, name: who.firstChild, sub: subEl, fair, ev, qk };
  };
  const head = lhEl('div', 'lh-evcmp-row lh-evcmp-head');
  // Devig method: CNO's to start (and again next time this opens); another one works out CNO's row
  // (CNO's fair odds for that method; probit from the line rebuilt from CNO's rows) and your sharps' row again
  let meth = '';
  let cnoMeth = null; // CNO's row with another method: { loading } / { ok, p, flag, why } / { failed, why }
  const cnoKey = cnoCnoPageMethod(info.eventLink && info.eventLink.href).key;
  const methCno = () => { if (!meth) return ''; const k = meth === 'shin' ? 'additive' : meth; return k === cnoKey ? '' : k; };
  const hasSharps = !!(info.calc && typeof cnoSharpRowInfo === 'function' && cnoSharpRowInfo(info.calc));
  const methCell = lhEl('div', 'lh-evcmp-meth');
  methCell.appendChild(cnoMethodSelect(hasSharps ? 'sharp' : 'cno', cnoKey, '', (v) => {
    meth = v;
    cnoMeth = null;
    const mc = methCno();
    const own = info.eventLink ? cnoCnoMethodOfUrl(info.eventLink.href) : null;
    if (mc && info.eventLink && !(own && own.key === mc)) {
      cnoMeth = { loading: true };
      cnoCnoFairFor(info.eventLink.href, mc).then(r => {
        if (meth !== v || !wrap.isConnected) return;
        cnoMeth = r && r.ok ? r : { failed: true, why: r && r.why };
        draw();
      });
    }
    if (sharps && sharps.setMethod) sharps.setMethod(v);
    draw();
  }));
  head.appendChild(methCell);
  head.appendChild(lhEl('div', 'lh-evcmp-num', 'Fair'));
  const evHead = lhEl('div', 'lh-evcmp-num', 'EV');
  head.appendChild(evHead);
  head.appendChild(lhEl('div', 'lh-evcmp-num lh-evcmp-qk', 'QK'));
  cmp.appendChild(head);
  const cnoRow = cmpRow('CNO', '');
  sheet.appendChild(cmp);
  const warn = lhEl('div', 'lh-evcmp-warn');
  warn.hidden = true;
  sheet.appendChild(warn);

  const tiles = lhEl('div', 'lh-bet-tiles lh-bet-tiles-2');
  const tile = (label) => {
    const t = lhEl('div', 'lh-bet-tile');
    t.appendChild(lhEl('div', 'lh-bet-tile-label', label));
    const v = lhEl('div', 'lh-bet-tile-value', '—');
    t.appendChild(v);
    const sub = lhEl('div', 'lh-bet-tile-sub');
    t.appendChild(sub);
    tiles.appendChild(t);
    return { t, v, sub, label: t.firstChild };
  };
  const tQk = tile('Quarter Kelly'), tSize = tile('Bet size');
  let sizeFrom = 'auto';
  let curSh = null; // the sharps' numbers when the Bet size tile is on them (Copy for Discord follows it)
  const swapBtn = lhEl('button', 'lh-size-swap', '⇄');
  swapBtn.type = 'button';
  swapBtn.title = 'Bet size from CNO or from your sharps';
  swapBtn.hidden = true;
  swapBtn.addEventListener('click', (e) => { e.stopPropagation(); sizeFrom = tSize.label.textContent.includes('CNO') ? 'sharp' : 'cno'; draw(); });
  tSize.t.appendChild(swapBtn);
  // Bet size: the eye hides the dollar amount (the same setting as the desktop and slip eye)
  const sizeAmt = lhEl('span', 'lh-betsize-amt', '—');
  const eye = lhEl('button', 'lh-betsize-eye');
  eye.type = 'button';
  tSize.v.replaceChildren(sizeAmt, eye);
  eye.addEventListener('click', (e) => {
    e.stopPropagation();
    cnoSharpShowBetSize = !cnoSharpShowBetSize;
    try { chrome.storage.local.set({ [CNO_SHARP_SHOW_BETSIZE_KEY]: cnoSharpShowBetSize }); } catch (err) { /* ignore */ }
    draw();
  });
  sheet.appendChild(tiles);

  // CNO's fair odds, with the devig method picked
  const cnoFairNow = () => (cnoMeth && cnoMeth.ok ? (cnoProbabilityToAmerican(cnoMeth.p) || info.fair) : info.fair);
  const calc = () => {
    const d = cnoSlipDec(String(oddsIn.value).trim());
    const fd = cnoMeth && cnoMeth.ok ? 1 / cnoMeth.p : cnoSlipDec(info.fair);
    const pa = cnoPromoApply(d, promo, boostIn.value);
    const p = fd ? 1 / fd : NaN;
    const pe = cnoPromoEv(p, pa.bd, promo, pa.conv);
    return { d, bd: pa.bd, boost: pa.boost, conv: pa.conv, val: pa.val, promo, p, ev: pe.ev, kellyFull: pe.kellyFull, odds: String(oddsIn.value).trim(),
      boostedAm: d && pa.bd > 1 && Math.abs(pa.bd - d) > 1e-9 ? cnoSlipAmerican(pa.bd) : '' };
  };
  const evText = (ev, promoNow) => (!isFinite(ev) ? '—' : (promoNow === 'free' ? `${(ev * 100).toFixed(1)}%` : cnoFmtPct(ev, true)));
  const evClass = (el, ev, promoNow) => {
    el.classList.toggle('lh-pos-text', promoNow !== 'free' && ev > 0);
    el.classList.toggle('lh-neg-text', promoNow !== 'free' && ev < 0);
  };
  let sharps = null; // the Sharps row (below), where one of your sharp sets covers this bet
  const draw = () => {
    const c = calc();
    evHead.textContent = c.promo === 'free' ? 'Kept' : 'EV';
    cnoRow.fair.textContent = cnoFairNow() || '—';
    // With your sharps the dropdown names their method ("Probit"), so CNO's row says what it uses
    const mcNow = methCno();
    cnoRow.sub.textContent = (hasSharps && mcNow ? `${cnoMethodLabel(mcNow, 'cno')} · ` : '') + (isFinite(c.p) ? `${(c.p * 100).toFixed(1)}% to hit` : '');
    // Another method: loading, or a tag when it couldn't be used ("WC": probit on worst-case)
    if (cnoMeth && cnoMeth.loading) cnoRow.sub.appendChild(lhMethTag('…', ''));
    else if (cnoMeth && cnoMeth.flag) cnoRow.sub.appendChild(lhMethTag(cnoMeth.flag, cnoMeth.why || ''));
    else if (cnoMeth && cnoMeth.failed) cnoRow.sub.appendChild(lhMethTag(cnoMethodShort(cnoKey, 'cno'), `Couldn't read CNO's ${cnoMethodLabel(methCno(), 'cno')} fair odds${cnoMeth.why ? ` (${cnoMeth.why})` : ''}, so this uses CNO's fair odds as listed.`));
    cnoRow.ev.textContent = evText(c.ev, c.promo);
    evClass(cnoRow.ev, c.ev, c.promo);
    { const km = (cnoSlipKelly || { mult: 0.25 }).mult; const u = c.kellyFull * km; cnoRow.qk.textContent = u > 0 ? `${u.toFixed(u < 0.1 ? 3 : 2)}u` : '—'; cnoRow.qk.dataset.label = typeof cnoKellyLabel === 'function' ? cnoKellyLabel(km) : 'Quarter Kelly'; }
    const sh = sharps ? sharps.draw(c) : null; // { ev, kellyFull } when the sharps priced it
    // Kelly from your sharps when they priced it, else from CNO
    // Kelly / bet size from your sharps when they priced it, else CNO; the bet size tile swaps them
    const haveSh = !!(sh && isFinite(sh.ev));
    const src = haveSh && sizeFrom !== 'cno' ? sh : c;
    tSize.label.textContent = `Bet size (${src === c ? 'CNO' : 'sharps'})`;
    curSh = src === c ? null : sh;
    swapBtn.hidden = !haveSh;
    const k = cnoSlipKelly || { mult: 0.25, bankroll: null };
    const units = src.kellyFull * k.mult;
    tQk.label.textContent = typeof cnoKellyLabel === 'function' ? cnoKellyLabel(k.mult) : 'Quarter Kelly';
    tQk.v.textContent = units > 0 ? `${units.toFixed(units < 0.1 ? 3 : 2)}u` : (c.promo === 'free' ? 'n/a' : 'No bet');
    tQk.sub.textContent = units > 0 ? (src === c ? 'from CNO' : 'from your sharps') : '';
    const show = typeof cnoSharpShowBetSize === 'undefined' || cnoSharpShowBetSize;
    sizeAmt.textContent = units > 0 && k.bankroll > 0 ? (show ? cnoFmtMoney(units / 100 * k.bankroll).replace(/\.\d+$/, '') : '$—') : '—';
    eye.innerHTML = show ? CNO_SHARP_ICON_EYE : CNO_SHARP_ICON_EYE_OFF;
    eye.title = show ? 'Hide bet size' : 'Show bet size';
    eye.setAttribute('aria-label', eye.title);
    eye.hidden = !(units > 0 && k.bankroll > 0);
    tSize.sub.textContent = k.bankroll > 0 ? '' : 'Set your Kelly bankroll on CNO’s Settings page';
    // CNO and your sharps disagree on whether it's a good bet
    const both = sh && isFinite(sh.ev) && isFinite(c.ev) && c.promo !== 'free';
    const differ = both && Math.sign(Math.round(sh.ev * 1000)) !== Math.sign(Math.round(c.ev * 1000)) && (sh.ev > 0 || c.ev > 0);
    warn.hidden = !differ;
    if (differ) warn.textContent = c.ev > 0 ? 'CNO says +EV, your sharps don’t.' : 'Your sharps say +EV, CNO doesn’t.';
  };
  oddsIn.addEventListener('input', () => {
    if (pctIn && document.activeElement !== pctIn) { const p = americanToPercentage(String(oddsIn.value).trim()); pctIn.value = p ? `${parseFloat(p)}` : ''; }
    draw();
  });
  if (pctIn) pctIn.addEventListener('input', () => {
    const am = typeof percentageToAmerican === 'function' ? percentageToAmerican(String(pctIn.value).replace('%', '').trim()) : null;
    if (am) { oddsIn.value = am; draw(); }
  });
  boostIn.addEventListener('input', draw);
  sharps = lhSharpsRow(cmp, cmpRow, info, calc, draw);
  draw();
  // Your Kelly settings come from CNO's Settings page: redraw once they're in
  let tries = 0;
  const waitKelly = setInterval(() => { draw(); if (++tries > 8 || !wrap.isConnected) clearInterval(waitKelly); }, 400);

  const act = (label, icon, fn, cls, keepOpen) => {
    const b = lhEl('button', `lh-sheet-btn${cls ? ` ${cls}` : ''}`);
    b.type = 'button';
    b.innerHTML = `<span class="lh-sheet-ico">${icon}</span>`;
    b.appendChild(lhEl('span', 'lh-sheet-btn-text', label));
    b.addEventListener('click', (e) => { e.stopPropagation(); if (!keepOpen) lhCloseActions(); fn(b); });
    return b;
  };
  const ico = (svg, size) => svg.replace(/width="\d+" height="\d+"/, `width="${size}" height="${size}"`);

  // The Devigger link with the odds and boost typed here
  const devigUrl = (sharpBase) => {
    const base = sharpBase || (info.calc && typeof getCalcRowDeviggerUrl === 'function' ? getCalcRowDeviggerUrl(info.calc) : null);
    if (!base) return null;
    try {
      const u = new URL(base);
      const c = calc();
      const mc = methCno();
      if (mc && !sharpBase) {
        // CNO's fair odds with another method: the worked-out price, the method in the comment and
        // the link (the NSL Devigger shows it; CNO's ticks it, probit it skips)
        if (cnoMeth && cnoMeth.ok) {
          const lo = u.searchParams.get('LegOdds') || '';
          const cm = lo.split('//').slice(1).join('//').trim();
          u.searchParams.set('LegOdds', `${cnoExactAmerican(cnoMeth.p)}     // ${[cm, cnoMethodLabel(mc, 'cno').replace(/\*/g, '')].filter(Boolean).join(' | ')}`);
        }
        u.searchParams.set('DevigMethod', mc);
      }
      // Risk-free / Bet & Get: "#=120;r=.7x" / "#=120;n=.245x"; Odds Surge, full wager boost and
      // Win & Get: the boosted odds
      if (c.d) {
        const o = c.odds.replace('+', '');
        if ((c.promo === 'risk' || c.promo === 'betget') && c.conv > 0) u.searchParams.set('FinalOdds', `#=${o};${c.promo === 'risk' ? 'r' : 'n'}=${cnoPromoX(c.conv)}x`);
        else if (c.boostedAm && c.promo !== 'boost') u.searchParams.set('FinalOdds', c.boostedAm.replace('+', ''));
        else u.searchParams.set('FinalOdds', o);
        // CNO's Devigger can't take Win & Get (it gets the boosted odds) or a free bet: the NSL
        // Devigger gets them as "#=800;w=.2x" and promo=free
        if (c.promo === 'winget' && c.val > 0) u.searchParams.set('NslFinalOdds', `#=${o};w=${cnoPromoX(c.val / 100)}x`);
        if (c.promo === 'free') u.searchParams.set('NslPromo', 'free');
      }
      ['Boost_Bool', 'Boost_Text', 'Boost_Type'].forEach(k => u.searchParams.delete(k));
      if (c.promo === 'boost' && c.boost > 0) { u.searchParams.set('Boost_Bool', '1'); u.searchParams.set('Boost_Text', String(c.boost)); u.searchParams.set('Boost_Type', '0'); }
      return u.toString().replace(/%25/g, '_PCT_');
    } catch (e) { return base; }
  };

  // ---- Main actions ----
  const main = lhEl('div', 'lh-bet-main');
  if (info.lineId && (typeof cnoSlipOnPage !== 'function' || cnoSlipOnPage())) {
    const inSlip = cnoSlipHas(info.lineId);
    main.appendChild(act(inSlip ? 'Remove from slip' : 'Add to slip', inSlip ? CNO_SLIP_REMOVE_SVG : CNO_SLIP_PLUS_SVG, () => {
      // Add with the odds typed here
      if (!inSlip) {
        const leg = cnoSlipLegFromRow(row);
        const c = calc();
        if (leg && c.d) leg.odds = c.odds.startsWith('-') || c.odds.startsWith('+') ? c.odds : `+${c.odds}`;
        if (leg) { cnoSlipToggle(leg); return; }
      }
      lhToggleSlip(row);
    }, inSlip ? 'lh-sheet-warn' : 'lh-sheet-primary'));
  }
  if (devigUrl()) main.appendChild(act('Devigger', cnoIconSvg('devig', 18), () => { const u = devigUrl(); if (u) window.open(u, '_blank', 'noopener'); }, '', true));
  sheet.appendChild(main);

  // ---- This line's odds by book ----
  if (info.eventLink) {
    const box = lhEl('div', 'lh-bet-mkt');
    box.appendChild(lhMktLabel(info.eventLink));
    const body = lhEl('div', 'cno-sharp-loading', 'Loading odds…');
    box.appendChild(body);
    sheet.appendChild(box);
    const load = (fresh) => {
      body.replaceChildren(document.createTextNode('Loading odds…'));
      cnoMarketOdds(info.eventLink.href, info.book, fresh, 'sheet').then(d => {
        if (!box.isConnected) return;
        box.replaceChildren(lhMktLabel(info.eventLink), cnoMarketOddsView(d, { limit: 5, fv: true, onRefresh: () => load(true) }));
      }).catch(err => { if (box.isConnected) body.replaceChildren(cnoMarketOddsError(err, () => load(true))); });
    };
    load(false);
  }

  // ---- Smaller actions ----
  const more = lhEl('div', 'lh-bet-more');
  const injOn = typeof userSettings === 'undefined' || userSettings.enableInjuryBadges !== false;
  if (injOn && CNO_INJURY_LEAGUES.includes(info.league.toUpperCase())) {
    more.appendChild(act('Team Injuries', ico(CNO_INJURY_ICON_SVG, 16), () => {
      cnoOpenInjuryPopup(card || row, row, info.league.toUpperCase());
      // Tie it to the row, not the card: the cards are redrawn when the results change
      if (typeof cnoInjuryPopup !== 'undefined' && cnoInjuryPopup) cnoInjuryPopup._anchor = row;
    }, 'lh-sheet-small', true));
  }
  const player = info.badge ? (info.badge.dataset.cnoName || '').trim() : '';
  if (player) {
    more.appendChild(act('Injury Status', cnoIconSvg('search', 16), () => {
      window.open(`https://www.google.com/search?q=${encodeURIComponent(`will ${player} play today?`)}`, '_blank', 'noopener');
    }, 'lh-sheet-small', true));
  }
  if (typeof cnoCalcShareText === 'function') {
    more.appendChild(cnoDiscordCopyHold(act(cnoDiscordCopyLabel(), cnoIconSvg('discord', 16), (btn) => {
      const c = calc();
      // The Bet size tile's swap decides whose numbers go out: your sharps' or CNO's
      const sh = curSh && isFinite(curSh.ev) && curSh.fair > 0 && curSh.fair < 1 ? curSh : null;
      const evNow = sh ? sh.ev : c.ev;
      const promoData = c.promo === 'free' ? { promoType: 'Free Bet', promoEv: String(evNow * 100) }
        : c.promo === 'risk' ? { promoType: 'Risk Free Bet', promoEv: String(evNow * 100), reward: `$100 (${cnoPromoFmt('risk', c.conv * 100)})` }
        : c.promo === 'betget' && c.conv > 0 ? { promoType: 'Bet & Get', promoEv: String(evNow * 100), promoDetail: `using ${cnoPromoFmt('betget', c.conv * 100)} reward` }
        : c.boostedAm && c.promo !== 'boost' ? { boostedOdds: c.boostedAm, promoKey: c.promo, promoVal: c.val,
            boostNote: c.promo === 'winget' ? `**using ${cnoPromoFmt('winget', c.val)} reward*` : '' } : {};
      // Another method on CNO's fair odds: "CNO LW-Probit" in the copy
      const mc = methCno();
      const named = (fn) => (mc && typeof cnoWithAbbr === 'function' ? cnoWithAbbr(cnoMethodAbbrFor(mc), fn) : fn());
      const text = cnoDiscordFit(() => named(() => cnoCalcShareText(Object.assign({
        fairOdds: sh ? (cnoProbabilityToAmerican(sh.fair) || cnoFairNow()) : cnoFairNow(), fairPct: sh ? sh.fair : (cnoMeth && cnoMeth.ok ? cnoMeth.p : undefined),
        fvLabel: sh ? 'Sharps' : '', cnoFair: sh ? cnoFairNow() : '',
        finalOdds: c.odds, boostVal: c.boost > 0 ? String(c.boost) : '', deviggerUrl: (sh && sh.deviggerUrl ? devigUrl(sh.deviggerUrl) : devigUrl()) || '',
        event: info.event, market: info.market, betName: info.betName, dateText: info.dateRaw,
        book: cnoSlipBookDisplay(info.book), betUrl: info.bookUrl || '', sport: info.sport, league: info.league
      }, promoData))));
      const label = btn.querySelector('.lh-sheet-btn-text');
      const done = (ok) => { label.textContent = ok ? 'Copied ✓' : 'Copy failed'; setTimeout(() => { if (label.isConnected) label.textContent = cnoDiscordCopyLabel(); }, 1600); };
      if (!text) { done(false); return; }
      try { navigator.clipboard.writeText(text).then(() => { done(true); cnoOpenDiscordChannel(); }, () => done(false)); } catch (err) { done(false); }
    }, 'lh-sheet-small', true)));
  }
  if (more.childNodes.length) sheet.appendChild(more);

  // ---- Filter to this ----
  const filters = [];
  if (info.eventLink && document.querySelector('[id$="TextBoxEventNameContains"]')) filters.push(['Event', () => applyEventFilter(getCleanEventText(info.eventLink))]);
  if (info.market && document.querySelector('[id$="TextBoxMarketNameContains"]')) filters.push(['Market', () => setTextFilterAndUpdate('TextBoxMarketNameContains', `"${info.market}"`)]);
  if (info.betName && document.querySelector('[id$="TextBoxBetNameContains"]')) filters.push(['Name', () => setTextFilterAndUpdate('TextBoxBetNameContains', `"${extractBetNameForFilter(info.betName)}"`)]);
  if (info.league && document.querySelector('[id$="DropDownListLeague"]')) filters.push(['League', () => applyDropdownFilter('DropDownListLeague', 'League', info.league)]);
  if (info.book && (document.querySelector('[id$="DropDownListSportsbookSite_All"]') || document.querySelector('[id$="DropDownListSportsbookSite_NonDFS"]'))) filters.push(['Sportsbook', () => applySportsbookFilter(info.book)]);
  if (filters.length) {
    sheet.appendChild(lhEl('div', 'lh-sheet-label', 'Filter to this'));
    const chips = lhEl('div', 'lh-sheet-chips');
    filters.forEach(([label, fn]) => chips.appendChild(act(label, LH_ICONS.filter, fn, 'lh-sheet-chip')));
    sheet.appendChild(chips);
  }
  lhExcludeThis(sheet, { eventLink: info.eventLink, market: info.market, betName: info.betName, league: info.league }, act);

  document.body.appendChild(wrap);
  lhFitToScreen(wrap);
  requestAnimationFrame(() => wrap.classList.add('lh-open'));
}

// ====================================================
// PHONE LAYOUT: FILTERS (Positive EV)
// A row of chips above the cards shows the filters in use; tapping it opens the filter sheet.
// The sheet has its own controls: they're filled from CNO's (hidden) filter panel when it opens,
// and copied back to it on Update / Save, so CNO's panel and the extension's filter code still
// do the real work (saved filters, injured players, Refine: Leagues, ...).
// ====================================================

// A filter box by the end of its id. Remembered (see cnoQueryAllCached): a box that isn't on this
// page (the hedge boxes on Positive EV) was otherwise searched for across the whole page every pass.
const lhFCache = new Map();
function lhF(suffix) {
  const hit = lhFCache.get(suffix);
  if (hit && (hit.el ? hit.el.isConnected : hit.epoch === cnoScanEpoch && hit.gen === cnoQGen)) return hit.el;
  const c = getFilterAccordionContainer();
  const el = (c && c.querySelector(`[id$="${suffix}"]`)) || document.querySelector(`[id$="${suffix}"]`);
  lhFCache.set(suffix, { el, epoch: cnoScanEpoch, gen: cnoQGen });
  return el;
}
function lhBookSelect() { return lhF('DropDownListSportsbookSite_All') || lhF('DropDownListSportsbookSite_NonDFS'); }
function lhSelText(sel) { return sel && sel.selectedIndex >= 0 ? sel.options[sel.selectedIndex].text.trim() : ''; }
function lhIsAll(sel) { return !sel || sel.selectedIndex <= 0 || /^all$/i.test(lhSelText(sel)); }

// The user's own text (not the injured-player / Top 25 names the extension adds for an Update)
function lhRawText(suffix) {
  const el = lhF(suffix);
  if (!el) return '';
  if (suffix === 'TextBoxBetNameContains' && document.querySelector('#cno-injured-only-cb:checked')) {
    const raw = sessionStorage.getItem(BET_CONTAINS_STORAGE_KEY);
    if (raw !== null) return raw;
  }
  if (suffix === 'TextBoxEventNameContains' && document.querySelector('#cno-top25-cb:checked')) {
    const raw = sessionStorage.getItem(AP_TOP25_STORAGE_KEY);
    if (raw !== null) return raw;
  }
  return el.value;
}

// ---------- chips row ----------

function lhActiveFilters() {
  // { text, key }: key is the filter sheet field the chip opens at (and what Remove clears)
  const out = [];
  const add = (text, key, fixed) => out.push({ text, key, fixed });
  const book = lhBookSelect();
  // The sportsbook always shows first (tap to pick); the hedge books second: always on Low Hold,
  // elsewhere once some are picked
  // A game's odds: its market and sub-market (tap to pick another)
  if (typeof lhGamePage === 'function' && lhGamePage()) {
    const mk = lhGameId('DropDownListMarket'), sub = lhGameId('DropDownListSubMarket');
    if (mk && mk.selectedIndex >= 0) out.push({ text: `${mk.options[mk.selectedIndex].text.trim()} ▾`, key: 'gmarket', fixed: true, keep: true });
    if (sub && sub.options.length > 1 && sub.selectedIndex >= 0) out.push({ text: `${sub.options[sub.selectedIndex].text.trim()} ▾`, key: 'gsub', fixed: true, keep: true });
  }
  // Game Odds list: League / Sport and Event / team always show (tap to pick or search)
  const gamesList = typeof lhGamesListPage === 'function' && lhGamesListPage();
  if (gamesList) {
    const lg = lhF('DropDownListLeague'), sp = lhF('DropDownListSport');
    const lsText = lg && !lhIsAll(lg) ? lhShortLeague(lhSelText(lg)) : sp && !lhIsAll(sp) ? lhSelText(sp) : 'All sports';
    out.push({ text: `${lsText} ▾`, key: 'leagueSport', fixed: true, keep: true });
    const evq = lhRawText('TextBoxEventNameContains');
    out.push({ text: evq ? `Event: ${evq}` : 'Event / team 🔍', key: 'eventSearch', fixed: true, keep: true });
  }
  // Odds Boost: the boost first, always (tap to change; can't be removed)
  const boostNow = typeof lhBoostNow === 'function' ? lhBoostNow() : null;
  if (boostNow) out.push({ text: lhBoostText(boostNow.type, boostNow.value), key: 'boost', fixed: true, keep: true });
  // Odds Boost and Risk Free need one book picked (CNO won't run them on All)
  const needsBook = typeof lhHedgePage === 'function' && /^(odds-boost|risk-free-bet)$/.test(lhHedgePage() || '');
  if (book && needsBook && lhIsAll(book)) out.push({ text: 'Pick a book \u25be', key: 'book', fixed: true, keep: true });
  else if (book) add(`Books: ${!lhIsAll(book) ? lhBookCode(lhSelText(book)) : 'All'}`, 'book', true);
  const lowHold = typeof lhHedgePage === 'function' && lhHedgePage() === 'low-hold';
  const hedgeSel = typeof lhHedgeSelection === 'function' ? lhHedgeSelection() : null;
  if (lowHold || (hedgeSel && hedgeSel.length)) add(lhHedgeChipText(hedgeSel), 'hedge', true);
  const league = lhF('DropDownListLeague'), sport = lhF('DropDownListSport');
  if (gamesList) { /* shown first, above */ }
  else if (league && !lhIsAll(league)) add(lhShortLeague(lhSelText(league)), 'leagueSport');
  else if (sport && !lhIsAll(sport)) add(lhSelText(sport), 'leagueSport');
  if (typeof cnoMultiLeagueSelection !== 'undefined' && cnoMultiLeagueSelection && lhIsAll(league)) {
    add(cnoMultiLeagueSelection.length <= 2 ? cnoMultiLeagueSelection.map(lhShortLeague).join(', ') : `${cnoMultiLeagueSelection.length} leagues`, 'refine');
  }
  const lo = (lhF('TextBoxMinimumOdds') || {}).value, hi = (lhF('TextBoxMaximumOdds') || {}).value;
  if (lo && hi) add(`${lo} to ${hi}`, 'odds');
  else if (lo) add(`Odds ≥ ${lo}`, 'odds');
  else if (hi) add(`Odds ≤ ${hi}`, 'odds');
  const hrs = (lhF('TextBoxMaximumDateHours') || {}).value;
  if (hrs) add(`≤ ${hrs}h`, 'hours');
  const ev = lhRawText('TextBoxEventNameContains');
  if (ev && !gamesList) add(`Event: ${ev}`, 'event');
  const mk = lhRawText('TextBoxMarketNameContains');
  if (mk) add(`Market: ${mk}`, 'market');
  const bn = lhRawText('TextBoxBetNameContains');
  if (bn) add(`Bet: ${bn}`, 'bet');
  if ((lhF('CheckBoxIsMain') || {}).checked) add('Mainlines', 'main');
  if ((lhF('CheckBoxIsLive') || {}).checked) add('Live', 'live');
  if ((lhF('CheckBoxAllowSameBookHedge') || {}).checked) add('Same book hedge', 'sameBook');
  const hedgeMain = lhF('CheckBoxHedgeBook_IsMain');
  if (hedgeMain && !hedgeMain.checked && !hedgeMain.disabled) add('Hedge: any line', 'hedgeMain');
  // (Excl. player unders has no chip: the note above the cards says how many rows it hides)
  if (document.querySelector('#cno-top25-cb:checked') && lhTop25League()) add('AP Top 25', 'top25');
  if (document.querySelector('#cno-exclude-injured-cb:checked')) add('Injured excluded', 'injured');
  if (document.querySelector('#cno-injured-only-cb:checked')) add('Injured only', 'injured');
  const minEv = parseFloat(String((lhF('TextBoxMinimumEVPercentage') || {}).value || '').replace('%', ''));
  if (minEv > 0) add(`EV ≥ ${minEv}%`, 'minEv');
  const liq = (lhF('TextBoxMinimumLiquidity') || {}).value;
  if (liq) add(`Liq ≥ $${liq}`, 'minLiq');
  return out;
}

function lhSyncFilterChips() {
  const bar = document.getElementById('lh-topbar');
  if (!bar) return;
  let row = document.getElementById('lh-filter-chips');
  if (!row || row.parentNode !== bar) {
    if (row) row.remove();
    row = lhEl('div');
    row.id = 'lh-filter-chips';
    bar.appendChild(row); // the second row, under ☰ · page name · ↻
    row.dataset.sig = '';
  }
  const nameEl = bar.querySelector('.lh-topbar-name');
  if (nameEl) { const t = lhPageTitle(); if (nameEl.textContent !== t) nameEl.textContent = t; }
  const list = lhActiveFilters();
  const sig = list.map(c => `${c.key}:${c.text}`).join('|');
  if (row.dataset.sig === sig && row.childNodes.length) return;
  row.dataset.sig = sig;
  row.replaceChildren();
  // Game Odds sideways: the name row is hidden to save height, so ☰ and ↻ ride in this row
  const landMenu = lhEl('button', 'lh-iconbtn lh-land-only lh-land-menu');
  landMenu.type = 'button';
  landMenu.setAttribute('aria-label', 'Menu');
  landMenu.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';
  landMenu.addEventListener('click', lhOpenNav);
  row.appendChild(landMenu);
  const main = lhEl('button', 'lh-chip lh-chip-main');
  main.type = 'button';
  main.innerHTML = LH_ICONS.filter;
  main.appendChild(lhEl('span', '', 'Filters'));
  if (list.length) main.appendChild(lhEl('span', 'lh-chip-count', String(list.length)));
  main.addEventListener('click', () => lhOpenFilters());
  // Long-press: your saved filters
  lhLongPress(main, () => openApplyFilterModal(getFilterAccordionContainer() || document));
  row.appendChild(main);
  list.forEach(c => {
    const chip = lhEl('button', 'lh-chip', c.text);
    chip.type = 'button';
    // Tap: Sportsbook and League / Sport pick from a short list; the others open the filter sheet there
    chip.addEventListener('click', () => {
      if (lhMenuChip === chip && Date.now() - lhMenuChipShut < 1500) { lhMenuChipShut = 0; lhMenuChip = null; return; }
      lhMenuChip = chip;
      if (c.key === 'book' || c.key === 'leagueSport') lhChipPicker(chip, c.key);
      else if (c.key === 'hedge') lhHedgePicker(chip);
      else if (c.key === 'boost') lhBoostPicker(chip);
      else if (c.key === 'eventSearch') lhEventSearch(chip);
      else if (c.key === 'gmarket') lhGameSelectPicker(chip, lhGameId('DropDownListMarket'), 'Market');
      else if (c.key === 'gsub') lhGameSelectPicker(chip, lhGameId('DropDownListSubMarket'), 'Sub-market');
      else lhOpenFilters(false, c.key);
    });
    // Long-press: remove it (with Undo); a chip that always shows goes back to All
    lhLongPress(chip, () => { if (!c.keep && !(c.fixed && / All$/.test(c.text))) lhRemoveFilter(c); });
    if (c.fixed) chip.classList.add('lh-chip-fixed');
    if (c.key === 'boost') chip.classList.add('lh-chip-boost');
    row.appendChild(chip);
  });
  const landRf = lhEl('button', 'lh-iconbtn lh-land-only lh-land-refresh');
  landRf.type = 'button';
  landRf.setAttribute('aria-label', 'Refresh');
  landRf.innerHTML = CNO_SLIP_REFRESH_SVG.replace(/width="14" height="14"/, 'width="18" height="18"');
  landRf.addEventListener('click', lhRefreshResults);
  row.appendChild(landRf);
}

// ---------- the filter sheet ----------

let lhFilterForm = null; // the open sheet's controls

function lhCloseFilters() {
  const s = document.getElementById('lh-filters');
  lhFilterForm = null;
  if (!s) return;
  s.classList.remove('lh-open');
  s.id = '';
  setTimeout(() => s.remove(), 180);
}
try {
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && document.getElementById('lh-filters') && !document.querySelector('#cno-save-filter-modal, #cno-apply-filter-modal')) lhCloseFilters();
});
} catch (e) { if (typeof cnoDiag !== 'undefined') cnoDiag.note('mobile:910', e); }

// Close the sheet whenever CNO starts an Update (ours, a saved filter, a "Filter to this"...)
try {
(function lhCloseFiltersOnUpdate() {
  let hooked = false;
  const hook = () => {
    if (hooked) return;
    try {
      if (typeof Sys === 'undefined' || !Sys.WebForms) return;
      Sys.WebForms.PageRequestManager.getInstance().add_beginRequest(() => lhCloseFilters());
      hooked = true;
    } catch (e) { /* ignore */ }
  };
  hook();
  document.addEventListener('lh-cno-begin', () => lhCloseFilters());
  document.addEventListener('click', (e) => {
    hook();
    if (e.target && e.target.closest && e.target.closest('[id*="ButtonUpdate"]')) lhCloseFilters();
  }, true);
})();
} catch (e) { if (typeof cnoDiag !== 'undefined') cnoDiag.note('mobile:915', e); }

function lhInput(value, opts = {}) {
  const i = lhEl('input', 'lh-in');
  i.type = 'text';
  i.value = value || '';
  if (opts.mode) i.inputMode = opts.mode;
  if (opts.placeholder) i.placeholder = opts.placeholder;
  i.autocomplete = 'off';
  i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); lhFiltersUpdate(); } });
  return i;
}
// Text box with a small ✕ that clears it (shown only when there's text)
function lhClearable(input) {
  const w = lhEl('div', 'lh-clearable');
  const x = lhEl('button', 'lh-clear-x', '✕');
  x.type = 'button';
  x.tabIndex = -1;
  x.setAttribute('aria-label', 'Clear');
  const sync = () => w.classList.toggle('lh-has-text', !!input.value);
  input.addEventListener('input', sync);
  // Clear without bringing the keyboard up: the box keeps focus only if it already had it
  x.addEventListener('mousedown', (e) => e.preventDefault()); // don't steal focus from a box being typed in
  x.addEventListener('click', (e) => {
    e.preventDefault(); e.stopPropagation();
    input.value = ''; sync();
    if (document.activeElement !== input) x.blur();
  });
  w.appendChild(input);
  w.appendChild(x);
  sync();
  w.lhSync = sync;
  return w;
}

function lhSelectFrom(real) {
  const s = lhEl('select', 'lh-in');
  Array.from(real.options).forEach(o => { const n = lhEl('option', '', o.text); n.value = o.value; s.appendChild(n); });
  s.value = real.value;
  return s;
}
function lhCheck(label, checked) {
  const l = lhEl('label', 'lh-check');
  const cb = lhEl('input');
  cb.type = 'checkbox';
  cb.checked = !!checked;
  l.appendChild(cb);
  l.appendChild(lhEl('span', '', label));
  return { el: l, cb };
}
function lhField(label, control, extra) {
  const f = lhEl('div', 'lh-field');
  f.appendChild(lhEl('label', 'lh-label', label));
  if (extra) {
    const w = lhEl('div', 'lh-in-row');
    w.appendChild(control);
    w.appendChild(extra);
    f.appendChild(w);
  } else {
    f.appendChild(control);
  }
  return f;
}
function lhPair(a, b) {
  if (!a && !b) return document.createDocumentFragment();
  const r = lhEl('div', 'lh-pair');
  r.appendChild(a || lhEl('div'));
  r.appendChild(b || lhEl('div'));
  return r;
}
function lhPanel(title, open) {
  const d = lhEl('details', 'lh-panel');
  d.open = !!open;
  d.appendChild(lhEl('summary', 'lh-panel-head', title));
  const body = lhEl('div', 'lh-panel-body');
  d.appendChild(body);
  return { d, body };
}

// refill: an open sheet to fill again in place (after Clear), keeping where it was scrolled
function lhOpenFilters(refill, focusKey) {
  if (typeof lhGamePage === 'function' && lhGamePage()) { if (!refill) lhOpenGameFilters(); return; } // its own small sheet
  const existing = document.getElementById('lh-filters');
  if (existing && !refill) return;
  if (refill && !existing) return;
  document.getElementById('lh-actions')?.remove();
  const F = {}; // the sheet's controls
  lhFilterForm = F;

  let wrap, sheet, keepScroll = 0, openPanels = null;
  if (refill) {
    wrap = existing;
    sheet = wrap.querySelector('.lh-fsheet');
    const oldBody = sheet.querySelector('.lh-fsheet-body');
    keepScroll = oldBody ? oldBody.scrollTop : 0;
    openPanels = Array.from(sheet.querySelectorAll('details.lh-panel')).map(d => d.open);
    sheet.replaceChildren();
  } else {
    wrap = lhEl('div', 'lh-sheet-wrap lh-filters-wrap');
    wrap.id = 'lh-filters';
    sheet = lhEl('div', 'lh-sheet lh-fsheet');
    sheet.setAttribute('role', 'dialog');
    wrap.appendChild(sheet);
    wrap.addEventListener('click', (e) => { if (e.target === wrap) lhCloseFilters(); });
  }

  // Header: Filters · Saved filters · ✕
  const top = lhEl('div', 'lh-fsheet-top');
  top.appendChild(lhEl('div', 'lh-sheet-grab'));
  const head = lhEl('div', 'lh-fsheet-head');
  head.appendChild(lhEl('div', 'lh-fsheet-title', 'Filters'));
  const saved = lhEl('button', 'lh-link', 'Saved filters');
  saved.type = 'button';
  saved.addEventListener('click', () => openApplyFilterModal(getFilterAccordionContainer() || document));
  head.appendChild(saved);
  const x = lhEl('button', 'lh-iconbtn', '✕');
  x.type = 'button';
  x.setAttribute('aria-label', 'Close');
  x.addEventListener('click', lhCloseFilters);
  head.appendChild(x);
  top.appendChild(head);
  sheet.appendChild(top);
  lhPullToClose(top, () => sheet, () => true, lhCloseFilters);

  const body = lhEl('div', 'lh-fsheet-body');
  sheet.appendChild(body);

  // ---- Promo (Free Bet, Odds Boost...): profit strategy, boost ----
  const realStrat = lhF('DropDownListProfitStrategy');
  const boostRadio = document.querySelector('input[name$="RadioButtonListOddsBoostType"]');
  const realWager = lhF('FilterReward_TextBoxWager'), realReward = lhF('FilterReward_TextBoxReward');
  if (realStrat || boostRadio || realWager || realReward) {
    const pp = lhPanel('Promo', true);
    if (boostRadio && typeof lhBoostNow === 'function') {
      const now = lhBoostNow();
      F.boostType = now.type;
      const seg = lhEl('div', 'lh-seg');
      const btns = {};
      F.boostAmt = lhInput(now.value, { mode: 'decimal' });
      const amtField = lhField('Boost %', F.boostAmt);
      const syncSeg = () => {
        Object.entries(btns).forEach(([k, b]) => b.classList.toggle('lh-on', k === F.boostType));
        F.boostAmt.placeholder = F.boostType === 'surge' ? '+200' : '30';
        amtField.querySelector('.lh-label').textContent = F.boostType === 'surge' ? 'Add to the odds (hold to set / clear default)' : 'Boost % (hold to set / clear default)';
      };
      [['profit', 'Profit Boost'], ['full', 'Full Wager'], ['surge', 'Odds Surge']].forEach(([v, t]) => {
        const b = lhEl('button', 'lh-seg-btn', t);
        b.type = 'button';
        b.addEventListener('click', () => {
          if (F.boostType === v) return;
          F.boostType = v;
          F.boostAmt.value = (v === now.type && now.value) ? now.value : (cnoBoostDefaultFor(v) || '');
          syncSeg();
        });
        btns[v] = b;
        seg.appendChild(b);
      });
      syncSeg();
      // Hold the amount: save it as this type's default, or clear the default when it's the same
      lhLongPress(F.boostAmt, () => {
        const v = F.boostAmt.value.trim(), t = F.boostType, d = cnoBoostDefaultFor(t);
        if (v && v !== d) cnoSaveBoostDefault(t, v, () => lhToast(`Default ${cnoBoostTypeName(t)}: ${cnoBoostAmountText(t, v)}`));
        else if (d) cnoSaveBoostDefault(t, '', () => lhToast(`${cnoBoostTypeName(t)} default cleared.`));
        else lhToast('Enter an amount first.');
      });
      pp.body.appendChild(lhField('Boost type', seg));
      pp.body.appendChild(amtField);
    }
    // Risk Free Bet / Bet & Get / Win & Get: wager, reward, and what the reward is worth
    if (realWager || realReward) {
      // Bet & Get: the reward as a % of the wager only (no wager needed)
      const pctOnly = /\/bet-and-get\.aspx$/i.test(location.pathname);
      if (realWager && !pctOnly) F.wager = lhInput(realWager.value, { mode: 'decimal', placeholder: '100' });
      if (realReward) F.reward = lhInput(realReward.value, { mode: pctOnly ? 'decimal' : undefined, placeholder: pctOnly ? '100%' : '100% or $50' });
      if (pctOnly) F.rewardPctOnly = true;
      pp.body.appendChild(lhPair(F.wager && lhField('Wager ($)', F.wager), realReward && lhField(pctOnly ? 'Reward (% of wager)' : 'Reward (% of wager or $)', F.reward)));
      const radios = Array.from(document.querySelectorAll('input[type="radio"][id*="RadioButtonListFreeCreditConversionRate"]'));
      if (radios.length) {
        const seg = lhEl('div', 'lh-seg');
        const labelOf = (r) => ((document.querySelector(`label[for="${r.id}"]`) || {}).textContent || r.value).replace(/\s+/g, ' ').trim();
        F.convRadio = (radios.find(r => r.checked) || radios[0]).id;
        const btns = radios.map(r => {
          const b = lhEl('button', 'lh-seg-btn', labelOf(r).replace(/^Custom Conversion Rate$/i, 'Custom'));
          b.type = 'button';
          b.addEventListener('click', () => { F.convRadio = r.id; sync(); });
          seg.appendChild(b);
          return [b, r];
        });
        const realRate = lhF('TextBoxFreeCreditConversionRate');
        if (realRate) F.convRate = lhInput(realRate.value, { mode: 'decimal', placeholder: '70%' });
        const rateField = realRate ? lhField('Custom conversion rate', F.convRate) : null;
        const sync = () => {
          btns.forEach(([b, r]) => b.classList.toggle('lh-on', r.id === F.convRadio));
          if (rateField) rateField.hidden = !/_2$/.test(F.convRadio);
        };
        sync();
        pp.body.appendChild(lhField('Reward is a', seg));
        if (rateField) pp.body.appendChild(rateField);
      }
    }
    if (realStrat) { F.strategy = lhSelectFrom(realStrat); pp.body.appendChild(lhField('Profit strategy', F.strategy)); }
    body.appendChild(pp.d);
  }

  // ---- Books, sports & leagues ----
  const p1 = lhPanel('Books, sports & leagues', true);
  const realBook = lhBookSelect();
  if (realBook) { F.book = lhSelectFrom(realBook); p1.body.appendChild(lhField('Sportsbook', F.book)); }
  const realLeague = lhF('DropDownListLeague'), realSport = lhF('DropDownListSport');
  if (realLeague || realSport) {
    const s = lhEl('select', 'lh-in');
    const all = lhEl('option', '', 'All sports & leagues');
    all.value = '';
    s.appendChild(all);
    const group = (label, real, prefix) => {
      if (!real) return;
      const g = lhEl('optgroup');
      g.label = label;
      Array.from(real.options).forEach((o, i) => {
        if (i === 0 && /^all$/i.test(o.text.trim())) return;
        const n = lhEl('option', '', o.text);
        n.value = prefix + o.value;
        g.appendChild(n);
      });
      s.appendChild(g);
    };
    group('LEAGUE', realLeague, 'L:');
    group('SPORT', realSport, 'S:');
    s.value = realLeague && !lhIsAll(realLeague) ? `L:${realLeague.value}` : (realSport && !lhIsAll(realSport) ? `S:${realSport.value}` : '');
    F.leagueSport = s;
    p1.body.appendChild(lhField('League / Sport', s));
  }
  const minO = lhF('TextBoxMinimumOdds'), maxO = lhF('TextBoxMaximumOdds');
  if (minO) F.minOdds = lhInput(minO.value, { placeholder: 'e.g. -200' });
  if (maxO) F.maxOdds = lhInput(maxO.value, { placeholder: 'e.g. +300' });
  p1.body.appendChild(lhPair(minO && lhField('Min odds', F.minOdds), maxO && lhField('Max odds', F.maxOdds)));
  body.appendChild(p1.d);

  // ---- Event and market bets ----
  const p2 = lhPanel('Event and market bets', true);
  if (lhF('TextBoxEventNameContains')) F.event = lhInput(lhRawText('TextBoxEventNameContains'));
  if (lhF('TextBoxMaximumDateHours')) F.hours = lhInput(lhF('TextBoxMaximumDateHours').value, { mode: 'numeric' });
  const evRow = lhPair(F.event && lhField('Event/team name', lhClearable(F.event)), F.hours && lhField('Within hrs', F.hours));
  if (evRow.classList) evRow.classList.add('lh-pair-event'); // the name gets most of the row; hours are 2-3 digits
  p2.body.appendChild(evRow);
  // AP Top 25 (the extension's checkbox under Event name): only for NCAAF / NCAAB
  const top25 = document.getElementById('cno-top25-cb');
  if (top25 && F.event) {
    const c = lhCheck('AP Top 25 teams only', top25.checked);
    F.top25 = c.cb;
    c.el.title = 'Only games with a current AP Top 25 team';
    p2.body.appendChild(c.el);
    const syncTop25 = () => {
      const ok = lhTop25League(F);
      c.el.hidden = !ok;
      if (!ok) c.cb.checked = false;
    };
    syncTop25();
    if (F.leagueSport) F.leagueSport.addEventListener('change', syncTop25);
  }
  if (lhF('TextBoxMarketNameContains')) {
    F.market = lhInput(lhRawText('TextBoxMarketNameContains'));
    const find = lhEl('button', 'lh-iconbtn lh-in-btn');
    find.type = 'button';
    find.title = 'Find markets';
    find.innerHTML = cnoIconSvg('search', 18);
    find.addEventListener('click', () => {
      lhWriteLeagueSport(F); // the market list follows the chosen sport / league
      if (typeof openMarketSearchModal === 'function') openMarketSearchModal(F.market);
    });
    const marketBox = lhClearable(F.market);
    // The market search fills the box in: show the ✕ when it does
    F.market.addEventListener('change', () => marketBox.lhSync());
    find.addEventListener('click', () => setTimeout(function poll() { marketBox.lhSync(); if (document.getElementById('cno-market-modal')) setTimeout(poll, 300); }, 300));
    p2.body.appendChild(lhField('Market name contains', marketBox, find));
  }
  if (lhF('TextBoxBetNameContains')) { F.bet = lhInput(lhRawText('TextBoxBetNameContains')); p2.body.appendChild(lhField('Bet name contains', lhClearable(F.bet))); }
  if (lhF('CheckBoxIsMain')) { const c = lhCheck('Mainlines only', lhF('CheckBoxIsMain').checked); F.main = c.cb; p2.body.appendChild(c.el); }
  body.appendChild(p2.d);

  // ---- Hedge bet (Arbitrage, Low Hold, hedge profit strategies) ----
  const realSame = lhF('CheckBoxAllowSameBookHedge'), realHMain = lhF('CheckBoxHedgeBook_IsMain');
  const hedgeNames = typeof lhHedgeBookNames === 'function' && typeof getLowHoldHedgeBookPicker === 'function' && getLowHoldHedgeBookPicker() ? lhHedgeBookNames() : [];
  if (realSame || realHMain || hedgeNames.length) {
    const ph = lhPanel('Hedge bet', true);
    if (hedgeNames.length) {
      F.hedge = lhHedgeSelection();
      const btn = lhEl('button', 'lh-in lh-picker');
      btn.type = 'button';
      F.hedgeBtn = btn;
      const list = lhEl('div', 'lh-picklist');
      list.hidden = true;
      const summary = () => {
        btn.textContent = lhHedgeChipText(F.hedge).replace(/^Hedge: /, '').replace(/^All$/, 'All sportsbooks');
        btn.appendChild(lhEl('span', 'lh-caret', list.hidden ? '▾' : '▴'));
      };
      const build = () => {
        list.replaceChildren();
        const chosen = F.hedge ? new Set(F.hedge) : null;
        hedgeNames.forEach(n => {
          const c = lhCheck(n, !chosen || chosen.has(n));
          c.cb.addEventListener('change', () => {
            const picked = Array.from(list.querySelectorAll('input')).map((cb, i) => (cb.checked ? hedgeNames[i] : null)).filter(Boolean);
            F.hedge = picked.length === hedgeNames.length || picked.length === 0 ? null : picked;
            summary();
          });
          list.appendChild(c.el);
        });
      };
      btn.addEventListener('click', () => { list.hidden = !list.hidden; if (!list.hidden) build(); summary(); });
      summary();
      const f = lhField('Hedge sportsbooks', btn);
      f.appendChild(list);
      ph.body.appendChild(f);
    }
    if (realSame) { const c = lhCheck('Allow same book hedging', realSame.checked); F.sameBook = c.cb; ph.body.appendChild(c.el); }
    if (realHMain) {
      const c = lhCheck('Mainlines only for hedge book', realHMain.checked);
      F.hedgeMain = c.cb;
      if (F.main) {
        const sync = () => { c.cb.disabled = F.main.checked; if (F.main.checked) c.cb.checked = false; };
        F.main.addEventListener('change', sync);
        sync();
      }
      ph.body.appendChild(c.el);
    }
    body.appendChild(ph.d);
  }

  // ---- Advanced ----
  body.appendChild(lhAdvancedPanel(F));

  // Footer: Clear · Save · Update
  const foot = lhEl('div', 'lh-fsheet-foot');
  const mk = (label, cls, fn) => { const b = lhEl('button', `lh-fbtn ${cls}`, label); b.type = 'button'; b.addEventListener('click', fn); return b; };
  foot.appendChild(mk('Clear', '', () => {
    clearAllPageFilters(getFilterAccordionContainer() || document);
    cnoClearTapped(); // twice within 2 seconds: the slip too
    // Fill the sheet again from the cleared panel (and your CNO defaults, which can take a moment)
    lhOpenFilters(true);
    setTimeout(() => { if (lhFilterForm) lhOpenFilters(true); }, 500);
  }));
  foot.appendChild(mk('Save', '', () => {
    lhWriteFilters(F);
    openSaveFilterModal(getFilterAccordionContainer() || document);
  }));
  // Add Sharp (where your sharp sets apply): the sharps' EV% under CNO's on the top 25 cards
  if (typeof cnoScApplies === 'function' && cnoScApplies()) foot.appendChild(mk(cnoScLabel(), '', () => { lhCloseFilters(); cnoScRun(); }));
  foot.appendChild(mk('Update', 'lh-fbtn-primary', lhFiltersUpdate));
  sheet.appendChild(foot);

  if (refill) {
    const body = sheet.querySelector('.lh-fsheet-body');
    if (openPanels) sheet.querySelectorAll('details.lh-panel').forEach((d, k) => { if (openPanels[k] !== undefined) d.open = openPanels[k]; });
    if (body) body.scrollTop = keepScroll;
    return;
  }
  lhLongPressTip(sheet.querySelector('.lh-fsheet-body'));
  document.body.appendChild(wrap);
  lhFitToScreen(wrap);
  requestAnimationFrame(() => wrap.classList.add('lh-open'));
  if (focusKey) setTimeout(() => lhFocusFilter(F, focusKey, sheet), 200);
}

// Opened from a chip: open that field's section, bring it into view and flash it
function lhFocusFilter(F, key, sheet) {
  const map = { odds: 'minOdds', injured: 'injuredSeg', refine: 'refineBtn' };
  const el = F[map[key] || key];
  const body = sheet.querySelector('.lh-fsheet-body');
  if (!el || !body) return;
  const box = el.closest('.lh-field') || el.closest('.lh-check') || el;
  const panel = box.closest('details');
  if (panel) panel.open = true;
  requestAnimationFrame(() => {
    const r = box.getBoundingClientRect(), br = body.getBoundingClientRect();
    body.scrollTop += (r.top - br.top) - (body.clientHeight - r.height) / 2;
    box.classList.remove('lh-flash');
    void box.offsetWidth;
    box.classList.add('lh-flash');
    setTimeout(() => box.classList.remove('lh-flash'), 1800);
  });
}

function lhAdvancedPanel(F) {
  const p3 = lhPanel('Advanced', false);
  const devig = lhF('DropDownListDevigMethod');
  if (devig) { F.devig = lhSelectFrom(devig); p3.body.appendChild(lhField('Devig method', F.devig)); }
  const sortBy = lhF('DropDownListSortBy');
  if (sortBy) { F.sortBy = lhSelectFrom(sortBy); p3.body.appendChild(lhField('Sort by', F.sortBy)); }
  const unders = document.getElementById('cno-exclude-player-unders-cb');
  if (unders) { const c = lhCheck('Excl. player unders', unders.checked); F.unders = c.cb; p3.body.appendChild(c.el); }

  // Injured players: All / Exclude / Include only (the extension's two checkboxes; All = both off)
  const injEx = document.getElementById('cno-exclude-injured-cb'), injOnly = document.getElementById('cno-injured-only-cb');
  if (injEx || injOnly) {
    const seg = lhEl('div', 'lh-seg');
    F.injuredSeg = seg;
    F.injured = injEx && injEx.checked ? 'exclude' : (injOnly && injOnly.checked ? 'only' : 'all');
    const btns = {};
    const syncSeg = () => {
      // Exclude: League All or an injury-report league. Include only: an injury-report league.
      const v = F.leagueSport ? F.leagueSport.value : '';
      const lg = v.startsWith('L:') ? F.leagueSport.options[F.leagueSport.selectedIndex].text.trim().toUpperCase() : '';
      const injLeague = VALID_INJURY_LEAGUES.includes(lg);
      btns.exclude.disabled = !injEx || (v.startsWith('L:') && !injLeague);
      btns.only.disabled = !injOnly || !injLeague;
      if (btns[F.injured].disabled) F.injured = 'all';
      Object.entries(btns).forEach(([k, b]) => b.classList.toggle('lh-on', k === F.injured));
    };
    [['all', 'All'], ['exclude', 'Exclude'], ['only', 'Injured Only']].forEach(([v, t]) => {
      const b = lhEl('button', 'lh-seg-btn', t);
      b.type = 'button';
      b.addEventListener('click', () => { if (b.disabled) return; F.injured = v; syncSeg(); });
      btns[v] = b;
      seg.appendChild(b);
    });
    if (F.leagueSport) F.leagueSport.addEventListener('change', syncSeg);
    syncSeg();
    const f = lhField('Injured players', seg);
    f.title = 'Exclude: hides bets on players on the injury report (League All, MLB, NBA, NFL or WNBA). Injured Only: only those players (pick MLB, NBA, NFL or WNBA).';
    p3.body.appendChild(f);
  }

  if (lhF('CheckBoxIsLive')) { const c = lhCheck('Live (in-play)', lhF('CheckBoxIsLive').checked); F.live = c.cb; p3.body.appendChild(c.el); }
  const num = (key, suffix, label, mode) => {
    const el = lhF(suffix);
    if (!el) return null;
    F[key] = lhInput(el.value, { mode });
    return lhField(label, F[key]);
  };
  p3.body.appendChild(lhPair(num('minBooks', 'TextBoxMinimumOddsProviderCount', 'Min books', 'numeric'), num('minEv', 'TextBoxMinimumEVPercentage', 'Min EV%', 'decimal')));
  // Arbitrage / Low Hold: the box gets the whole row, with "Set default | Clear" right of its label
  const liqField = num('minLiq', 'TextBoxMinimumLiquidity', 'Min liquidity', 'numeric');
  if (liqField && typeof cnoLiqPage === 'function' && cnoLiqPage()) {
    const lab = liqField.querySelector('.lh-label');
    const links = lhEl('span', 'lh-liq-default');
    const mk = (t, fn) => { const b = lhEl('button', 'lh-link-btn', t); b.type = 'button'; b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); fn(); }); return b; };
    const clr = mk('Clear', () => cnoSaveLiqDefault('', () => { lhToast('Default cleared.'); sync(); }));
    const set = mk('Set default', () => {
      const v = String(F.minLiq.value || '').trim();
      if (!v) { lhToast('Enter a minimum liquidity first.'); return; }
      cnoSaveLiqDefault(v, () => { lhToast(`Default Min liquidity: ${v}`); sync(); });
    });
    const sync = () => { clr.disabled = !cnoLiqDefault(); };
    links.append(set, lhEl('span', 'lh-liq-sep', '|'), clr);
    sync();
    if (lab) lab.appendChild(links);
    p3.body.appendChild(liqField);
  } else p3.body.appendChild(lhPair(liqField, null));
  p3.body.appendChild(lhPair(num('minPts', 'TextBoxMinimumBetPoints', 'Min bet points'), num('maxPts', 'TextBoxMaximumBetPoints', 'Max bet points')));
  p3.body.appendChild(lhPair(num('minSides', 'TextBoxMinimumSubMarketSideCount', 'Min market sides', 'numeric'), num('maxSides', 'TextBoxMaximumSubMarketSideCount', 'Max market sides', 'numeric')));

  // Refine: Leagues ("More leagues" picker; only with League = All)
  if (document.getElementById('cno-multi-league') && typeof setMultiLeagueSelection === 'function') {
    F.refine = cnoMultiLeagueSelection ? cnoMultiLeagueSelection.slice() : null;
    const btn = lhEl('button', 'lh-in lh-picker');
    btn.type = 'button';
    F.refineBtn = btn;
    const list = lhEl('div', 'lh-picklist');
    list.hidden = true;
    const summary = () => {
      const sel = F.refine;
      btn.textContent = !sel ? 'All leagues' : sel.length === 0 ? 'None (shows all)' : sel.length <= 3 ? sel.map(lhShortLeague).join(', ') : `${sel.length} leagues`;
      btn.appendChild(lhEl('span', 'lh-caret', list.hidden ? '▾' : '▴'));
    };
    const build = () => {
      // Leagues for the chosen sport (every league when no sport is chosen)
      const v = F.leagueSport ? F.leagueSport.value : '';
      const sport = v.startsWith('S:') ? F.leagueSport.options[F.leagueSport.selectedIndex].text.trim().toLowerCase() : '';
      const realL = lhF('DropDownListLeague');
      const names = realL ? Array.from(realL.options).map(o => o.text.replace(/\s+/g, ' ').trim()).filter(n => !/^all$/i.test(n))
        .filter(n => !sport || (typeof cnoLeagueSport === 'function' && cnoLeagueSport(n) === sport)) : [];
      list.replaceChildren();
      const chosen = F.refine ? new Set(F.refine) : null;
      names.forEach(n => {
        const c = lhCheck(n, !chosen || chosen.has(n));
        c.cb.addEventListener('change', () => {
          const picked = Array.from(list.querySelectorAll('input')).map((cb, i) => (cb.checked ? names[i] : null)).filter(Boolean);
          F.refine = picked.length === names.length ? null : picked;
          summary();
        });
        list.appendChild(c.el);
      });
    };
    btn.addEventListener('click', () => { list.hidden = !list.hidden; if (!list.hidden) build(); summary(); });
    const syncEnabled = () => {
      const on = !F.leagueSport || !F.leagueSport.value.startsWith('L:');
      btn.disabled = !on;
      if (!on) list.hidden = true;
      summary();
    };
    if (F.leagueSport) F.leagueSport.addEventListener('change', syncEnabled);
    syncEnabled();
    const f = lhField('Refine: Leagues', btn);
    f.appendChild(list);
    f.title = 'Shows only the leagues you pick, from the results CNO returned. Set League / Sport to a sport or All to use it.';
    p3.body.appendChild(f);
  }

  // Result count: Excl. player unders, Injured and Refine: Leagues only hide rows from what CNO
  // returned, so a larger count (e.g. 300) keeps the list full
  const rc = num('resultCount', 'TextBoxMaximumResultCount', 'Result count', 'numeric');
  if (rc) { rc.title = 'How many rows CNO returns. Use a large count (e.g. 300) with the filters that hide rows.'; p3.body.appendChild(lhPair(rc, null)); }

  if (lhF('CheckBoxRequireACompleteSportsbook')) {
    const c = lhCheck('Require a complete sportsbook', lhF('CheckBoxRequireACompleteSportsbook').checked);
    F.complete = c.cb;
    p3.body.appendChild(c.el);
  }
  return p3.d;
}

// ---------- copying the sheet back to CNO's panel ----------

function lhSetVal(el, v) {
  if (!el || el.value === v) return;
  el.value = v;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}
function lhSetCheck(el, v) {
  if (!el || el.checked === !!v) return;
  el.checked = !!v;
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

// The sheet's League / Sport pick (or CNO's own) is NCAAF or NCAAB
function lhTop25League(F) {
  let name = '';
  if (F && F.leagueSport) {
    const v = F.leagueSport.value;
    name = v.startsWith('L:') ? F.leagueSport.options[F.leagueSport.selectedIndex].text.trim().toUpperCase() : '';
  } else if (typeof getSelectedLeagueName === 'function') name = getSelectedLeagueName();
  return name === 'NCAAF' || name === 'NCAAB';
}

function lhWriteLeagueSport(F) {
  if (!F.leagueSport) return;
  const v = F.leagueSport.value;
  const league = lhF('DropDownListLeague'), sport = lhF('DropDownListSport');
  if (league) lhSetVal(league, v.startsWith('L:') ? v.slice(2) : league.options[0].value);
  if (sport) lhSetVal(sport, v.startsWith('S:') ? v.slice(2) : sport.options[0].value);
}

function lhWriteFilters(F) {
  if (F.book) lhSetVal(lhBookSelect(), F.book.value);
  lhWriteLeagueSport(F);
  const text = (key, suffix) => { if (F[key]) lhSetVal(lhF(suffix), F[key].value.trim()); };
  text('minOdds', 'TextBoxMinimumOdds');
  text('maxOdds', 'TextBoxMaximumOdds');
  text('hours', 'TextBoxMaximumDateHours');
  text('market', 'TextBoxMarketNameContains');
  text('minBooks', 'TextBoxMinimumOddsProviderCount');
  text('minEv', 'TextBoxMinimumEVPercentage');
  text('minLiq', 'TextBoxMinimumLiquidity');
  text('minPts', 'TextBoxMinimumBetPoints');
  text('maxPts', 'TextBoxMaximumBetPoints');
  text('minSides', 'TextBoxMinimumSubMarketSideCount');
  text('maxSides', 'TextBoxMaximumSubMarketSideCount');
  text('resultCount', 'TextBoxMaximumResultCount');
  if (F.devig) lhSetVal(lhF('DropDownListDevigMethod'), F.devig.value);
  if (F.sortBy) lhSetVal(lhF('DropDownListSortBy'), F.sortBy.value);
  if (F.strategy) lhSetVal(lhF('DropDownListProfitStrategy'), F.strategy.value);
  if (F.wager) lhSetVal(lhF('FilterReward_TextBoxWager'), F.wager.value.trim());
  if (F.reward) {
    let r = F.reward.value.trim();
    if (F.rewardPctOnly) {
      // A plain number is a %; CNO still wants a wager, which doesn't change a % reward's value
      if (/\d/.test(r) && !/%/.test(r)) r = `${r.replace(/[^0-9.]/g, '')}%`;
      const w = lhF('FilterReward_TextBoxWager');
      if (w && !w.value.trim()) lhSetVal(w, '100');
    }
    lhSetVal(lhF('FilterReward_TextBoxReward'), r);
  }
  if (F.convRadio) { const r = document.getElementById(F.convRadio); if (r && !r.checked) r.click(); }
  if (F.convRate) lhSetVal(lhF('TextBoxFreeCreditConversionRate'), F.convRate.value.trim());
  if (F.boostType && F.boostAmt && typeof lhApplyBoost === 'function') lhApplyBoost(F.boostType, F.boostAmt.value.trim());
  if (F.sameBook) lhSetCheck(lhF('CheckBoxAllowSameBookHedge'), F.sameBook.checked);
  if (F.hedgeMain && !F.hedgeMain.disabled) lhSetCheck(lhF('CheckBoxHedgeBook_IsMain'), F.hedgeMain.checked);
  if ('hedge' in F && typeof syncLowHoldHedgeBookPicker === 'function') syncLowHoldHedgeBookPicker(F.hedge); // applied on Update
  if (F.main) lhSetCheck(lhF('CheckBoxIsMain'), F.main.checked);
  if (F.live) lhSetCheck(lhF('CheckBoxIsLive'), F.live.checked);
  if (F.complete) lhSetCheck(lhF('CheckBoxRequireACompleteSportsbook'), F.complete.checked);
  if (F.unders) lhSetCheck(document.getElementById('cno-exclude-player-unders-cb'), F.unders.checked);
  if (F.injured) {
    lhSetCheck(document.getElementById('cno-exclude-injured-cb'), F.injured === 'exclude');
    lhSetCheck(document.getElementById('cno-injured-only-cb'), F.injured === 'only');
  }
  if (F.top25) {
    const cb = document.getElementById('cno-top25-cb');
    if (typeof updateTop25CheckboxState === 'function') updateTop25CheckboxState(getFilterAccordionContainer() || document);
    lhSetCheck(cb, F.top25.checked && lhTop25League(F));
  }
  // Event / bet name: when Top 25 / Injured only add names for an Update, the user's own text is
  // what's kept aside (and put back afterwards), so that's what gets the new text
  if (F.event) {
    const v = F.event.value.trim();
    if (document.querySelector('#cno-top25-cb:checked') && sessionStorage.getItem(AP_TOP25_STORAGE_KEY) !== null) sessionStorage.setItem(AP_TOP25_STORAGE_KEY, v);
    lhSetVal(lhF('TextBoxEventNameContains'), v);
  }
  if (F.bet) {
    const v = F.bet.value.trim();
    if (document.querySelector('#cno-injured-only-cb:checked') && sessionStorage.getItem(BET_CONTAINS_STORAGE_KEY) !== null) sessionStorage.setItem(BET_CONTAINS_STORAGE_KEY, v);
    lhSetVal(lhF('TextBoxBetNameContains'), v);
  }
  if ('refine' in F) setMultiLeagueSelection(F.leagueSport && F.leagueSport.value.startsWith('L:') ? null : F.refine);
}

function lhFiltersUpdate() {
  const F = lhFilterForm;
  if (!F) return;
  lhWriteFilters(F);
  lhCloseFilters();
  triggerFilterUpdate(getFilterAccordionContainer() || document);
}

// ====================================================
// PHONE LAYOUT: EV BET SLIP
// The slip (bet-slip.js) becomes a bar along the bottom of the screen; tapping it opens it as a
// sheet over the page. Tapping above the sheet closes it. No QR on a phone.
// ====================================================

function lhFitSlipDock() {
  const dock = document.getElementById('cno-slip-dock');
  if (!dock) return;
  if (!lhMobileOn()) { if (dock.dataset.lhFit) { dock.style.cssText = ''; delete dock.dataset.lhFit; } return; }
  if (dock.dataset.lhFit !== '1') dock.dataset.lhFit = '1';
  if (!dock.dataset.lhSwipe) {
    dock.dataset.lhSwipe = '1';
    lhSwipeSlipLegs(dock);
    const bar = dock.querySelector('.cno-slip-bar');
    if (bar) {
      lhPullToClose(bar, () => dock.querySelector('.cno-slip-box'), () => dock.classList.contains('cno-slip-is-open'), () => cnoSlipClose());
      // Long-press the bar (closed): clear the slip, with Undo
      lhLongPress(bar, () => {
        const n = cnoSlip.legs.length;
        if (!n || dock.classList.contains('cno-slip-is-open')) return;
        lhPopMenu(bar, [[`Clear slip (${n} leg${n === 1 ? '' : 's'})`, () => {
          const before = JSON.parse(JSON.stringify(cnoSlip));
          cnoSlipClear();
          lhToast('Slip cleared', () => { cnoSlip = before; cnoSlipSave(); cnoSlipRender(true); });
        }, 'lh-danger']]);
      });
    }
  }
  // Pinned to the bottom of the screen (and full screen when open); only the width follows what's
  // on screen. Measuring the height made the bar sit too high when the browser's toolbar hid.
  lhFitWidth(dock);
  const open = dock.classList.contains('cno-slip-is-open');
  dock.style.top = open ? '0px' : 'auto';
  dock.style.bottom = '0px';
  dock.style.height = 'auto';
}

// Full width of what's on screen; the height comes from the page's own top/bottom (content.css)
function lhFitWidth(el) {
  if (!el || !el.isConnected) return;
  const vv = window.visualViewport;
  el.style.left = `${vv ? vv.offsetLeft : 0}px`;
  el.style.width = `${vv ? vv.width : window.innerWidth}px`;
  el.style.right = 'auto';
}

// Tapping the dimmed page above the open slip closes it
try {
document.addEventListener('click', (e) => {
  if (!lhMobileOn() || !e.target || e.target.id !== 'cno-slip-dock') return;
  if (typeof cnoSlipClose === 'function') cnoSlipClose();
});
} catch (e) { if (typeof cnoDiag !== 'undefined') cnoDiag.note('mobile:1575', e); }

// Open slip on a phone: "Open at DK" sits beside the Profit boost box, under the parlay title
function lhMobileSlipPanel(panel) {
  const boost = panel.querySelector('.cno-slip-boost');
  const parlay = panel.querySelector('.cno-slip-parlay');
  const open = panel.querySelector('.cno-slip-actions-main a.cno-slip-action');
  const qr = panel.querySelector('.cno-slip-actions-main .cno-slip-qr');
  // The promo box under the parlay title, beside the odds / Open at column
  if (boost) {
    const row = lhEl('div', 'lh-slip-boostrow');
    const left = parlay && parlay.querySelector('.cno-slip-parlay-left');
    if (left) left.appendChild(row); else boost.parentNode.insertBefore(row, boost);
    row.appendChild(boost);
  }
  // Right side, under the parlay odds: a small QR, then "Open at DK"
  const odds = parlay && parlay.querySelector('.cno-slip-parlay-odds');
  if (open) {
    const label = open.querySelector('span');
    if (label) label.textContent = `Open at ${cnoSlip.bookCode || cnoSlipBookDisplay(cnoSlip.book)}`;
    open.classList.add('lh-slip-open');
    const right = lhEl('div', 'lh-slip-right');
    if (odds) { odds.replaceWith(right); right.appendChild(odds); }
    else if (parlay) parlay.appendChild(right);
    const acts = lhEl('div', 'lh-slip-acts');
    if (qr) {
      qr.classList.add('lh-slip-qr');
      qr.innerHTML = CNO_SLIP_QR_SVG;
      qr.title = 'QR code for this bet';
      qr.setAttribute('aria-label', 'QR code');
      acts.appendChild(qr);
    }
    acts.appendChild(open);
    right.appendChild(acts);
  }
  const main = panel.querySelector('.cno-slip-actions-main');
  if (main && !main.querySelector('.cno-slip-action')) main.remove();
}

// ====================================================
// PHONE LAYOUT: SWIPES
// Cards: right = add to / remove from the slip (with Undo), left = the card's actions.
// Slip legs: left = remove. Sheets: pull the top bar down to close.
// A swipe that starts at a screen edge is left alone (Android's back gesture), and a mostly
// up-and-down drag just scrolls.
// ====================================================

const LH_EDGE = 24;
let lhDragEnd = 0; // a drag just ended: swallow the click it would make
try {
document.addEventListener('click', (e) => {
  if (Date.now() - lhDragEnd < 350) { e.preventDefault(); e.stopPropagation(); }
}, true);
} catch (e) { if (typeof cnoDiag !== 'undefined') cnoDiag.note('mobile:1627', e); }

// Horizontal swipes on items inside root (delegated: the items are redrawn often)
function lhSwipeArea(root, selector, opts) {
  let st = null;
  const reset = (animate) => {
    if (!st) return;
    const { el, bg } = st;
    st = null;
    el.classList.remove('lh-swiping');
    if (animate) {
      el.classList.add('lh-swipe-back');
      el.style.transform = '';
      setTimeout(() => { el.classList.remove('lh-swipe-back'); bg.remove(); }, 200);
    } else {
      el.style.transform = '';
      bg.remove();
    }
  };
  root.addEventListener('pointerdown', (e) => {
    if (!lhMobileOn() || (e.pointerType === 'mouse' && e.button !== 0) || st) return;
    const el = e.target.closest(selector);
    if (!el || !root.contains(el) || e.target.closest('input, select, textarea')) return;
    const vw = window.visualViewport ? window.visualViewport.width : window.innerWidth;
    if (e.clientX < LH_EDGE || e.clientX > vw - LH_EDGE) return; // the edge belongs to the system's back gesture
    st = { el, x0: e.clientX, y0: e.clientY, dx: 0, mode: '', id: e.pointerId, bg: null };
  });
  root.addEventListener('pointermove', (e) => {
    if (!st || e.pointerId !== st.id) return;
    const dx = e.clientX - st.x0, dy = e.clientY - st.y0;
    if (!st.mode) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      if (Math.abs(dx) < Math.abs(dy) * 1.5) { st = null; return; } // scrolling
      const dir = dx > 0 ? 'right' : 'left';
      const kind = opts[dir] && opts[dir](st.el, true);
      if (!kind) { st = null; return; }
      st.mode = dir;
      st.kind = kind;
      const bg = lhEl('div', `lh-swipe-bg lh-go-${kind.cls}${opts.legStyle ? ' lh-leg' : ''}`);
      bg.textContent = kind.label;
      bg.style.top = `${st.el.offsetTop}px`;
      bg.style.height = `${st.el.offsetHeight}px`;
      if (dir === 'left') bg.style.justifyContent = 'flex-end';
      st.el.parentNode.insertBefore(bg, st.el);
      st.bg = bg;
      st.el.classList.add('lh-swiping');
      try { st.el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    }
    // Only the chosen direction moves; past the trigger point it drags slower
    let d = st.mode === 'right' ? Math.max(0, dx) : Math.min(0, dx);
    const need = Math.min(110, st.el.offsetWidth * 0.3);
    if (Math.abs(d) > need) d = Math.sign(d) * (need + (Math.abs(d) - need) * 0.35);
    st.dx = dx;
    st.el.style.transform = `translateX(${d}px)`;
    st.bg.classList.toggle('lh-armed', Math.abs(dx) >= need);
  });
  const end = (e) => {
    if (!st || e.pointerId !== st.id) return;
    if (!st.mode) { st = null; return; }
    const need = Math.min(110, st.el.offsetWidth * 0.3);
    const fire = Math.abs(st.dx) >= need;
    const { el, mode } = st;
    lhDragEnd = Date.now();
    reset(true);
    if (fire) opts[mode](el, false);
  };
  root.addEventListener('pointerup', end);
  root.addEventListener('pointercancel', (e) => { if (st && e.pointerId === st.id) reset(true); });
}

function lhSwipeCards(box) {
  lhSwipeArea(box, '.lh-card', {
    right: (card, peek) => {
      const row = lhCardRows.get(card);
      if (!row || !row.isConnected) return null;
      const info = lhRowInfo(row, cnoSlipHeads(row.closest('table')));
      if (!info.lineId) return null;
      const inSlip = cnoSlipHas(info.lineId);
      if (peek) return inSlip ? { cls: 'remove', label: 'Remove from slip' } : { cls: 'add', label: 'Add to slip' };
      const leg = inSlip ? cnoSlip.legs.find(l => l.lineId === info.lineId) : null;
      Promise.resolve(lhToggleSlip(row)).then(() => {
        const now = cnoSlipHas(info.lineId);
        if (now === inSlip) return; // nothing changed (e.g. a book switch was cancelled)
        lhToast(now ? 'Added to slip' : 'Removed from slip', () => {
          if (now) cnoSlipRemove(info.lineId);
          else if (leg) cnoSlipToggle(Object.assign({}, leg));
        });
      });
      return true;
    },
    left: (card, peek) => {
      if (peek) return { cls: 'actions', label: 'Actions' };
      lhOpenActions(card);
      return true;
    }
  });
}

function lhSwipeSlipLegs(dock) {
  lhSwipeArea(dock, '.cno-slip-leg', {
    legStyle: true,
    left: (leg, peek) => {
      const rm = leg.querySelector('.cno-slip-remove');
      if (!rm) return null;
      if (peek) return { cls: 'remove', label: 'Remove' };
      rm.click();
      return true;
    }
  });
}

// Pull a sheet's top bar down to close it
function lhPullToClose(handle, getSheet, isOpen, close) {
  let st = null;
  handle.addEventListener('pointerdown', (e) => {
    if (!lhMobileOn() || !isOpen() || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (e.target.closest('button, a, input, select')) return;
    st = { y0: e.clientY, x0: e.clientX, dy: 0, id: e.pointerId, moving: false };
  });
  handle.addEventListener('pointermove', (e) => {
    if (!st || e.pointerId !== st.id) return;
    const dy = e.clientY - st.y0, dx = e.clientX - st.x0;
    if (!st.moving) {
      if (dy < 8) { if (Math.abs(dx) > 12 || dy < -8) st = null; return; }
      st.moving = true;
      try { handle.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    }
    st.dy = Math.max(0, dy);
    const sheet = getSheet();
    if (sheet) { sheet.classList.add('lh-swiping'); sheet.style.transform = `translateY(${st.dy}px)`; }
  });
  const end = (e) => {
    if (!st || e.pointerId !== st.id) return;
    const { moving, dy } = st;
    st = null;
    if (!moving) return;
    lhDragEnd = Date.now();
    const sheet = getSheet();
    if (sheet) {
      sheet.classList.remove('lh-swiping');
      sheet.classList.add('lh-swipe-back');
      sheet.style.transform = '';
      setTimeout(() => sheet.classList.remove('lh-swipe-back'), 200);
    }
    if (dy > 80) close();
  };
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
}

// ---- "Exclude this" (phone sheets; the desktop does it from the table) ----
// Event / Market / Name: the desktop table's excludes (-"…" added to the filter box, then Update;
// a name loses its Over / Under and line, as on desktop). League: unticked in Refine: Leagues (its
// rows hide at once), only while League is "All", as on desktop. Saved and cleared like the desktop's.
function lhExcludeThis(sheet, x, act) {
  const has = (s) => document.querySelector(`[id$="${s}"]`);
  const list = [];
  if (x.league && has('DropDownListLeague') && isAllValue(getLeagueDropdown()) && document.getElementById('cno-multi-league')) {
    list.push(['League', () => {
      const cur = cnoMultiLeagueSelection || getMultiLeagueChoices();
      const lc = String(x.league).trim().toLowerCase();
      if (!cur.some(n => n.toLowerCase() === lc)) { showSavedFilterToast('Already excluded.'); return; }
      setMultiLeagueSelection(cur.filter(n => n.toLowerCase() !== lc));
    }]);
  }
  if (x.eventLink && has('TextBoxEventNameContains')) list.push(['Event', () => cnoAddExcludeAndUpdate('TextBoxEventNameContains', `"${getCleanEventText(x.eventLink)}"`)]);
  if (x.market && has('TextBoxMarketNameContains')) list.push(['Market', () => cnoAddExcludeAndUpdate('TextBoxMarketNameContains', `"${x.market}"`)]);
  // (no quotes around a name: CNO's exclude doesn't work on a quoted name)
  if (x.betName && has('TextBoxBetNameContains')) list.push(['Name', () => cnoAddExcludeAndUpdate('TextBoxBetNameContains', extractBetNameForFilter(x.betName))]);
  if (!list.length) return;
  sheet.appendChild(lhEl('div', 'lh-sheet-label', 'Exclude this'));
  const chips = lhEl('div', 'lh-sheet-chips');
  const icon = EXCLUDE_FILTER_ICON_SVG.replace(/width="15" height="15"/, 'width="16" height="16"');
  list.forEach(([label, fn]) => chips.appendChild(act(label, icon, fn, 'lh-sheet-chip lh-sheet-chip-x')));
  sheet.appendChild(chips);
}

// Short notice with Undo, just above the slip bar
function lhToast(text, undo) {
  document.getElementById('lh-toast')?.remove();
  const t = lhEl('div');
  t.id = 'lh-toast';
  t.appendChild(lhEl('span', '', text));
  if (undo) {
    const b = lhEl('button', '', 'Undo');
    b.type = 'button';
    b.addEventListener('click', (e) => { e.stopPropagation(); t.remove(); undo(); });
    t.appendChild(b);
  }
  document.body.appendChild(t);
  setTimeout(() => { if (t.isConnected) t.remove(); }, 4000);
}

// ====================================================
// PHONE LAYOUT: TOP BAR AND ☰ MENU
// CNO's menu is hidden; a slim bar (☰ · page name · ⚙) stays at the top, and ☰ slides in a menu
// built from CNO's own menu links (same order and groups), current page highlighted.
// ====================================================

// Tools in the ☰ menu: these first, in this order and with these names; then CNO's other tools,
// in CNO's order
const LH_TOOL_ORDER = [
  ['positive-ev', 'Positive EV/Parlay Builder'], ['odds-boost', 'Odds Boost'], ['free-bet-converter', 'Free Bet'],
  ['risk-free-bet', 'Risk Free Bet'], 'hr',
  ['bet-and-get', 'Bet & Get'], ['win-and-get', 'Win & Get'], ['low-hold', 'Low Hold'], ['arbitrage', 'Arbitrage']
];
function lhOrderTools(g, gameOdds) {
  if (!g) return g;
  const key = (l) => {
    try { return ((new URL(l.href).pathname.match(/\/site\/tools\/([a-z0-9-]+)\.aspx$/i) || [])[1] || '').toLowerCase(); } catch (e) { return ''; }
  };
  const links = g.items.filter(it => it !== 'hr');
  const used = new Set();
  const items = [];
  LH_TOOL_ORDER.forEach(o => {
    if (o === 'hr') { items.push('hr'); return; }
    const l = links.find(x => key(x) === o[0]);
    if (!l) return;
    l.textContent = o[1];
    items.push(l);
    used.add(l);
  });
  // CNO's other tools in one section, Game Odds at the top
  const rest = g.items.filter(it => it !== 'hr' && !used.has(it));
  const gi = rest.findIndex(l => { try { return /\/site\/browse\/games\.aspx$/i.test(new URL(l.href).pathname); } catch (e) { return false; } });
  if (gi > 0) rest.unshift(rest.splice(gi, 1)[0]);
  else if (gi < 0 && gameOdds) rest.unshift(gameOdds);
  if (rest.length) items.push('hr', ...rest);
  // No break at the start or end, or two in a row
  const clean = items.filter((it, i) => it !== 'hr' || (i > 0 && items[i - 1] !== 'hr'));
  while (clean.length && clean[clean.length - 1] === 'hr') clean.pop();
  return { group: g.group, items: clean };
}

// ====================================================
// PHONE LAYOUT: PAGES WITHOUT A PHONE SCREEN
// CNO's menu row is hidden and a slim bar (☰ · page name) sits at the top instead; the rest is
// CNO's normal page. The bar keeps its size and place when the page is zoomed or scrolled.
// ====================================================

// CNO's menu, copied while on CNO, so the crazyninjamike.com pages (Devigger, Hedge Calculator...)
// can show the same ☰ menu
const LH_MENU_KEY = 'lh_cno_menu';
const LH_ON_CNM = /(^|\.)crazyninjamike\.com$/i.test(location.hostname);
let lhMenuCache = null;
let lhMenuCacheRead = !LH_ON_CNM;
let lhMenuSaved = false;
try {
if (LH_ON_CNM) {
  try {
    chrome.storage.local.get({ [LH_MENU_KEY]: '' }, (d) => {
      const html = d && d[LH_MENU_KEY];
      if (html) {
        const ul = new DOMParser().parseFromString(`<nav>${html}</nav>`, 'text/html').querySelector('nav > ul.menu');
        if (ul) lhMenuCache = ul;
      }
      lhMenuCacheRead = true;
    });
  } catch (e) { lhMenuCacheRead = true; }
}
} catch (e) { if (typeof cnoDiag !== 'undefined') cnoDiag.note('mobile:1849', e); }
function lhSaveMenuCopy() {
  if (lhMenuSaved || LH_ON_CNM) return;
  const menu = document.querySelector('nav ul.menu');
  if (!menu || !menu.querySelector('a[href*="/site/tools/"]')) return;
  lhMenuSaved = true;
  const copy = menu.cloneNode(true);
  copy.querySelectorAll('a[href]').forEach(a => {
    const h = a.getAttribute('href');
    if (h && h !== '#') { try { a.setAttribute('href', new URL(h, location.href).href); } catch (e) { /* ignore */ } }
  });
  copy.querySelectorAll('script, style, .lh-nsl-li').forEach(n => n.remove());
  try {
    chrome.storage.local.get({ [LH_MENU_KEY]: '' }, (d) => {
      if (d[LH_MENU_KEY] !== copy.outerHTML) chrome.storage.local.set({ [LH_MENU_KEY]: copy.outerHTML });
    });
  } catch (e) { /* ignore */ }
}

// The page is shown once it has loaded and the bar is in place (the load cover is from config.js)
function lhRevealPage() {
  const html = document.documentElement;
  if (!html.classList.contains('lh-booting')) return;
  requestAnimationFrame(() => requestAnimationFrame(() => html.classList.remove('lh-booting')));
}

function processMobilePlainBar() {
  const html = document.documentElement;
  lhSaveMenuCopy();
  // Positive EV shows its own phone screen (it takes the cover off itself)
  const evBoot = /\/site\/(tools\/(positive-ev|arbitrage|low-hold|free-bet-converter|odds-boost|risk-free-bet|bet-and-get|win-and-get)|browse\/(games?|markets))\.aspx$/i.test(location.pathname) && html.classList.contains('lh-booting');
  const ready = document.readyState === 'complete' && lhMenuCacheRead;
  const on = lhMobileOn() && !html.classList.contains('lh-app-on') && !evBoot && ready && !!lhSiteMenu();
  html.classList.toggle('lh-plain-page', on);
  html.classList.toggle('lh-cnm', on && LH_ON_CNM);
  let bar = document.getElementById('lh-plainbar');
  if (!on) {
    if (bar) bar.remove();
    if (ready && !evBoot && !html.classList.contains('lh-app-on')) lhRevealPage(); // nothing to add here
    return;
  }
  if (!bar) {
    bar = lhEl('div');
    bar.id = 'lh-plainbar';
    const menu = lhEl('button', 'lh-iconbtn lh-topbar-menu');
    menu.type = 'button';
    menu.setAttribute('aria-label', 'Menu');
    menu.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';
    menu.addEventListener('click', lhOpenNav);
    bar.appendChild(menu);
    bar.appendChild(lhEl('div', 'lh-topbar-title'));
    document.body.appendChild(bar);
  }
  const title = bar.querySelector('.lh-topbar-title');
  const t = lhPageTitle();
  if (title.textContent !== t) title.textContent = t;
  lhFitPlainBar();
  lhRevealPage();
}
function lhFitPlainBar() {
  const bar = document.getElementById('lh-plainbar');
  if (!bar) return;
  const vv = window.visualViewport;
  const s = (vv && vv.scale) || 1;
  bar.style.left = `${vv ? vv.offsetLeft : 0}px`;
  bar.style.top = `${vv ? vv.offsetTop : 0}px`;
  bar.style.width = `${(vv ? vv.width : window.innerWidth) * s}px`;
  bar.style.transform = Math.abs(s - 1) > 0.01 ? `scale(${1 / s})` : '';
  // Room for the bar at the top of the page, at the zoom the page opened at
  if (!bar.dataset.pad && document.body) {
    bar.dataset.pad = '1';
    document.body.style.setProperty('padding-top', `${Math.ceil(50 / s)}px`, 'important');
  }
}
try {
if (window.visualViewport) ['resize', 'scroll'].forEach(n => window.visualViewport.addEventListener(n, lhFitPlainBar));
} catch (e) { if (typeof cnoDiag !== 'undefined') cnoDiag.note('mobile:1934', e); }

// "Odds by book" with, on the right, a link to the bet's game page (CNO's own page, at this bet)
function lhMktLabel(eventLink) {
  const row = lhEl('div', 'lh-sheet-label lh-mkt-label');
  row.appendChild(lhEl('span', '', 'Odds by book'));
  if (eventLink && eventLink.href) {
    const a = lhEl('a', 'lh-mkt-game', 'Game odds ↗');
    a.href = eventLink.href;
    a.target = '_blank';
    a.rel = 'noopener';
    a.title = 'Open this bet on its game page';
    row.appendChild(a);
  }
  return row;
}

function lhSiteMenu() {
  return document.querySelector('nav ul.menu') || (LH_ON_CNM ? lhMenuCache : null);
}

function lhPageTitle() {
  // The extension's own names for the pages it redoes (matching the ☰ menu)
  const path = location.pathname.toLowerCase();
  if (/\/site\/tools\/positive-ev\.aspx$/.test(path)) return 'Positive EV/Parlay Builder';
  if (/\/site\/browse\/games?\.aspx$/.test(path)) return 'Game Odds';
  if (/\/site\/browse\/markets\.aspx$/.test(path)) return 'Markets';
  const hp = typeof lhHedgePage === 'function' ? lhHedgePage() : '';
  let labels = null; // declared in mobile-hedge.js (try: Orion throws on typeof before it's declared)
  try { labels = typeof LH_PAGE_LABELS !== 'undefined' ? LH_PAGE_LABELS : null; } catch (e) { /* not yet */ }
  if (hp && labels && labels[hp]) return labels[hp];
  const h1 = !LH_ON_CNM && document.querySelector('layout-body-main-right > h1');
  return h1 ? h1.textContent.trim() : document.title.replace(/\s*-\s*CrazyNinjaOdds.*$/i, '').trim();
}

function lhBuildTopBar() {
  // Two rows that always stay at the top: ☰ · page name · ↻ (where you are), then Filters and
  // the chips on their own lighter strip (what you're filtering; added by lhSyncFilterChips)
  const bar = lhEl('div');
  bar.id = 'lh-topbar';
  const top = lhEl('div', 'lh-topbar-row');
  bar.appendChild(top);
  const menu = lhEl('button', 'lh-iconbtn lh-topbar-menu');
  menu.type = 'button';
  menu.setAttribute('aria-label', 'Menu');
  menu.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';
  menu.addEventListener('click', lhOpenNav);
  top.appendChild(menu);
  const name = lhEl('button', 'lh-topbar-name', lhPageTitle());
  name.type = 'button';
  name.title = 'Pages';
  name.addEventListener('click', lhOpenNav);
  top.appendChild(name);
  const refresh = lhEl('button', 'lh-iconbtn lh-topbar-refresh');
  refresh.type = 'button';
  refresh.title = 'Get fresh results (same filters)';
  refresh.setAttribute('aria-label', 'Refresh');
  refresh.innerHTML = CNO_SLIP_REFRESH_SVG.replace(/width="14" height="14"/, 'width="20" height="20"');
  refresh.addEventListener('click', lhRefreshResults);
  top.appendChild(refresh);
  return bar;
}

// Fresh results from CNO with the filters as they are
function lhRefreshResults() {
  if (document.documentElement.classList.contains('lh-loading')) return;
  // A game's odds: reload the market (it has no Update button)
  if (typeof lhGamePage === 'function' && lhGamePage()) {
    const mk = lhGameId('DropDownListMarket');
    if (mk) { mk.dispatchEvent(new Event('change', { bubbles: true })); return; }
  }
  triggerFilterUpdate(getFilterAccordionContainer() || document);
}

function lhCloseNav() {
  const n = document.getElementById('lh-nav');
  if (!n) return;
  n.classList.remove('lh-open');
  n.id = '';
  setTimeout(() => n.remove(), 200);
}
try {
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') lhCloseNav(); });
} catch (e) { if (typeof cnoDiag !== 'undefined') cnoDiag.note('mobile:2013', e); }

function lhOpenNav() {
  if (document.getElementById('lh-nav')) return;
  const wrap = lhEl('div', 'lh-nav-wrap');
  wrap.id = 'lh-nav';
  const panel = lhEl('div', 'lh-nav');
  panel.setAttribute('role', 'dialog');
  wrap.appendChild(panel);
  wrap.addEventListener('click', (e) => { if (e.target === wrap) lhCloseNav(); });

  const head = lhEl('div', 'lh-nav-head');
  const brand = lhEl('div', 'lh-nav-brand');
  brand.appendChild(lhEl('div', 'lh-nav-brand-site', 'Crazy Ninja Odds'));
  brand.appendChild(lhEl('div', 'lh-nav-brand-page', lhPageTitle())); // the page you're on
  head.appendChild(brand);
  const x = lhEl('button', 'lh-iconbtn', '✕');
  x.type = 'button';
  x.setAttribute('aria-label', 'Close');
  x.addEventListener('click', lhCloseNav);
  head.appendChild(x);
  panel.appendChild(head);

  const list = lhEl('div', 'lh-nav-list');
  const here = location.pathname.toLowerCase();
  const link = (a) => {
    const text = a.textContent.replace(/\s+/g, ' ').trim();
    const href = a.getAttribute('href');
    if (!text || !href || href === '#') return null;
    const l = lhEl('a', 'lh-nav-link', text);
    l.href = a.href;
    try {
      const path = new URL(a.href, location.href).pathname.toLowerCase();
      if (path === here) l.classList.add('lh-here');
      // Home from the menu shows CNO's real home page (no jump to Positive EV)
      if (/^\/(default\.aspx)?$/.test(path)) l.addEventListener('click', () => { try { sessionStorage.setItem('lh_home_ok', '1'); } catch (e) { /* ignore */ } });
    } catch (e) { /* ignore */ }
    return l;
  };

  // CNO's menu as pieces: single links and groups (with their dividers), in CNO's order
  const pieces = [];
  const menu = lhSiteMenu();
  if (menu) {
    Array.from(menu.children).forEach(li => {
      if (li.classList.contains('logo') || li.classList.contains('toggle')) return;
      const a = li.querySelector(':scope > a');
      const sub = li.querySelector(':scope > ul');
      const name = a ? a.textContent.replace(/\s+/g, ' ').trim() : '';
      if (sub) {
        const items = [];
        Array.from(sub.children).forEach(si => {
          if (si.querySelector('hr')) { items.push('hr'); return; }
          const sa = si.querySelector('a');
          const l = sa && link(sa);
          if (l) items.push(l);
        });
        pieces.push({ group: name, items });
      } else if (a) {
        const l = link(a);
        if (l) pieces.push({ name, el: l });
      }
    });
  }
  const take = (test) => { const i = pieces.findIndex(test); return i >= 0 ? pieces.splice(i, 1)[0] : null; };
  const addGroup = (g) => {
    if (!g) return;
    const sec = lhEl('div', 'lh-nav-sec');
    sec.appendChild(lhEl('div', 'lh-nav-sec-title', g.group));
    g.items.forEach(it => sec.appendChild(it === 'hr' ? lhEl('div', 'lh-nav-div') : it));
    list.appendChild(sec);
  };

  // Home, CNO Settings, CNO's Little Helper settings
  const top = lhEl('div', 'lh-nav-sec');
  const home = take(p => p.el && /^home$/i.test(p.name));
  if (home) top.appendChild(home.el);
  const settings = take(p => p.el && /^settings$/i.test(p.name));
  if (settings) { settings.el.textContent = 'CNO Settings'; top.appendChild(settings.el); }
  const lh = lhEl('button', 'lh-nav-link', "CNO's Little Helper settings");
  lh.type = 'button';
  lh.addEventListener('click', () => { lhCloseNav(); try { chrome.runtime.sendMessage({ type: 'cno-open-options', sameTab: true }); } catch (e) { /* ignore */ } });
  top.appendChild(lh);
  const tips = lhEl('button', 'lh-nav-link', 'Tips and shortcuts');
  tips.type = 'button';
  tips.addEventListener('click', () => { lhCloseNav(); lhOpenTips(); });
  top.appendChild(tips);
  list.appendChild(top);
  // Tools, Calculators
  // Game Odds is a link of its own in CNO's menu: it goes with the tools, just above Markets
  const gameOdds = take(p => p.el && /^game odds$/i.test(p.name));
  addGroup(lhOrderTools(take(p => p.group && /^tools$/i.test(p.group)), gameOdds ? gameOdds.el : null));
  // Calculators, with the NSL Devigger just below CNO's Devigger
  const calcs = take(p => p.group && /^calculators$/i.test(p.group));
  const nsl = lhEl('button', 'lh-nav-link', 'NSL Devigger');
  nsl.type = 'button';
  nsl.addEventListener('click', () => { lhCloseNav(); try { chrome.runtime.sendMessage({ type: 'cno-open-devig-plus', sameTab: true }); } catch (e) { /* ignore */ } });
  if (calcs) {
    const at = calcs.items.findIndex(it => it !== 'hr' && /devigger/i.test(it.getAttribute('href') || ''));
    calcs.items.splice(at >= 0 ? at + 1 : calcs.items.length, 0, nsl);
  }
  addGroup(calcs || { group: 'Calculators', items: [nsl] });
  // Everything else, in CNO's order (single links next to each other share a section)
  let loose = null;
  pieces.forEach(p => {
    if (p.group) { loose = null; addGroup(p); return; }
    if (!loose) { loose = lhEl('div', 'lh-nav-sec'); list.appendChild(loose); }
    loose.appendChild(p.el);
  });
  panel.appendChild(list);
  // Who drew this screen, and the way back to CNO's own layout
  const foot = lhEl('div', 'lh-nav-foot');
  foot.appendChild(lhEl('span', '', "CNO's Little Helper phone view \u00b7 "));
  const desk = lhEl('button', 'lh-nav-foot-btn', 'Switch to desktop view');
  desk.type = 'button';
  let armed = false;
  desk.addEventListener('click', () => {
    if (!armed) { armed = true; desk.textContent = 'Tap again to switch (turn it back on in Settings \u203a Phone layout)'; return; }
    try { chrome.storage.local.set({ layoutMode: 'desktop' }); } catch (e) { /* ignore */ }
    lhCloseNav();
  });
  foot.appendChild(desk);
  list.appendChild(foot);

  // Swipe the menu to the left to close it
  let sx = null, moved = 0;
  panel.addEventListener('pointerdown', (e) => { sx = e.clientX; moved = 0; });
  panel.addEventListener('pointermove', (e) => {
    if (sx === null) return;
    moved = Math.min(0, e.clientX - sx);
    if (moved < -10) { panel.classList.add('lh-swiping'); panel.style.transform = `translateX(${moved}px)`; }
  });
  const end = () => {
    if (sx === null) return;
    sx = null;
    panel.classList.remove('lh-swiping');
    panel.style.transform = '';
    if (moved < -80) { lhDragEnd = Date.now(); lhCloseNav(); }
  };
  panel.addEventListener('pointerup', end);
  panel.addEventListener('pointercancel', end);

  document.body.appendChild(wrap);
  lhFitToScreen(wrap);
  requestAnimationFrame(() => wrap.classList.add('lh-open'));
}

// Calc popup on a phone: "Basketball - Basketball" -> "Basketball" (CNO fills this in each time
// the popup opens, so it's checked every pass)
function lhTidyCalcPopup() {
  // CNO copies the book's name from the row, and in the hidden table that copy picks up the
  // extension's "QR" button text ("DraftKingsQR"): take it off so the name links to the bet again
  cnoQueryAllCached('span[id^="PopupCalc"][id$="SportsbookSite"]').forEach(el => {
    if (el.querySelector('a')) return;
    const t = el.textContent.trim();
    if (/QR$/.test(t)) el.textContent = t.replace(/\s*QR$/, '');
  });
  cnoQueryAllCached('[id^="PopupCalc"][id$="SportLeague"]').forEach(el => {
    const m = el.textContent.trim().match(/^(.+?)\s+-\s+(.+)$/);
    if (m && m[1].toLowerCase() === m[2].toLowerCase() && el.textContent !== m[1]) el.textContent = m[1];
  });
}

// ====================================================
// PHONE LAYOUT: THE APP SCREEN
// One full-screen layer over CNO's page: top bar, then a scrolling area with the chips and the
// cards. CNO's page keeps running underneath (the cards read its table, Calc and the filters use
// it), but it isn't shown and doesn't scroll. Popups, sheets and the slip bar sit above it.
// ====================================================

function lhEnsureApp() {
  let app = document.getElementById('lh-app');
  if (!app) {
    app = lhEl('div');
    app.id = 'lh-app';
    app.appendChild(lhBuildTopBar());
    app.appendChild(lhEl('div', 'lh-app-progress'));
    const scroll = lhEl('div');
    scroll.id = 'lh-app-scroll';
    const ptr = lhEl('div', 'lh-ptr');
    ptr.innerHTML = CNO_SLIP_REFRESH_SVG.replace(/width="14" height="14"/, 'width="20" height="20"');
    scroll.appendChild(ptr);
    app.appendChild(scroll);
    app.appendChild(lhEl('div', 'lh-updating', 'Updating…'));
    document.body.appendChild(app);
    lhPullToRefresh(scroll, ptr);
  }
  lhFitWidth(app);
  lhSyncStale();
  return document.getElementById('lh-app-scroll');
}

// The small grey line CNO's page shows above the results (injury report time, rows hidden by
// the extension's filters), copied as text above the cards
function lhSyncAppNote(cards) {
  const src = document.getElementById('cno-injury-refresh-banner');
  // Its parts (rows hidden, injury report time) joined with a dot, so they don't run together
  const parts = [];
  if (src) src.childNodes.forEach(n => { const t = (n.textContent || '').replace(/\s+/g, ' ').trim(); if (t) parts.push(t); });
  const text = parts.join(' · ');
  let note = document.getElementById('lh-app-note');
  if (!text) { if (note) note.remove(); return; }
  if (!note || note.parentNode !== cards.parentNode) {
    if (note) note.remove();
    note = lhEl('div');
    note.id = 'lh-app-note';
    cards.parentNode.insertBefore(note, cards);
  }
  if (note.textContent !== text) note.textContent = text;
}

// How old the results on screen are: a quiet "Updated 2 min ago" at the top of the list, and past
// 3 minutes an amber bar with Refresh (lines move; a phone left on this screen comes back to old odds)
let lhResultsAt = Date.now();
const LH_STALE_MS = 3 * 60 * 1000;
function lhSyncStale() {
  const scroll = document.getElementById('lh-app-scroll');
  const on = scroll && lhMobileOn() && document.documentElement.classList.contains('lh-app-on');
  let el = document.getElementById('lh-stale');
  if (!on) { if (el) el.remove(); return; }
  if (!el || el.parentNode !== scroll) {
    if (el) el.remove();
    el = lhEl('div');
    el.id = 'lh-stale';
    const text = lhEl('span', 'lh-stale-text');
    const btn = lhEl('button', 'lh-stale-btn', 'Refresh');
    btn.type = 'button';
    btn.addEventListener('click', () => lhRefreshResults());
    el.appendChild(text);
    el.appendChild(btn);
    const ptr = scroll.querySelector('.lh-ptr');
    scroll.insertBefore(el, ptr ? ptr.nextSibling : scroll.firstChild);
  }
  const mins = Math.floor((Date.now() - lhResultsAt) / 60000);
  const old = Date.now() - lhResultsAt >= LH_STALE_MS;
  el.classList.toggle('lh-stale-old', old);
  const t = old ? `Results are ${mins} min old. Odds may have moved.` : (mins < 1 ? 'Updated just now' : `Updated ${mins} min ago`);
  const span = el.firstChild;
  if (span.textContent !== t) span.textContent = t;
}
try {
document.addEventListener('lh-cno-end', () => { lhResultsAt = Date.now(); lhSyncStale(); });
} catch (e) { if (typeof cnoDiag !== 'undefined') cnoDiag.note('mobile:2244', e); }
try {
setInterval(() => { if (!document.hidden) lhSyncStale(); }, 15000);
} catch (e) { if (typeof cnoDiag !== 'undefined') cnoDiag.note('mobile:2245', e); }
try {
document.addEventListener('visibilitychange', () => { if (!document.hidden) lhSyncStale(); });
} catch (e) { if (typeof cnoDiag !== 'undefined') cnoDiag.note('mobile:2246', e); }

// While CNO is getting new results: a thin bar under the top bar
try {
(function lhAppProgress() {
  let hooked = false;
  const hook = () => {
    if (hooked) return;
    try {
      if (typeof Sys === 'undefined' || !Sys.WebForms) return;
      const prm = Sys.WebForms.PageRequestManager.getInstance();
      prm.add_beginRequest(() => document.documentElement.classList.add('lh-loading'));
      prm.add_endRequest(() => document.documentElement.classList.remove('lh-loading'));
      hooked = true;
    } catch (e) { /* ignore */ }
  };
  hook();
  document.addEventListener('click', hook, true);
  setTimeout(hook, 1500);
  // page-bridge.js passes CNO's request start / end on (the lines above can't see CNO's code)
  let stuck = null;
  document.addEventListener('lh-cno-begin', () => {
    document.documentElement.classList.add('lh-loading');
    clearTimeout(stuck); // never leave the cards dimmed if CNO's answer gets lost
    stuck = setTimeout(() => document.documentElement.classList.remove('lh-loading'), 30000);
  });
  document.addEventListener('lh-cno-end', () => { clearTimeout(stuck); document.documentElement.classList.remove('lh-loading'); });
})();
} catch (e) { if (typeof cnoDiag !== 'undefined') cnoDiag.note('mobile:2249', e); }

// ====================================================
// PHONE LAYOUT: LONG-PRESS, CHIP MENU, PULL TO REFRESH
// ====================================================

// Hold ~half a second without moving: fn() (and the tap that follows is swallowed)
function lhLongPress(el, fn) {
  let t = null, x0 = 0, y0 = 0;
  const cancel = () => { clearTimeout(t); t = null; };
  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    x0 = e.clientX; y0 = e.clientY;
    cancel();
    t = setTimeout(() => {
      t = null;
      lhDragEnd = Date.now(); // swallow the click that ends this press
      try { if (navigator.vibrate) navigator.vibrate(12); } catch (err) { /* ignore */ }
      fn();
    }, 480);
  });
  el.addEventListener('pointermove', (e) => { if (t && (Math.abs(e.clientX - x0) > 10 || Math.abs(e.clientY - y0) > 10)) cancel(); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(n => el.addEventListener(n, cancel));
  el.addEventListener('contextmenu', (e) => e.preventDefault()); // no browser menu on a long-press
}

// ---------- first-visit tour and the Tips page ----------
const LH_TOUR_KEY = 'lh_tip_tour';
const LH_TOUR_STEPS = [
  { title: 'Two shortcuts on every card', lines: [['\u2192', 'Swipe right: add it to your bet slip (again to take it out)'], ['\u2190', 'Swipe left, or tap: calc, QR, Devigger']] },
  { title: 'Filters and chips', lines: [['tap', 'Tap a chip to change that filter'], ['hold', 'Hold a chip to remove it; hold Filters for your saved filters'], ['\u2193', 'Pull the list down past the mark to refresh']] },
  { title: 'Your bet slip', lines: [['tap', 'Tap the slip bar at the bottom to open it'], ['hold', 'Hold the slip bar to clear the slip'], ['hold', 'Hold Copy for Discord to copy without opening Discord']] }
];
let lhTourChecked = false;
function lhTourMaybe() {
  if (lhTourChecked || !lhMobileOn()) return;
  lhTourChecked = true;
  try {
    chrome.storage.local.get({ [LH_TOUR_KEY]: false }, (d) => { if (!d[LH_TOUR_KEY]) setTimeout(() => lhTour(0), 600); });
  } catch (e) { /* ignore */ }
}
function lhTour(i) {
  document.getElementById('lh-tour')?.remove();
  const done = () => {
    document.getElementById('lh-tour')?.remove();
    try { chrome.storage.local.set({ [LH_TOUR_KEY]: true }); } catch (e) { /* ignore */ }
  };
  if (i >= LH_TOUR_STEPS.length) { done(); return; }
  const st = LH_TOUR_STEPS[i];
  const wrap = lhEl('div');
  wrap.id = 'lh-tour';
  const box = lhEl('div', 'lh-tour-box');
  box.setAttribute('role', 'dialog');
  box.appendChild(lhEl('div', 'lh-tour-title', st.title));
  st.lines.forEach(([k, t]) => {
    const ln = lhEl('div', 'lh-tour-line');
    ln.appendChild(lhEl('span', 'lh-tour-key', k));
    ln.appendChild(lhEl('span', '', t));
    box.appendChild(ln);
  });
  const foot = lhEl('div', 'lh-tour-foot');
  foot.appendChild(lhEl('span', 'lh-tour-step', `${i + 1} of ${LH_TOUR_STEPS.length}`));
  const skip = lhEl('button', 'lh-tour-skip', 'Skip');
  skip.type = 'button';
  skip.addEventListener('click', done);
  const next = lhEl('button', 'lh-tour-next', i === LH_TOUR_STEPS.length - 1 ? 'Done' : 'Next');
  next.type = 'button';
  next.addEventListener('click', () => lhTour(i + 1));
  if (i < LH_TOUR_STEPS.length - 1) foot.appendChild(skip);
  foot.appendChild(next);
  box.appendChild(foot);
  wrap.appendChild(box);
  document.body.appendChild(wrap);
  lhFitToScreen(wrap);
}
// ☰ › Tips and shortcuts: every gesture in one place, and the tour again
function lhOpenTips() {
  document.getElementById('lh-tips')?.remove();
  const wrap = lhEl('div', 'lh-sheet-wrap');
  wrap.id = 'lh-tips';
  const sheet = lhEl('div', 'lh-sheet');
  sheet.setAttribute('role', 'dialog');
  wrap.appendChild(sheet);
  const close = () => { wrap.classList.remove('lh-open'); setTimeout(() => wrap.remove(), 200); };
  wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
  sheet.appendChild(lhEl('div', 'lh-sheet-grab'));
  sheet.appendChild(lhEl('div', 'lh-tips-title', 'Tips and shortcuts'));
  const all = [
    ['Cards', [['tap', 'Open the bet: calc, QR, Devigger, odds by book'], ['\u2192', 'Swipe right: add to or take out of your bet slip'], ['\u2190', 'Swipe left: the same as a tap']]],
    ['Filters', [['tap', 'Tap a chip to change that filter'], ['hold', 'Hold a chip to remove it (Undo comes up)'], ['hold', 'Hold Filters for your saved filters'], ['\u2193', 'Pull the list down past the mark to refresh']]],
    ['Bet slip', [['tap', 'Tap the slip bar to open it'], ['hold', 'Hold the slip bar to clear the slip'], ['\u2190', 'Swipe a leg left to remove it'], ['tap', 'Tap the CNO or 1/2 badge on a leg to see where its fair odds came from']]],
    ['Sharing', [['hold', 'Hold Copy for Discord to copy without opening Discord']]],
    ['Game Odds', [['\u21bb', 'Turn your phone sideways for the full table']]]
  ];
  all.forEach(([group, lines]) => {
    sheet.appendChild(lhEl('div', 'lh-tips-group', group));
    lines.forEach(([k, t]) => {
      const ln = lhEl('div', 'lh-tour-line');
      ln.appendChild(lhEl('span', 'lh-tour-key', k));
      ln.appendChild(lhEl('span', '', t));
      sheet.appendChild(ln);
    });
  });
  const again = lhEl('button', 'lh-tips-again', 'Show the tour again');
  again.type = 'button';
  again.addEventListener('click', () => { close(); setTimeout(() => lhTour(0), 250); });
  sheet.appendChild(again);
  document.body.appendChild(wrap);
  lhFitToScreen(wrap);
  requestAnimationFrame(() => wrap.classList.add('lh-open'));
}

// The first time the filter sheet opens: what the long-presses do
function lhLongPressTip(body) {
  if (!body) return;
  try {
    chrome.storage.local.get({ lh_tip_longpress: false }, (d) => {
      if (d.lh_tip_longpress || !body.isConnected) return;
      const tip = lhEl('div', 'lh-tip');
      tip.appendChild(lhEl('span', '', 'Tip: long-press Filters for your saved filters, a filter chip to remove it, or the slip bar to clear the slip.'));
      const x = lhEl('button', 'lh-iconbtn', '✕');
      x.type = 'button';
      x.setAttribute('aria-label', 'Dismiss');
      x.addEventListener('click', () => tip.remove());
      tip.appendChild(x);
      body.insertBefore(tip, body.firstChild);
      chrome.storage.local.set({ lh_tip_longpress: true });
    });
  } catch (e) { /* ignore */ }
}

function lhCloseChipMenu() { document.getElementById('lh-chipmenu')?.remove(); }
// The chip whose choice list is open: tapping it again just closes the list
let lhMenuChip = null, lhMenuChipShut = 0;
try {
document.addEventListener('pointerdown', (e) => {
  const m = document.getElementById('lh-chipmenu');
  if (m && !m.contains(e.target)) {
    if (lhMenuChip && lhMenuChip.contains(e.target)) lhMenuChipShut = Date.now();
    lhCloseChipMenu();
  }
}, true);
} catch (e) { if (typeof cnoDiag !== 'undefined') cnoDiag.note('mobile:2406', e); }

// Long-press menu for a filter chip (also used for the slip bar: items = [[label, fn, cls]])
function lhPopMenu(anchor, items) {
  lhCloseChipMenu();
  const m = lhEl('div');
  m.id = 'lh-chipmenu';
  items.forEach(([label, fn, cls]) => {
    const b = lhEl('button', `lh-chipmenu-btn${cls ? ` ${cls}` : ''}`, label);
    b.type = 'button';
    b.addEventListener('click', (e) => { e.stopPropagation(); lhCloseChipMenu(); fn(); });
    m.appendChild(b);
  });
  document.body.appendChild(m);
  const r = anchor.getBoundingClientRect();
  const vw = window.visualViewport ? window.visualViewport.width : window.innerWidth;
  const vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
  const left = Math.max(8, Math.min(r.left, vw - m.offsetWidth - 8));
  const below = r.bottom + 6 + m.offsetHeight < vh - 8;
  m.style.left = `${left}px`;
  m.style.top = `${below ? r.bottom + 6 : Math.max(8, r.top - m.offsetHeight - 6)}px`;
}

// Remove one filter. Filters the extension applies by hiding rows clear right away; CNO's run an
// Update. Undo puts it back the same way.
function lhRemoveFilter(c) {
  const snap = [];
  const snapEl = (el) => { if (el) snap.push({ el, value: el.value, checked: el.checked }); };
  const store = {};
  const snapStore = (k) => { try { store[k] = sessionStorage.getItem(k); } catch (e) { /* ignore */ } };
  let update = true;
  let multi;
  const clearText = (suffix) => { const el = lhF(suffix); snapEl(el); lhSetVal(el, ''); };
  switch (c.key) {
    case 'book': { const el = lhBookSelect(); snapEl(el); if (el) lhSetVal(el, el.options[0].value); break; }
    case 'leagueSport': {
      ['DropDownListLeague', 'DropDownListSport'].forEach(sx => { const el = lhF(sx); snapEl(el); if (el) lhSetVal(el, el.options[0].value); });
      break;
    }
    case 'refine': multi = cnoMultiLeagueSelection ? cnoMultiLeagueSelection.slice() : null; setMultiLeagueSelection(null); update = false; break;
    case 'odds': clearText('TextBoxMinimumOdds'); clearText('TextBoxMaximumOdds'); break;
    case 'hours': clearText('TextBoxMaximumDateHours'); break;
    case 'market': clearText('TextBoxMarketNameContains'); break;
    case 'event':
      snapStore(AP_TOP25_STORAGE_KEY);
      if (store[AP_TOP25_STORAGE_KEY] !== null && store[AP_TOP25_STORAGE_KEY] !== undefined) sessionStorage.setItem(AP_TOP25_STORAGE_KEY, '');
      clearText('TextBoxEventNameContains');
      break;
    case 'bet':
      snapStore(BET_CONTAINS_STORAGE_KEY);
      if (store[BET_CONTAINS_STORAGE_KEY] !== null && store[BET_CONTAINS_STORAGE_KEY] !== undefined) sessionStorage.setItem(BET_CONTAINS_STORAGE_KEY, '');
      clearText('TextBoxBetNameContains');
      break;
    case 'main': { const el = lhF('CheckBoxIsMain'); snapEl(el); lhSetCheck(el, false); break; }
    case 'sameBook': { const el = lhF('CheckBoxAllowSameBookHedge'); snapEl(el); lhSetCheck(el, false); break; }
    case 'hedgeMain': { const el = lhF('CheckBoxHedgeBook_IsMain'); snapEl(el); lhSetCheck(el, true); break; }
    case 'hedge': {
      const before = lhHedgeSelection();
      lhSetHedgeBooks(null);
      lhToast(`Removed ${c.text}`, () => lhSetHedgeBooks(before));
      return;
    }
    case 'live': { const el = lhF('CheckBoxIsLive'); snapEl(el); lhSetCheck(el, false); break; }
    case 'unders': { const el = document.getElementById('cno-exclude-player-unders-cb'); snapEl(el); lhSetCheck(el, false); update = false; break; }
    case 'injured': {
      const ex = document.getElementById('cno-exclude-injured-cb'), only = document.getElementById('cno-injured-only-cb');
      update = !!(only && only.checked); // Injured Only changes what CNO searches; Exclude only hides rows
      snapEl(ex); snapEl(only); lhSetCheck(ex, false); lhSetCheck(only, false);
      break;
    }
    case 'top25': { const el = document.getElementById('cno-top25-cb'); snapEl(el); lhSetCheck(el, false); break; }
    case 'minEv': { const el = lhF('TextBoxMinimumEVPercentage'); snapEl(el); lhSetVal(el, '0%'); break; }
    case 'minLiq': clearText('TextBoxMinimumLiquidity'); break;
    default: return;
  }
  const container = getFilterAccordionContainer() || document;
  if (update) triggerFilterUpdate(container);
  lhSyncFilterChips();
  lhToast(`Removed ${c.text}`, () => {
    snap.forEach(x => {
      if (x.el.type === 'checkbox') lhSetCheck(x.el, x.checked);
      else lhSetVal(x.el, x.value);
    });
    Object.entries(store).forEach(([k, v]) => { try { if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (e) { /* ignore */ } });
    if (c.key === 'refine') setMultiLeagueSelection(multi);
    if (update) triggerFilterUpdate(container);
    lhSyncFilterChips();
  });
}

// Pull down at the top of the list (past the mark) and let go: fresh results
function lhPullToRefresh(scroll, ptr) {
  const NEED = 70;
  let y0 = null, pull = 0;
  const show = (d) => {
    ptr.style.transform = `translateY(${Math.min(d, NEED + 30) - 44}px) rotate(${d * 3}deg)`;
    ptr.style.opacity = String(Math.min(1, d / NEED));
    ptr.classList.toggle('lh-armed', d >= NEED);
  };
  const reset = () => { y0 = null; pull = 0; ptr.classList.add('lh-swipe-back'); show(0); setTimeout(() => ptr.classList.remove('lh-swipe-back'), 200); };
  scroll.addEventListener('touchstart', (e) => {
    y0 = scroll.scrollTop <= 0 && e.touches.length === 1 ? e.touches[0].clientY : null;
    pull = 0;
  }, { passive: true });
  scroll.addEventListener('touchmove', (e) => {
    if (y0 === null) return;
    const d = e.touches[0].clientY - y0;
    if (d <= 0 || scroll.scrollTop > 0) { if (pull) reset(); y0 = d <= 0 ? null : y0; return; }
    e.preventDefault(); // no browser pull-to-refresh / bounce
    pull = d * 0.5;
    show(pull);
  }, { passive: false });
  const end = () => {
    if (y0 === null) return;
    const go = pull >= NEED;
    reset();
    if (go) lhRefreshResults();
  };
  scroll.addEventListener('touchend', end);
  scroll.addEventListener('touchcancel', reset);
}

// Cards: the full event name where it fits on its line, the short one ("CLE @ CHI") where it doesn't
// (small phones, larger text). Checked again when the screen turns or the text size changes.
function lhFitCardEvents(box) {
  if (!box) return;
  // All the writes, then all the reads, then the writes again: each switch between writing and
  // measuring makes the browser lay out every card again (slow on a phone with 100 cards)
  const chips = Array.from(box.querySelectorAll('.lh-card-book[data-full]'));
  const evs = Array.from(box.querySelectorAll('.lh-card-event'));
  chips.forEach(c => { if (c.textContent !== c.dataset.full) c.textContent = c.dataset.full; });
  evs.forEach(e => { if (e.textContent !== e.dataset.full) e.textContent = e.dataset.full; e.classList.toggle('lh-wrap', false); });
  const chipsWide = chips.filter(c => {
    if (c.offsetWidth > 104) return true;
    const leg = c.closest('.lh-hleg');
    const name = leg && leg.querySelector('.lh-hleg-name');
    return !!name && name.scrollWidth > name.clientWidth + 1;
  });
  const evsWide = evs.filter(e => e.offsetWidth > e.parentNode.clientWidth + 1);
  chipsWide.forEach(c => { c.textContent = c.dataset.short; });
  evsWide.forEach(e => { e.textContent = e.dataset.short; });
  // Still too wide (very long names, big text): let it wrap rather than run off the card
  if (evsWide.length) evsWide.filter(e => e.offsetWidth > e.parentNode.clientWidth + 1).forEach(e => e.classList.add('lh-wrap'));
}
let lhFitW = 0;
try {
window.addEventListener('resize', () => {
  const w = window.innerWidth;
  if (Math.abs(w - lhFitW) < 2) return; // the keyboard opening changes the height only
  lhFitW = w;
  lhFitCardEvents(document.getElementById('lh-ev-cards'));
}, { passive: true });
} catch (e) { if (typeof cnoDiag !== 'undefined') cnoDiag.note('mobile:2555', e); }

// A quiet tag by CNO's fair odds when the devig method picked couldn't be used ("WC"); a tap says why
function lhMethTag(label, text) {
  const t = lhEl('span', 'cno-slip-cno-badge lh-meth-tag', label);
  if (!text) return t;
  t.setAttribute('role', 'button');
  t.tabIndex = 0;
  t.title = text;
  t.addEventListener('click', (e) => { e.stopPropagation(); lhToast(text); });
  return t;
}

// The first time your sharps price a bet while you're still on the default sharp sets: say so, once
function lhDefaultSharpsNote(cmp, sinfo, r) {
  if (!r || typeof cnoDefaultSharpsCheck !== 'function' || !sinfo || !sinfo.set) return;
  cnoDefaultSharpsCheck(sinfo.set, sinfo.devigMethod, (text) => {
    if (!cmp.isConnected || cmp.parentNode.querySelector('.cno-defsharps')) return;
    cmp.parentNode.insertBefore(cnoDefaultSharpsBox(text, true), cmp);
  });
}

// ====================================================
// PHONE BET SHEET: THE "YOUR SHARPS" ROW
// Where one of your sharp sets covers the bet: the sharp odds load in the background (sharing the
// game page read with the odds view) into a row under CNO's, recalculated as the odds / promo
// boxes change. Tap the row for each sharp book's odds; ↻ gets fresh ones.
// ====================================================
function lhSharpsRow(cmp, cmpRow, info, calc, redraw) {
  const sinfo = info.calc && typeof cnoSharpRowInfo === 'function' ? cnoSharpRowInfo(info.calc) : null;
  if (!sinfo) return null;
  const row = cmpRow('Your sharps', 'loading…', 'lh-evcmp-sharp');
  row.tr.setAttribute('role', 'button');
  row.tr.tabIndex = 0;
  const rf = lhEl('button', 'lh-sharps-refresh');
  rf.type = 'button';
  rf.title = 'Get the latest sharp odds';
  rf.setAttribute('aria-label', rf.title);
  rf.innerHTML = CNO_SLIP_REFRESH_SVG;
  row.name.appendChild(rf);
  const detail = lhEl('div', 'lh-sharps-detail');
  detail.hidden = true;
  cmp.after(detail);

  let r = null, busy = false;
  const draw = (c) => {
    if (busy) return null;
    if (!r) return null;
    if (!r.usable || !(r.fair > 0 && r.fair < 1)) {
      const why = r.books && r.books.length ? r.books.map(b => `${b.code}: ${b.reason || 'no line'}`).join(', ') : 'no sharp books';
      row.sub.textContent = `No usable line (${why})`;
      row.fair.textContent = '—'; row.ev.textContent = '—';
      return null;
    }
    c = c || calc();
    const pe = c.evFromP ? { ev: c.evFromP(r.fair), kellyFull: c.kellyFromP ? c.kellyFromP(r.fair) : 0 } : cnoPromoEv(r.fair, c.bd, c.promo, c.conv);
    const names = r.books.filter(b => b.usable).map(b => b.code).join(', ');
    row.sub.textContent = `${names} · ${r.mode === 'weighted' ? 'weighted' : 'average'}`;
    row.fair.textContent = cnoProbabilityToAmerican(r.fair) || '—';
    row.ev.textContent = !isFinite(pe.ev) ? '—' : (c.promo === 'free' ? `${(pe.ev * 100).toFixed(1)}%` : cnoFmtPct(pe.ev, true));
    row.ev.classList.toggle('lh-pos-text', c.promo !== 'free' && pe.ev > 0);
    row.ev.classList.toggle('lh-neg-text', c.promo !== 'free' && pe.ev < 0);
    if (row.qk) { const km = (cnoSlipKelly || { mult: 0.25 }).mult; const u = pe.kellyFull * km; row.qk.textContent = u > 0 ? `${u.toFixed(u < 0.1 ? 3 : 2)}u` : '—'; row.qk.dataset.label = typeof cnoKellyLabel === 'function' ? cnoKellyLabel(km) : 'Quarter Kelly'; }
    // Desktop calc popup: the Devigger with your sharps' fair odds
    if (r.deviggerUrl && !row.who.querySelector('.lh-sharps-devig')) {
      const dv = lhEl('a', 'lh-sharps-devig', 'Devigger ↗');
      dv.target = '_blank'; dv.rel = 'noopener';
      dv.title = "Open this bet in the Devigger with your sharps' fair odds";
      dv.addEventListener('click', (e) => e.stopPropagation());
      row.who.appendChild(dv);
    }
    const dvl = row.who.querySelector('.lh-sharps-devig');
    if (dvl && r.deviggerUrl) dvl.href = r.deviggerUrl.replace(/%25/g, '_PCT_');
    // Each sharp book (the same detail as the Sharp FV popup)
    detail.replaceChildren();
    const tbl = lhEl('table', 'cno-mkt-table');
    const hr = document.createElement('tr');
    ['Book', 'Odds', 'FV', r.mode === 'weighted' ? 'Weight' : 'Used'].forEach((h, i) => hr.appendChild(lhEl('th', i >= 2 ? 'cno-r' : '', h)));
    tbl.appendChild(hr);
    r.books.forEach(b => {
      const tr = document.createElement('tr');
      tr.appendChild(lhEl('td', 'cno-mkt-label', b.code));
      const oddsTd = lhEl('td', '', b.cells.map(cl => (cl ? cl.odds : '—')).join(' / '));
      if (b.reason) oddsTd.appendChild(lhEl('div', 'cno-mkt-liq', '⚠ ' + b.reason));
      else if (b.cells.some(cl => cl && cl.liq !== null && cl.liq !== undefined)) oddsTd.appendChild(lhEl('div', 'cno-mkt-liq', `$${Math.min(...b.cells.map(cl => (cl && cl.liq) || 0)).toLocaleString()} avail.`));
      tr.appendChild(oddsTd);
      tr.appendChild(lhEl('td', 'cno-r', b.usable && isFinite(b.fair) ? (cnoProbabilityToAmerican(b.fair) || '—') : '—'));
      tr.appendChild(lhEl('td', 'cno-r', b.usable ? (r.mode === 'weighted' ? `${Math.round(b.share * 1000) / 10}%` : '✓') : '—'));
      tbl.appendChild(tr);
    });
    detail.appendChild(tbl);
    return Object.assign({}, pe, { fair: r.fair, deviggerUrl: r.deviggerUrl || '' });
  };
  let gen = 0; // the latest load wins (a new devig method while one is loading)
  const load = async (fresh) => {
    const my = ++gen;
    busy = true;
    rf.classList.add('cno-spin');
    row.sub.textContent = 'loading…';
    try {
      sinfo.table = fresh ? await cnoFetchGameTable(sinfo.gameUrl, { group: 'sheet' }) : await cnoGameTableCached(sinfo.gameUrl, 30000, false, 'sheet');
      const res = await cnoComputeSharp(Object.assign({}, sinfo));
      const out = res.usable ? await cnoSharpFinals(res, 0) : res;
      if (my !== gen) return;
      r = out;
      if (typeof lhDefaultSharpsNote === 'function') lhDefaultSharpsNote(cmp, sinfo, r);
    } catch (e) {
      if (my !== gen) return;
      r = null;
      row.sub.textContent = e.plain ? e.message : "Couldn't read the sharp odds";
    } finally {
      if (my === gen) {
        busy = false;
        rf.classList.remove('cno-spin');
        if (cmp.isConnected) redraw();
      }
    }
  };
  rf.addEventListener('click', (e) => { e.stopPropagation(); if (!busy) load(true); });
  // The sheet's devig method ('' = CNO's): the same prices devigged again
  const defMethod = sinfo.devigMethod;
  const setMethod = (v) => { sinfo.devigMethod = v || defMethod; load(false); };
  const toggle = () => { if (r && r.usable) detail.hidden = !detail.hidden; };
  row.tr.addEventListener('click', toggle);
  row.tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') toggle(); });
  load(false);
  return { draw, setMethod };
}

// Tapping the Sportsbook or League / Sport chip: pick another straight from a list (runs an Update)
function lhChipPicker(anchor, key) {
  const items = [];
  if (key === 'book') {
    const sel = lhBookSelect();
    if (!sel) return;
    Array.from(sel.options).forEach(o => items.push({ label: o.text.trim(), on: o.value === sel.value, pick: () => lhSetVal(sel, o.value) }));
  } else {
    const league = lhF('DropDownListLeague'), sport = lhF('DropDownListSport');
    const toAll = (el) => { if (el) lhSetVal(el, el.options[0].value); };
    items.push({ label: 'All sports & leagues', on: lhIsAll(league) && lhIsAll(sport), pick: () => { toAll(league); toAll(sport); } });
    if (league) {
      items.push({ head: 'League' });
      Array.from(league.options).forEach((o, i) => {
        if (i === 0 && /^all$/i.test(o.text.trim())) return;
        items.push({ label: o.text.trim(), on: !lhIsAll(league) && o.value === league.value, pick: () => { lhSetVal(league, o.value); toAll(sport); } });
      });
    }
    if (sport) {
      items.push({ head: 'Sport' });
      Array.from(sport.options).forEach((o, i) => {
        if (i === 0 && /^all$/i.test(o.text.trim())) return;
        items.push({ label: o.text.trim(), on: lhIsAll(league) && !lhIsAll(sport) && o.value === sport.value, pick: () => { lhSetVal(sport, o.value); toAll(league); } });
      });
    }
  }
  lhCloseChipMenu();
  const m = lhEl('div');
  m.id = 'lh-chipmenu';
  m.classList.add('lh-chippicker');
  items.forEach(it => {
    if (it.head) { m.appendChild(lhEl('div', 'lh-chipmenu-head', it.head)); return; }
    const b = lhEl('button', `lh-chipmenu-btn${it.on ? ' lh-on' : ''}`, it.label);
    b.type = 'button';
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      lhCloseChipMenu();
      if (it.on) return;
      it.pick();
      triggerFilterUpdate(getFilterAccordionContainer() || document);
      lhSyncFilterChips();
    });
    m.appendChild(b);
  });
  document.body.appendChild(m);
  const r = anchor.getBoundingClientRect();
  const vw = window.visualViewport ? window.visualViewport.width : window.innerWidth;
  m.style.left = `${Math.max(8, Math.min(r.left, vw - m.offsetWidth - 8))}px`;
  m.style.top = `${r.bottom + 6}px`;
  const cur = m.querySelector('.lh-on');
  if (cur) cur.scrollIntoView({ block: 'center' });
}

// Problem report: this file ran to the end
try { if (typeof cnoDiag !== 'undefined') cnoDiag.files.push('mobile end'); } catch (e) { /* ignore */ }
