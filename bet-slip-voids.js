// Problem report: this file started (diag.js lists the order the browser ran the files in)
try { if (typeof cnoDiag !== 'undefined') cnoDiag.files.push('bet-slip-voids'); } catch (e) { /* ignore */ }
// ====================================================
// EV BET SLIP: VOIDS (only while a promo is on)
// A leg can void: a tie in a 2-way moneyline that has a 3-way twin (1st Quarter Moneyline, Regulation
// Moneyline 2-way, Draw No Bet...), a push on a whole-number line, a rainout (MLB, from Rotowire's
// weather sheet), or a player who doesn't play (from the injury lists, only when you say so). A
// quarter line (Asian handicap / total) can land on the whole number and pay half.
// Where the chances come from:
// - Ties: the 3-way market's Draw, devigged from your sharp books when the Sharps switch is on and
//   they post the whole 3-way, otherwise CNO's fair odds. No 3-way for that period: the 1st
//   period / quarter / half's draw, cut by a quarter (an estimate, leaning low).
// - Pushes and quarter lines: CNO's fair odds on the half-point lines either side, from the same
//   game page (P(over L-0.5) - P(over L+0.5)).
// - Weather: Possible 3%, Likely or Delayed 20%, Postponed 100% (leaning low).
// - Injury: a suggestion you have to accept (Use); NBA's list only says Out / GTD, so you pick.
// Under 1% counts as nothing. Game pages are only read for legs that can void.
// The promo: most books keep it on the rest of the bet; at DraftKings it's lost when a void leaves
// fewer legs or lower odds than the promo needs (not a Bet & Get: its reward is paid when you bet).
// A whole-bet void loses the promo unless you tick "Promo comes back".
// ====================================================

const CNO_VOID_MIN = 0.01;            // under 1% counts as nothing
const CNO_VOID_EST_CUT = 0.75;        // estimates lean low
const CNO_VOID_LADDER_MAX = 0.35;     // a push chance past this is a misread
const CNO_VOID_WX = { possible: 0.03, likely: 0.20, delayed: 0.20, postponed: 1 };
// Chance a listed player doesn't play (the low end of what the research found)
const CNO_INJ_LEVELS = {
  NFL: [['Q', 'Questionable', 0.25], ['D', 'Doubtful', 0.90]],
  NBA: [['PROB', 'Probable', 0.02], ['Q', 'Questionable', 0.40], ['D', 'Doubtful', 0.95]],
  WNBA: [['PROB', 'Probable', 0.02], ['Q', 'Questionable', 0.40], ['D', 'Doubtful', 0.95]],
  MLB: [['D2D', 'Day-to-Day', 0.20]]
};
const CNO_INJ_OUT = ['OUT', 'IL', 'IR', 'S', 'INAC', 'NA', 'RES', 'PUP', 'NFI-R', 'DNR', 'DevL', 'PAT', 'BRV', 'COV'];
const cnoSlipVoid = new Map(); // "lineId|s or c" -> { status: 'loading' | 'ok' | 'none', q, half, src, at }
const cnoSlipVoidAsked = { wx: false, inj: false };
let cnoSlipVoidEditing = ''; // "lineId|kind" of the chip being typed in
let cnoSlipVoidEditText = null; // what's typed there so far

const cnoVoidPct = (q) => `${q >= 0.995 ? 100 : (q * 100).toFixed(q < 0.1 ? 1 : 0).replace(/\.0$/, '')}%`;

// A promo is on: a free bet, or a promo with an amount
function cnoSlipVoidPromoOn() {
  try {
    const promo = cnoSlipPromo();
    if (promo === 'free') return true;
    const v = cnoPromoValue(promo, cnoSlip[CNO_PROMO_FIELD[promo]]);
    return isFinite(v) && v > 0;
  } catch (e) { return false; }
}
function cnoSlipIsDk() {
  return /draft\s*kings/i.test(cnoSlip.book || '') || /^DK$/i.test(cnoSlip.bookCode || '');
}
// "+300" / "300" / "4.0" -> decimal odds; blank -> 0; unreadable -> NaN
function cnoVoidAmDec(t) {
  t = String(t || '').trim();
  if (!t) return 0;
  const x = Number(t.replace(/^\+/, ''));
  if (!isFinite(x)) return NaN;
  if (Math.abs(x) >= 100) return x > 0 ? 1 + x / 100 : 1 + 100 / -x;
  return x > 1 ? x : NaN;
}

// ---------- which legs can void ----------
// { type: 'tie', twin } | { type: 'push' | 'quarter', L, stem, total, over } | null
function cnoVoidKind(l) {
  const mkt = String(l.market || '').trim();
  if (!mkt || /\b\d+-way\b/i.test(mkt.replace(/ 2-way$/i, '')) || /odd\/even/i.test(mkt)) return null;
  // A full-game moneyline can't tie (OT / extra innings), or almost never (NFL, under 1%)
  if (/moneyline( 2-way)?$/i.test(mkt) && !/^moneyline( 2-way)?$/i.test(mkt)) return { type: 'tie', twin: mkt.replace(/ 2-way$/i, '') + ' 3-way' };
  if (/draw no bet$/i.test(mkt)) return { type: 'tie', twin: mkt.replace(/draw no bet$/i, 'Moneyline 3-way') };
  if (/spread|total|puck line|run line|handicap|^player\b|^team\b/i.test(mkt)) {
    const m = String(l.betName || '').match(/([+-]?\d+(?:\.\d+)?)\s*$/);
    if (!m) return null;
    const L = parseFloat(m[1]);
    const frac = Math.abs(L % 1);
    const stem = l.betName.slice(0, m.index).trim();
    const total = /\b(over|under)$/i.test(stem);
    if (frac < 1e-9) return { type: 'push', L, stem, total };
    if (Math.abs(frac - 0.25) < 1e-9 || Math.abs(frac - 0.75) < 1e-9) return { type: 'quarter', L, stem, total, over: /over$/i.test(stem) };
  }
  return null;
}

