// Problem report: this file started (diag.js lists the order the browser ran the files in)
try { if (typeof cnoDiag !== 'undefined') cnoDiag.files.push('bet-slip'); } catch (e) { /* ignore */ }
// ====================================================
// EV BET SLIP (Positive EV page)
// Legs are added with the + next to a row's EV% or bet name (or "Add to EV Bet Slip" in the
// Calc popup) and kept in storage until cleared, so the slip survives refreshes and is shared by
// every open tab. One sportsbook per slip; two legs from the same game (event + start time) make
// it a same game parlay, where combined odds / EV / Devigger / Discord are off.
// EV is worked out here: product of each leg's fair win chance x the parlay's decimal odds - 1,
// with CNO's fair odds, or (Sharps, chosen each time) each leg's custom sharp FV where it has one.
// ====================================================

const CNO_SLIP_KEY = 'cno_ev_slip'; // { book, bookCode, legs: [...], boost, oddsEdit }
let cnoSlip = { book: '', bookCode: '', legs: [], boost: '', oddsEdit: null };
let cnoSlipLoaded = false;
const cnoSlipUi = { open: false, pinned: false, sharp: false, closeTimer: null, pulse: false };
const cnoSlipSharp = new Map(); // lineId -> { status: 'loading' | 'ok' | 'none', p, r }
let cnoSlipKelly = null;        // { mult, bankroll }
let cnoSlipRenderSig = '';

function cnoSlipOnPage() {
  return /\/site\/tools\/positive-ev\.aspx/i.test(window.location.pathname);
}

function cnoSlipLoad() {
  try {
    chrome.storage.local.get([CNO_SLIP_KEY], (d) => {
      const s = d && d[CNO_SLIP_KEY];
      if (s && Array.isArray(s.legs)) cnoSlip = Object.assign({ book: '', bookCode: '', legs: [], boost: '', oddsEdit: null }, s);
      cnoSlipLoaded = true;
      cnoSlipRender(true);
    });
    // Other tabs: same slip
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !changes[CNO_SLIP_KEY]) return;
      const s = changes[CNO_SLIP_KEY].newValue;
      cnoSlip = s && Array.isArray(s.legs) ? Object.assign({ book: '', bookCode: '', legs: [], boost: '', oddsEdit: null }, s)
        : { book: '', bookCode: '', legs: [], boost: '', oddsEdit: null };
      cnoSlipRender(true);
    });
  } catch (e) { cnoSlipLoaded = true; }
}
if (cnoSlipOnPage()) cnoSlipLoad();

function cnoSlipSave() {
  try { chrome.storage.local.set({ [CNO_SLIP_KEY]: cnoSlip }); } catch (e) { /* ignore */ }
}

// ---------- reading a row ----------

function cnoSlipHeads(table) {
  return Array.from(cnoHeadThs(table)).map(th => th.textContent.replace(/\s+/g, ' ').trim().toLowerCase());
}

function cnoSlipRowLineId(row, heads) {
  const i = heads.indexOf('sportsbook');
  const cell = i >= 0 ? row.children[i] : null;
  const a = cell && cell.querySelector('a[href*="line_id="]');
  const m = a && a.href.match(/line_id=(\d+)/);
  return m ? m[1] : '';
}

function cnoSlipLegFromRow(row) {
  const table = row && row.closest('table');
  if (!table) return null;
  const heads = cnoSlipHeads(table);
  const cellAt = (n) => { const i = heads.indexOf(n); return i >= 0 ? row.children[i] : null; };
  const text = (n) => { const c = cellAt(n); return c ? cnoCellText(c) : ''; };
  const lineId = cnoSlipRowLineId(row, heads);
  const odds = extractAmericanOdds(text('odds'));
  const fair = extractAmericanOdds(text('fair odds'));
  if (!lineId || !odds || !fair) return null;
  const dateCell = cellAt('date');
  const dt = dateCell && dateCell.querySelector('datetime');
  const eventCell = cellAt('event');
  const gameLink = eventCell && eventCell.querySelector('a[href*="game.aspx"]');
  const calc = row.querySelector('input[type="button"][value^="Calc"]');
  let fvUrl = '';
  try { fvUrl = calc && typeof getCalcRowDeviggerUrl === 'function' ? (getCalcRowDeviggerUrl(calc) || '') : ''; } catch (e) { /* ignore */ }
  return {
    lineId,
    book: text('sportsbook'),
    sport: text('sport'),
    league: text('league'),
    event: text('event'),
    gameUrl: gameLink ? gameLink.href : '',
    dateUtc: dt ? (dt.getAttribute('utc') || '') : '',
    dateText: dt ? (dt.dataset.lhOrig || dt.textContent).replace(/\s+/g, ' ').trim() : text('date'),
    market: text('market'),
    betName: text('bet name'),
    odds,
    fair,
    prevOdds: '',
    fvUrl,
    minBooks: cnoPageMinBooks()
  };
}
// The Min Books filter on this page (null when the page has none)
function cnoPageMinBooks() {
  const el = document.querySelector('[id$="TextBoxMinimumOddsProviderCount"]');
  const n = el ? parseInt(String(el.value).trim(), 10) : NaN;
  return isFinite(n) && n > 0 ? n : null;
}

// ---------- dates ----------

// "11/24/2026 3:00:00 AM" (UTC) -> Date
function cnoSlipDate(leg) {
  const m = String(leg.dateUtc || '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AP]M)$/i);
  if (!m) return null;
  let h = Number(m[4]) % 12;
  if (/pm/i.test(m[7])) h += 12;
  return new Date(Date.UTC(Number(m[3]), Number(m[1]) - 1, Number(m[2]), h, Number(m[5]), Number(m[6] || 0)));
}

// { day: "Today" / "Tomorrow" / "Wed Nov 26", time: "7:40 PM" }
// (One formatter each, made once: toLocaleDateString with options builds a new one every call,
// which added up over 100 cards on every Update.)
const CNO_FMT_DAY = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const CNO_FMT_TIME = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });
function cnoSlipWhenParts(leg) {
  const d = cnoSlipDate(leg);
  if (!d) {
    const m = String(leg.dateText || '').match(/^(.*?)\s+at\s+(.+)$/i);
    return m ? { day: m[1].replace(/,/g, ''), time: m[2] } : { day: leg.dateText || '', time: '' };
  }
  const start = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(d) - start(new Date())) / 86400000);
  const day = diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow'
    : CNO_FMT_DAY.format(d).replace(/,/g, '');
  const time = CNO_FMT_TIME.format(d);
  return { day, time, daysOut: diff };
}
// Phone cards: the time's class: faint red tomorrow, getting redder each day out (7+ = strongest)
function cnoWhenDayClass(when) {
  if (!when || !when.day || when.day === 'Today') return '';
  if (typeof userSettings !== 'undefined' && userSettings.dateDaysColor === false) return '';
  const n = typeof when.daysOut === 'number' && when.daysOut > 0 ? Math.min(7, when.daysOut) : 1;
  return ` lh-not-today lh-days-${n}`;
}

function cnoSlipEventKey(leg) {
  return `${String(leg.event || '').toLowerCase()}|${leg.dateUtc || leg.dateText || ''}`;
}
// The game a bet belongs to: CNO's game_id from its game link (any market, any period), else the
// event and start time
function cnoSlipGameId(url) {
  try { return url ? (new URL(url, location.origin).searchParams.get('game_id') || '') : ''; } catch (e) { return ''; }
}
function cnoSlipGameKey(leg) {
  const id = cnoSlipGameId(leg && leg.gameUrl);
  return id ? `g:${id}` : `e:${cnoSlipEventKey(leg || {})}`;
}
// Games that already have a leg in the slip
function cnoSlipGameKeys() { return new Set(cnoSlip.legs.map(cnoSlipGameKey)); }
// A small "SGP" tag for bets from a game already in the slip (not the slip's own bets)
function cnoSgpTag(cls) {
  const t = document.createElement('span');
  t.className = cls || 'cno-sgp-tag';
  t.textContent = 'SGP';
  t.title = 'Same game as a bet in your EV Bet Slip';
  return t;
}

function cnoSlipIsSgp() {
  const seen = new Set();
  for (const l of cnoSlip.legs) {
    const k = cnoSlipEventKey(l);
    if (seen.has(k)) return true;
    seen.add(k);
  }
  return false;
}

function cnoSlipBookDisplay(name) {
  return String(name || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
}

// ---------- adding / removing ----------

function cnoSlipHas(lineId) {
  return cnoSlip.legs.some(l => l.lineId === lineId);
}

function cnoSlipRemove(lineId) {
  cnoSlip.legs = cnoSlip.legs.filter(l => l.lineId !== lineId);
  cnoSlip.oddsEdit = null;
  if (!cnoSlip.legs.length) { cnoSlip.book = ''; cnoSlip.bookCode = ''; cnoSlip.boost = ''; cnoSlip.promo = ''; cnoSlip.conv = ''; }
  cnoSlipSharp.delete(lineId);
  cnoSlipSave();
  cnoSlipRender(true);
}

function cnoSlipClear() {
  cnoSlip.legs = [];
  cnoSlip.boost = ''; // back to Profit boost, 0%
  cnoSlip.promo = '';
  cnoSlip.conv = '';
  cnoSlip.book = '';
  cnoSlip.bookCode = '';
  cnoSlip.oddsEdit = null;
  cnoSlipSharp.clear();
  cnoSlipSave();
  cnoSlipRender(true);
}

async function cnoSlipToggle(leg) {
  if (!leg) return;
  if (cnoSlipHas(leg.lineId)) { cnoSlipRemove(leg.lineId); return; }
  if (cnoSlip.legs.length && cnoSlip.book !== leg.book) {
    const ok = await cnoSlipConfirmSwitch(leg.book);
    if (!ok) return;
    cnoSlip.legs = [];
    cnoSlip.oddsEdit = null;
    cnoSlipSharp.clear();
  }
  if (!cnoSlip.legs.length) {
    cnoSlip.book = leg.book;
    let code = null;
    try { code = (await cnoBookCodeForName(leg.book)) || (await cnoBookCodeForName(cnoSlipBookDisplay(leg.book))); } catch (e) { /* ignore */ }
    cnoSlip.bookCode = code || cnoSlipBookDisplay(leg.book).split(/\s+/).map(w => w[0]).join('').toUpperCase().slice(0, 3);
  }
  const wasSgp = cnoSlipIsSgp();
  leg.oddsAt = Date.now(); // when these odds were read (the slip warns once they're old)
  cnoSlip.legs.push(leg);
  cnoSlip.oddsEdit = null;
  cnoSlipSave();
  if (!wasSgp && cnoSlipIsSgp()) cnoSlipToast('sgp', 'Same game parlay: these legs are correlated (one result makes another more or less likely), so multiplying their chances would give the wrong odds. The book prices them together, so combined odds and EV% are hidden and Copy for Discord is off. Open in Devigger still sends the legs.');
  if (cnoSlipUi.sharp) cnoSlipLoadSharp();
  cnoSlipUi.pulse = true;
  cnoSlipRender(true);
}

function cnoSlipConfirmSwitch(newBook) {
  return new Promise(resolve => {
    const n = cnoSlip.legs.length;
    const { modal, body, close } = createSavedFilterModal(`${cnoIconSvg('swap', 17)} Switch sportsbook`, 420, 1000003);
    const p = document.createElement('div');
    p.style.cssText = 'font-size:0.9rem; color:#334155; line-height:1.45;';
    p.textContent = `Your slip has ${n} ${cnoSlipBookDisplay(cnoSlip.book)} leg${n === 1 ? '' : 's'}. Clear it and start a new ${cnoSlipBookDisplay(newBook)} slip?`;
    const row = document.createElement('div');
    row.style.cssText = 'display:flex; justify-content:flex-end; gap:8px;';
    const mk = (label, primary) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.style.cssText = primary
        ? 'background:#0284c7; color:#fff; border:none; border-radius:6px; padding:7px 14px; font-weight:600; cursor:pointer;'
        : 'background:#fff; color:#334155; border:1px solid #cbd5e1; border-radius:6px; padding:7px 14px; cursor:pointer;';
      return b;
    };
    const cancel = mk('Cancel', false);
    const go = mk('Start new slip', true);
    let done = false;
    const finish = (v) => { if (done) return; done = true; close(); resolve(v); };
    cancel.addEventListener('click', () => finish(false));
    go.addEventListener('click', () => finish(true));
    new MutationObserver((m, o) => { if (!modal.isConnected) { o.disconnect(); finish(false); } }).observe(document.body, { childList: true });
    row.appendChild(cancel);
    row.appendChild(go);
    body.appendChild(p);
    body.appendChild(row);
    if (!modal.isConnected) document.body.appendChild(modal);
    go.focus();
  });
}

// Same game parlay: what the Devigger link can and can't do
function cnoSlipConfirmSgpDevig() {
  return new Promise(resolve => {
    const { modal, body, close } = createSavedFilterModal(`${cnoIconSvg('devig', 17)} Same game parlay`, 460, 1000003);
    const p = document.createElement('div');
    p.style.cssText = 'font-size:0.88rem; color:#334155; line-height:1.5; display:flex; flex-direction:column; gap:8px;';
    [
      'Same game parlays take extra work to devig: the legs are correlated, so multiplying their fair odds overstates or understates the true chance.',
      "The book's parlay odds can't be filled in, so Final Odds will be left blank for you to enter.",
      "Each leg goes in with CNO's fair odds. Using them (or sharp odds) for the parlay needs a correlation adjustment or another method to get a fair value."
    ].forEach(t => { const d = document.createElement('div'); d.textContent = t; p.appendChild(d); });
    const row = document.createElement('div');
    row.style.cssText = 'display:flex; justify-content:flex-end; gap:8px;';
    const mk = (label, primary) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.style.cssText = primary
        ? 'background:#0284c7; color:#fff; border:none; border-radius:6px; padding:7px 14px; font-weight:600; cursor:pointer;'
        : 'background:#fff; color:#334155; border:1px solid #cbd5e1; border-radius:6px; padding:7px 14px; cursor:pointer;';
      return b;
    };
    const cancel = mk('Cancel', false);
    const go = mk('Open in Devigger', true);
    let done = false;
    const finish = (v) => { if (done) return; done = true; close(); resolve(v); };
    cancel.addEventListener('click', () => finish(false));
    go.addEventListener('click', () => finish(true));
    new MutationObserver((m, o) => { if (!modal.isConnected) { o.disconnect(); finish(false); } }).observe(document.body, { childList: true });
    row.appendChild(cancel);
    row.appendChild(go);
    body.appendChild(p);
    body.appendChild(row);
    if (!modal.isConnected) document.body.appendChild(modal);
    go.focus();
  });
}

