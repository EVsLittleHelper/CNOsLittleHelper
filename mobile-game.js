// Problem report: this file started (diag.js lists the order the browser ran the files in)
try { if (typeof cnoDiag !== 'undefined') cnoDiag.files.push('mobile-game'); } catch (e) { /* ignore */ }
// ====================================================
// PHONE LAYOUT: GAME ODDS (the games list and a game's odds)
// Games list: a card per game, by day; tapping opens the game.
// A game: Market / Sub-market chips; in portrait a card per line (its sides with CNO's Fair and
// the best price at your shown books, plus a +EV badge), tapping opens the line's sheet (every
// shown book's prices with EV%, CNO's Fair and your Sharp FV); turned sideways, the whole table
// (bet name pinned on the left, your shown books across, best prices marked, +EV prices tinted).
// Tapping a price: open it at the book, its QR, the Devigger (CNO's fair or your sharps).
// Only your shown books (game page settings), and books with no price for the line are left out.
// ====================================================

function lhGamesListPage() { return /\/site\/browse\/games\.aspx$/i.test(location.pathname); }
function lhGamePage() { return /\/site\/browse\/game\.aspx$/i.test(location.pathname); }
function lhMarketsPage() { return /\/site\/browse\/markets\.aspx$/i.test(location.pathname); }

let lhGameSig = '';
let lhGameLoaded = false;
let lhGameHidden = null; // Set of hidden book codes (your game page settings), once read
let lhGameAutoOpened = false;

try {
(function lhGameWatch() {
  if (!lhGamesListPage() && !lhGamePage() && !lhMarketsPage()) return;
  let hooked = false;
  const hook = () => {
    if (hooked) return;
    try {
      if (typeof Sys === 'undefined' || !Sys.WebForms) return;
      Sys.WebForms.PageRequestManager.getInstance().add_endRequest(() => { lhGameLoaded = true; lhGameSig = ''; });
      hooked = true;
    } catch (e) { /* ignore */ }
  };
  hook();
  document.addEventListener('DOMContentLoaded', hook);
  setTimeout(hook, 1500);
  // Content scripts can't see the page's Sys object, so also watch CNO's results panels:
  // any refresh means CNO has answered (results, or its message)
  const watch = () => {
    const panels = Array.from(document.querySelectorAll('[id*="UpdatePanel"]')).filter(p => !/ServerInfo/.test(p.id));
    if (!panels.length) return;
    const mo = new MutationObserver(() => { lhGameLoaded = true; mo.disconnect(); });
    panels.forEach(p => mo.observe(p, { childList: true, subtree: true }));
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch); else watch();
  document.addEventListener('lh-cno-end', () => { lhGameLoaded = true; lhGameSig = ''; }); // page-bridge.js
  if (typeof cnoHiddenGameBookCodes === 'function') {
    cnoHiddenGameBookCodes().then(s => { lhGameHidden = s || new Set(); lhGameSig = ''; }).catch(() => { lhGameHidden = new Set(); });
  } else lhGameHidden = new Set();
  // Turning the phone redraws (portrait cards / landscape table)
  window.addEventListener('resize', () => { lhGameSig = ''; });
})();
} catch (e) { if (typeof cnoDiag !== 'undefined') cnoDiag.note('mobile-game:23', e); }

// The EV Bet Slip's legs (the slip itself only runs on Positive EV): lines from a game that already
// has a leg in the slip are shown in gray with an SGP tag
let lhGameSlipLegs = [];
try {
(function () {
  try {
    const key = typeof CNO_SLIP_KEY !== 'undefined' ? CNO_SLIP_KEY : 'cno_ev_slip';
    const take = (v) => { lhGameSlipLegs = (v && Array.isArray(v.legs)) ? v.legs : []; lhGameSig = ''; };
    chrome.storage.local.get([key], (d) => take(d && d[key]));
    chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch[key]) take(ch[key].newValue); });
  } catch (e) { /* ignore */ }
})();
} catch (e) { if (typeof cnoDiag !== 'undefined') cnoDiag.note('mobile-game:57', e); }
// The side ids in the slip from this game page's game (null when none)
function lhGameSlipSides() {
  if (!lhGameSlipLegs.length || typeof cnoSlipGameId !== 'function') return null;
  const here = cnoSlipGameId(location.href);
  if (!here) return null;
  const sides = new Set();
  lhGameSlipLegs.forEach(l => {
    if (cnoSlipGameId(l.gameUrl) !== here) return;
    try { sides.add(new URL(l.gameUrl, location.origin).searchParams.get('side_id') || ''); } catch (e) { sides.add(''); }
  });
  return sides.size ? sides : null;
}

function lhLandscape() {
  const vv = window.visualViewport;
  const w = vv ? vv.width * (vv.scale || 1) : window.innerWidth, h = vv ? vv.height * (vv.scale || 1) : window.innerHeight;
  return w > h;
}