// ---------- reading the game page ----------
const cnoVoidRowName = (r) => r.cells[0].textContent.replace(/\s+/g, ' ').trim();
const cnoVoidRows = (t) => Array.from(t.rows).slice(1).filter(r => r.id && r.cells.length > 2);
const cnoVoidCodes = (t) => Array.from((t.rows[0] || { cells: [] }).cells).map(c => c.textContent.replace(/\s+/g, '').toUpperCase());
// A row's fair chance from CNO's Fair Odds column (a thin line flagged with a warning doesn't count)
function cnoVoidRowP(t, r) {
  const col = cnoVoidCodes(t).indexOf('FAIRODDS');
  const c = col >= 0 ? r.cells[col] : null;
  if (!c || /⚠/.test(c.textContent)) return NaN;
  const o = extractAmericanOdds(c.textContent);
  const d = o ? cnoSlipDec(o) : NaN;
  return d > 1 ? 1 / d : NaN;
}

// Void reads: background priority, and any read since the slip's odds were read will do (they're no
// older than the slip's own odds; switching CNO / Sharps then reads nothing new)
function cnoVoidRead(url) {
  const at = cnoSlip.legs.reduce((m, l) => Math.min(m, l.oddsAt || Infinity), Infinity);
  return cnoGameTableCached(url, isFinite(at) ? Math.max(30000, Date.now() - at) : 30000, true, 'slip');
}

// A push / quarter line: the half-point lines either side of the whole number
async function cnoVoidLadder(l, k) {
  const t = await cnoVoidRead(l.gameUrl);
  const rows = cnoVoidRows(t);
  const stem = k.stem.toLowerCase();
  const pAt = (x) => {
    const r = rows.find(row => {
      const m = cnoVoidRowName(row).match(/^(.*?)\s*([+-]?\d+(?:\.\d+)?)\s*$/);
      return m && m[1].trim().toLowerCase() === stem && Math.abs(parseFloat(m[2]) - x) < 1e-9;
    });
    return r ? cnoVoidRowP(t, r) : NaN;
  };
  const W = k.type === 'push' ? k.L : Math.round(k.L);
  let lo = pAt(W - 0.5), hi = pAt(W + 0.5);
  // Soccer lists no -0.5 / +0.5 goal spread: those are "wins" and "doesn't lose", from the 3-way
  if (!k.total && (Math.abs(W - 0.5) === 0.5 || Math.abs(W + 0.5) === 0.5) && (!(lo > 0) || !(hi > 0))) {
    const twin = String(l.market || '').replace(/\s*(goal spread|puck line|run line|point spread|spread|handicap).*$/i, '').trim();
    const tw = await cnoVoidThreeWay(l, `${twin ? twin + ' ' : ''}Moneyline 3-way`).catch(() => null);
    if (tw) {
      const me = tw.rows.find(r => cnoVoidRowName(r).toLowerCase() === stem);
      const opp = tw.rows.find(r => r !== me && r !== tw.draw);
      const pWin = me ? cnoVoidRowP(tw.t, me) : NaN, pOpp = opp ? cnoVoidRowP(tw.t, opp) : NaN;
      const at = (x) => (x === -0.5 ? pWin : x === 0.5 ? 1 - pOpp : NaN);
      if (!(lo > 0)) lo = at(W - 0.5);
      if (!(hi > 0)) hi = at(W + 0.5);
    }
  }
  const q = Math.abs(lo - hi);
  if (!(q > 0 && q < CNO_VOID_LADDER_MAX)) return null;
  const out = { q, src: 'ladder', W };
  if (k.type === 'quarter') {
    // Half the stake is on the whole number (pushes), half on the half line next to it
    const L2 = 2 * k.L - W;
    out.half = k.total ? ((k.over ? L2 < W : L2 > W) ? 'win' : 'loss') : (L2 > W ? 'win' : 'loss');
  }
  return out;
}