// Ctrl+Alt+S (Ctrl+Cmd+S on a Mac): clear the slip
document.addEventListener('keydown', (e) => {
  if (e.code !== 'KeyS' || e.repeat || !cnoSlipOnPage()) return;
  const combo = typeof cnoIsMac === 'function' && cnoIsMac()
    ? (e.ctrlKey && e.metaKey && !e.altKey && !e.shiftKey)
    : (e.ctrlKey && e.altKey && !e.metaKey && !e.shiftKey);
  if (!combo) return;
  e.preventDefault();
  e.stopPropagation();
  if (cnoSlip.legs.length || cnoSlip.boost) { cnoSlipClear(); cnoSlipClose(); } // clear, then back down to the bar
}, true);

function cnoSlipToast(kind, message) {
  if (message === undefined) { message = kind; kind = ''; }
  const old = document.getElementById('cno-slip-toast');
  if (old) old.remove();
  const box = document.querySelector('#cno-slip-dock .cno-slip-box');
  const t = document.createElement('div');
  t.id = 'cno-slip-toast';
  t.dataset.kind = kind;
  t.textContent = message;
  (box || document.body).appendChild(t);
  setTimeout(() => { if (t.isConnected) t.remove(); }, 7000);
}

// ---------- the + / checkmark on each row ----------

const CNO_SLIP_PLUS_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/></svg>';
const CNO_SLIP_CHECK_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.5"/></svg>';
const CNO_SLIP_REMOVE_SVG = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 12h8"/></svg>';
const CNO_SLIP_QR_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M14 14h2v2M20 14v2M14 20h6M18 18v2"/></svg>';
const CNO_SLIP_OPEN_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';
const CNO_SLIP_MIN_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 12h12"/></svg>';
const CNO_SLIP_REFRESH_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6"/></svg>';

function cnoSlipMakeAdd(cls, title) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `cno-slip-add ${cls}`;
  b.title = title;
  b.innerHTML = CNO_SLIP_PLUS_SVG;
  b.addEventListener('mousedown', (e) => e.stopPropagation());
  b.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const row = b.closest('tr');
    if (!row) return;
    const heads = cnoSlipHeads(row.closest('table'));
    const id = cnoSlipRowLineId(row, heads);
    if (id && cnoSlipHas(id)) { cnoSlipRemove(id); return; }
    const leg = cnoSlipLegFromRow(row);
    if (!leg) { cnoSlipToast("Couldn't read this bet's odds or link."); return; }
    cnoSlipToggle(leg);
  });
  return b;
}

const cnoSlipRowSig = new WeakMap(); // row -> "odds|fair" last seen (selected rows only)

// Rows from a game that already has a bet in the slip (but not that bet): gray text and an SGP tag.
// Runs on every pass and straight away whenever the slip changes (cnoSlipRender).
function cnoSlipMarkSameGame(table, heads) {
  table = table || document.getElementById('ContentPlaceHolderMain_ContentPlaceHolderRight_GridView1');
  if (!table) return;
  heads = heads || cnoSlipHeads(table);
  const eventIdx = heads.indexOf('event');
  if (eventIdx < 0) return;
  const dateIdx = heads.indexOf('date');
  const inSlip = new Set(cnoSlip.legs.map(l => l.lineId));
  const games = cnoSlipGameKeys();
  table.querySelectorAll('tbody > tr').forEach(row => {
    try {
      if (row.classList.contains('footable-row-detail') || row.children.length <= eventIdx) return;
      const evCell = row.children[eventIdx];
      let same = false;
      if (games.size) {
        const id = cnoSlipRowLineId(row, heads);
        if (!id || !inSlip.has(id)) {
          const link = evCell.querySelector('a[href*="game.aspx"]');
          const dc = dateIdx >= 0 ? row.children[dateIdx] : null;
          const dt = dc ? dc.querySelector('datetime') : null;
          same = games.has(cnoSlipGameKey({ gameUrl: link ? link.href : '', event: cnoCellText(evCell), dateUtc: dt ? (dt.getAttribute('utc') || '') : '', dateText: dt ? (dt.dataset.lhOrig || dt.textContent).replace(/\s+/g, ' ').trim() : '' }));
        }
      }
      if (row.classList.contains('cno-slip-samegame') !== same) row.classList.toggle('cno-slip-samegame', same);
      const tag = evCell.querySelector('.cno-sgp-tag');
      if (same && !tag) evCell.appendChild(cnoSgpTag());
      else if (!same && tag) tag.remove();
    } catch (e) { /* one odd row mustn't stop the rest */ }
  });
}

function processEvSlipRows(table) {
  const heads = cnoSlipHeads(table);
  if (!heads.length || !/ev%$/.test(heads[0])) return;
  const nameIdx = heads.indexOf('bet name');
  const oddsIdx = heads.indexOf('odds');
  const fairIdx = heads.indexOf('fair odds');
  const selected = new Map(cnoSlip.legs.map(l => [l.lineId, l]));
  cnoSlipMarkSameGame(table, heads);
  let changed = false;
  table.querySelectorAll('tbody > tr:not(.footable-row-detail)').forEach(row => {
    if (row.children.length < 3) return;
    const id = cnoSlipRowLineId(row, heads);
    const leg = id ? selected.get(id) : null;
    const on = !!leg;

    if (!id) return;

    const evCell = row.children[0];
    let ev = evCell.querySelector(':scope > .cno-slip-ev');
    if (!ev) { ev = cnoSlipMakeAdd('cno-slip-ev', 'Add to EV Bet Slip'); evCell.insertBefore(ev, evCell.firstChild); }
    const nameCell = nameIdx >= 0 ? row.children[nameIdx] : null;
    let nm = nameCell && nameCell.querySelector(':scope > .cno-slip-name');
    if (nameCell && !nm) { nm = cnoSlipMakeAdd('cno-slip-name', 'Add to EV Bet Slip'); nameCell.appendChild(nm); }

    if (row.dataset.cnoSlip !== (on ? '1' : '0')) {
      row.dataset.cnoSlip = on ? '1' : '0';
      ev.classList.toggle('cno-slip-on', on);
      ev.innerHTML = on ? CNO_SLIP_CHECK_SVG : CNO_SLIP_PLUS_SVG;
      ev.title = on ? 'In your EV Bet Slip (click to remove)' : 'Add to EV Bet Slip';
      if (nm) nm.hidden = on;
      row.classList.toggle('cno-slip-row-on', on);
    }

    // A leg's row in the current results: keep its odds and fair odds up to date (quietly)
    if (on && oddsIdx >= 0 && fairIdx >= 0) {
      const odds = extractAmericanOdds(cnoCellText(row.children[oddsIdx]));
      const fair = extractAmericanOdds(cnoCellText(row.children[fairIdx]));
      const sig = `${odds}|${fair}`;
      if (cnoSlipRowSig.get(row) !== sig) {
        cnoSlipRowSig.set(row, sig);
        if (odds && fair && leg.gone) { leg.gone = false; changed = true; }
        if (odds && fair && (odds !== leg.odds || fair !== leg.fair)) {
          if (odds !== leg.odds) leg.prevOdds = leg.odds;
          leg.odds = odds;
          leg.fair = fair;
          cnoSlipSharp.delete(id); // its sharp FV is redone if Sharps is on
          changed = true;
        }
      }
    }
  });
  if (changed) {
    cnoSlipSave();
    if (cnoSlipUi.sharp) cnoSlipLoadSharp();
    cnoSlipRender(true);
  }
}

// ---------- Calc popup: "Add to EV Bet Slip" ----------

function cnoSyncCalcSlipBtn(container) {
  if (!cnoSlipOnPage() || !document.getElementById(CNO_CALC_ODDS_INPUT_ID)) return;
  const table = container.parentNode && container.parentNode.querySelector(':scope > table');
  const btn = cnoLastCalcBtn && cnoLastCalcBtn.isConnected ? cnoLastCalcBtn : null;
  const row = btn && btn.closest('tr');
  let wrap = container.parentNode ? container.parentNode.querySelector(':scope > .cno-calc-slip') : null;
  if (!row || !table) { if (wrap) wrap.remove(); return; }
  if (!wrap) {
    wrap = cnoSlipEl('div', 'cno-calc-slip');
    const a = document.createElement('a');
    a.className = 'cno-devigger-btn cno-calc-slip-btn';
    a.href = '#';
    a.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const r = cnoLastCalcBtn && cnoLastCalcBtn.isConnected ? cnoLastCalcBtn.closest('tr') : null;
      if (!r) return;
      const id = cnoSlipRowLineId(r, cnoSlipHeads(r.closest('table')));
      if (id && cnoSlipHas(id)) { cnoSlipRemove(id); cnoSyncCalcSlipBtn(container); return; }
      const leg = cnoSlipLegFromRow(r);
      if (!leg) { cnoSlipToast("Couldn't read this bet's odds or link."); return; }
      // The odds typed in the popup, if changed
      const input = document.getElementById(CNO_CALC_ODDS_INPUT_ID);
      const typed = input ? extractAmericanOdds(input.value.trim()) || (/^\d{3,}$/.test(input.value.trim()) ? `+${input.value.trim()}` : '') : '';
      if (typed) leg.odds = typed;
      cnoSlipToggle(leg).then(() => cnoSyncCalcSlipBtn(container));
    });
    wrap.appendChild(a);
  }
  // Right under the calculator, so Copy for Discord follows it
  if (table.nextElementSibling !== wrap) table.parentNode.insertBefore(wrap, table.nextSibling);
  const a = wrap.querySelector('a');
  const id = cnoSlipRowLineId(row, cnoSlipHeads(row.closest('table')));
  const on = !!id && cnoSlipHas(id);
  const key = on ? 'on' : 'off';
  if (a.dataset.state !== key) {
    a.dataset.state = key;
    a.innerHTML = `${on ? CNO_SLIP_CHECK_SVG : CNO_SLIP_PLUS_SVG}<span>${on ? 'In EV Bet Slip' : 'Add to EV Bet Slip'}</span>`;
    a.title = on ? 'Remove this bet from your EV Bet Slip' : 'Add this bet to your EV Bet Slip';
  }
}

// ---------- the math ----------

function cnoSlipDec(american) {
  const n = Number(String(american || '').replace('+', ''));
  if (!isFinite(n) || Math.abs(n) < 100) return null;
  return n > 0 ? 1 + n / 100 : 1 + 100 / Math.abs(n);
}

function cnoSlipAmerican(dec) {
  if (!(dec > 1)) return '—';
  const a = dec >= 2 ? Math.round((dec - 1) * 100) : Math.round(-100 / (dec - 1));
  return `${a > 0 ? '+' : ''}${a}`;
}

// Phone layout: a promo can replace the profit boost ('boost' | 'free' | 'risk'); desktop keeps the boost
function cnoSlipPromo() {
  return cnoSlip.promo === 'free' || cnoSlip.promo === 'risk' ? cnoSlip.promo : 'boost';
}
function cnoSlipConv() {
  const v = parseFloat(String(cnoSlip.conv === undefined || cnoSlip.conv === '' ? '70' : cnoSlip.conv).replace(/[^0-9.]/g, ''));
  return v > 0 ? Math.min(v, 100) / 100 : 0.7;
}

function cnoSlipBoostPct() {
  if (cnoSlipPromo() !== 'boost') return 0;
  const v = parseFloat(String(cnoSlip.boost || '').replace(/[^0-9.]/g, ''));
  return v > 0 ? v : 0;
}

// EV and full Kelly (units) for a promo. free: what share of a free bet you keep (stake not
// returned); risk: refunded as a free bet (worth conv) if it loses; otherwise a plain (boosted) bet
function cnoPromoEv(P, bd, promo, conv) {
  if (!(bd > 1) || !isFinite(P)) return { ev: NaN, kellyFull: 0 };
  if (promo === 'free') return { ev: P * (bd - 1), kellyFull: 0 };
  // Risk-free: win pays the odds, a loss costs the stake less the refund's value (conv)
  if (promo === 'risk') {
    const b = bd - 1, L = 1 - conv;
    const ev = P * bd - 1 + (1 - P) * conv;
    const k = L > 0 ? (P * b - (1 - P) * L) / (b * L) : 1;
    return { ev, kellyFull: ev > 0 && k > 0 ? Math.min(k, 1) * 100 : 0 };
  }
  const ev = P * bd - 1;
  return { ev, kellyFull: ev > 0 ? ev / (bd - 1) * 100 : 0 };
}

// Each leg's fair win chance (and where it came from), then the parlay
function cnoSlipCalc() {
  const legs = cnoSlip.legs.map(l => {
    const d = cnoSlipDec(l.odds);
    const cnoP = cnoSlipDec(l.fair) ? 1 / cnoSlipDec(l.fair) : NaN;
    const sh = cnoSlipUi.sharp ? cnoSlipSharp.get(l.lineId) : null;
    const useSharp = !!(sh && sh.status === 'ok' && isFinite(sh.p));
    // Power for heavy favorites: CNO's fair odds blended toward CNO's power fair odds
    const pw = !useSharp && cnoPwrSettings().on ? cnoSlipPwr.get(l.lineId) : null;
    const pwr = pw && pw.status === 'ok' ? pw.b : (useSharp && sh.r && sh.r.pwr ? sh.r.pwr : null);
    const p = useSharp ? sh.p : (pw && pw.status === 'ok' ? pw.b.p : cnoP);
    return { leg: l, d, p, src: useSharp ? 'sharp' : 'cno', sharp: sh, pwr, ev: d && isFinite(p) ? p * d - 1 : NaN };
  });
  const product = legs.reduce((t, x) => t * (x.d || NaN), legs.length ? 1 : NaN);
  const dec = product;
  const boost = cnoSlipBoostPct();
  const bd = dec > 1 ? 1 + (dec - 1) * (1 + boost / 100) : NaN;
  const P = legs.reduce((t, x) => t * x.p, legs.length ? 1 : NaN);
  const promo = cnoSlipPromo();
  const conv = cnoSlipConv();
  const pe = cnoPromoEv(P, bd, promo, conv);
  const ev = pe.ev;
  return {
    legs, product, dec, bd, boost, P, ev, promo, conv,
    fb: P * (bd - 1),
    kellyFull: pe.kellyFull, // % of bankroll = units
    sharpCount: legs.filter(x => x.src === 'sharp').length,
    loading: legs.some(x => x.sharp && x.sharp.status === 'loading'),
    sgp: cnoSlipIsSgp()
  };
}