// The app screen for these pages: same frame as the tool pages
function lhGameApp(on) {
  const html = document.documentElement;
  html.classList.toggle('lh-ev-page', on);
  html.classList.toggle('lh-app-on', on);
  html.classList.toggle('lh-game-app', on);
  if (!on) return null;
  const scroll = lhEnsureApp();
  let box = document.getElementById('lh-ev-cards');
  if (!box || box.parentNode !== scroll) {
    if (box) box.remove();
    box = lhEl('div');
    box.id = 'lh-ev-cards';
    scroll.appendChild(box);
    lhGameSig = '';
  }
  lhSyncFilterChips();
  html.classList.remove('lh-booting');
  return box;
}

// ---------- the games list ----------

function processMobileGamesList() {
  if (!lhGamesListPage()) return;
  const table = document.getElementById(LH_EV_TABLE_ID);
  const hasTable = !!(table && table.querySelector('thead'));
  const noRes = !hasTable && !!(table && /no results/i.test(table.textContent)); // a fresh load with nothing found
  const on = lhMobileOn() && (hasTable || lhGameLoaded || noRes || (typeof lhHedgeError === 'function' && !!lhHedgeError()));
  const box = lhGameApp(on);
  if (!on) return;
  const heads = hasTable ? cnoSlipHeads(table) : [];
  const rows = hasTable ? Array.from(table.querySelectorAll('tbody > tr:not(.footable-row-detail)'))
    .filter(r => r.children.length >= 3 && getComputedStyle(r).display !== 'none') : [];
  const sig = `${typeof apRankingsMap !== 'undefined' ? apRankingsMap.size : 0}#${userSettings.enableApRankings ? 1 : 0}#${rows.length}#` + rows.map(r => r.textContent).join('~');
  if (sig === lhGameSig) return;
  lhGameSig = sig;
  const col = (n) => heads.indexOf(n);
  const frag = document.createDocumentFragment();
  let lastDay = null;
  rows.forEach(row => {
    const ev = col('event') >= 0 ? row.children[col('event')] : null;
    const link = ev && ev.querySelector('a[href*="game.aspx"]');
    const dateCell = col('date') >= 0 ? row.children[col('date')] : null;
    const dt = dateCell && dateCell.querySelector('datetime');
    const dateText = dt ? (dt.dataset.lhOrig || dt.textContent).replace(/\s+/g, ' ').trim() : (dateCell ? cnoCellText(dateCell) : '');
    const when = cnoSlipWhenParts({ dateUtc: dt ? (dt.getAttribute('utc') || '') : '', dateText });
    const day = when.day || dateText.replace(/\s+at\s+.*$/i, '');
    if (day !== lastDay) { frag.appendChild(lhEl('div', 'lh-game-day', day)); lastDay = day; }
    const card = lhEl(link ? 'a' : 'div', 'lh-card lh-game-card');
    if (link) card.href = link.href;
    const top = lhEl('div', 'lh-game-cardtop');
    const league = col('league') >= 0 ? cnoCellText(row.children[col('league')]) : '';
    const sport = col('sport') >= 0 ? cnoCellText(row.children[col('sport')]) : '';
    top.appendChild(lhEl('span', 'lh-game-name', cnoApEventPair(cnoCellText(ev), league || sport).full));
    top.appendChild(lhEl('span', 'lh-card-when', when.time || ''));
    card.appendChild(top);
    card.appendChild(lhEl('div', 'lh-card-sub', [lhShortLeague(league), sport].filter(Boolean).join(' · ')));
    frag.appendChild(card);
  });
  if (!rows.length) frag.appendChild(lhEl('div', 'lh-cards-empty', 'No games match these filters.'));
  box.replaceChildren(frag);
}

// ---------- the markets list ----------
// One list of market names (CNO's filters above, through the chips), with a quick search box that
// narrows the list as you type, without asking CNO again

let lhMarketsQuery = '';
function processMobileMarkets() {
  if (!lhMarketsPage()) return;
  const table = document.getElementById(LH_EV_TABLE_ID);
  const hasTable = !!(table && table.querySelector('thead'));
  const noRes = !hasTable && !!(table && /no results/i.test(table.textContent)); // a fresh load with nothing found
  const on = lhMobileOn() && (hasTable || lhGameLoaded || noRes || (typeof lhHedgeError === 'function' && !!lhHedgeError()));
  const box = lhGameApp(on);
  if (!on) return;
  const rows = hasTable ? Array.from(table.querySelectorAll('tbody > tr:not(.footable-row-detail)'))
    .filter(r => r.children.length && getComputedStyle(r).display !== 'none') : [];
  const names = rows.map(r => cnoCellText(r.children[0])).filter(Boolean);
  const sig = `M#${names.length}#${names.join('~')}`;
  if (sig === lhGameSig) return;
  lhGameSig = sig;

  const frag = document.createDocumentFragment();
  const top = lhEl('div', 'lh-mkts-top');
  const q = lhInput(lhMarketsQuery, { placeholder: `Search ${names.length} markets` });
  q.type = 'search';
  q.classList.add('lh-mkts-search');
  top.appendChild(q);
  const count = lhEl('div', 'lh-mkts-count');
  top.appendChild(count);
  frag.appendChild(top);
  const list = lhEl('div', 'lh-card lh-mkts-list');
  const items = names.map(n => {
    const it = lhEl('div', 'lh-mkts-item', n);
    list.appendChild(it);
    return it;
  });
  frag.appendChild(list);
  const empty = lhEl('div', 'lh-cards-empty', 'No markets match.');
  frag.appendChild(empty);
  const apply = () => {
    lhMarketsQuery = q.value;
    const words = q.value.toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    items.forEach(it => {
      const t = it.textContent.toLowerCase();
      const ok = words.every(w => t.includes(w));
      it.hidden = !ok;
      if (ok) shown++;
    });
    count.textContent = words.length ? `${shown} of ${names.length}` : '';
    list.hidden = !shown;
    empty.hidden = !!shown;
    if (!names.length) empty.textContent = 'No markets match these filters.';
  };
  q.addEventListener('input', apply);
  apply();
  const had = document.activeElement && document.activeElement.classList.contains('lh-mkts-search');
  box.replaceChildren(frag);
  if (had) q.focus();
}