// The tie: the 3-way twin's Draw (your sharps when on and they have the whole 3-way, else CNO's)
// A 3-way market of this game by name: { t, rows, draw, name } (null if the game has none)
async function cnoVoidThreeWay(l, name) {
  const t = await cnoVoidRead(l.gameUrl);
  const sel = t.cnoDoc && t.cnoDoc.querySelector('select[id$="DropDownListMarket"]');
  const opt = sel && Array.from(sel.options).find(o => o.textContent.trim().toLowerCase() === name.toLowerCase());
  if (!opt) return null;
  const u = new URL(l.gameUrl, window.location.origin);
  u.searchParams.set('market_id', opt.value);
  u.searchParams.delete('side_id');
  u.searchParams.delete('submarket_id');
  let t3 = await cnoVoidRead(u.href);
  let rows = cnoVoidRows(t3);
  let draw = rows.find(r => /^(draw|tie)$/i.test(cnoVoidRowName(r)));
  if (!draw) {
    // Soccer: the full 3-way lives in the "Common" sub-market
    const ss = t3.cnoDoc && t3.cnoDoc.querySelector('select[id$="DropDownListSubMarket"]');
    const common = ss && Array.from(ss.options).find(o => /^common$/i.test(o.textContent.trim()));
    if (common) {
      u.searchParams.set('submarket_id', common.value);
      t3 = await cnoVoidRead(u.href);
      rows = cnoVoidRows(t3);
      draw = rows.find(r => /^(draw|tie)$/i.test(cnoVoidRowName(r)));
    }
  }
  return draw ? { t: t3, rows, draw, name: opt.textContent.trim() } : null;
}
// A half / period moneyline with no 3-way: the tie from that period's spread lines, the bet's team
// at +0.5 minus at -0.5 (or the other team's lines the other way round), CNO's fair odds
async function cnoVoidTieLadder(l) {
  const period = String(l.market || '').replace(/\s*moneyline( 2-way)?$/i, '').trim();
  if (!period || period.toLowerCase() === String(l.market || '').trim().toLowerCase()) return null;
  const t = await cnoVoidRead(l.gameUrl);
  const sel = t.cnoDoc && t.cnoDoc.querySelector('select[id$="DropDownListMarket"]');
  const re = new RegExp(`^${period.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} (point spread|spread|goal spread|puck line|run line|handicap)$`, 'i');
  const opt = sel && Array.from(sel.options).find(o => re.test(o.textContent.trim()));
  if (!opt) return null;
  const u = new URL(l.gameUrl, window.location.origin);
  u.searchParams.set('market_id', opt.value);
  u.searchParams.delete('side_id');
  u.searchParams.delete('submarket_id');
  const ts = await cnoVoidRead(u.href);
  const lines = cnoVoidRows(ts).map(r => {
    const m = cnoVoidRowName(r).match(/^(.*?)\s*([+-]?\d+(?:\.\d+)?)\s*$/);
    return m ? { name: m[1].trim().toLowerCase(), x: parseFloat(m[2]), r } : null;
  }).filter(Boolean);
  const team = String(l.betName || '').trim().toLowerCase();
  const pAt = (name, x) => { const e = lines.find(z => z.name === name && Math.abs(z.x - x) < 1e-9); return e ? cnoVoidRowP(ts, e.r) : NaN; };
  const other = (lines.find(z => z.name !== team) || {}).name;
  let hi = pAt(team, 0.5), lo = pAt(team, -0.5);
  if (!(hi > 0) && other) hi = 1 - pAt(other, -0.5);
  if (!(lo > 0) && other) lo = 1 - pAt(other, 0.5);
  const q = hi - lo;
  if (!(q > 0 && q < CNO_VOID_LADDER_MAX)) return null;
  return { q, src: 'tieladder', from: opt.textContent.trim() };
}

async function cnoVoidTie(l, k, sharp) {
  let tw = await cnoVoidThreeWay(l, k.twin), est = false;
  if (!tw) {
    // No 3-way: the period's spread lines at +0.5 / -0.5
    const lad = await cnoVoidTieLadder(l).catch(() => null);
    if (lad) return lad;
    // No 3-way for this period: the first period / quarter / half's, cut to lean low
    const sib = k.twin.replace(/\b(2nd|3rd|4th)\b/i, '1st').replace(/\s*\((Excluding|Including) Overtime\)/i, '');
    if (sib.toLowerCase() !== k.twin.toLowerCase()) tw = await cnoVoidThreeWay(l, sib);
    est = true;
  }
  if (!tw) return null;
  const { t: t3, rows, draw } = tw;
  let q = NaN, src = 'cno3', books = 0;
  if (sharp && rows.length === 3) {
    const s = await cnoVoidSharpDraw(t3, rows, draw, l).catch(() => null);
    if (s) { q = s.q; src = 'sharp3'; books = s.books; }
  }
  if (!(q > 0)) q = cnoVoidRowP(t3, draw);
  if (!(q > 0 && q < 1)) return null;
  return est ? { q: q * CNO_VOID_EST_CUT, src: 'est', from: tw.name } : { q, src, books };
}
// Your sharp set for this leg: each book with all three prices, devigged with your method,
// pooled by weight (Weighted) or averaged
async function cnoVoidSharpDraw(t3, rows, draw, l) {
  const info = typeof cnoSlipSharpInfo === 'function' ? cnoSlipSharpInfo(l) : null;
  if (!info || !info.set || !info.set.books) return null;
  const codes = cnoVoidCodes(t3);
  const sides = [draw].concat(rows.filter(r => r !== draw));
  const ps = [], ws = [];
  for (const b of info.set.books) {
    const col = codes.indexOf(String(b.code).toUpperCase());
    if (col < 0) continue;
    const cells = sides.map(r => cnoParseGameCell(r.cells[col]));
    if (cells.some(c => !c)) continue;
    if (CNO_SHARP_EXCHANGES.includes(b.code) && b.minLiq > 0 && cells.some(c => !(c.liq >= b.minLiq))) continue;
    // CNO's devig method, whatever the slip's dropdown says (void chances don't follow it)
    const d = await cnoDevigApi(cells.map(c => c.odds).join('/'), cells[0].odds, typeof cnoSlipCnoKey === 'function' ? cnoSharpMethodFor(cnoSlipCnoKey()) : 'worstcase', {});
    const p = d && (d['Leg#1'] ? d['Leg#1'].FairValue : d.Final && d.Final.FairValue);
    if (p > 0 && p < 1) { ps.push(p); ws.push(info.set.mode === 'weighted' ? (+b.weight || 0) : 1); }
  }
  if (!ps.length) return null;
  const W = ws.reduce((a, w) => a + w, 0);
  const q = W > 0 ? ps.reduce((a, p, i) => a + p * ws[i], 0) / W : ps.reduce((a, p) => a + p, 0) / ps.length;
  return { q, books: ps.length };
}