// ---------- Power for heavy favorites (CNO's fair odds) ----------
// CNO's game page gives its own fair odds for each devig method (devig_method in the address):
// 0-3 liquidity-weighted worst-case / mult / add-shin / power, 4-7 the same unweighted, 8 conservative.
// For a favorite past the start point, read the worst-case and power rows and blend them.
// Only for two-sided lines offered two-sided by at least Min Books books (exchanges under your
// "Highlight liquidity under" amount don't count); the vig is the median of those books' vig.
const cnoPwrCnoCache = new Map(); // url+minBooks -> { at, promise }
let cnoPwrLiqMin = null;
function cnoPwrLiqThreshold() {
  if (cnoPwrLiqMin !== null) return Promise.resolve(cnoPwrLiqMin);
  return new Promise(res => {
    try {
      chrome.storage.local.get({ cno_game_liq_threshold: 100 }, d => { const n = Number(d.cno_game_liq_threshold); cnoPwrLiqMin = isFinite(n) && n >= 0 ? n : 100; res(cnoPwrLiqMin); });
    } catch (e) { res(100); }
  });
}
function cnoPwrForCno(gameUrl, minBooks, fresh) {
  const st = cnoPwrSettings();
  if (!st.on || !gameUrl) return Promise.resolve(null);
  const key = `${gameUrl}|${minBooks || 1}`;
  const hit = cnoPwrCnoCache.get(key);
  if (hit && !fresh && Date.now() - hit.at < 60000) return hit.promise;
  const promise = cnoPwrForCnoNow(gameUrl, Math.max(1, minBooks || 1)).catch(() => null);
  cnoPwrCnoCache.set(key, { at: Date.now(), promise });
  return promise;
}
async function cnoPwrForCnoNow(gameUrl, minBooks) {
  const u = new URL(gameUrl, location.origin);
  const dm = parseInt(u.searchParams.get('devig_method') || '0', 10);
  const fam = dm >= 0 && dm <= 3 ? 0 : (dm >= 4 && dm <= 7 ? 4 : -1);
  if (fam < 0) return { reason: 'conservative devig' };
  const sideId = u.searchParams.get('side_id');
  const at = (m) => { const x = new URL(u.href); x.searchParams.set('devig_method', String(m)); return x.href; };
  const read = (table) => {
    const heads = Array.from((table.rows[0] || { cells: [] }).cells).map(c => c.textContent.replace(/\s+/g, ' ').trim());
    const fi = heads.findIndex(h => /^fair odds$/i.test(h));
    const rows = Array.from(table.rows).slice(1).filter(r => r.id && r.cells.length > 2);
    const target = rows.find(r => r.id === sideId);
    return { heads, fi, rows, target, fair: target && fi !== -1 ? extractAmericanOdds(target.cells[fi].textContent) : null };
  };
  const base = read(await cnoFetchGameTable(at(fam)));
  if (!base.target || !base.fair) return { reason: 'no fair odds' };
  const wcP = cnoAmericanToProb(base.fair);
  if (!cnoPwrShare(wcP, 0.01)) return { reason: 'not a heavy favorite', wcP };
  // The line's sides, and the books that offer all of them
  const group = (groupGameRows(base.rows, { betName: 0 }).find(g => g.includes(base.target)) || [base.target]);
  if (group.length < 2 || group.length > 3) return { reason: 'one-way line', wcP };
  const sides = [base.target].concat(group.filter(r => r !== base.target));
  const liqMin = await cnoPwrLiqThreshold();
  const vigs = [];
  base.heads.forEach((h, col) => {
    if (col <= base.fi || !h) return;
    const cells = sides.map(r => cnoParseGameCell(r.cells[col]));
    if (cells.some(c => !c)) return;
    if (cells.some(c => c.liq !== null && isFinite(c.liq) && c.liq < liqMin)) return;
    vigs.push(cells.reduce((t, c) => t + cnoAmericanToProb(c.odds), 0) - 1);
  });
  if (vigs.length < minBooks) return { reason: `${vigs.length} two-sided book${vigs.length === 1 ? '' : 's'} (Min Books ${minBooks})`, wcP };
  vigs.sort((a, b) => a - b);
  const mid = Math.floor(vigs.length / 2);
  const vig = vigs.length % 2 ? vigs[mid] : (vigs[mid - 1] + vigs[mid]) / 2;
  const pw = read(await cnoFetchGameTable(at(fam + 3)));
  const pwP = pw.fair ? cnoAmericanToProb(pw.fair) : NaN;
  const b = cnoPwrBlend(wcP, pwP, vig);
  if (!b || !(b.share > 0)) return { reason: vig >= CNO_PWR_VIG_NONE ? 'high vig' : 'no change', wcP, vig };
  return Object.assign(b, { books: vigs.length, minBooks, ok: true });
}
// Slip legs: lineId -> { status, b }
const cnoSlipPwr = new Map();
function cnoSlipLoadPwr(force) {
  if (force) cnoSlipPwr.clear();
  const st = cnoPwrSettings();
  if (!st.on) { cnoSlipPwr.clear(); return; }
  const startP = cnoAmericanToProb(st.start);
  cnoSlip.legs.forEach(leg => {
    if (cnoSlipPwr.has(leg.lineId)) return;
    // Worst-case is the least favorable for a favorite, so a leg whose fair odds aren't past the
    // start point can't qualify (no page read needed)
    const p = cnoAmericanToProb(leg.fair);
    if (!leg.gameUrl || !(p > startP)) { cnoSlipPwr.set(leg.lineId, { status: 'none' }); return; }
    const entry = { status: 'loading' };
    cnoSlipPwr.set(leg.lineId, entry);
    cnoPwrForCno(leg.gameUrl, cnoPageMinBooks() || leg.minBooks || 1, force)
      .then(b => { if (cnoSlipPwr.get(leg.lineId) === entry) Object.assign(entry, b && b.ok ? { status: 'ok', b } : { status: 'none', why: b && b.reason }); })
      .catch(() => { if (cnoSlipPwr.get(leg.lineId) === entry) entry.status = 'none'; })
      .finally(() => cnoSlipRender(true));
  });
}

// ---------- Sharps ----------

function cnoSlipSharpAvailable() {
  return !!(userSettings.customSharpDevig && typeof cnoSharpConfig !== 'undefined' && cnoSharpConfig);
}

function cnoSlipSharpInfo(leg) {
  if (!cnoSlipSharpAvailable() || !leg.gameUrl || !leg.fvUrl) return null;
  const set = cnoFindSharpSet(cnoSharpConfig, leg.sport, leg.league, leg.market);
  if (!set) return null;
  return {
    sport: leg.sport, league: leg.league, set, fvUrl: leg.fvUrl, gameUrl: leg.gameUrl,
    devigMethod: cnoSharpConfig.devigMethod || 'worstcase',
    event: leg.event, market: leg.market, betName: leg.betName, bookName: leg.book,
    tableOdds: leg.odds, cnoFair: leg.fair, dateText: ''
  };
}

function cnoSlipLoadSharp(force) {
  if (force) cnoSlipSharp.clear();
  cnoSlip.legs.forEach(leg => {
    if (cnoSlipSharp.has(leg.lineId)) return;
    const info = cnoSlipSharpInfo(leg);
    if (!info) { cnoSlipSharp.set(leg.lineId, { status: 'none' }); return; }
    const entry = { status: 'loading' };
    cnoSlipSharp.set(leg.lineId, entry);
    cnoComputeSharp(info)
      .then(r => (r.usable ? cnoSharpFinals(r, 0) : r))
      .then(r => {
        if (cnoSlipSharp.get(leg.lineId) !== entry) return;
        if (r.usable && isFinite(r.fair) && r.fair > 0 && r.fair < 1) Object.assign(entry, { status: 'ok', p: r.fair, r });
        else Object.assign(entry, { status: 'none', r });
      })
      .catch(() => { if (cnoSlipSharp.get(leg.lineId) === entry) entry.status = 'none'; })
      .finally(() => cnoSlipRender(true));
  });
  cnoSlipRender(true);
}

// ↻: each leg's game page, read quietly: CNO's Fair Odds and the book's current odds for that line.
// A line the book no longer has is marked "Market no longer offered" (last odds kept).
const cnoSlipOddsLoad = new Map(); // lineId -> 'loading'
function cnoSlipRefreshOdds() {
  const checks = [];
  const goneNow = [], failed = [];
  cnoSlip.legs.forEach(leg => {
    if (!leg.gameUrl || cnoSlipOddsLoad.get(leg.lineId) === 'loading') return;
    cnoSlipOddsLoad.set(leg.lineId, 'loading');
    checks.push(Promise.all([cnoFetchGameTable(leg.gameUrl), cnoBookCodeForName(leg.book).then(c => c || cnoBookCodeForName(cnoSlipBookDisplay(leg.book)))])
      .then(([table, code]) => {
        const codes = Array.from((table.rows[0] || { cells: [] }).cells).map(c => c.textContent.replace(/\s+/g, '').toUpperCase());
        const sideId = new URL(leg.gameUrl, window.location.origin).searchParams.get('side_id');
        const row = Array.from(table.rows).find(r => r.id && r.id === sideId);
        const bookCol = code ? codes.indexOf(String(code).toUpperCase()) : -1;
        const fairCol = codes.indexOf('FAIRODDS');
        const cur = cnoSlip.legs.find(l => l.lineId === leg.lineId);
        if (!cur) return;
        const fresh = row && bookCol !== -1 ? cnoParseGameCell(row.cells[bookCol]) : null;
        const fair = row && fairCol !== -1 ? extractAmericanOdds(row.cells[fairCol].textContent.replace(/\s+/g, ' ')) : null;
        if (!fresh || !fair) { cur.gone = true; goneNow.push(cur); return; }
        cur.gone = false;
        cur.oddsAt = Date.now();
        if (fresh.odds !== cur.odds) { cur.prevOdds = cur.odds; cur.odds = fresh.odds; cnoSlipSharp.delete(cur.lineId); }
        cur.fair = fair;
      })
      .catch(() => { failed.push(leg); /* couldn't read it: keep what we have */ })
      .finally(() => {
        cnoSlipOddsLoad.delete(leg.lineId);
        cnoSlipSave();
        if (cnoSlipUi.sharp) cnoSlipLoadSharp();
        cnoSlipRender(true);
      }));
  });
  cnoSlipRender(true);
  // Lines the book no longer offers are never removed quietly: say which, and ask
  Promise.allSettled(checks).then(() => {
    const gone = goneNow.filter(l => cnoSlip.legs.includes(l));
    if (gone.length) cnoSlipAskRemoveGone(gone);
    else if (failed.length) cnoSlipToast(`Couldn't check ${failed.length === 1 ? '1 leg' : `${failed.length} legs`} (the game may have started or the page didn't load). Kept as they were.`);
  });
}

// After a refresh: these legs are no longer offered at the book. Keep them (marked) or remove them.
function cnoSlipAskRemoveGone(gone) {
  if (typeof createSavedFilterModal !== 'function') { cnoSlipToast(`${gone.length} leg(s) no longer offered: marked in the slip.`); return; }
  const n = gone.length;
  const { modal, body, close } = createSavedFilterModal(`${n === 1 ? 'A leg is' : `${n} legs are`} no longer offered`, 440, 1000003);
  const p = document.createElement('div');
  p.style.cssText = 'font-size:0.88rem; color:#334155; line-height:1.5; display:flex; flex-direction:column; gap:6px;';
  const intro = document.createElement('div');
  intro.textContent = `${cnoSlipBookDisplay(cnoSlip.book)} no longer has ${n === 1 ? 'this line' : 'these lines'} (the game may have started, or the line was pulled):`;
  p.appendChild(intro);
  const ul = document.createElement('ul');
  ul.style.cssText = 'margin:0; padding-left:18px;';
  gone.forEach(l => { const li = document.createElement('li'); li.textContent = `${l.betName}${l.market ? ` | ${l.market}` : ''}${l.event ? ` (${l.event})` : ''}`; ul.appendChild(li); });
  p.appendChild(ul);
  const row = document.createElement('div');
  row.style.cssText = 'display:flex; justify-content:flex-end; gap:8px; margin-top:6px; flex-wrap:wrap;';
  const mk = (label, primary) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.style.cssText = primary
      ? 'background:#0284c7; color:#fff; border:none; border-radius:6px; padding:8px 14px; font-weight:600; cursor:pointer; min-height:36px;'
      : 'background:#fff; color:#334155; border:1px solid #cbd5e1; border-radius:6px; padding:8px 14px; cursor:pointer; min-height:36px;';
    return b;
  };
  const keep = mk('Keep them (marked)', false);
  const remove = mk(n === 1 ? 'Remove it' : `Remove ${n} legs`, true);
  keep.addEventListener('click', () => close());
  remove.addEventListener('click', () => {
    close();
    const ids = new Set(gone.map(l => l.lineId));
    cnoSlip.legs = cnoSlip.legs.filter(l => !ids.has(l.lineId));
    ids.forEach(id => cnoSlipSharp.delete(id));
    cnoSlip.oddsEdit = null;
    if (!cnoSlip.legs.length) { cnoSlip.book = ''; cnoSlip.bookCode = ''; }
    cnoSlipSave();
    cnoSlipRender(true);
  });
  row.appendChild(keep);
  row.appendChild(remove);
  body.appendChild(p);
  body.appendChild(row);
  if (!modal.isConnected) document.body.appendChild(modal);
  remove.focus();
}