// ---------- a game ----------

const lhGameId = (suffix) => document.getElementById(`ContentPlaceHolderMain_ContentPlaceHolderRight_${suffix}`);
function lhGameInfo() {
  const sl = (lhGameId('LabelSportLeague') || {}).textContent || '';
  const m = sl.match(/^(.*?)\s+-\s+(.*)$/);
  return {
    sport: m ? m[1].trim() : sl.trim(), league: m ? m[2].trim() : '',
    event: ((lhGameId('LabelEventName') || {}).textContent || '').trim(),
    start: ((lhGameId('LabelStartDate') || {}).textContent || '').trim(),
    market: typeof getGameMarketName === 'function' ? getGameMarketName() : ''
  };
}
// This page's address for one line (CNO's game link, at that side)
function lhGameLineUrl(row) {
  const u = new URL(location.href);
  const mk = lhGameId('DropDownListMarket'), sub = lhGameId('DropDownListSubMarket');
  if (mk && mk.value) u.searchParams.set('market_id', mk.value);
  if (sub && sub.value) u.searchParams.set('submarket_id', sub.value);
  if (row && row.id) u.searchParams.set('side_id', row.id);
  return u.toString();
}

// The lines: each with its sides, CNO's fair, and every shown book's price
function lhGameLines(table) {
  const cols = getGameColumns(table);
  const hidden = lhGameHidden || new Set();
  const books = cols.books.filter(b => !hidden.has(b.code));
  const rows = getGameDataRows(table).filter(r => getComputedStyle(r).display !== 'none');
  let groups = typeof groupGameRows === 'function' ? groupGameRows(rows, cols) : rows.map(r => [r]);
  // One-way lists (every player's anytime TD...) are a card per bet
  groups = groups.flatMap(g => (g.length > 3 ? g.map(r => [r]) : [g]));
  // In the page's order
  const order = new Map(rows.map((r, i) => [r, i]));
  groups.sort((a, b) => order.get(a[0]) - order.get(b[0]));
  const side = (row) => {
    const nameCell = cols.betName !== -1 ? row.children[cols.betName] : row.children[0];
    const fair = cols.fair !== -1 ? cellOdds(row.children[cols.fair]) : null;
    const prices = books.map(b => {
      const cell = row.children[b.idx];
      const odds = cellOdds(cell);
      if (!odds) return null;
      const a = cell.querySelector('a[href]');
      return { code: b.code, odds, url: a && /^https?:/i.test(a.href) ? a.href : '', cell };
    }).filter(Boolean);
    const fd = cnoSlipDec(fair);
    const p = fd ? 1 / fd : NaN;
    prices.forEach(x => { const d = cnoSlipDec(x.odds); x.ev = d && isFinite(p) ? p * d - 1 : NaN; });
    const best = prices.reduce((m, x) => (!m || (cnoSlipDec(x.odds) || 0) > (cnoSlipDec(m.odds) || 0) ? x : m), null);
    // Settings > Game odds > Show Avg column (prices here are already only your shown books)
    const avg = userSettings.gameAvgColumn && typeof cnoGameAvgOdds === 'function' ? cnoGameAvgOdds(prices.map(x => ({ code: x.code, cell: x.cell })), null) : '';
    return { row, name: nameCell ? getCleanCellText(nameCell) : '', fair, p, prices, best, avg };
  };
  return { cols, books, lines: groups.map(g => ({ sides: g.map(side) })) };
}