// ---------- weather and injuries ----------
function cnoVoidWeather(l) {
  if (!/^MLB$/i.test(l.league || '') || typeof mlbWeatherList === 'undefined' || typeof normalizeGameMatchKey !== 'function') return null;
  const key = normalizeGameMatchKey(l.event || '');
  if (!key) return null;
  const ms = l.dateUtc ? new Date(l.dateUtc + ' UTC').getTime() : null;
  const m = mlbWeatherList.find(w => w.gameKey === key && (!ms || !w.timestampMs || Math.abs(ms - w.timestampMs) <= 15 * 60000));
  if (!m) return null;
  const s = String(m.status || '').toLowerCase();
  const kind = /postpon|cancel/.test(s) ? 'postponed' : /delayed/.test(s) ? 'delayed' : /likely/.test(s) ? 'likely' : /possible/.test(s) ? 'possible' : '';
  if (!kind) return null;
  if (kind === 'delayed' && ms && Date.now() > ms) return null; // under way: a delay doesn't void
  return { kind, q: CNO_VOID_WX[kind], status: m.status };
}
// A player prop's injury listing: { label, q } to suggest, { pick: [[code, name, q]...] } to choose
// from (NBA's list only says Out / GTD), or { out: true, q } for a player listed out
function cnoVoidInjury(l) {
  if (!/^player\b/i.test(l.market || '')) return null;
  const lg = String(l.league || '').toUpperCase();
  const levels = CNO_INJ_LEVELS[lg];
  if (!levels || typeof injuryDataMap === 'undefined' || !injuryDataMap || !injuryDataMap.size || typeof normalizePlayerName !== 'function') return null;
  const nm = normalizePlayerName(l.betName || '');
  const info = nm ? injuryDataMap.get(`${lg}|${nm}`) : null;
  if (!info || !info.status) return null;
  const st = info.status;
  const label = typeof STATUS_MAP !== 'undefined' && STATUS_MAP[st] ? STATUS_MAP[st].label : st;
  if (CNO_INJ_OUT.includes(st)) return { status: st, label, out: true, q: 0.95 };
  if (st === 'GTD' || (st === 'D2D' && lg !== 'MLB')) return { status: st, label, pick: lg === 'NFL' ? levels : levels.filter(x => x[0] !== 'D2D') };
  const lv = levels.find(x => x[0] === st);
  return lv ? { status: st, label: lv[1], q: lv[2] } : null;
}

// ---------- loading (only with a promo on, only for legs that can void) ----------
const cnoSlipVoidKey = (l) => `${l.lineId}|${cnoSlipUi.sharp ? 's' : 'c'}`;
function cnoSlipVoidLoad() {
  if (!cnoSlipVoidPromoOn() || cnoSlipIsSgp()) return;
  cnoSlip.legs.forEach(l => {
    const k = cnoVoidKind(l);
    if (!k || !l.gameUrl) return;
    const key = cnoSlipVoidKey(l);
    if (cnoSlipVoid.has(key)) return;
    const e = { status: 'loading' };
    cnoSlipVoid.set(key, e);
    (k.type === 'tie' ? cnoVoidTie(l, k, cnoSlipUi.sharp) : cnoVoidLadder(l, k))
      .then(r => { if (cnoSlipVoid.get(key) !== e) return; if (r) Object.assign(e, r, { status: 'ok', at: Date.now() }); else e.status = 'none'; })
      .catch(err => { console.debug("CNO's Little Helper: void chance", l.betName, err); if (cnoSlipVoid.get(key) === e) e.status = 'none'; })
      .finally(() => cnoSlipRender(true));
  });
  // Rotowire's weather and the injury lists, even with their badges turned off
  if (!cnoSlipVoidAsked.wx && typeof loadMLBWeatherData === 'function' && cnoSlip.legs.some(l => /^MLB$/i.test(l.league || ''))) {
    cnoSlipVoidAsked.wx = true;
    Promise.resolve(loadMLBWeatherData(true)).catch(() => {}).finally(() => cnoSlipRender(true));
  }
  if (!cnoSlipVoidAsked.inj && typeof loadAllInjuryData === 'function' && cnoSlip.legs.some(l => /^player\b/i.test(l.market || '') && CNO_INJ_LEVELS[String(l.league || '').toUpperCase()])
    && (typeof injuryDataMap === 'undefined' || !injuryDataMap.size)) {
    cnoSlipVoidAsked.inj = true;
    Promise.resolve(loadAllInjuryData(false, true)).catch(() => {}).finally(() => cnoSlipRender(true));
  }
}
// For the slip's redraw check
function cnoSlipVoidSig() {
  return Array.from(cnoSlipVoid.entries()).map(([k, v]) => [k, v.status, v.q]).concat([typeof mlbWeatherList !== 'undefined' ? mlbWeatherList.length : 0,
    typeof injuryDataMap !== 'undefined' && injuryDataMap ? injuryDataMap.size : 0]);
}
// The ↻ button / a cleared slip: read the voids again
function cnoSlipVoidReset() { cnoSlipVoid.clear(); }