function cnoSlipKellyLoad() {
  if (cnoSlipKelly || typeof getSiteDefaults !== 'function') return;
  cnoSlipKelly = { mult: 0.25, bankroll: null };
  try {
    getSiteDefaults((v) => {
      const mult = v ? cnoSharpNumber(v.TextBoxKellyMultiplier) : null;
      const bank = v ? cnoSharpNumber(v.TextBoxKellyBankroll) : null;
      cnoSlipKelly = { mult: mult > 0 ? mult : 0.25, bankroll: bank > 0 ? bank : null };
      cnoSlipRender(true);
    });
  } catch (e) { /* ignore */ }
}

// ---------- links and copies ----------

function cnoSlipBetUrl() {
  return `https://crazyninjaodds.com/site/redirect/deeplink.aspx?line_id=${cnoSlip.legs.map(l => l.lineId).join(',')}`;
}

function cnoSlipShownOdds(c) {
  return cnoSlipAmerican(c.product);
}

function cnoSlipDeviggerUrl(c) {
  // Same game parlay: CNO's fair odds for each leg only (no sharps), and nothing in Final Odds
  const sgp = c.sgp;
  // Sharp legs: an average set sends its books' own odds (AVGB), a weighted one its pooled fair odds
  const fairs = c.legs.map(x => {
    if (!sgp && x.src !== 'sharp' && x.pwr) return cnoExactAmerican(x.p); // power-adjusted (blended) fair odds
    if (sgp || x.src !== 'sharp') return x.leg.fair;
    const r = x.sharp && x.sharp.r;
    return r && r.mode !== 'weighted' ? cnoSharpAvgbLeg(r) : cnoExactAmerican(x.p);
  });
  const desc = c.legs.map(x => {
    const l = x.leg;
    const s = cnoBuildDeviggerLegOdds('x', l.event, l.market, l.betName, [l.sport, l.league].filter(Boolean).join(' - '));
    return (s.split('//')[1] || '').trim();
  }).filter(Boolean).join(' | ') + (!sgp && c.sharpCount ? ' | Sharps' : '') + (!sgp && c.legs.some(x => x.pwr) ? ' | Power-adjusted favorites' : '');
  const legOdds = `${fairs.join(',')}     // ${desc}`.replace(/%/g, '_PCT_');
  const p = new URLSearchParams({ autofill: '1', LegOdds: legOdds });
  if (!sgp) {
    // Each leg's odds, comma separated (the Devigger builds the parlay from them)
    p.set('FinalOdds', c.legs.map(x => cnoShareSignedOdds(x.leg.odds)).join(','));
    if (c.boost > 0) { p.set('Boost_Bool', '1'); p.set('Boost_Text', String(c.boost)); p.set('Boost_Type', '0'); }
  }
  return `http://crazyninjamike.com/Public/sportsbooks/sportsbook_devigger.aspx?${p.toString()}`;
}

// "NBA " when every leg is from one league, "Basketball " when they share a sport, else ""
function cnoSlipParlayScope() {
  const uniq = (k) => Array.from(new Set(cnoSlip.legs.map(l => String(l[k] || '').trim()).filter(Boolean)));
  const leagues = uniq('league');
  if (leagues.length === 1 && cnoSlip.legs.every(l => String(l.league || '').trim())) return `${leagues[0]} `;
  const sports = uniq('sport');
  if (sports.length === 1 && cnoSlip.legs.every(l => String(l.sport || '').trim())) return `${sports[0]} `;
  return '';
}

function cnoSlipShareText(c) {
  const pct1 = (x) => `${(x * 100).toFixed(1)}%`;
  const sign1 = (x) => `${x > 0 ? '+' : ''}${(x * 100).toFixed(1)}%`;
  const n = cnoSlip.legs.length;
  const odds = cnoSlipShownOdds(c);
  const boosted = c.boost > 0 ? cnoSlipAmerican(c.bd) : '';
  // One leg: the header the Calc popup's copy uses (bet, market, event and time)
  const one = n === 1 ? cnoSlip.legs[0] : null;
  const w1 = one ? cnoSlipWhenParts(one) : null;
  const promoHead = c.promo === 'free' ? { promoLabel: 'Free Bet' } : c.promo === 'risk' ? { promoLabel: 'Risk-Free' } : {};
  const lines = cnoShareHeaderLines(Object.assign(one
    ? { book: cnoSlip.book, betName: one.betName, market: one.market, odds, boosted, boostPct: c.boost,
        url: cnoSlipBetUrl(), event: one.event, dateText: w1.time ? `${w1.day} at ${w1.time}` : '' }
    : { book: cnoSlip.book, betName: `${cnoSlipParlayScope()}${n}-leg parlay`, market: '', odds, boosted, boostPct: c.boost,
        url: cnoSlipBetUrl(), event: '', dateText: '' }, promoHead));
  // The big line: EV and QK (a free bet: its conversion), then what it assumes
  lines.push(cnoShareHeadline(c.ev, c.kellyFull, c.promo === 'free' ? { conversion: true } : {}));
  if (c.promo === 'risk') lines.push(cnoShareNote(`**using ${Math.round(c.conv * 100)}% conversion*`));
  else if (boosted) lines.push(cnoShareNote(`*boosted to ${boosted}*`));
  // Priced by your sharps: CNO's comparison right under it, the EV linked to the Devigger with every
  // leg at CNO's fair odds
  if (c.sharpCount && typeof cnoShareCnoLine === 'function') {
    const pCno = c.legs.reduce((t, x) => t / cnoSlipDec(x.leg.fair), 1);
    const pe = cnoPromoEv(pCno, c.bd, c.promo, c.conv);
    const cnoC = Object.assign({}, c, { legs: c.legs.map(x => Object.assign({}, x, { src: 'cno' })), sharpCount: 0 });
    const line = cnoShareCnoLine('', '', cnoSlipDeviggerUrl(cnoC), { fair: cnoSlipAmerican(1 / pCno), ev: pe.ev, kellyFull: pe.kellyFull, conv: c.promo === 'free' });
    if (line) lines.push(line);
  }
  lines.push('');

  const abbr = cnoDevigMethodAbbrev();
  const sharpRs = c.legs.filter(x => x.src === 'sharp').map(x => x.sharp.r);
  let head = `CNO${abbr ? ' ' + abbr : ''}`;
  if (c.sharpCount) {
    const kinds = new Set(sharpRs.map(r => `${r.mode}|${r.method}`));
    if (kinds.size === 1) {
      const r = sharpRs[0];
      head = `Sharps, ${r.mode === 'weighted' ? 'weighted' : 'average'}, ${(CNO_DEVIG_METHOD_NAMES[r.method] || r.method).toLowerCase()}`;
    } else head = 'Sharps';
  }
  lines.push(`**Legs** (${head}):`);
  // Game totals ("Over 136.5" on Total Points): the short matchup leads ("TENN @ PUR o136.5"), with a
  // period or Alt kept ("TENN @ PUR 1H o68.5"), and the matchup isn't repeated on the line below
  const isGameTotal = (l) => /^(over|under)\s+[+-]?\d/i.test(String(l.betName || '').trim())
    && /\bTot\b/.test(cnoAbbreviateMarket(l.market)) && !/\b(team|player|plr)\b/i.test(String(l.market || ''));
  const names = c.legs.map(x => {
    const l = x.leg;
    const bet = String(l.betName || '').replace(/\bOver\s+(?=[+-]?\d)/gi, 'o').replace(/\bUnder\s+(?=[+-]?\d)/gi, 'u');
    if (isGameTotal(l)) {
      const ev = cnoAbbreviateEvent(l.event, [l.sport, l.league].filter(Boolean).join(' - '));
      const pre = cnoAbbreviateMarket(l.market).replace(/\s*\bTot\b.*$/, '').trim();
      return [ev, pre, bet].filter(Boolean).join(' ');
    }
    return cnoShareBetTitle(bet, cnoAbbreviateMarket(l.market));
  });
  // "0.0%" rather than "-0.0%" when it rounds to nothing
  const evTxt = (x) => (Math.abs(x * 100) < 0.05 ? '0.0%' : sign1(x));
  c.legs.forEach((x, i) => {
    const l = x.leg;
    const fv = cnoSlipAmerican(1 / x.p);
    const w = cnoSlipWhenParts(l);
    const when = cnoShareWhen(`${w.day} at ${w.time}`);
    const ev = isGameTotal(l) ? '' : cnoAbbreviateEvent(l.event, [l.sport, l.league].filter(Boolean).join(' - '));
    // Two lines per leg:
    //    **•  New York Jets +3 Spread -117**
    // -# ⠀⠀⠀DEN @ NYJ · Sun Dec 13 @ 1PM ET  |  `FV -120  EV +1.0%`  based on PN (FV -120, 3.1% vig) 100%
    // ("-#" must start the line, so the indent is blank braille characters, U+2800: Discord keeps
    // them, unlike spaces)
    lines.push(`   **•  ${names[i]} ${cnoShareSignedOdds(l.odds)}**`);
    let basis = 'CNO';
    if (x.src === 'sharp' && x.sharp.r) {
      const used = x.sharp.r.books.filter(b => b.usable);
      const books = used.map(b => {
        // One book: its FV is the leg's FV (already shown), so just its vig
        const inner = used.length > 1 ? [`FV ${cnoProbabilityToAmerican(b.fair) || '?'}`] : [];
        if (b.juice !== undefined && isFinite(b.juice)) inner.push(`${(b.juice * 100).toFixed(1)}% vig`);
        // A share only when there's more than one sharp (one alone is always 100%)
        return `${b.code}${inner.length ? ` (${inner.join(', ')})` : ''}${used.length > 1 ? ` ${Math.round(b.share * 1000) / 10}%` : ''}`;
      }).join(', ');
      if (books) basis = books;
    }
    if (x.pwr) basis += `, power-adjusted ${Math.round(x.pwr.share * 100)}%`;
    const where = [ev, when].filter(Boolean).join(' · ');
    lines.push(`-# \u2800\u2800\u2800${where ? `${where}  |  ` : ''}\`FV ${fv}  EV ${evTxt(x.ev)}\`  based on ${basis}`);
  });
  lines.push('');
  const fairAm = cnoSlipAmerican(1 / c.P);
  lines.push(c.sharpCount
    ? cnoShareFvLine('Sharps', fairAm, c.P, cnoSlipAmerican(1 / c.legs.reduce((t, x) => t / cnoSlipDec(x.leg.fair), 1)))
    : cnoShareFvLine('', fairAm, c.P));
  if (c.promo !== 'free') lines.push(cnoShareKelly(c.kellyFull, pct1(c.fb))); // a free bet has no stake to size
  return lines.concat(cnoShareFooterLines(cnoSlipDeviggerUrl(c))).join('\n');
}

// ---------- the dock (closed pill + open panel) ----------

function cnoSlipEnsureDock(table) {
  let dock = document.getElementById('cno-slip-dock');
  if (!dock) {
    dock = document.createElement('div');
    dock.id = 'cno-slip-dock';
    dock.innerHTML = '<div class="cno-slip-box"><div class="cno-slip-bar" role="button" tabindex="0"></div>'
      + '<div class="cno-slip-body"><div class="cno-slip-body-in"></div></div></div>';
    const box = dock.querySelector('.cno-slip-box');
    const bar = dock.querySelector('.cno-slip-bar');
    bar.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      e.preventDefault();
      // Click the bar to open the slip; click its title line again to minimize it
      if (cnoSlipUi.open) { cnoSlipClose(); return; }
      cnoSlipOpen();
    });
    bar.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (cnoSlipUi.open) cnoSlipClose(); else cnoSlipOpen(); } });
    cnoSlipRenderSig = ''; // a new dock (e.g. after Update) needs drawing
  }
  // Just before CNO's results panel, so it's level with the line above the table (the injury /
  // rows hidden line) and an Update, which redraws that panel, doesn't remove it
  const up = document.getElementById('ContentPlaceHolderMain_ContentPlaceHolderRight_UpdatePanelGridView');
  const before = up && up.contains(table) ? up : table;
  if (dock.nextElementSibling !== before) before.parentNode.insertBefore(dock, before);
  return dock;
}

// Click elsewhere closes it (the QR / switch modals and the mini sharp popup don't count)
document.addEventListener('mousedown', (e) => {
  if (!cnoSlipUi.open) return;
  const t = e.target;
  if (!t || !t.closest) return;
  if (t.closest('#cno-slip-dock, #cno-slip-mini, #cno-qr-overlay')) return;
  if (t.closest('[style*="z-index: 1000003"]')) return;
  cnoSlipClose();
}, true);

function cnoSlipOpen() {
  if (cnoSlipUi.open) return;
  cnoSlipUi.open = true;
  if (cnoSlipUi.sharp) cnoSlipLoadSharp();
  cnoSlipKellyLoad();
  cnoSlipRender(true);
}

function cnoSlipClose() {
  cnoSlipUi.open = false;
  cnoSlipUi.pinned = false;
  cnoSlipMiniHide();
  cnoSlipRender(true);
}

function cnoSlipEl(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined && text !== null) el.textContent = text;
  return el;
}

function cnoSlipOddsHtml(odds, boosted) {
  return boosted ? `<span class="cno-slip-was">${odds}</span><span class="cno-slip-boosted">${boosted}</span>` : `<span>${odds}</span>`;
}