function processMobileGame() {
  if (!lhGamePage()) return;
  const table = typeof getGameTable === 'function' ? getGameTable() : null;
  const hasTable = !!(table && table.querySelector('thead'));
  const on = lhMobileOn() && (hasTable || (lhGameLoaded && !!lhGameId('DropDownListMarket')));
  const box = lhGameApp(on);
  if (!on || !lhGameHidden) return;
  const land = lhLandscape();
  document.documentElement.classList.toggle('lh-game-land', land);
  const sig = `${lhGameSlipLegs.map(l => l.lineId).join(',')}#${typeof apRankingsMap !== 'undefined' ? apRankingsMap.size : 0}#${userSettings.enableApRankings ? 1 : 0}#${land ? 'L' : 'P'}#${lhGameInfo().market}#${(lhGameId('DropDownListDevigMethod') || lhF('DropDownListDevigMethod') || {}).value}#` +
    (hasTable ? getGameDataRows(table).map(r => r.textContent).join('~') : 'none');
  if (sig === lhGameSig) return;
  lhGameSig = sig;

  const gi = lhGameInfo();
  const frag = document.createDocumentFragment();
  const head = lhEl('div', 'lh-game-head');
  head.appendChild(lhEl('div', 'lh-game-title', cnoApEventPair(gi.event, gi.league || gi.sport).full));
  head.appendChild(lhEl('div', 'lh-card-sub', [lhShortLeague(gi.league), gi.start].filter(Boolean).join(' · ')));
  frag.appendChild(head);
  if (!hasTable) {
    frag.appendChild(lhEl('div', 'lh-cards-empty', 'No odds for this market.'));
    box.replaceChildren(frag);
    return;
  }
  const data = lhGameLines(table);
  if (!land) {
    frag.appendChild(lhEl('div', 'lh-game-rotate', '↻ Turn your phone sideways for the full table'));
    data.lines.forEach(line => frag.appendChild(lhGameLineCard(line)));
  } else {
    frag.appendChild(lhGameTableView(data));
  }
  if (!data.lines.length) frag.appendChild(lhEl('div', 'lh-cards-empty', 'No odds for this market.'));
  box.replaceChildren(frag);
  if (!land) lhRotateTip();

  // Arriving from a bet's "Game odds" link: that line is marked, brought into view and opened
  const sideId = new URL(location.href).searchParams.get('side_id');
  if (sideId) {
    const target = box.querySelector(`[data-side-ids~="${CSS.escape(sideId)}"]`);
    if (target) {
      target.classList.add('lh-game-target');
      if (!lhGameAutoOpened) {
        lhGameAutoOpened = true;
        setTimeout(() => {
          target.scrollIntoView({ block: 'center' });
          if (!land) { const line = data.lines.find(l => l.sides.some(s => s.row.id === sideId)); if (line) lhOpenGameLine(line); }
        }, 150);
      }
    }
  }
}

function lhGameLineCard(line) {
  const card = lhEl('div', 'lh-card lh-gline');
  card.setAttribute('role', 'button');
  card.tabIndex = 0;
  card.dataset.sideIds = line.sides.map(s => s.row.id).filter(Boolean).join(' ');
  // This game has a bet in the slip, and it isn't this line: gray, with an SGP tag
  const slipSides = lhGameSlipSides();
  const sameGame = !!slipSides && !line.sides.some(s => s.row.id && slipSides.has(s.row.id));
  const showAvg = !!userSettings.gameAvgColumn; // Settings > Game odds > Show Avg column
  const grid = lhEl('div', showAvg ? 'lh-gline-grid lh-gline-grid-avg' : 'lh-gline-grid');
  grid.appendChild(lhEl('span', ''));
  grid.appendChild(lhEl('span', ''));
  if (showAvg) grid.appendChild(lhEl('span', 'lh-gline-h', 'Avg'));
  grid.appendChild(lhEl('span', 'lh-gline-h', 'Fair'));
  grid.appendChild(lhEl('span', 'lh-gline-h', 'Best'));
  let top = null;
  line.sides.forEach(s => {
    grid.appendChild(lhEl('span', 'lh-gline-name', s.name));
    // How many of your shown books price this side
    const n = s.prices.length;
    const cnt = lhEl('span', 'lh-gline-count', String(n));
    cnt.title = `${n} book${n === 1 ? '' : 's'} with odds`;
    grid.appendChild(cnt);
    if (showAvg) grid.appendChild(lhEl('span', 'lh-gline-fair lh-gline-avg', s.avg || '—'));
    grid.appendChild(lhEl('span', 'lh-gline-fair', s.fair || '—'));
    const best = lhEl('span', 'lh-gline-best');
    if (s.best) {
      best.appendChild(document.createTextNode(s.best.odds));
      best.appendChild(lhEl('span', 'lh-card-book', s.best.code));
    } else best.textContent = '—';
    grid.appendChild(best);
    s.prices.forEach(x => { if (isFinite(x.ev) && (!top || x.ev > top.ev)) top = x; });
  });
  card.appendChild(grid);
  if (sameGame && typeof cnoSgpTag === 'function') {
    card.classList.add('lh-gline-samegame');
    const firstName = grid.querySelector('.lh-gline-name');
    if (firstName) firstName.appendChild(cnoSgpTag());
  }
  // +EV badge: the best price above fair value at your shown books
  if (top && top.ev > 0) card.appendChild(lhEl('div', 'lh-gline-ev', `+${(top.ev * 100).toFixed(1)}% ${top.code}`));
  card.addEventListener('click', () => lhOpenGameLine(line));
  card.addEventListener('keydown', (e) => { if (e.key === 'Enter') lhOpenGameLine(line); });
  return card;
}