// ---------- a leg's void chance ----------
// { q (it voids), half: { q, type } (a quarter line lands on the number), parts (for the chips), inj }
function cnoSlipLegVoid(l) {
  const parts = [];
  let half = null;
  const k = cnoVoidKind(l);
  const e = k ? cnoSlipVoid.get(cnoSlipVoidKey(l)) : null;
  if (e && e.status === 'loading') parts.push({ kind: k.type, loading: true });
  else if (e && e.status === 'ok' && e.q >= CNO_VOID_MIN) {
    if (e.half) half = { q: e.q, type: e.half, e };
    else parts.push({ kind: k.type, q: e.q, e });
  }
  const wx = cnoVoidWeather(l);
  if (wx && wx.q >= CNO_VOID_MIN) parts.push({ kind: 'weather', q: wx.q, wx });
  const inj = cnoVoidInjury(l);
  if (inj && l.injQ > 0) parts.push({ kind: 'injury', q: l.injQ, inj });
  // Your own % for a chip (click it): it replaces the worked-out one
  const ov = l.voidOv || {};
  parts.forEach(p => { if (!p.loading && p.kind !== 'injury' && isFinite(ov[p.kind])) { p.calc = p.q; p.q = ov[p.kind]; p.ov = true; } });
  if (half && isFinite(ov.half)) half = Object.assign({}, half, { calc: half.q, q: ov.half, ov: true });
  // A tie that couldn't be worked out (no 3-way and no +0.5 / -0.5 lines): your own % if you typed one
  const unknownTie = !!(k && k.type === 'tie' && e && e.status === 'none');
  if (unknownTie && isFinite(ov.tie)) parts.push({ kind: 'tie', q: ov.tie, ov: true, calc: NaN, e: { src: 'own' } });
  const qs = parts.filter(p => !p.loading).map(p => p.q);
  const q = 1 - qs.reduce((a, x) => a * (1 - x), 1);
  return { q, half: q > 0 ? null : half, parts, inj, loading: parts.some(p => p.loading), unknownTie: unknownTie && !isFinite(ov.tie) };
}

// ---------- EV with the voids ----------
// Kelly (log-optimal) over outcomes [{ p, ret }]: the stake that grows a bankroll fastest
function cnoVoidKelly(outs) {
  const xs = outs.filter(x => x.p > 0).map(x => ({ p: x.p, g: x.ret - 1 }));
  const slope = (f) => xs.reduce((a, x) => a + x.p * x.g / (1 + f * x.g), 0);
  if (!(slope(0) > 0)) return 0;
  const worst = Math.min(...xs.map(x => x.g));
  if (worst >= 0) return 1;
  let lo = 0, hi = -1 / worst * (1 - 1e-9);
  for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (slope(m) > 0) lo = m; else hi = m; }
  return Math.min(1, (lo + hi) / 2);
}
// Every combination of voids, each priced as the rest of the bet. c.ev and c.kellyFull become the
// numbers with voids; c.voids keeps the EV ignoring voids and the chances for the slip.
function cnoSlipApplyVoids(c) {
  c.voids = null;
  c.voidLoading = false;
  if (c.sgp || !c.legs.length || !cnoSlipVoidPromoOn()) return c;
  const per = c.legs.map(x => { const v = cnoSlipLegVoid(x.leg); x.voidInfo = v; return v; });
  c.voidLoading = per.some(v => v.loading);
  if (c.legs.some(x => !(x.d > 1) || !isFinite(x.p))) return c;
  const V = [];
  per.forEach((v, i) => {
    if (v.q >= CNO_VOID_MIN) V.push({ i, q: Math.min(1, v.q) });
    else if (v.half) V.push({ i, q: v.half.q, half: v.half.type });
  });
  if (!V.length || V.length > 12) return c;
  const n = c.legs.length;
  const promo = c.promo;
  const raw = cnoSlip[CNO_PROMO_FIELD[promo]];
  const free = promo === 'free';
  const dk = cnoSlipIsDk();
  // DraftKings: the promo is lost when a void leaves the bet below its minimums (a Bet & Get's
  // reward is already paid; a free bet has none)
  const dkRule = dk && n > 1 && !free && promo !== 'betget';
  const minLegs = dkRule ? (parseInt(cnoSlip.dkMinLegs, 10) || n) : 0;
  const md = dkRule ? cnoVoidAmDec(cnoSlip.dkMinOdds) : 0;
  const minDec = md > 1 ? md : 0;
  const keepReward = dk && promo === 'betget'; // DK pays the Bet & Get reward when you bet
  const back = !!cnoSlip.promoBack && !keepReward;
  const outs = [];
  let credit = 0, pAny = 0, pLost = 0, pWhole = 0, pHalf = 0;
  for (let mask = 0; mask < (1 << V.length); mask++) {
    let pS = 1;
    const vo = new Set(), hv = new Map();
    V.forEach((v, j) => {
      if (mask & (1 << j)) {
        pS *= v.q;
        if (v.half) hv.set(v.i, v.half === 'win' ? (c.legs[v.i].d + 1) / 2 : 0.5); else vo.add(v.i);
      } else pS *= 1 - v.q;
    });
    if (!(pS > 0)) continue;
    if (vo.size) pAny += pS;
    if (hv.size) pHalf += pS;
    let lost = false;
    if (dkRule && vo.size && vo.size < n) {
      let dl = 1;
      c.legs.forEach((x, i) => { if (!vo.has(i)) dl *= x.d; });
      if (n - vo.size < minLegs || (minDec && dl < minDec - 1e-9)) lost = true;
    }
    if (lost) {
      pLost += pS;
      // DraftKings gives a voided promo back: worth what this bet is worth (EV only, not Kelly)
      if (back) credit += pS * Math.max(0, c.ev);
    }
    if (vo.size === n) {
      // The whole bet voids: stake back (a free bet's token comes back only if you say so)
      pWhole += pS;
      if (back) credit += pS * Math.max(0, c.ev);
      outs.push({ p: pS, ret: free ? 0 : 1 + (keepReward ? c.conv : 0) });
      continue;
    }
    let P = 1, d = 1;
    c.legs.forEach((x, i) => { if (vo.has(i)) return; if (hv.has(i)) d *= hv.get(i); else { P *= x.p; d *= x.d; } });
    let bd = d, conv = 0;
    if (!lost) {
      if (d > 1) { const pa = cnoPromoApply(d, promo, raw); if (pa.bd > 1) bd = pa.bd; conv = pa.conv || 0; }
      else if (promo === 'betget') conv = c.conv; // (cut below even by a half-loss: no profit to boost)
    }
    if (keepReward) conv = c.conv;
    const winRet = free ? Math.max(0, bd - 1) : bd + (promo === 'betget' ? conv : 0);
    const loseRet = free ? 0 : ((promo === 'risk' || promo === 'betget') ? conv : 0);
    outs.push({ p: pS * P, ret: winRet });
    if (P < 1) outs.push({ p: pS * (1 - P), ret: loseRet });
  }
  const sum = outs.reduce((a, o) => a + o.p * o.ret, 0);
  c.voids = { evNoVoid: c.ev, kellyNoVoid: c.kellyFull, pAny, pLost, pWhole, pHalf, dkRule, keepReward, back, minLegs, minDec };
  c.ev = free ? sum + credit : sum - 1 + credit;
  c.kellyFull = free ? 0 : cnoVoidKelly(outs) * 100;
  return c;
}