function cnoSlipRender(force) {
  try { if (cnoSlipOnPage()) cnoSlipMarkSameGame(); } catch (e) { /* ignore */ }
  try { cnoSlipRenderNow(force); } catch (e) {
    cnoSlipRenderSig = ''; // try again on the next pass
    const msg = String((e && e.stack) || e);
    if (cnoSlipRenderErr !== msg) { cnoSlipRenderErr = msg; console.warn("CNO's Little Helper: bet slip draw failed", e); }
    // Never leave the slip blank: show the bar with the leg count so it can still be cleared
    try {
      const dock = document.getElementById('cno-slip-dock');
      const bar = dock && dock.querySelector('.cno-slip-bar');
      if (dock) { dock.hidden = false; dock.style.removeProperty('display'); }
      if (bar) {
        const k = cnoSlip.legs.length;
        bar.textContent = `EV Bet Slip \u00b7 ${k} leg${k === 1 ? '' : 's'} (couldn't draw the slip; reload the page) `;
        const clr = document.createElement('button');
        clr.type = 'button'; clr.className = 'cno-slip-link-btn'; clr.textContent = 'Clear all';
        clr.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); cnoSlipClear(); });
        bar.appendChild(clr);
      }
    } catch (e2) { /* ignore */ }
  }
}
let cnoSlipRenderErr = '';
function cnoSlipRenderNow(force) {
  const dock = document.getElementById('cno-slip-dock');
  if (!dock || !cnoSlipLoaded) return;
  // Once per page: start on CNO or Sharps, as set in Settings (Sharps only when your sharp books are on)
  if (!cnoSlipUi.defaultSet && typeof userSettingsLoaded !== 'undefined' && userSettingsLoaded) {
    const wantSharp = userSettings.slipDefaultSource === 'sharp';
    const ready = !wantSharp || !userSettings.customSharpDevig || (typeof cnoSharpConfig !== 'undefined' && cnoSharpConfig);
    if (ready) {
      cnoSlipUi.defaultSet = true;
      cnoSlipUi.sharp = wantSharp && cnoSlipSharpAvailable();
      if (cnoSlipUi.sharp) setTimeout(() => cnoSlipLoadSharp(), 0);
    }
  }
  try { cnoSlipLoadPwr(); } catch (e) { /* ignore */ }
  const c = cnoSlipCalc();
  const sig = JSON.stringify([cnoSlip, typeof apRankingsMap !== 'undefined' ? apRankingsMap.size : 0, cnoSlipOddsLoad.size, !!userSettings.hideEvSlipWhenEmpty, cnoSlipUi.open, cnoSlipUi.sharp, cnoSharpShowBetSize, cnoSlipKelly,
    Array.from(cnoSlipSharp.entries()).map(([k, v]) => [k, v.status, v.p]),
    cnoPwrSettings(), Array.from(cnoSlipPwr.entries()).map(([k, v]) => [k, v.status, v.b && v.b.p])]);
  if (!force && sig === cnoSlipRenderSig) return;
  cnoSlipRenderSig = sig;

  const n = cnoSlip.legs.length;
  if (!c.sgp) { const st = document.querySelector('#cno-slip-toast[data-kind="sgp"]'); if (st) st.remove(); }
  dock.hidden = !n && !!userSettings.hideEvSlipWhenEmpty;
  const box = dock.querySelector('.cno-slip-box');
  const bar = dock.querySelector('.cno-slip-bar');
  box.classList.toggle('cno-open', cnoSlipUi.open);
  dock.classList.toggle('cno-slip-is-open', cnoSlipUi.open);

  // The bar: closed = book, legs, odds, EV; open = the slip's title line
  bar.textContent = '';
  bar.appendChild(cnoSlipEl('span', 'cno-slip-num', String(n)));
  if (cnoSlipUi.open) {
    bar.appendChild(cnoSlipEl('span', 'cno-slip-ttl-text', 'EV Bet Slip'));
    if (n) bar.appendChild(cnoSlipEl('span', 'cno-slip-ttl-book', typeof lhMobileOn === 'function' && lhMobileOn() ? cnoSlip.bookCode : cnoSlipBookDisplay(cnoSlip.book)));
    const tools = cnoSlipEl('span', 'cno-slip-head-tools');
    if (n) {
      const clr = cnoSlipEl('button', 'cno-slip-link-btn', 'Clear all');
      clr.type = 'button';
      clr.title = `Clear the slip (${cnoSwapShortcutLabel('S')})`;
      clr.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation(); cnoSlipClear();
        cnoSlipClose(); // back down to the bar (desktop and phone)
      });
      tools.appendChild(clr);
    }
    const min = cnoSlipEl('button', 'cno-slip-icon-btn');
    min.type = 'button';
    min.title = 'Minimize';
    min.innerHTML = CNO_SLIP_MIN_SVG;
    min.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); cnoSlipClose(); });
    tools.appendChild(min);
    bar.appendChild(tools);
  } else if (!n) {
    bar.appendChild(cnoSlipEl('span', 'cno-slip-ttl-text', 'EV Bet Slip'));
    bar.appendChild(cnoSlipEl('span', 'cno-slip-bar-hint', 'Add bets with +'));
  } else {
    // Phone with a boost on a narrow screen: "Slip", so the crossed-out odds still fit
    const tight = (c.boost > 0 || c.promo === 'free' || c.promo === 'risk') && typeof lhMobileOn === 'function' && lhMobileOn() && window.innerWidth < 380;
    bar.appendChild(cnoSlipEl('span', 'cno-slip-ttl-text', tight ? 'Slip' : 'EV Bet Slip'));
    bar.appendChild(cnoSlipEl('span', 'cno-slip-pill-book', cnoSlip.bookCode));
    // The promo, in the boost tag's place: "+30%" / "FREE" / "RISK FREE"
    if (c.promo === 'free') bar.appendChild(cnoSlipEl('span', 'cno-slip-boost-tag cno-slip-promo-tag', 'FREE'));
    else if (c.promo === 'risk') bar.appendChild(cnoSlipEl('span', 'cno-slip-boost-tag cno-slip-promo-tag', 'RISK FREE'));
    else if (c.boost > 0) bar.appendChild(cnoSlipEl('span', 'cno-slip-boost-tag', typeof lhMobileOn === 'function' && lhMobileOn() ? `+${c.boost}%` : `+${c.boost}% boost`));
    const right = cnoSlipEl('span', 'cno-slip-bar-right');
    if (c.sgp) right.appendChild(cnoSlipEl('span', 'cno-slip-sgp', 'SGP'));
    else {
      const odds = cnoSlipShownOdds(c);
      const boosted = c.boost > 0 ? cnoSlipAmerican(c.bd) : '';
      const o = cnoSlipEl('span', 'cno-slip-pill-odds');
      o.innerHTML = cnoSlipOddsHtml(odds, boosted);
      right.appendChild(o);
      right.appendChild(cnoSlipEl('span', 'cno-slip-pill-ev ' + (c.ev > 0 ? 'cno-pos' : (c.ev < 0 ? 'cno-neg' : '')), isFinite(c.ev) ? cnoFmtPct(c.ev, true) : '—'));
    }
    bar.appendChild(right);
    bar.appendChild(cnoSlipQuickClear(n));
  }
  bar.title = cnoSlipUi.open ? '' : (n ? 'EV Bet Slip' : "EV Bet Slip: add bets with the + next to a bet's EV% or name");
  if (cnoSlipUi.pulse) {
    cnoSlipUi.pulse = false;
    box.classList.remove('cno-slip-pulse');
    void box.offsetWidth;
    box.classList.add('cno-slip-pulse');
  }

  const panel = dock.querySelector('.cno-slip-body-in');
  if (!cnoSlipUi.open) { panel.textContent = ''; return; }
  const legsOld = panel.querySelector('.cno-slip-legs');
  const keepScroll = legsOld ? legsOld.scrollTop : 0;
  const focused = document.activeElement && panel.contains(document.activeElement) ? document.activeElement.dataset.slipField : '';
  const caret = focused && document.activeElement.selectionStart;
  panel.textContent = '';
  cnoSlipBuildPanel(panel, c);
  if (typeof lhMobileSlipPanel === 'function' && lhMobileOn()) lhMobileSlipPanel(panel);
  const legsEl = panel.querySelector('.cno-slip-legs');
  if (legsEl) legsEl.scrollTop = keepScroll;
  if (focused) {
    const f = panel.querySelector(`[data-slip-field="${focused}"]`);
    if (f) { f.focus(); try { f.setSelectionRange(caret, caret); } catch (e) { /* ignore */ } }
  }
}

// Closed bar: a faint ✕ at the far right (on hover). Click once for "Clear N legs?", again to clear;
// moving away or 3 seconds puts it back.
function cnoSlipQuickClear(n) {
  const b = cnoSlipEl('button', 'cno-slip-quick-clear', '✕');
  b.type = 'button';
  const tip = `Clear the slip (${cnoSwapShortcutLabel('S')})`;
  b.title = tip;
  let timer = null;
  const reset = () => { clearTimeout(timer); b.classList.remove('cno-confirm'); b.textContent = '✕'; b.title = tip; };
  b.addEventListener('mousedown', (e) => e.stopPropagation());
  b.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (b.classList.contains('cno-confirm')) { reset(); cnoSlipClear(); return; }
    b.classList.add('cno-confirm');
    b.textContent = `Clear ${n} leg${n === 1 ? '' : 's'}?`;
    b.title = 'Click again to clear the slip';
    clearTimeout(timer);
    timer = setTimeout(reset, 3000);
  });
  b.addEventListener('mouseleave', reset);
  return b;
}

function cnoSlipBoostField() {
  return cnoSlipPromoField(); // Profit boost / Free bet / Risk-free (desktop and phone)
  const bl = cnoSlipEl('label', 'cno-slip-boost');
  bl.appendChild(document.createTextNode('Profit boost '));
  const field = cnoSlipEl('span', 'cno-calc-boost-field');
  const bi = document.createElement('input');
  bi.type = 'number';
  bi.min = '0';
  bi.step = '1';
  bi.placeholder = '0';
  bi.dataset.slipField = 'boost';
  bi.value = cnoSlip.boost || '';
  let bt = null;
  bi.addEventListener('input', () => {
    clearTimeout(bt);
    bt = setTimeout(() => { cnoSlip.boost = bi.value.trim(); cnoSlipSave(); cnoSlipRender(true); }, 400);
  });
  const bx = cnoSlipEl('button', 'cno-calc-boost-clear', '✕');
  bx.type = 'button';
  bx.title = 'Clear the boost';
  bx.hidden = !cnoSlip.boost;
  bx.addEventListener('mousedown', (e) => e.preventDefault());
  bx.addEventListener('click', (e) => { e.preventDefault(); cnoSlip.boost = ''; cnoSlipSave(); cnoSlipRender(true); });
  field.appendChild(bi);
  field.appendChild(bx);
  bl.appendChild(field);
  bl.appendChild(document.createTextNode(' %'));
  return bl;
}