// Landscape: the whole table
function lhGameTableView(data) {
  const wrap = lhEl('div', 'lh-gtable-wrap');
  const t = lhEl('table', 'lh-gtable');
  const used = data.books.filter(b => data.lines.some(l => l.sides.some(s => s.prices.some(x => x.code === b.code))));
  const hr = document.createElement('tr');
  hr.appendChild(lhEl('th', 'lh-gt-name', 'Bet'));
  const showAvg = !!userSettings.gameAvgColumn;
  if (showAvg) hr.appendChild(lhEl('th', '', 'Avg'));
  hr.appendChild(lhEl('th', '', 'Fair'));
  used.forEach(b => hr.appendChild(lhEl('th', '', b.code)));
  const thead = document.createElement('thead');
  thead.appendChild(hr);
  t.appendChild(thead);
  const tb = document.createElement('tbody');
  data.lines.forEach((line, li) => {
    line.sides.forEach((s, si) => {
      const tr = document.createElement('tr');
      if (si === line.sides.length - 1) tr.classList.add('lh-gt-lineend');
      tr.dataset.sideIds = s.row.id || '';
      if (li % 2) tr.classList.add('lh-gt-alt');
      tr.appendChild(lhEl('td', 'lh-gt-name', s.name));
      if (showAvg) tr.appendChild(lhEl('td', 'lh-gt-fair', s.avg || '—'));
      tr.appendChild(lhEl('td', 'lh-gt-fair', s.fair || '—'));
      used.forEach(b => {
        const x = s.prices.find(p => p.code === b.code);
        const td = lhEl('td', '', x ? x.odds : '');
        if (x) {
          if (s.best && x.odds === s.best.odds) td.classList.add('lh-gt-best');
          if (isFinite(x.ev) && x.ev > 0) td.classList.add('lh-gt-ev');
          td.addEventListener('click', (e) => { e.stopPropagation(); lhGamePriceMenu(td, line, s, x, null); });
        }
        tr.appendChild(td);
      });
      tb.appendChild(tr);
    });
  });
  t.appendChild(tb);
  wrap.appendChild(t);
  return wrap;
}