// ---------- the slip: chips under a leg, and the void rows under the tiles ----------
function cnoSlipVoidChips(x) {
  if (!cnoSlipVoidPromoOn() || cnoSlipIsSgp()) return null;
  const l = x.leg;
  const v = x.voidInfo || cnoSlipLegVoid(l);
  const wrap = cnoSlipEl('div', 'cno-void-chips');
  const chip = (text, title, cls) => {
    const s = cnoSlipEl('span', 'cno-void-chip' + (cls ? ' ' + cls : ''), text);
    if (title) s.title = title;
    wrap.appendChild(s);
    return s;
  };
  const save = () => { cnoSlipSave(); cnoSlipRender(true); };
  // Click a chip to type your own %; ✕ goes back to the worked-out one
  const editable = (s, kind, q, ov, calc) => {
    const id = `${l.lineId}|${kind}`;
    if (cnoSlipVoidEditing === id) {
      s.textContent = '';
      s.classList.add('cno-void-editing');
      s.appendChild(document.createTextNode(`${{ tie: 'Tie', push: 'Push', weather: 'Rainout', half: '½' }[kind] || 'Void'} `));
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.className = 'cno-void-in cno-void-chip-in';
      inp.value = cnoSlipVoidEditText !== null ? cnoSlipVoidEditText : cnoVoidPct(q).replace('%', '');
      inp.addEventListener('input', () => { cnoSlipVoidEditText = inp.value; }); // kept if the slip redraws meanwhile
      inp.dataset.slipField = `void-${id}`;
      inp.setAttribute('aria-label', 'Your chance, in %');
      let done = false;
      const finish = (keep) => {
        if (done) return;
        done = true;
        cnoSlipVoidEditing = '';
        cnoSlipVoidEditText = null;
        if (keep) {
          const t = inp.value.trim().replace(/%$/, '');
          const x = Number(t);
          if (t !== '' && isFinite(x) && x >= 0 && x <= 100) l.voidOv = Object.assign({}, l.voidOv, { [kind]: x / 100 });
        }
        save();
      };
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); finish(true); } else if (e.key === 'Escape') { e.preventDefault(); finish(false); } });
      inp.addEventListener('blur', () => { if (inp.isConnected) finish(true); }); // (a redraw removing it isn't a blur)
      inp.addEventListener('click', (e) => e.stopPropagation());
      s.appendChild(inp);
      s.appendChild(document.createTextNode('%'));
      setTimeout(() => { if (inp.isConnected && document.activeElement !== inp) { inp.focus(); if (cnoSlipVoidEditText === null) inp.select(); } }, 0);
      return;
    }
    s.classList.add('cno-void-edit');
    s.title = `${s.title ? s.title + ' ' : ''}${ov ? (isFinite(calc) ? `You set this (worked out: ${cnoVoidPct(calc)}).` : 'You set this.') : 'Click to type your own %.'}`;
    s.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); cnoSlipVoidEditing = id; cnoSlipVoidEditText = null; cnoSlipRender(true); });
    if (ov) {
      s.classList.add('cno-void-ov');
      const x2 = cnoSlipEl('button', 'cno-void-x', '✕');
      x2.type = 'button';
      x2.title = `Back to the worked-out ${cnoVoidPct(calc)}`;
      x2.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); const o = Object.assign({}, l.voidOv); delete o[kind]; l.voidOv = o; save(); });
      s.appendChild(x2);
    }
  };
  v.parts.forEach(p => {
    if (p.loading) { chip(p.kind === 'tie' ? 'Checking tie…' : 'Checking push…', '', 'cno-void-wait'); return; }
    const pct = cnoVoidPct(p.q);
    if (p.kind === 'tie') {
      const e = p.e;
      const s = chip(`Tie ${pct}`, e.src === 'own' ? 'Your own tie chance (no 3-way or +0.5 / -0.5 lines posted for this period).'
        : e.src === 'tieladder' ? `From CNO's fair odds on the ${e.from} +0.5 / -0.5 lines (no 3-way posted): this leg voids ${pct} of the time.`
        : e.src === 'sharp3' ? `Your sharp books' 3-way price for the tie (${e.books} book${e.books === 1 ? '' : 's'}): this leg voids ${pct} of the time.`
        : e.src === 'est' ? `Estimate: no 3-way market for this period, so this is the ${e.from} draw, cut by a quarter to lean low.`
          : `CNO's fair odds for the tie in the 3-way market: this leg voids ${pct} of the time.`);
      editable(s, 'tie', p.q, p.ov, p.calc);
    } else if (p.kind === 'push') {
      const s = chip(`Push ${pct}`, `From CNO's fair odds on the half-point lines either side: the result lands exactly on ${p.e.W} ${pct} of the time.`);
      editable(s, 'push', p.q, p.ov, p.calc);
    } else if (p.kind === 'weather') {
      const s = chip(`Rainout ${pct}`, `Rotowire: ${p.wx.status}. The chance it's postponed before first pitch, leaning low (a postponement voids every leg on this game).`, 'cno-void-wx');
      editable(s, 'weather', p.q, p.ov, p.calc);
    } else if (p.kind === 'injury') {
      const s = chip(`${l.injLevel || (p.inj.status === 'GTD' ? 'GTD' : p.inj.label)} · void ${pct}`, `Listed ${p.inj.label} on the injury report; you chose to count a ${pct} chance he doesn't play (the prop voids).`, 'cno-void-inj');
      const x2 = cnoSlipEl('button', 'cno-void-x', '✕');
      x2.type = 'button';
      x2.title = "Don't count the injury";
      x2.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); delete l.injQ; delete l.injLevel; save(); });
      s.appendChild(x2);
    }
  });
  // No 3-way and no +0.5 / -0.5 lines: say so (click to type your own %)
  if (v.unknownTie) {
    const s = chip('Tie ?', "Tie chance unknown: no 3-way and no +0.5 / -0.5 spread lines are posted for this period, so a tie isn't counted.", 'cno-void-wait');
    editable(s, 'tie', 0, false, NaN);
  }
  if (v.half) {
    const s = chip(`½ ${cnoVoidPct(v.half.q)}`, `Quarter line: lands on ${v.half.e.W} ${cnoVoidPct(v.half.q)} of the time; half the stake pushes and half ${v.half.type === 'win' ? 'wins' : 'loses'}.`);
    editable(s, 'half', v.half.q, v.half.ov, v.half.calc);
  }
  // The injury report, as a suggestion you have to accept
  const inj = v.inj;
  if (inj && !(l.injQ > 0)) {
    const use = (q, level) => (ev) => { ev.preventDefault(); ev.stopPropagation(); l.injQ = q; if (level) l.injLevel = level; else delete l.injLevel; save(); };
    if (inj.pick) {
      const s = chip(`${inj.status === 'GTD' ? 'GTD' : inj.label}:`, 'The injury list only says Game-Time Decision. Pick how likely he is to sit, and the prop counts that chance of voiding.', 'cno-void-sug');
      inj.pick.forEach(([, name, q]) => {
        const b = cnoSlipEl('button', 'cno-void-use', `${name} ${cnoVoidPct(q)}`);
        b.type = 'button';
        b.addEventListener('click', use(q, name));
        s.appendChild(b);
      });
    } else {
      const s = chip(`${inj.out ? 'Listed out' : inj.label} · void ${cnoVoidPct(inj.q)}?`, inj.out ? `Listed ${inj.label} on the injury report: this prop will very likely void.` : `Listed ${inj.label} on the injury report. Use counts a ${cnoVoidPct(inj.q)} chance he doesn't play (the prop voids).`, inj.out ? 'cno-void-sug cno-void-out' : 'cno-void-sug');
      const b = cnoSlipEl('button', 'cno-void-use', 'Use');
      b.type = 'button';
      b.addEventListener('click', use(inj.q, ''));
      s.appendChild(b);
    }
  }
  return wrap.childElementCount ? wrap : null;
}