function cnoSlipBuildPanel(panel, c) {
  const n = cnoSlip.legs.length;
  if (!n) {
    panel.appendChild(cnoSlipEl('div', 'cno-slip-empty', "Add bets with the + next to a bet's EV% or name, or from its Calc popup."));
    return;
  }

  // The parlay's odds (editable) and the boosted odds
  const top = cnoSlipEl('div', 'cno-slip-parlay');
  const left = cnoSlipEl('span', 'cno-slip-parlay-left');
  left.appendChild(cnoSlipEl('span', 'cno-slip-parlay-ttl', c.sgp ? `${n} pick SGP` : `${n} pick parlay`));
  left.appendChild(cnoSlipBoostField());
  top.appendChild(left);
  if (!c.sgp) {
    const right = cnoSlipEl('span', 'cno-slip-parlay-odds');
    right.innerHTML = cnoSlipOddsHtml(cnoSlipShownOdds(c), c.boost > 0 ? cnoSlipAmerican(c.bd) : '');
    top.appendChild(right);
  }
  panel.appendChild(top);
  // Tiles: EV%, QK, FBC, Fair odds
  if (c.sgp) {
    panel.appendChild(cnoSlipEl('div', 'cno-slip-sgp-note', 'Same game parlay: the legs are correlated (one result makes another more or less likely), so multiplying their chances would be wrong. The book prices them together, so combined odds and EV% aren\'t shown.'));
  } else {
    const tiles = cnoSlipEl('div', 'cno-sharp-tiles cno-slip-tiles');
    const tile = (label, value, cls, sub, tileCls) => {
      const tl = cnoSlipEl('div', 'cno-sharp-tile' + (tileCls ? ' ' + tileCls : ''));
      tl.appendChild(cnoSlipEl('div', 'cno-sharp-tile-label', label));
      tl.appendChild(cnoSlipEl('div', 'cno-sharp-tile-value' + (cls ? ' ' + cls : ''), value));
      if (sub !== undefined) tl.appendChild(cnoSlipEl('div', 'cno-sharp-tile-sub', sub));
      tiles.appendChild(tl);
      return tl;
    };
    const sharpLbl = c.sharpCount ? (c.sharpCount === n ? 'Sharp ' : `Sharp (${c.sharpCount} of ${n}) `) : '';
    const evLabel = c.promo === 'free' ? `${sharpLbl}FBC` : `${sharpLbl}EV%${c.promo === 'risk' ? ` (risk-free, ${Math.round(c.conv * 100)}%)` : ''}`;
    const evVal = !isFinite(c.ev) ? '—' : (c.promo === 'free' ? `${(c.ev * 100).toFixed(1)}%` : cnoFmtPct(c.ev, true));
    const evTile = tile(evLabel, evVal, c.promo === 'free' ? '' : (c.ev > 0 ? 'cno-pos' : (c.ev < 0 ? 'cno-neg' : '')), c.loading ? 'Loading sharps…' : undefined, 'cno-sharp-tile-main');
    if (c.boost > 0) evTile.querySelector('.cno-sharp-tile-label').appendChild(cnoSlipEl('div', 'cno-sharp-tile-boost', `(${c.boost}% boost)`));
    // Free bet: "Free bet conversion", "Free bet conv." or "FBC", whichever fits the tile (content.css)
    if (c.promo === 'free') {
      const lbl = evTile.querySelector('.cno-sharp-tile-label');
      lbl.textContent = '';
      if (sharpLbl) lbl.appendChild(document.createTextNode(sharpLbl));
      [['cno-fbc-long', 'Free bet conversion'], ['cno-fbc-mid', 'Free bet conv.'], ['cno-fbc-short', 'FBC']]
        .forEach(([cls, t]) => lbl.appendChild(cnoSlipEl('span', cls, t)));
    }
    const k = cnoSlipKelly || { mult: 0.25, bankroll: null };
    const units = c.kellyFull * k.mult;
    const kTile = tile(cnoKellyLabel(k.mult), units > 0 ? `${units.toFixed(units < 0.1 ? 3 : 2)}u` : '—', '', units > 0 ? undefined : (c.promo === 'free' ? 'n/a for free bets' : 'No bet'));
    if (units > 0 && k.bankroll > 0) {
      const sub = cnoSlipEl('div', 'cno-sharp-tile-sub cno-sharp-betsize');
      const amt = cnoSlipEl('span', 'cno-sharp-betsize-amt', cnoSharpShowBetSize ? cnoFmtMoney(units / 100 * k.bankroll).replace(/\.\d+$/, '') : '$—');
      const eye = cnoSlipEl('button', 'cno-sharp-eye');
      eye.type = 'button';
      eye.innerHTML = cnoSharpShowBetSize ? CNO_SHARP_ICON_EYE : CNO_SHARP_ICON_EYE_OFF;
      eye.title = cnoSharpShowBetSize ? 'Hide bet size' : 'Show bet size';
      eye.addEventListener('click', (e) => {
        e.preventDefault();
        cnoSharpShowBetSize = !cnoSharpShowBetSize;
        try { chrome.storage.local.set({ [CNO_SHARP_SHOW_BETSIZE_KEY]: cnoSharpShowBetSize }); } catch (err) { /* ignore */ }
        cnoSlipRender(true);
      });
      sub.appendChild(amt);
      sub.appendChild(eye);
      kTile.appendChild(sub);
    } else if (units > 0) {
      kTile.appendChild(cnoSlipEl('div', 'cno-sharp-tile-sub', 'Set your Kelly bankroll on CNO\u2019s Settings page'));
    }
    tile('FBC', isFinite(c.fb) ? `${(c.fb * 100).toFixed(1)}%` : '—');
    tile('Fair odds', isFinite(c.P) ? cnoSlipAmerican(1 / c.P) : '—', '', isFinite(c.P) ? `${(c.P * 100).toFixed(c.P < 0.01 ? 2 : 1)}% to hit` : '');
    panel.appendChild(tiles);
  }

  // Profit boost, and CNO / Sharps
  const opts = cnoSlipEl('div', 'cno-slip-opts');
  const sw = cnoSlipEl('span', 'cno-slip-switch');
  if (cnoSlipSharpAvailable()) {
    [['cno', 'CNO'], ['sharp', 'Sharps']].forEach(([key, label]) => {
      const b = cnoSlipEl('button', 'cno-slip-switch-btn' + ((key === 'sharp') === cnoSlipUi.sharp ? ' cno-on' : ''), label);
      b.type = 'button';
      b.title = key === 'sharp' ? 'EV% from your custom sharp books (CNO\'s fair odds for legs without a sharp set)' : "EV% from CNO's fair odds";
      b.addEventListener('click', (e) => {
        e.preventDefault();
        cnoSlipUi.sharp = key === 'sharp';
        if (cnoSlipUi.sharp) cnoSlipLoadSharp();
        cnoSlipRender(true);
      });
      sw.appendChild(b);
    });
  }
  const busy = cnoSlipOddsLoad.size > 0 || (cnoSlipUi.sharp && Array.from(cnoSlipSharp.values()).some(v => v.status === 'loading'));
  const rf = cnoSlipEl('button', 'cno-slip-icon-btn cno-slip-refresh' + (busy ? ' cno-spin' : ''));
  rf.type = 'button';
  rf.title = cnoSlipUi.sharp ? 'Refresh the odds and the sharp prices' : "Refresh the odds and CNO's fair odds";
  rf.innerHTML = CNO_SLIP_REFRESH_SVG;
  rf.addEventListener('click', (e) => {
    e.preventDefault();
    cnoSlipRefreshOdds();
    if (cnoSlipUi.sharp) cnoSlipLoadSharp(true);
    cnoSlipPwr.clear(); cnoPwrCnoCache.clear();
  });
  sw.appendChild(rf);
  opts.appendChild(sw);
  if (opts.childElementCount) panel.appendChild(opts);

  // The legs' odds are more than 3 minutes old (a slip stays across pages and days): say so
  const oldest = cnoSlip.legs.reduce((m, l) => Math.min(m, l.oddsAt || 0), Infinity);
  if (cnoSlip.legs.length && Date.now() - oldest >= 3 * 60 * 1000 && !busy) {
    const stale = cnoSlipEl('div', 'cno-slip-stale');
    const mins = oldest ? Math.floor((Date.now() - oldest) / 60000) : null;
    const age = mins === null ? 'Some odds may be old.' : (mins >= 120 ? `Odds are ${Math.floor(mins / 60)} h old.` : `Odds are ${mins} min old.`);
    stale.appendChild(cnoSlipEl('span', 'cno-slip-stale-text', `${age} They may have moved.`));
    const go = cnoSlipEl('button', 'cno-slip-stale-btn', 'Refresh');
    go.type = 'button';
    go.addEventListener('click', (e) => { e.preventDefault(); cnoSlipRefreshOdds(); if (cnoSlipUi.sharp) cnoSlipLoadSharp(true); cnoSlipPwr.clear(); cnoPwrCnoCache.clear(); });
    stale.appendChild(go);
    panel.appendChild(stale);
  }

  // The legs (scrolls past 4)
  const list = cnoSlipEl('div', 'cno-slip-legs');
  c.legs.forEach(x => { try {
    const l = x.leg;
    const row = cnoSlipEl('div', 'cno-slip-leg');
    const rm = cnoSlipEl('button', 'cno-slip-remove');
    rm.type = 'button';
    rm.title = 'Remove this leg';
    rm.innerHTML = CNO_SLIP_REMOVE_SVG;
    rm.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); cnoSlipRemove(l.lineId); });
    row.appendChild(rm);
    const mid = cnoSlipEl('div', 'cno-slip-leg-mid');
    const w = cnoSlipWhenParts(l);
    const legEvent = typeof cnoApEventPair === 'function' ? cnoApEventPair(l.event, [l.league, l.sport].filter(Boolean).join(' ')).full : l.event;
    mid.appendChild(cnoSlipEl('div', 'cno-slip-leg-event', [legEvent, [w.day, w.time].filter(Boolean).join(' ')].filter(Boolean).join(' · ')));
    const bet = cnoSlipEl('div', 'cno-slip-leg-bet');
    bet.appendChild(cnoSlipEl('span', 'cno-slip-leg-name', l.betName));
    if (l.market) bet.appendChild(cnoSlipEl('span', 'cno-slip-leg-market', ` | ${l.market}`));
    mid.appendChild(bet);
    if (l.gone) mid.appendChild(cnoSlipEl('div', 'cno-slip-gone', 'Market no longer offered'));
    row.appendChild(mid);
    row.classList.toggle('cno-slip-leg-gone', !!l.gone);
    const right = cnoSlipEl('div', 'cno-slip-leg-right');
    const oddsLine = cnoSlipEl('div', 'cno-slip-leg-odds');
    if (cnoSlipOddsLoad.has(l.lineId)) oddsLine.appendChild(cnoSlipEl('span', 'cno-slip-cno-badge', '…'));
    else if (cnoSlipUi.sharp && x.src !== 'sharp') {
      const st = x.sharp ? x.sharp.status : '';
      const cb = cnoSlipEl('span', 'cno-slip-cno-badge', st === 'loading' ? '…' : 'CNO');
      if (st !== 'loading') cnoSlipBadgeExplain(cb, 'Priced with CNO\'s fair odds: none of your sharp books had a usable line for this leg.');
      oddsLine.appendChild(cb);
    }
    else if (x.src === 'sharp' && x.sharp && x.sharp.r) {
      // Some of the sharp books couldn't be used: how much of the set priced it ("1/2", "3/5")
      const part = cnoSlipSharpPart(x.sharp.r);
      if (part) {
        const tag = cnoSlipEl('span', 'cno-slip-cno-badge', part.text);
        cnoSlipBadgeExplain(tag, `${part.used} of your ${part.total} sharp books priced this leg${x.sharp.r.mode === 'weighted' ? `, ${part.text} of the set's weight` : ''}. The others had no usable line.`);
        oddsLine.appendChild(tag);
      }
    }
    // Power for heavy favorites: a quiet tag; the numbers show on hover (desktop) or a tap (phone)
    if (x.pwr && x.pwr.share > 0) {
      const pt = cnoSlipEl('span', 'cno-slip-cno-badge cno-pwr-tag', cnoPwrTagText(x.pwr));
      cnoSlipBadgeExplain(pt, x.pwr.text || cnoPwrExplain(x.pwr, `${x.pwr.books} books two-sided (Min Books ${x.pwr.minBooks})`));
      oddsLine.appendChild(pt);
    }
    oddsLine.appendChild(cnoSlipEl('span', 'cno-slip-leg-oddsval', cnoShareSignedOdds(l.odds)));
    if (l.prevOdds && l.prevOdds !== l.odds) {
      const up = (cnoSlipDec(l.odds) || 0) > (cnoSlipDec(l.prevOdds) || 0);
      const arrow = cnoSlipEl('span', 'cno-slip-move ' + (up ? 'cno-up' : 'cno-down'), up ? '▲' : '▼');
      arrow.title = `Was ${l.prevOdds}`;
      oddsLine.appendChild(arrow);
    }
    if (x.src === 'sharp') {
      oddsLine.classList.add('cno-slip-has-mini');
      oddsLine.addEventListener('mouseenter', () => cnoSlipMiniShow(oddsLine, x));
      oddsLine.addEventListener('mouseleave', cnoSlipMiniHide);
    } else if (l.gameUrl) {
      // Priced with CNO's fair odds: the line's odds at every book
      oddsLine.classList.add('cno-slip-has-mini');
      const phone = () => typeof lhMobileOn === 'function' && lhMobileOn();
      let hoverTimer = null;
      oddsLine.addEventListener('mouseenter', () => { if (!phone()) hoverTimer = setTimeout(() => cnoSlipOddsPopupShow(oddsLine, l), 250); });
      oddsLine.addEventListener('mouseleave', () => {
        clearTimeout(hoverTimer);
        const m = !phone() && document.getElementById('cno-slip-mini');
        if (m) m._hideT = setTimeout(cnoSlipMiniHide, 250); // time to move onto the popup
      });
      oddsLine.addEventListener('click', (e) => { if (!phone()) return; e.stopPropagation(); cnoSlipOddsPopupShow(oddsLine, l); });
    }
    right.appendChild(oddsLine);
    right.appendChild(cnoSlipEl('div', 'cno-slip-leg-ev ' + (x.ev > 0 ? 'cno-pos' : (x.ev < 0 ? 'cno-neg' : '')), isFinite(x.ev) ? cnoFmtPct(x.ev, true) : '—'));
    row.appendChild(right);
    list.appendChild(row);
  } catch (e) {
    // One bad leg must not take the whole slip down
    console.warn("CNO's Little Helper: couldn't draw a slip leg", x && x.leg, e);
    const bad = document.createElement('div');
    bad.className = 'cno-slip-leg';
    const rmb = document.createElement('button');
    rmb.type = 'button'; rmb.className = 'cno-slip-remove'; rmb.title = 'Remove this leg'; rmb.textContent = '\u00d7';
    rmb.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); cnoSlipRemove(x.leg.lineId); });
    const t = document.createElement('div');
    t.className = 'cno-slip-leg-mid';
    t.textContent = `${(x.leg && x.leg.betName) || 'A leg'} (couldn't be shown)`;
    bad.append(rmb, t);
    list.appendChild(bad);
  } });
  panel.appendChild(list);
  if (n > 4) {
    requestAnimationFrame(() => {
      const rows = Array.from(list.children).slice(0, 4);
      const h = rows.reduce((t, r) => t + r.getBoundingClientRect().height, 0);
      if (h > 0) list.style.maxHeight = `${Math.ceil(h)}px`;
    });
  }

  // Links
  const url = cnoSlipBetUrl();
  const book = cnoSlipBookDisplay(cnoSlip.book);
  const a1 = cnoSlipEl('div', 'cno-slip-actions cno-slip-actions-main');
  const open = cnoSlipEl('a', 'cno-slip-action cno-slip-action-big');
  open.href = url;
  open.target = '_blank';
  open.rel = 'noopener';
  open.innerHTML = `${CNO_SLIP_OPEN_SVG}<span>Open at ${book}</span>`;
  a1.appendChild(open);
  const qr = cnoSlipEl('button', 'cno-slip-action cno-slip-action-big cno-slip-qr');
  qr.type = 'button';
  qr.innerHTML = `${CNO_SLIP_QR_SVG}<span>QR</span>`;
  qr.addEventListener('click', (e) => {
    e.preventDefault();
    openQrPopup(url, book, { event: `${n}-leg ${c.sgp ? 'same game parlay' : 'parlay'}`, betName: cnoSlip.legs.map(l => l.betName).join(', '), odds: c.sgp ? '' : (c.boost > 0 ? cnoSlipAmerican(c.bd) : cnoSlipShownOdds(c)) });
  });
  a1.appendChild(qr);
  panel.appendChild(a1);

  const a2 = cnoSlipEl('div', 'cno-slip-actions');
  const off = c.sgp || !isFinite(c.ev);
  const dvOff = !c.sgp && !isFinite(c.ev);
  const dv = cnoSlipEl('a', 'cno-slip-action' + (dvOff ? ' cno-off' : ''));
  dv.innerHTML = `${cnoIconSvg('devig')}<span>Open in Devigger</span><span aria-hidden="true">↗</span>`;
  if (!dvOff) { dv.href = cnoSlipDeviggerUrl(c); dv.target = '_blank'; dv.rel = 'noopener'; }
  dv.title = c.sgp ? "Open the legs in the Devigger (CNO's fair odds; you'll need to finish the same game parlay devig yourself)" : 'Check this parlay in the Devigger';
  if (c.sgp) {
    dv.addEventListener('click', (e) => {
      e.preventDefault();
      const url = dv.href;
      cnoSlipConfirmSgpDevig().then(ok => { if (ok) window.open(url, '_blank', 'noopener'); });
    });
  }
  a2.appendChild(dv);
  const cp = cnoSlipEl('button', 'cno-slip-action' + (off ? ' cno-off' : ''));
  cp.type = 'button';
  cp.innerHTML = `${cnoIconSvg('discord')}<span>${cnoDiscordCopyLabel()}</span>`;
  cp.title = c.sgp ? 'Not available for a same game parlay' : 'Copy this parlay as a Discord post';
  cp.addEventListener('click', (e) => {
    e.preventDefault();
    if (off) return;
    const label = cp.querySelector('span');
    const done = (ok) => {
      label.textContent = ok ? 'Copied ✓' : 'Copy failed';
      setTimeout(() => { if (label.isConnected) label.textContent = cnoDiscordCopyLabel(); }, 1600);
    };
    try { navigator.clipboard.writeText(cnoSlipShareText(c)).then(() => { done(true); cnoOpenDiscordChannel(); }, () => done(false)); } catch (err) { done(false); }
  });
  cnoDiscordCopyHold(cp);
  a2.appendChild(cp);
  panel.appendChild(a2);
}