// A line's sheet: every shown book's prices (EV% vs CNO's fair, or your Sharp FV once it's in)
function lhOpenGameLine(line) {
  document.getElementById('lh-actions')?.remove();
  const gi = lhGameInfo();
  const wrap = lhEl('div', 'lh-sheet-wrap');
  wrap.id = 'lh-actions';
  const sheet = lhEl('div', 'lh-sheet lh-bet-sheet lh-gline-sheet');
  sheet.setAttribute('role', 'dialog');
  wrap.appendChild(sheet);
  wrap.addEventListener('click', (e) => { if (e.target === wrap) lhCloseActions(); });
  const top = lhEl('div', 'lh-sheet-top');
  top.appendChild(lhEl('div', 'lh-sheet-grab'));
  const title = lhEl('div', 'lh-sheet-title');
  title.appendChild(lhEl('div', 'lh-sheet-name', gi.market));
  title.appendChild(lhEl('div', 'lh-sheet-sub', [line.sides.map(s => s.name).join(' / '), lhShortLeague(gi.league)].filter(Boolean).join(' · ')));
  top.appendChild(title);
  sheet.appendChild(top);
  lhPullToClose(top, () => sheet, () => true, lhCloseActions);

  const sharp = line.sides.map(() => null); // each side's sharp result, once read
  const tbl = lhEl('table', 'cno-mkt-table lh-gline-table');
  const draw = () => {
    tbl.replaceChildren();
    const hr = document.createElement('tr');
    hr.appendChild(lhEl('th', '', ''));
    line.sides.forEach(s => hr.appendChild(lhEl('th', 'cno-r', s.name)));
    tbl.appendChild(hr);
    const fairRow = document.createElement('tr');
    fairRow.className = 'cno-mkt-fair';
    fairRow.appendChild(lhEl('td', 'cno-mkt-label', 'CNO fair'));
    line.sides.forEach(s => fairRow.appendChild(lhEl('td', 'cno-r', s.fair || '—')));
    tbl.appendChild(fairRow);
    if (userSettings.gameAvgColumn) {
      const avgRow = document.createElement('tr');
      avgRow.className = 'cno-mkt-fair';
      avgRow.appendChild(lhEl('td', 'cno-mkt-label', 'Avg'));
      line.sides.forEach(s => avgRow.appendChild(lhEl('td', 'cno-r', s.avg || '—')));
      tbl.appendChild(avgRow);
    }
    if (sharp.some(r => r)) {
      const sr = document.createElement('tr');
      sr.className = 'cno-mkt-fair lh-gline-sharp';
      sr.appendChild(lhEl('td', 'cno-mkt-label', 'Sharp FV'));
      sharp.forEach(r => sr.appendChild(lhEl('td', 'cno-r', r && r.usable && r.fair > 0 && r.fair < 1 ? (cnoProbabilityToAmerican(r.fair) || '—') : '—')));
      tbl.appendChild(sr);
    }
    // Books: those with a price on any side, best first on the first side
    const codes = [];
    line.sides.forEach(s => s.prices.forEach(x => { if (!codes.includes(x.code)) codes.push(x.code); }));
    const price = (s, c) => s.prices.find(x => x.code === c);
    codes.sort((a, b) => (cnoSlipDec((price(line.sides[0], b) || {}).odds) || 0) - (cnoSlipDec((price(line.sides[0], a) || {}).odds) || 0));
    codes.forEach(c => {
      const tr = document.createElement('tr');
      tr.appendChild(lhEl('td', 'cno-mkt-label', c));
      line.sides.forEach((s, si) => {
        const x = price(s, c);
        const td = lhEl('td', 'cno-r');
        if (!x) { td.textContent = '—'; td.classList.add('cno-mkt-none'); tr.appendChild(td); return; }
        if (s.best && x.odds === s.best.odds) td.classList.add('cno-mkt-best');
        td.appendChild(document.createTextNode(x.odds));
        // EV% against your Sharp FV when it's in, otherwise CNO's fair
        const r = sharp[si];
        const p = r && r.usable && r.fair > 0 && r.fair < 1 ? r.fair : s.p;
        const d = cnoSlipDec(x.odds);
        const ev = d && isFinite(p) ? p * d - 1 : NaN;
        if (isFinite(ev)) td.appendChild(lhEl('div', `lh-gline-evp${ev > 0 ? ' lh-pos-text' : ''}`, `${ev > 0 ? '+' : ''}${(ev * 100).toFixed(1)}%`));
        td.classList.add('lh-gline-price');
        td.addEventListener('click', (e) => { e.stopPropagation(); lhGamePriceMenu(td, line, s, x, r); });
        tr.appendChild(td);
      });
      tbl.appendChild(tr);
    });
  };
  draw();
  sheet.appendChild(tbl);
  // Only one of your shown books has this line (alt lines often are): say so
  const offered = [];
  line.sides.forEach(s => s.prices.forEach(x => { if (!offered.includes(x.code)) offered.push(x.code); }));
  if (offered.length === 1) sheet.appendChild(lhEl('div', 'lh-gline-only', `Only ${getGameBookFullName(offered[0])} offers this line among your shown books.`));
  const note = lhEl('div', 'lh-gline-note', 'Tap a price to open it at the book, see its QR, or devig it.');
  sheet.appendChild(note);

  // Sharp FV: your sharp set for this league / market, read from this page's table
  const set = typeof cnoFindSharpSet === 'function' && typeof cnoSharpConfig !== 'undefined' && cnoSharpConfig &&
    userSettings.customSharpDevig ? cnoFindSharpSet(cnoSharpConfig, gi.sport, gi.league, gi.market) : null;
  if (set && typeof cnoComputeSharp === 'function') {
    const status = lhEl('div', 'lh-gline-note', 'Sharp FV: loading…');
    sheet.insertBefore(status, note);
    const table = getGameTable();
    Promise.all(line.sides.map(s => {
      const best = s.best || s.prices[0];
      if (!best) return Promise.resolve(null);
      const fvUrl = lhGameDevigUrl(gi, s, best.odds);
      return cnoComputeSharp({
        sport: gi.sport, league: gi.league, set, fvUrl, gameUrl: lhGameLineUrl(s.row), table,
        devigMethod: cnoSharpConfig.devigMethod || 'worstcase', market: gi.market, event: gi.event, betName: s.name,
        bookName: getGameBookFullName(best.code), tableOdds: best.odds
      }).then(res => (res.usable ? cnoSharpFinals(res, 0) : res)).catch(() => null);
    })).then(rs => {
      rs.forEach((r, i) => { sharp[i] = r; });
      const ok = rs.filter(r => r && r.usable);
      status.textContent = ok.length ? `Sharp FV from ${ok[0].books.filter(b => b.usable).map(b => b.code).join(', ')} (${ok[0].mode === 'weighted' ? 'weighted' : 'average'})` : 'Sharp FV: no usable sharp line';
      if (sheet.isConnected) draw();
    });
  }

  document.body.appendChild(wrap);
  lhFitToScreen(wrap);
  requestAnimationFrame(() => wrap.classList.add('lh-open'));
}

// The Devigger for one side at one price, on CNO's fair
function lhGameDevigUrl(gi, s, odds) {
  if (!s.fair) return '';
  const legOdds = typeof cnoBuildDeviggerLegOdds === 'function'
    ? cnoBuildDeviggerLegOdds(String(s.fair).replace('+', ''), gi.event, gi.market, s.name, gi.league)
    : String(s.fair).replace('+', '');
  return `http://crazyninjamike.com/Public/sportsbooks/sportsbook_devigger.aspx?autofill=1&LegOdds=${encodeURIComponent(legOdds)}&FinalOdds=${encodeURIComponent(String(odds).replace('+', ''))}`;
}