// "Something voids 4.2% · boost lost 1.1%": shown on the CNO | Sharps line (bet-slip.js)
function cnoSlipVoidSumText(c) {
  if (!c.voids) return c.voidLoading ? 'Checking which legs can void…' : '';
  const v = c.voids;
  const promoName = { boost: 'Boost', surge: 'Odds Surge', full: 'Boost', risk: 'Risk-free', betget: 'Bet & Get', winget: 'Win & Get', free: 'Free bet' }[c.promo] || 'Promo';
  const bits = [];
  if (v.pAny > 0) bits.push(`Something voids ${cnoVoidPct(v.pAny)}`);
  if (v.pHalf > 0) bits.push(`a quarter line lands on its number ${cnoVoidPct(v.pHalf)}`);
  if (v.pLost > 0) bits.push(`${promoName.toLowerCase()} ${v.back ? 'voided (comes back)' : 'lost'} ${cnoVoidPct(v.pLost)}`);
  if (v.keepReward) bits.push('reward already paid');
  const s = bits.join(' · ');
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
}

function cnoSlipVoidRows(c) {
  if (!c.voids) return null;
  const v = c.voids;
  const box = cnoSlipEl('div', 'cno-void-rows');
  const field = (key, ph, w, label, title) => {
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.className = 'cno-void-in';
    inp.style.width = w;
    inp.placeholder = ph;
    inp.value = cnoSlip[key] || '';
    inp.dataset.slipField = key;
    inp.setAttribute('aria-label', label);
    if (title) inp.title = title;
    let tm = null;
    inp.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(() => { cnoSlip[key] = inp.value.trim(); cnoSlipSave(); cnoSlipRender(true); }, 400); });
    inp.addEventListener('click', (e) => e.stopPropagation());
    return inp;
  };
  if (v.dkRule && v.pAny > 0) {
    // One line: "DK promo minimums  Legs [3]  Odds [+200]"
    const r = cnoSlipEl('div', 'cno-void-dk');
    r.title = "DraftKings drops the promo when a void leaves fewer legs or lower parlay odds than the promo needs. Enter the promo's own minimums (blank legs = every leg; blank odds = none).";
    r.appendChild(cnoSlipEl('span', 'cno-void-dk-lbl', 'DK promo minimums'));
    const lg = cnoSlipEl('label', 'cno-void-dk-f', 'Legs');
    lg.appendChild(field('dkMinLegs', String(c.legs.length), '30px', 'Minimum legs', 'The promo is lost if a void leaves fewer legs than this'));
    r.appendChild(lg);
    const od = cnoSlipEl('label', 'cno-void-dk-f', 'Odds');
    od.appendChild(field('dkMinOdds', 'none', '52px', 'Minimum parlay odds', 'The promo is lost if a void leaves the parlay below these odds (e.g. +200)'));
    r.appendChild(od);
    box.appendChild(r);
  }
  // DraftKings: the promo can be voided by a leg void (below its minimums) or a whole-bet void;
  // elsewhere only a whole-bet void matters (shown however unlikely, once every leg can void)
  const backP = v.dkRule ? v.pLost + v.pWhole : v.pWhole;
  if (backP > 0 && !v.keepReward) {
    const lab = cnoSlipEl('label', 'cno-void-back');
    lab.title = v.dkRule
      ? "DraftKings gives the promo back when it's voided: a void leaves the bet below the promo's minimums, or the whole bet voids. On: those cases count as worth this bet's EV (you can use the promo again). Off: the promo's value is lost."
      : "Off: a whole-bet void loses the promo (day-only and game-only promos). On: you can place it again, so the void costs nothing.";
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = !!cnoSlip.promoBack;
    cb.addEventListener('change', () => { cnoSlip.promoBack = cb.checked; cnoSlipSave(); cnoSlipRender(true); });
    lab.appendChild(cb);
    lab.appendChild(document.createTextNode(v.dkRule ? ` Promo comes back if the promo voids (${cnoVoidPct(backP)})` : ` Promo comes back if the whole bet voids (${cnoVoidPct(v.pWhole)})`));
    box.appendChild(lab);
  }
  return box.childElementCount ? box : null;
}