// Hovering a sharp leg's odds: the sharp books behind its fair value
function cnoSlipMiniShow(anchor, x) {
  cnoSlipMiniHide();
  const r = x.sharp && x.sharp.r;
  if (!r) return;
  const el = cnoSlipEl('div', 'cno-sharp-popup cno-slip-mini');
  el.id = 'cno-slip-mini';
  const method = (CNO_DEVIG_METHOD_NAMES[r.method] || r.method).toLowerCase();
  el.appendChild(cnoSlipEl('div', 'cno-slip-mini-ttl', `Sharp FV ${cnoSlipAmerican(1 / x.p)} · ${r.mode === 'weighted' ? 'weighted' : 'average'}, ${method}`));
  const tbl = cnoSlipEl('table', 'cno-sharp-books');
  const hr = document.createElement('tr');
  ['Book', 'Odds', 'FV', 'Juice', r.mode === 'weighted' ? 'Weight' : 'Used'].forEach((h, i) => hr.appendChild(cnoSlipEl('th', i >= 2 ? 'cno-r' : '', h)));
  tbl.appendChild(hr);
  r.books.forEach(b => {
    const tr = document.createElement('tr');
    if (!b.usable) tr.className = 'cno-sharp-unused';
    tr.appendChild(cnoSlipEl('td', '', b.name));
    // Odds, with the liquidity underneath where the book shows it (exchanges), like the Sharp FV popup
    const oddsTd = cnoSlipEl('td', '', b.cells.map(cl => (cl ? cl.odds : '—')).join(' / '));
    if (b.reason) oddsTd.appendChild(cnoSlipEl('div', 'cno-sharp-warn', '⚠ ' + b.reason));
    else if (b.cells.some(cl => cl && cl.liq !== null && cl.liq !== undefined)) {
      oddsTd.appendChild(cnoSlipEl('div', 'cno-sharp-sub', `$${Math.min(...b.cells.map(cl => (cl && cl.liq) || 0)).toLocaleString()} avail.`));
    }
    tr.appendChild(oddsTd);
    tr.appendChild(cnoSlipEl('td', 'cno-r cno-sharp-fv', b.usable && isFinite(b.fair) ? (cnoProbabilityToAmerican(b.fair) || '—') : '—'));
    tr.appendChild(cnoSlipEl('td', 'cno-r', b.juice !== undefined ? cnoFmtPct(b.juice) : '—'));
    tr.appendChild(cnoSlipEl('td', 'cno-r', b.usable ? (r.mode === 'weighted' ? `${Math.round(b.share * 1000) / 10}%` : '✓') : (r.mode === 'weighted' ? '0%' : '—')));
    tbl.appendChild(tr);
  });
  el.appendChild(tbl);
  document.body.appendChild(el);
  const ar = anchor.getBoundingClientRect();
  const panel = anchor.closest('.cno-slip-box');
  const pr = panel ? panel.getBoundingClientRect() : ar;
  const w = el.offsetWidth;
  let left = pr.left - w - 8;
  if (left < 8) left = Math.min(window.innerWidth - w - 8, ar.right + 8);
  let top = ar.top - 10;
  if (top + el.offsetHeight > window.innerHeight - 8) top = Math.max(8, window.innerHeight - 8 - el.offsetHeight);
  el.style.left = `${left + window.scrollX}px`;
  el.style.top = `${top + window.scrollY}px`;
}

function cnoSlipMiniHide() {
  const m = document.getElementById('cno-slip-mini');
  if (m) m.remove();
}

// ---------- each pass ----------

// Where the slip sits: just above the table at the right (bottom 4px above the header row). Once the
// page scrolls past that, it stays at the top of the window, with a white band behind it the
// width of the table, and the table's sticky header row sits just under it.
const CNO_SLIP_BAR_H = 42;
// While CNO redraws the results (Update, Refresh, auto refresh), the table's place moves around:
// the slip stays hidden until the new table is in and has been still for a moment
let cnoSlipSettleUntil = 0;
let cnoSlipWaitTable = null; // the old table, after Update / Refresh is clicked
let cnoSlipWaitUntil = 0;
document.addEventListener('click', (e) => {
  const t = e.target && e.target.closest ? e.target.closest('input[type="submit"], input[type="button"], button') : null;
  if (!t || !/^(update|refresh)$/i.test((t.value || t.textContent || '').trim())) return;
  // Only CNO's own Update / Refresh: the extension's buttons with those words (the slip's own
  // "Refresh" for old odds, popups, the phone screen) don't reload CNO's results, and treating
  // them as if they did hid the slip for up to 20 seconds
  if (t.closest('#cno-slip-dock, #cno-slip-mini, #lh-app, #lh-diag-bar, .cno-modal')) return;
  cnoSlipWaitTable = document.getElementById('ContentPlaceHolderMain_ContentPlaceHolderRight_GridView1');
  cnoSlipWaitUntil = Date.now() + 20000;
  cnoSlipSyncStuck();
}, true);
let cnoSlipPanelObs = null;
function cnoSlipWatchPanel(table) {
  const up = document.getElementById('ContentPlaceHolderMain_ContentPlaceHolderRight_UpdatePanelGridView');
  if (!up || (cnoSlipPanelObs && cnoSlipPanelObs.table === table)) return;
  if (cnoSlipPanelObs) cnoSlipPanelObs.obs.disconnect();
  const obs = new MutationObserver(() => { cnoSlipSettleUntil = Date.now() + 350; cnoSlipSyncStuck(); });
  obs.observe(up, { childList: true });
  if (table.parentNode && table.parentNode !== up) obs.observe(table.parentNode, { childList: true });
  cnoSlipPanelObs = { obs, table };
  cnoSlipSettleUntil = Date.now() + 350;
}
function cnoSlipSyncStuck() {
  const dock = document.getElementById('cno-slip-dock');
  const table = document.getElementById('ContentPlaceHolderMain_ContentPlaceHolderRight_GridView1');
  if (!dock || !table) return;
  const box = dock.querySelector('.cno-slip-box');
  // Phone layout: the slip is a bar at the bottom of the screen instead (mobile.js)
  if (typeof lhMobileOn === 'function' && lhMobileOn()) {
    if (box) { box.style.position = ''; box.style.right = ''; box.style.top = ''; box.style.visibility = ''; }
    dock.classList.toggle('cno-slip-stuck', false);
    table.classList.toggle('cno-slip-has-dock', false);
    return;
  }
  let band = dock.querySelector('.cno-slip-band');
  if (!band) { band = cnoSlipEl('div', 'cno-slip-band'); dock.insertBefore(band, dock.firstChild); }
  table.classList.toggle('cno-slip-has-dock', !dock.hidden);
  if (dock.hidden || !box) return;
  // Until CNO's results (and the line above them) are in, the table's place isn't final: wait
  const banner = document.getElementById('cno-injury-refresh-banner');
  const settled = Date.now() >= cnoSlipSettleUntil && (!cnoSlipWaitTable || cnoSlipWaitTable !== table || Date.now() > cnoSlipWaitUntil);
  if (settled) cnoSlipWaitTable = null;
  const ready = settled && !!(banner && banner.nextElementSibling === table && table.tBodies[0] && table.tBodies[0].rows.length);
  box.style.visibility = ready ? '' : 'hidden';
  if (!ready) return;
  const dr = dock.getBoundingClientRect();
  const tr = table.getBoundingClientRect();
  const natural = tr.top - CNO_SLIP_BAR_H - 4; // the bar's top, in the window
  const stuck = natural < 4 && tr.bottom > CNO_SLIP_BAR_H + 60;
  if (stuck) {
    box.style.position = 'fixed';
    box.style.top = '4px';
    box.style.right = `${Math.max(0, window.innerWidth - dr.right)}px`;
    band.style.cssText = `display:block; left:${Math.max(0, tr.left)}px; width:${Math.min(tr.width, window.innerWidth)}px;`;
  } else {
    box.style.position = '';
    box.style.right = '';
    box.style.top = `${Math.round(natural - dr.top)}px`;
    if (band.style.cssText) band.style.cssText = '';
  }
  dock.classList.toggle('cno-slip-stuck', stuck);
}
window.addEventListener('scroll', cnoSlipSyncStuck, { passive: true });
window.addEventListener('resize', cnoSlipSyncStuck, { passive: true });

function processEvBetSlip() {
  if (!cnoSlipOnPage()) return;
  const table = document.getElementById('ContentPlaceHolderMain_ContentPlaceHolderRight_GridView1');
  if (!table || !table.querySelector('thead')) return;
  if (!cnoSlipLoaded) return;
  cnoSlipEnsureDock(table);
  processEvSlipRows(table);
  cnoSlipRender(false);
  cnoSlipWatchPanel(table);
  cnoSlipSyncStuck();
}

// ====================================================
// A LINE'S ODDS AT EVERY BOOK (compact view)
// From the bet's game page: one column per side (2-way or 3-way), rows Fair value, Best odds, then
// each book, the bet's own book first. Best odds per side are highlighted. Used by the slip (legs
// priced with CNO's fair odds) and the phone bet sheet. A game page read is kept for 30 seconds
// so the views that need it at the same time share it.
// ====================================================

const cnoGameTableCache = new Map(); // url -> { at, promise }
function cnoGameTableCached(gameUrl, maxAgeMs = 30000) {
  const key = new URL(gameUrl, window.location.origin).href;
  const hit = cnoGameTableCache.get(key);
  if (hit && Date.now() - hit.at < maxAgeMs) return hit.promise;
  const promise = cnoFetchGameTable(key);
  cnoGameTableCache.set(key, { at: Date.now(), promise });
  promise.catch(() => cnoGameTableCache.delete(key));
  return promise;
}

// "Odds at every book" couldn't load: say so in plain words (the technical reason goes to the
// console), with a Try again button
function cnoMarketOddsError(err, retry) {
  if (!(err && err.plain)) console.warn("CNO's Little Helper: odds at every book:", err);
  const box = cnoSlipEl('div', 'cno-mkt-error');
  box.appendChild(cnoSlipEl('div', 'cno-mkt-error-text', err && err.plain ? err.message : "Couldn't load the odds for this game."));
  if (retry) {
    const b = cnoSlipEl('button', 'cno-mkt-retry', '↻ Try again');
    b.type = 'button';
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); retry(); });
    box.appendChild(b);
  }
  return box;
}

async function cnoMarketOdds(gameUrl, bookName, fresh) {
  const [table, betCode] = await Promise.all([
    fresh ? cnoFetchGameTable(gameUrl).then(t => { cnoGameTableCache.set(new URL(gameUrl, window.location.origin).href, { at: Date.now(), promise: Promise.resolve(t) }); return t; }) : cnoGameTableCached(gameUrl),
    cnoBookCodeForName(bookName).then(c => c || cnoBookCodeForName(cnoSlipBookDisplay(bookName)))
  ]);
  const codes = Array.from((table.rows[0] || { cells: [] }).cells).map(c => c.textContent.replace(/\s+/g, '').toUpperCase());
  const rows = Array.from(table.rows).slice(1).filter(r => r.id && r.cells.length > 2);
  const sideId = new URL(gameUrl, window.location.origin).searchParams.get('side_id');
  const target = rows.find(r => r.id === sideId);
  if (!target) throw Object.assign(new Error("This line isn't on the game page anymore."), { plain: true });
  let group = (typeof groupGameRows === 'function' ? (groupGameRows(rows, { betName: 0 }).find(g => g.includes(target)) || [target]) : [target]);
  if (group.length > 3) group = [target]; // a one-way list (e.g. every player's anytime TD): just this line
  const sides = [target].concat(group.filter(r => r !== target));
  const sideNames = sides.map(r => r.cells[0].textContent.replace(/\s+/g, ' ').trim());
  const fairCol = codes.indexOf('FAIRODDS');
  const fair = sides.map(r => (fairCol !== -1 ? extractAmericanOdds(r.cells[fairCol].textContent.replace(/\s+/g, ' ')) : null));
  const skip = (c, i) => i === 0 || !c || /FAIR|BEST|BETNAME|HOLD|AVG|EV%/.test(c);
  const hidden = await cnoHiddenGameBookCodes(); // books you've hidden on game pages
  const bc = betCode ? String(betCode).toUpperCase() : '';
  const books = [];
  codes.forEach((code, i) => {
    if (skip(code, i) || (hidden.has(code) && code !== bc)) return;
    const cells = sides.map(r => cnoParseGameCell(r.cells[i]));
    if (!cells.some(Boolean)) return;
    books.push({ code, name: getGameBookFullNameSafe(code), cells });
  });
  // Best odds per side (highest payout), and which books have it
  const best = sides.map((_, si) => {
    let top = null;
    books.forEach(b => { const c = b.cells[si]; if (c && (!top || (cnoSlipDec(c.odds) || 0) > (cnoSlipDec(top) || 0))) top = c.odds; });
    return top;
  });
  return { sideNames, fair, best, books, betCode: bc, readAt: new Date() };
}