// Tapping a price: Open at the book, QR, Devigger (CNO fair), Devigger (your sharps)
function lhGamePriceMenu(anchor, line, s, x, sharpRes) {
  const gi = lhGameInfo();
  const book = getGameBookFullName(x.code);
  const items = [];
  if (x.url) {
    items.push([`Open at ${x.code}`, () => cnoOpenBook(x.url)]);
    if (typeof openQrPopup === 'function') items.push(['QR code', () => openQrPopup(x.url, book, { event: gi.event, betName: s.name, odds: x.odds })]);
  }
  const cno = lhGameDevigUrl(gi, s, x.odds);
  if (cno) items.push(['Devigger (CNO fair)', () => window.open(cno, '_blank', 'noopener')]);
  if (sharpRes && sharpRes.usable && sharpRes.deviggerUrl) {
    items.push(['Devigger (your sharps)', () => {
      try { const u = new URL(sharpRes.deviggerUrl); u.searchParams.set('FinalOdds', String(x.odds).replace('+', '')); window.open(u.toString(), '_blank', 'noopener'); } catch (e) { /* ignore */ }
    }]);
  }
  if (!x.url) items.push(['No link: turn on Deep links in Filters', () => lhOpenFilters()]);
  lhPopMenu(anchor, items);
}

// ---------- Market / Sub-market chips ----------

// A list to pick from (with a search box when it's long); picking runs CNO's own change
function lhGameSelectPicker(anchor, sel, label) {
  if (!sel) return;
  lhCloseChipMenu();
  const m = lhEl('div');
  m.id = 'lh-chipmenu';
  m.classList.add('lh-chippicker', 'lh-game-picker');
  m.addEventListener('pointerdown', (e) => e.stopPropagation());
  m.appendChild(lhEl('div', 'lh-chipmenu-head', label));
  let search = null;
  if (sel.options.length > 12) {
    search = lhInput('', { placeholder: 'Search' });
    search.classList.add('lh-picker-search');
    m.appendChild(search);
  }
  const list = lhEl('div', 'lh-picker-list');
  const btns = Array.from(sel.options).map(o => {
    const b = lhEl('button', `lh-chipmenu-btn${o.value === sel.value ? ' lh-on' : ''}`, o.text.trim());
    b.type = 'button';
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      lhCloseChipMenu();
      if (o.value === sel.value) return;
      lhGameAutoOpened = true; // a new market: no auto-open
      sel.value = o.value;
      sel.dispatchEvent(new Event('change', { bubbles: true })); // CNO's onchange loads it
    });
    list.appendChild(b);
    return b;
  });
  m.appendChild(list);
  if (search) {
    search.addEventListener('input', () => {
      const q = search.value.trim().toLowerCase();
      btns.forEach(b => { b.hidden = !!q && !b.textContent.toLowerCase().includes(q); });
    });
  }
  document.body.appendChild(m);
  const r = anchor.getBoundingClientRect();
  const vw = window.visualViewport ? window.visualViewport.width : window.innerWidth;
  m.style.left = `${Math.max(8, Math.min(r.left, vw - m.offsetWidth - 8))}px`;
  m.style.top = `${r.bottom + 6}px`;
  const cur = m.querySelector('.lh-on');
  if (cur) cur.scrollIntoView({ block: 'center' });
}

// Game Odds list: search games by event or team name (CNO's "Event name contains")
function lhEventSearch(anchor) {
  const box = lhF('TextBoxEventNameContains');
  if (!box) return;
  lhCloseChipMenu();
  const m = lhEl('div');
  m.id = 'lh-chipmenu';
  m.classList.add('lh-chippicker', 'lh-event-search');
  m.addEventListener('pointerdown', (e) => e.stopPropagation());
  m.appendChild(lhEl('div', 'lh-chipmenu-head', 'Event or team'));
  const input = lhInput(lhRawText('TextBoxEventNameContains'), { placeholder: 'e.g. Lakers' });
  input.type = 'search';
  input.enterKeyHint = 'search';
  input.classList.add('lh-picker-search');
  m.appendChild(input);
  const row = lhEl('div', 'lh-event-search-row');
  const go = (v) => {
    lhCloseChipMenu();
    if (box.value.trim() === v) return;
    lhSetVal(box, v);
    triggerFilterUpdate(getFilterAccordionContainer() || document);
    lhSyncFilterChips();
  };
  const clear = lhEl('button', 'lh-chipmenu-btn lh-event-clear', 'Clear');
  clear.type = 'button';
  clear.disabled = !box.value.trim();
  clear.addEventListener('click', (e) => { e.stopPropagation(); go(''); });
  const search = lhEl('button', 'lh-event-go', 'Search');
  search.type = 'button';
  search.addEventListener('click', (e) => { e.stopPropagation(); go(input.value.trim()); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(input.value.trim()); } });
  row.appendChild(clear);
  row.appendChild(search);
  m.appendChild(row);
  document.body.appendChild(m);
  const r = anchor.getBoundingClientRect();
  const vw = window.visualViewport ? window.visualViewport.width : window.innerWidth;
  m.style.left = `${Math.max(8, Math.min(r.left, vw - m.offsetWidth - 8))}px`;
  m.style.top = `${r.bottom + 6}px`;
  setTimeout(() => { input.focus(); input.select(); }, 50);
}