// ---------- the voids for the Devigger link and the Discord post ----------
// Precise enough for a link: 5%, 3.06%
const cnoVoidLinkPct = (q) => `${String(+(q * 100).toFixed(2))}%`;
// The NSL Devigger's parameters for these voids (its Advanced: Void odds, what a void does to the
// promo, the DraftKings minimums, "promo comes back", the Bet & Get reward on a whole-bet void).
// "%" goes as _PCT_ (CNO's Devigger page trips on a bare %). A free bet: none (the Devigger doesn't
// work voids out for one).
function cnoSlipVoidParams(c) {
  if (!c || !c.voids || c.promo === 'free') return [];
  const parts = [];
  c.legs.forEach((x, i) => {
    const v = x.voidInfo;
    if (!v) return;
    if (v.q >= CNO_VOID_MIN) parts.push(`${i + 1}:${cnoVoidLinkPct(Math.min(1, v.q))}`);
    else if (v.half) parts.push(`${i + 1}:${v.half.type === 'win' ? 'hw' : 'hl'} ${cnoVoidLinkPct(v.half.q)}`);
  });
  if (!parts.length) return [];
  const out = [['v', parts.join(',').replace(/%/g, '_PCT_')], ['o', 'a']];
  const vd = c.voids;
  if (vd.dkRule) {
    out.push(['k', 'm']);
    if (cnoSlip.dkMinLegs) out.push(['ml', String(cnoSlip.dkMinLegs)]);
    if (vd.minDec > 1) out.push(['mo', String(cnoSlip.dkMinOdds || '').replace(/^\+/, '')]);
  } else out.push(['k', '0']); // most books: the promo stays on the rest
  if (vd.back) out.push(['pb', '1']);
  if (vd.keepReward) out.push(['r', '1']);
  return out;
}
// Discord: each leg's void ("tie 5%", "push 3.1%", "½ 24%") and the note under the EV
function cnoSlipVoidLegText(x) {
  const v = x && x.voidInfo;
  if (!v) return '';
  if (v.q >= CNO_VOID_MIN) {
    const kinds = v.parts.filter(p => !p.loading).map(p => ({ tie: 'tie', push: 'push', weather: 'rainout', injury: 'injury' }[p.kind] || 'void'));
    return `${kinds.length === 1 ? kinds[0] : 'void'} ${cnoVoidPct(v.q)}`;
  }
  return v.half ? `½ ${cnoVoidPct(v.half.q)}` : '';
}
function cnoSlipVoidNote(c) {
  if (!c || !c.voids) return '';
  const vd = c.voids;
  const pctS = (x) => `${x > 0 ? '+' : ''}${(x * 100).toFixed(1)}%`;
  const bits = [`voids counted (${c.promo === 'free' ? `${(vd.evNoVoid * 100).toFixed(1)}%` : pctS(vd.evNoVoid)} ignoring voids)`];
  if (vd.dkRule) bits.push(`DK promo lost below ${vd.minLegs} legs${vd.minDec > 1 ? ` or ${cnoSlipAmerican(vd.minDec)}` : ''}`);
  if (vd.back) bits.push(vd.dkRule ? 'a voided promo comes back' : 'promo comes back on a full void');
  return `**${bits.join('; ')}*`;
}