// The view itself. opts: { limit: books shown before "Show all books", onRefresh }
function cnoMarketOddsView(d, opts = {}) {
  const wrap = cnoSlipEl('div', 'cno-mkt');
  const tbl = cnoSlipEl('table', 'cno-mkt-table');
  const head = document.createElement('tr');
  head.appendChild(cnoSlipEl('th', '', ''));
  d.sideNames.forEach(n => head.appendChild(cnoSlipEl('th', 'cno-r', n)));
  // opts.fv: an FV column, each book's own worst-case fair value for this bet's side (from that
  // book's line alone; "—" when it lacks a side or its line has no vig)
  const fvOn = !!opts.fv && d.sideNames.length >= 2;
  if (fvOn) {
    const th = cnoSlipEl('th', 'cno-r cno-mkt-fvcol', 'FV');
    th.title = `Each book's own fair value for ${d.sideNames[0]}: its line devigged on its own (worst-case)`;
    head.appendChild(th);
  }
  tbl.appendChild(head);
  const bookFv = (cells) => {
    if (!cells || cells.length !== d.sideNames.length || cells.some(c => !c)) return '';
    const probs = cells.map(c => cnoAmericanToProb(c.odds));
    if (probs.some(p => !(p > 0 && p < 1)) || probs.reduce((a, b) => a + b, 0) <= 1) return '';
    const p = cnoDevigLocal(probs, 'worstcase')[0];
    if (!(p > 0 && p < 1)) return '';
    const v = Math.round(cnoProbToAmericanNum(p));
    return v > 0 ? `+${v}` : String(v);
  };
  const isBest = (odds, si) => !!odds && !!d.best[si] && parseInt(odds, 10) === parseInt(d.best[si], 10);
  // Books priced in % (exchanges): the % next to their odds and FV, as on the Calc popup
  const isPctBook = (code) => { try { return typeof lhPctCodes !== 'undefined' && lhPctCodes.has(String(code).toUpperCase()); } catch (e) { return false; } };
  const pctOf = (odds) => { const p = cnoAmericanToProb(odds); return p > 0 && p < 1 ? `${Math.round(p * 1000) / 10}%` : ''; };
  const line = (label, vals, cls, mark, pct) => {
    const tr = cnoSlipEl('tr', cls || '');
    tr.appendChild(cnoSlipEl('td', 'cno-mkt-label', label));
    vals.forEach((v, si) => {
      const td = cnoSlipEl('td', 'cno-r' + (mark && v && isBest(v.odds, si) ? ' cno-mkt-best' : ''));
      if (!v) { td.textContent = '—'; td.classList.add('cno-mkt-none'); }
      else {
        td.appendChild(document.createTextNode(v.odds));
        if (pct && pctOf(v.odds)) td.appendChild(cnoSlipEl('span', 'cno-mkt-pct', ` ${pctOf(v.odds)}`));
        if (v.liq !== null && v.liq !== undefined) td.appendChild(cnoSlipEl('div', 'cno-mkt-liq', `$${Math.round(v.liq).toLocaleString()}`));
      }
      tr.appendChild(td);
    });
    if (fvOn) {
      const fv = mark ? bookFv(vals) : '';
      const td = cnoSlipEl('td', 'cno-r cno-mkt-fvcol' + (fv ? '' : ' cno-mkt-none'), fv || (mark ? '—' : ''));
      if (fv && pct && pctOf(fv)) td.appendChild(cnoSlipEl('span', 'cno-mkt-pct', ` ${pctOf(fv)}`));
      tr.appendChild(td);
    }
    return tr;
  };
  tbl.appendChild(line('Fair value', d.fair.map(o => (o ? { odds: o } : null)), 'cno-mkt-fair'));
  tbl.appendChild(line('Best odds', d.best.map(o => (o ? { odds: o } : null)), 'cno-mkt-bestrow'));
  // Your book first, the hedge book (when there's one) second, then the rest by this line's odds, best first
  const dec = (x) => (x.cells[0] ? (cnoSlipDec(x.cells[0].odds) || 0) : 0);
  const normB = (x) => String(x || '').toLowerCase().replace(/\s*\([^)]*\)\s*$/, '').replace(/[^a-z0-9]/g, '');
  const hedgeKey = opts.hedgeBook ? normB(opts.hedgeBook) : '';
  const isHedge = (b) => !!hedgeKey && b.code !== d.betCode && normB(b.name) === hedgeKey;
  const rank = (b) => (b.code === d.betCode ? 2 : isHedge(b) ? 1 : 0);
  const order = d.books.slice().sort((a, b) => (rank(b) - rank(a)) || (dec(b) - dec(a)));
  const limit = opts.limit || order.length;
  const extra = [];
  order.forEach((b, k) => {
    const tr = line(b.code, b.cells, b.code === d.betCode ? 'cno-mkt-own' : (isHedge(b) ? 'cno-mkt-hedge' : ''), true, isPctBook(b.code));
    tr.firstChild.title = b.name;
    // Phone: the full name when it fits (the code otherwise; desktop keeps the code)
    const full = String(b.name || '').trim();
    if (full && full !== b.code) {
      tr.firstChild.replaceChildren(cnoSlipEl('span', 'cno-mkt-full', full), cnoSlipEl('span', 'cno-mkt-code', b.code));
    }
    if (k >= limit) { tr.hidden = true; extra.push(tr); }
    tbl.appendChild(tr);
  });
  wrap.appendChild(tbl);
  const foot = cnoSlipEl('div', 'cno-mkt-foot');
  if (extra.length) {
    const more = cnoSlipEl('button', 'cno-mkt-more', `Show all books (${order.length})`);
    more.type = 'button';
    more.addEventListener('click', (e) => { e.stopPropagation(); extra.forEach(tr => { tr.hidden = false; }); more.remove(); });
    foot.appendChild(more);
  }
  foot.appendChild(cnoSlipEl('span', 'cno-mkt-time', `Updated ${d.readAt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' })}`));
  if (opts.onRefresh) {
    const rf = cnoSlipEl('button', 'cno-slip-icon-btn cno-mkt-refresh');
    rf.type = 'button';
    rf.title = 'Get the latest odds';
    rf.innerHTML = CNO_SLIP_REFRESH_SVG;
    rf.addEventListener('click', (e) => { e.stopPropagation(); opts.onRefresh(); });
    foot.appendChild(rf);
  }
  wrap.appendChild(foot);
  // Full names take too much room on a narrow screen: switch the whole table to codes
  if (document.documentElement.classList.contains('lh-mobile') && typeof ResizeObserver === 'function') {
    const fit = () => {
      if (!wrap.isConnected || !wrap.clientWidth) return;
      tbl.classList.remove('cno-mkt-codes');
      const names = Array.from(tbl.querySelectorAll('.cno-mkt-full'));
      const widest = names.reduce((m, sp) => Math.max(m, sp.offsetWidth), 0);
      if (tbl.offsetWidth > wrap.clientWidth + 1 || widest > wrap.clientWidth * 0.45) tbl.classList.add('cno-mkt-codes');
    };
    new ResizeObserver(fit).observe(wrap);
  }
  return wrap;
}

// Slip legs priced with CNO's fair odds: the odds at every book (hover on desktop, tap on a phone)
function cnoSlipOddsPopupShow(anchor, leg, fresh) {
  cnoSlipMiniHide();
  const el = cnoSlipEl('div', 'cno-sharp-popup cno-slip-mini cno-slip-mkt');
  el.id = 'cno-slip-mini';
  el._leg = leg.lineId;
  // Desktop: stays open while the mouse is on it (Show all books, ↻)
  el.addEventListener('mouseenter', () => clearTimeout(el._hideT));
  el.addEventListener('mouseleave', () => { if (!(typeof lhMobileOn === 'function' && lhMobileOn())) cnoSlipMiniHide(); });
  const ttl = cnoSlipEl('div', 'cno-slip-mini-ttl', `${leg.betName}${leg.market ? ` · ${leg.market}` : ''}`);
  el.appendChild(ttl);
  const body = cnoSlipEl('div', 'cno-sharp-loading', 'Loading odds…');
  el.appendChild(body);
  document.body.appendChild(el);
  const place = () => {
    if (typeof lhMobileOn === 'function' && lhMobileOn()) return; // a sheet along the bottom (content.css)
    const ar = anchor.getBoundingClientRect();
    const panel = anchor.closest('.cno-slip-box');
    const pr = panel ? panel.getBoundingClientRect() : ar;
    const w = el.offsetWidth;
    let left = pr.left - w - 8;
    if (left < 8) left = Math.min(window.innerWidth - w - 8, ar.right + 8);
    let top = ar.top - 10;
    if (top + el.offsetHeight > window.innerHeight - 8) top = Math.max(8, window.innerHeight - 8 - el.offsetHeight);
    el.style.left = `${left + window.scrollX}px`;
    el.style.top = `${top + window.scrollY}px`;
  };
  place();
  if (!leg.gameUrl) { body.textContent = "This bet has no game page link."; return; }
  cnoMarketOdds(leg.gameUrl, leg.book, fresh).then(d => {
    if (!el.isConnected) return;
    body.replaceWith(cnoMarketOddsView(d, { fv: true, onRefresh: () => cnoSlipOddsPopupShow(anchor, leg, true) }));
    place();
  }).catch(err => { if (el.isConnected) { body.replaceChildren(cnoMarketOddsError(err, () => cnoSlipOddsPopupShow(anchor, leg, true))); place(); } });
}
// Phone: a tap outside closes it
document.addEventListener('pointerdown', (e) => {
  const m = document.getElementById('cno-slip-mini');
  if (m && m.classList.contains('cno-slip-mkt') && typeof lhMobileOn === 'function' && lhMobileOn() && !m.contains(e.target) && !(e.target.closest && e.target.closest('.cno-slip-leg-odds'))) cnoSlipMiniHide();
}, true);

// Phone layout: Promo (Profit boost / Free bet / Risk-free) with the box that goes with it
function cnoSlipPromoField() {
  const bl = cnoSlipEl('span', 'cno-slip-boost cno-slip-promo');
  const sel = document.createElement('select');
  sel.className = 'cno-slip-promo-sel';
  sel.dataset.slipField = 'promo';
  [['boost', 'Profit boost'], ['free', 'Free bet'], ['risk', 'Risk-free']].forEach(([v, t]) => {
    const o = document.createElement('option'); o.value = v; o.textContent = t; sel.appendChild(o);
  });
  const promo = cnoSlipPromo();
  sel.value = promo;
  sel.addEventListener('change', () => { cnoSlip.promo = sel.value === 'boost' ? '' : sel.value; cnoSlipSave(); cnoSlipRender(true); });
  bl.appendChild(sel);
  if (promo === 'free') return bl; // nothing to enter: the stake isn't returned
  const field = cnoSlipEl('span', 'cno-calc-boost-field');
  const bi = document.createElement('input');
  bi.type = 'text';
  bi.inputMode = 'decimal';
  bi.placeholder = promo === 'risk' ? '70' : '0';
  bi.title = promo === 'risk' ? 'How much of a free bet you keep when you convert it' : 'Profit boost';
  bi.dataset.slipField = promo === 'risk' ? 'conv' : 'boost';
  bi.value = promo === 'risk' ? (cnoSlip.conv || '') : (cnoSlip.boost || '');
  let bt = null;
  bi.addEventListener('input', () => {
    clearTimeout(bt);
    bt = setTimeout(() => {
      if (!bi.isConnected) return; // the slip was cleared or redrawn meanwhile
      if (promo === 'risk') cnoSlip.conv = bi.value.trim(); else cnoSlip.boost = bi.value.trim();
      cnoSlipSave(); cnoSlipRender(true);
    }, 400);
  });
  field.appendChild(bi);
  bl.appendChild(field);
  bl.appendChild(document.createTextNode(promo === 'risk' ? ' % kept' : ' %'));
  return bl;
}

// Books hidden on game pages (Options: "Hide unwanted game books" and your book choices)
function cnoHiddenGameBookCodes() {
  return new Promise(resolve => {
    if (!(typeof userSettings !== 'undefined' && userSettings.hideUnwantedGameBooks)) { resolve(new Set()); return; }
    try {
      chrome.storage.local.get({ [CNO_GAME_BOOK_VIS_KEY]: {}, [CNO_BOOKS_CACHE_KEY]: '' }, (d) => {
        const vis = d[CNO_GAME_BOOK_VIS_KEY] || {};
        const books = parseBooksCsv(d[CNO_BOOKS_CACHE_KEY]);
        resolve(new Set(books.filter(b => typeof isBookShown === 'function' && !isBookShown(b, vis)).map(b => b.shortCode.toUpperCase())));
      });
    } catch (e) { resolve(new Set()); }
  });
}

// The share of a sharp set that priced a leg, when some of its books couldn't be used: average sets
// count books (1 of 2 -> "1/2"), weighted sets add up the set weights and give the closest simple
// fraction (60 of 100 -> "3/5"). null when every book was used.
function cnoSlipSharpPart(r) {
  const books = (r && r.books) || [];
  const used = books.filter(b => b.usable);
  if (!books.length || !used.length || used.length === books.length) return null;
  const out = { used: used.length, total: books.length };
  if (r.mode !== 'weighted') return Object.assign(out, { text: `${used.length}/${books.length}` });
  const w = (b) => Math.max(0, parseFloat(b.setWeight) || 0);
  const all = books.reduce((t, b) => t + w(b), 0);
  if (!(all > 0)) return Object.assign(out, { text: `${used.length}/${books.length}` });
  const f = used.reduce((t, b) => t + w(b), 0) / all;
  let best = null;
  for (let d = 2; d <= 10; d++) {
    const n = Math.min(d - 1, Math.max(1, Math.round(f * d))); // never 0 or the whole
    const err = Math.abs(f - n / d);
    if (!best || err < best.err - 1e-9) best = { n, d, err };
  }
  return Object.assign(out, { text: `${best.n}/${best.d}` });
}

// A slip badge ("CNO", "1/2"): the explanation shows on hover (desktop) and on a tap (phone)
function cnoSlipBadgeExplain(el, text) {
  el.title = text;
  el.setAttribute('role', 'button');
  el.tabIndex = 0;
  el.classList.add('cno-slip-badge-tap');
  el.addEventListener('click', (e) => {
    if (!(typeof lhMobileOn === 'function' && lhMobileOn())) return;
    e.preventDefault();
    e.stopPropagation();
    if (typeof lhToast === 'function') lhToast(text);
  });
}

// An open slip re-checks its odds' age every minute
setInterval(() => { if (!document.hidden && cnoSlipUi.open && cnoSlip.legs.length) cnoSlipRender(true); }, 60000);

// Problem report: this file ran to the end
try { if (typeof cnoDiag !== 'undefined') cnoDiag.files.push('bet-slip end'); } catch (e) { /* ignore */ }