// The game page's filter sheet: market, sub-market, devig method, deep links
function lhOpenGameFilters() {
  document.getElementById('lh-filters')?.remove();
  document.getElementById('lh-actions')?.remove();
  const wrap = lhEl('div', 'lh-sheet-wrap lh-filters-wrap');
  wrap.id = 'lh-filters';
  const sheet = lhEl('div', 'lh-sheet lh-fsheet');
  wrap.appendChild(sheet);
  wrap.addEventListener('click', (e) => { if (e.target === wrap) lhCloseFilters(); });
  const top = lhEl('div', 'lh-fsheet-top');
  top.appendChild(lhEl('div', 'lh-sheet-grab'));
  const head = lhEl('div', 'lh-fsheet-head');
  head.appendChild(lhEl('div', 'lh-fsheet-title', 'Filters'));
  const x = lhEl('button', 'lh-iconbtn', '✕');
  x.type = 'button';
  x.addEventListener('click', lhCloseFilters);
  head.appendChild(x);
  top.appendChild(head);
  sheet.appendChild(top);
  lhPullToClose(top, () => sheet, () => true, lhCloseFilters);
  const body = lhEl('div', 'lh-fsheet-body');
  sheet.appendChild(body);
  // Each one applies when changed (CNO reloads the odds)
  const live = (real, label) => {
    if (!real) return;
    const s = lhSelectFrom(real);
    s.addEventListener('change', () => { lhCloseFilters(); real.value = s.value; real.dispatchEvent(new Event('change', { bubbles: true })); });
    body.appendChild(lhField(label, s));
  };
  live(lhGameId('DropDownListMarket'), 'Market');
  live(lhGameId('DropDownListSubMarket'), 'Sub-market');
  live(lhF('DropDownListDevigMethod'), 'Devig method');
  const deep = lhGameId('CheckBoxDeepLinkOddsScreen');
  if (deep) {
    const c = lhCheck('Deep links (open bets at the book)', deep.checked);
    c.cb.addEventListener('change', () => { lhCloseFilters(); deep.click(); });
    body.appendChild(c.el);
  }
  const shown = lhEl('button', 'lh-link', 'Choose your shown books (Little Helper settings)');
  shown.type = 'button';
  shown.addEventListener('click', () => { try { chrome.runtime.sendMessage({ type: 'cno-open-options', sameTab: true }); } catch (e) { /* ignore */ } });
  body.appendChild(shown);
  document.body.appendChild(wrap);
  lhFitToScreen(wrap);
  requestAnimationFrame(() => wrap.classList.add('lh-open'));
}

// ---------- first visit: "turn your phone sideways" ----------

const LH_ROTATE_TIP_KEY = 'lh_tip_rotate';
let lhRotateTipChecked = false;
function lhRotateTip() {
  if (lhRotateTipChecked) return;
  lhRotateTipChecked = true;
  try {
    chrome.storage.local.get({ [LH_ROTATE_TIP_KEY]: false }, (d) => {
      if (d[LH_ROTATE_TIP_KEY] || lhLandscape() || document.getElementById('lh-rotate-tip')) return;
      const wrap = lhEl('div');
      wrap.id = 'lh-rotate-tip';
      const box = lhEl('div', 'lh-rotate-box');
      const phone = lhEl('div', 'lh-rotate-phone');
      phone.innerHTML = '<svg viewBox="0 0 24 24" width="64" height="64" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/></svg>';
      box.appendChild(phone);
      box.appendChild(lhEl('div', 'lh-rotate-title', 'Turn your phone sideways'));
      box.appendChild(lhEl('div', 'lh-rotate-text', 'for the traditional game odds table: every book across, best prices marked.'));
      const ok = lhEl('button', 'lh-rotate-ok', 'Got it');
      ok.type = 'button';
      const close = () => {
        wrap.remove();
        try { chrome.storage.local.set({ [LH_ROTATE_TIP_KEY]: true }); } catch (e) { /* ignore */ }
      };
      ok.addEventListener('click', close);
      wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
      // Turning the phone counts as seen
      window.addEventListener('resize', () => { if (wrap.isConnected && lhLandscape()) close(); });
      box.appendChild(ok);
      wrap.appendChild(box);
      document.body.appendChild(wrap);
      lhFitToScreen(wrap);
    });
  } catch (e) { /* ignore */ }
}

// Problem report: this file ran to the end
try { if (typeof cnoDiag !== 'undefined') cnoDiag.files.push('mobile-game end'); } catch (e) { /* ignore */ }
