// ====================================================
// NOT SO LITTLE DEVIGGER (NSL Devigger; the files keep their devig-plus names): your lines through CNO's four devig methods (the same math the extension uses
// everywhere, from config.js) and five others (devig-plus.js), read the way CNO's Devigger reads
// them (devig-plus-engine.js). A second opinion only: nothing here feeds other numbers, and
// nothing is saved (the bet-size eye is the extension's shared setting).
// The KPI line and Copy for Discord follow the method picked in the table (worst-case to start).
// ====================================================
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const ROWS = [
    ['worst', 'Worst-case', 'CNO’s four'],
    ['multiplicative', 'Multiplicative'], ['additive', 'Additive'], ['power', 'Power'], ['shin', 'Shin'],
    ['oddsRatio', 'Odds ratio', 'Other methods'], ['probit', 'Probit'], ['jsd', 'Jensen-Shannon'], ['goto', 'Goto conversion'], ['balancedBook', 'Balanced book']
  ];
  const MAX_LEG_COLS = 8;
  // Shorter names for the results table on a phone (the full name is the cell's hover)
  const SHORT_NAME = { worst: 'Worst', wcustom: 'WC custom', mixed: 'Mixed', multiplicative: 'Mult', additive: 'Additive', power: 'Power', shin: 'Shin', oddsRatio: 'Odds ratio', probit: 'Probit', jsd: 'J-Shannon', goto: 'Goto', balancedBook: 'Balanced' };
  // Text that's long on a computer and short on a phone (CSS picks one)
  const longShort = (el, long, short) => {
    el.textContent = '';
    const a = document.createElement('span'); a.className = 'ls-long'; a.textContent = long;
    const b = document.createElement('span'); b.className = 'ls-short'; b.textContent = short;
    el.append(a, b);
    return el;
  };
  let fromLink = false; // the leg box was filled from a pasted link or post
  let selected = 'worst'; // the method the KPI line and Copy for Discord use
  // Worst-case: Traditional is CNO's (the big four); Custom is your own set of the nine, its own row
  // once it differs. Saved in chrome.storage.local (backup/restore: config.js).
  const WC_KEY = 'cno_nsl_custom_worst';
  let customUse = null; // null: not defined
  let urlWc = false, urlEntry = false, urlMode = false; // the address set these (the settings don't replace them)
  const sameSet = (a, b) => a.length === b.length && a.every((m) => b.includes(m));
  const customOn = () => !!customUse && customUse.length > 0 && !sameSet(customUse, DP.CNO_METHODS);
  // Book size: your bankroll and Kelly multiplier here, in place of CNO's Settings (saved too)
  const BOOK_KEY = 'cno_nsl_book_size';
  // Single entry (bottom of Advanced): "s: sharps; b: book odds" in one box that fills the others (saved)
  const SINGLE_KEY = 'cno_nsl_single_entry';
  let singleOn = false;
  let bookSize = null; // { bankroll, mult } or null: CNO's
  let last = null; // the last compute, for the KPI line and Copy for Discord
  let advOpen = false; // Advanced mode (Simple to start, unless something it uses is filled in). In Simple,
  // correlation, voids and pins are kept but not used.
  let pins = {}; // per-leg methods (Advanced): { legIndex: method }, the "Mixed" row
  let pinN = 0; // the leg count the pins were set for (a new count clears them)

  // ---------- display ----------
  function am(p) {
    if (!(p > 0 && p < 1)) return '–';
    const v = p > 0.5 ? -Math.round(100 * p / (1 - p)) : Math.round(100 * (1 - p) / p);
    return v > 0 || v === -100 ? `+${Math.abs(v)}` : String(v); // even money is +100
  }
  const decAm = (d) => (d > 1 ? am(1 / d) : '–');
  const signedPct1 = (x) => { const v = Math.abs(x) < 5e-4 ? 0 : x; return `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1)}%`; };
  const pct1 = (x) => `${(Math.abs(x) < 5e-4 ? 0 : x * 100).toFixed(1)}%`;
  const units = (k) => (k > 0 ? `${(k * 100).toFixed(2)}u` : '0u');
  const money = (n) => `$${Math.round(n).toLocaleString('en-US')}`;

  // ---------- paste: Devigger link, Discord post or the Sharp text ----------
  // Links put "+" in odds as %2B, so a literal "+" in the address is a space; "%" is "_PCT_"
  function qparam(t, name) {
    const m = t.match(new RegExp('[?&]' + name + '=([^&#\\s)>]*)', 'i'));
    if (!m) return '';
    let v;
    // A typed link can hold a bare "%" (9%,2): decode every escape that reads, leave the rest as typed
    const raw = m[1].replace(/\+/g, '%20');
    try { v = decodeURIComponent(raw); } catch (e) {
      v = raw.replace(/(%[0-9a-f]{2})+/gi, (run) => { try { return decodeURIComponent(run); } catch (e2) { return run; } });
    }
    return v.replace(/_PCT_/g, '%');
  }
  function unpack(t) {
    if (!/LegOdds=|FinalOdds=|^\s*https?:|Sharp:\s*`/i.test(t)) return false;
    // A Discord post has two Devigger links: the CNO comparison (one fair price per leg) and View/Edit
    // Devig (the sharp lines). Take the first with two-sided legs, else the first one.
    const urls = (t.match(/https?:\/\/[^\s)>]+/g) || []).filter((u) => /LegOdds=/i.test(u));
    const twoSided = (u) => /\/|AVG|MED|MIN|MAX|\^|\|\|/i.test(qparam(u, 'LegOdds').split('//')[0]);
    const pick = urls.find(twoSided) || urls[0] || t;
    let leg = qparam(pick, 'LegOdds');
    const fin = qparam(pick, 'FinalOdds');
    if (!leg || !twoSided(pick)) { const m = t.match(/Sharp:\s*`([^`]*)`/i); if (m) leg = m[1]; }
    if (!leg) { msg("That doesn't have the sharp lines (LegOdds) in it.", true); return true; }
    $('legBox').value = leg.trim();
    $('corrBox').value = qparam(pick, 'Correlation_Bool') === '1' ? qparam(pick, 'Correlation_Text').trim() : '';
    setFromCno(fin, qparam(pick, 'Boost_Bool') === '1' ? qparam(pick, 'Boost_Text') : '', qparam(pick, 'Boost_Type'));
    msg('Loaded from the link.', false);
    fromLink = true;
    return true;
  }
  function msg(text, err) {
    const el = $('loadMsg');
    el.textContent = text || '';
    el.className = 'loadmsg' + (err ? ' err' : '');
  }

  // ---------- promo (dropdown + box), as the EV Bet Slip and Calc+ ----------
  // The page turns it into CNO's own form (#=odds;r=0.7x and so on); "Custom" uses what's typed.
  const PROMO = {
    none: { label: '' }, custom: { label: '' }, free: { label: '' },
    boost: { label: 'Boost %', ph: '25%', tag: '\u{1F680}', name: 'PROFIT BOOST' },
    full: { label: 'Boost %', ph: '25%', tag: '\u{1F4A5}', name: 'FULL WAGER BOOST' },
    surge: { label: 'Add to odds', ph: '+100', tag: '⚡', name: 'ODDS SURGE' },
    risk: { label: 'Refund %', ph: '70%', tag: '\u{1F6E1}️', name: 'RISK-FREE' },
    betget: { label: 'Reward %', ph: '25%', tag: '\u{1F381}', name: 'BET & GET' },
    winget: { label: 'Reward %', ph: '25%', tag: '\u{1F3C6}', name: 'WIN & GET' },
    insure: { label: 'Refund %', ph: '70%', tag: '\u{1F9EF}', name: '1-LEG MISS' }
  };
  let promoDefaults = {};
  const promoDefault = (k) => String(promoDefaults[k] || '').trim() || (k === 'risk' ? '70%' : '');
  const pctTxt = (f) => `${Math.round(f * 10000) / 100}%`;
  const xTxt = (f) => String(Math.round(f * 10000) / 10000).replace(/^0(?=\.)/, '');
  const isPlainFinal = (t) => {
    if (!t) return false;
    const st = DP.stripComments(t, ',');
    return !/[=;]|\^\^|\|\|/.test(st) && !(/x\s*$/i.test(st) && DP.splitTop(st, ',').length === 1);
  };
  // "1x" marks a leg whose price is in another one: CNO multiplies the rest, so leave it out there
  const drop1x = (list) => DP.splitTop(list, ',').map((x) => x.trim()).filter((x) => x && !/^1(\.0*)?\s*x$/i.test(x)).join(',');
  // How many legs each line of the leg box holds, so Book odds can be one price per line
  const perLine = () => { try { return DP.legLines($('legBox').value).map((x) => x.n); } catch (e) { return null; } };
  // "25%", ".25", "25", "150", math -> 0.25 / 1.5. With no % sign: under 1 is a fraction, 1 or more a %.
  function promoFrac(t) {
    const v = DP.calc(t);
    if (!isFinite(v)) return NaN;
    if (/%/.test(t)) return v;
    return Math.abs(v) < 1 ? v : v / 100;
  }
  function promoUi() {
    const k = $('promoSel').value;
    const p = PROMO[k];
    $('amtWrap').hidden = !p.label;
    $('betRow').classList.toggle('noamt', !p.label);
    $('promoLab').textContent = p.label;
    $('promoBox').placeholder = promoDefault(k) || p.ph || '';
  }
  // Fill the dropdown from CNO's own Final Odds / boost (a pasted link)
  function setFromCno(fin, boostText, boostType) {
    const t = String(fin || '').trim();
    // "#=" is all legs; a link writes it as the leg count ("2=-103,-137;n=.3x", no "#" to garble)
    let m = t.match(/^(#|\d+)=\s*([^;]+?)\s*;\s*([rnw])\s*=\s*([^;]+?)\s*x?\s*$/i);
    if (m && m[1] !== '#' && +m[1] !== m[2].split(',').length) m = null;
    if (m) m = [m[0], m[2], m[3], m[4]];
    let kind = 'none', box = '', final = t;
    if (m) {
      kind = { r: 'risk', n: 'betget', w: 'winget' }[m[2].toLowerCase()];
      const v = DP.calc(m[3]);
      box = isFinite(v) ? pctTxt(v) : m[3];
      final = m[1];
    } else if (t && !isPlainFinal(t)) kind = 'custom';
    else if (boostText) { kind = boostType === '1' ? 'full' : 'boost'; box = boostText.trim(); }
    $('finalBox').value = final;
    growFinal();
    $('promoSel').value = kind;
    $('promoBox').value = box;
    promoUi();
  }
  // -> { kind, finalText (CNO's form), boost, surge, free, f, read, cno, low { text, alt }, err }
  function readPromo(n) {
    const k = $('promoSel').value;
    const fin = $('finalBox').value.trim();
    const typed = $('promoBox').value.trim();
    const raw = typed || promoDefault(k);
    const out = { kind: k, finalText: fin, boost: null, surge: 0, free: false, read: '', cno: '', low: null, err: '' };
    if (k === 'none') return out;
    if (k === 'custom') { out.read = 'Custom: using the payout format typed in Book odds.'; return out; }
    if (k === 'free') { out.free = true; out.read = 'Free bet: you keep only the winnings, so the numbers are the conversion and CNO’s FB Kelly.'; out.cno = 'Free Bet box (not carried in Devigger links)'; return out; }
    if (!raw) { out.err = `Enter the ${PROMO[k].label.replace(' %', '').toLowerCase()}.`; return out; }
    if (k === 'surge') {
      const v = DP.calc(raw);
      if (!isFinite(v)) { out.err = `Couldn't read "${raw}" for Odds Surge.`; return out; }
      out.surge = v;
      out.read = `Odds Surge: ${v >= 0 ? '+' : ''}${v} added to the odds.`;
      return out;
    }
    const f = promoFrac(raw);
    if (!(f >= 0) || !isFinite(f)) { out.err = `Couldn't read "${raw}".`; return out; }
    out.f = f;
    // A number of 1 or more with no % sign that comes out under 10% (1.5 -> 1.5%): say how it was
    // read, with the other reading (150%) a click away
    if (typed && !/%/.test(typed) && f > 0 && f < 0.1) {
      const v = DP.calc(typed);
      if (Math.abs(v) >= 1) out.low = { text: `Reading ${typed} as ${pctTxt(f)}.`, alt: `${Math.round(v * 10000) / 100}%` };
    }
    if (k === 'boost' || k === 'full') {
      out.boost = { pct: f, all: k === 'full' };
      out.read = k === 'boost' ? `Profit boost: ${pctTxt(f)} more profit if it wins.` : `Full wager boost (uncommon): the whole payout × ${Math.round((1 + f) * 10000) / 10000}.`;
      out.cno = `Boost ${pctTxt(f)} (${k === 'boost' ? 'profit' : 'all'})`;
      return out;
    }
    // Rewards: CNO's payout format, built from the plain book odds
    out.read = k === 'risk' ? `Risk-free: ${pctTxt(f)} of the stake back as a bonus if it loses.`
      : k === 'betget' ? `Bet & Get: a ${pctTxt(f)} bonus whether it wins or loses.`
      : k === 'winget' ? `Win & Get: a ${pctTxt(f)} bonus only if it wins.`
      : `1-leg miss: ${pctTxt(f)} of the stake back as a bonus if exactly one leg misses.`;
    if (!fin) return out;
    if (!isPlainFinal(fin)) { out.err = 'Book odds already has a payout table: pick Custom, or keep just the prices.'; return out; }
    const prices = DP.stripComments(fin, ',');
    if (k === 'insure' && n < 2) { out.err = '1-leg miss needs a parlay (2 or more legs).'; return out; }
    out.finalText = k === 'risk' ? `#=${prices};r=${xTxt(f)}x` : k === 'betget' ? `#=${prices};n=${xTxt(f)}x`
      : k === 'winget' ? `#=${prices};w=${xTxt(f)}x` : `#=${prices};${n - 1}=${xTxt(f)}x`;
    out.cno = out.finalText;
    return out;
  }

  // Void odds (Advanced): "3: 23%", "3: +296/-107/+228" (the void side first, devigged with each
  // method), "2: plays 70%"; a single bet can leave out the leg. Plus the promo's own void chance.
  const pctIn = (t) => { const v = DP.calc(t); return /%/.test(t) ? v : (Math.abs(v) > 1 ? v / 100 : v); };
  // What a leg void does to the promo: 'stays' (most books), 'lost', or 'min' (lost below the
  // promo's minimum legs / ticket odds, as DraftKings)
  let voidRule = 'stays';
  function setRule(r) {
    voidRule = r === 'lost' || r === 'min' ? r : 'stays';
    [['ruleStays', 'stays'], ['ruleLost', 'lost'], ['ruleMin', 'min']].forEach(([id, k]) => $(id).setAttribute('aria-pressed', String(voidRule === k)));
    $('ruleMinWrap').hidden = voidRule !== 'min';
  }
  // Min ticket odds: American (+300) or decimal (4.0); blank = none
  function amDec(t) {
    t = String(t || '').trim();
    if (!t) return 0;
    const x = Number(t.replace(/^\+/, ''));
    if (!isFinite(x)) return NaN;
    if (Math.abs(x) >= 100) return x > 0 ? 1 + x / 100 : 1 + 100 / -x;
    return x > 1 ? x : NaN;
  }
  function readVoids(n) {
    const out = { voids: [], promoVoid: 0, err: '', rule: voidRule, keep: $('playKeep').checked, back: $('promoBack').checked };
    const ml = $('minLegs').value.trim();
    out.minLegs = ml ? parseInt(ml, 10) : n;
    out.minDec = amDec($('minOdds').value);
    if (voidRule === 'min' && n > 1) {
      if (!(out.minLegs >= 1)) { out.err = `Couldn't read the minimum legs "${ml}"`; out.minLegs = n; }
      if (!(out.minDec >= 0)) { out.err = out.err || `Couldn't read the minimum ticket odds "${$('minOdds').value.trim()}"`; out.minDec = 0; }
    }
    const t = $('voidBox').value.trim();
    if (t) {
      for (const part of t.split(/[;,\n]/).map((x) => x.trim()).filter(Boolean)) {
        const m = part.match(/^(\d+)\s*:\s*(.+)$/);
        let i, v;
        if (m) { i = +m[1] - 1; v = m[2].trim(); } else if (n === 1) { i = 0; v = part; } else { out.err = `Say which leg each void is for, like "3: 23%"`; continue; }
        if (!(i >= 0 && i < n)) { out.err = `There's no leg ${i + 1}`; continue; }
        if (out.voids.some((x) => x.i === i)) { out.err = `Leg ${i + 1} has two void chances`; continue; }
        // A quarter line: "hl 25%" (half-loss) / "hw 18%" (half-win), the chance it lands on the number
        const hm = v.match(/^(half[-\s]?loss|half[-\s]?win|hl|hw)\b\s*/i);
        const half = hm ? (/w/i.test(hm[1].replace(/half/i, '')) ? 'win' : 'loss') : null;
        if (hm) v = v.slice(hm[0].length);
        const plays = /^plays?\b/i.test(v);
        if (plays && half) { out.err = 'Use "plays" or a half (hl / hw), not both'; continue; }
        v = v.replace(/^(plays?|sits?|voids?)\s*/i, '');
        if (/\//.test(v)) {
          if (plays) { out.err = 'Use "plays" with a %, not a line'; continue; }
          try {
            const Lv = DP.readLegs(v);
            const it = Lv.items[0];
            if (Lv.items.length !== 1 || it.op || 'fixed' in it.legs[0]) throw new Error('x');
            out.voids.push(half ? { i, market: it.legs[0], src: v, half } : { i, market: it.legs[0], src: v });
          } catch (e) { out.err = `Couldn't read "${v}" as a line (put the ${half ? 'whole-number result' : 'void side'} first)`; }
          continue;
        }
        let q = pctIn(v);
        if (!(q >= 0 && q <= 1)) { out.err = `Couldn't read "${part}"`; continue; }
        if (plays) q = 1 - q;
        if (q > 0) out.voids.push(half ? { i, q, half } : { i, q });
      }
    }
    const pv = $('promoVoidBox').value.trim();
    if (pv) {
      const q = pctIn(pv);
      if (/\//.test(pv)) {
        // A line: its first price is the outcome that voids the promo, devigged with each method
        try {
          const Lv = DP.readLegs(pv);
          const it = Lv.items[0];
          if (Lv.items.length !== 1 || it.op || 'fixed' in it.legs[0]) throw new Error('x');
          out.promoVoid = { market: it.legs[0], src: pv };
        } catch (e) { out.err = out.err || `Couldn't read the promo void line "${pv}" (put the voiding outcome first)`; }
      } else {
        const q = pctIn(pv);
        if (q >= 0 && q < 1) out.promoVoid = q; else out.err = out.err || `Couldn't read the promo void chance "${pv}"`;
      }
    }
    out.active = out.voids.length > 0 || pvOn(out);
    return out;
  }
  // The promo's own void chance: on at all, and its size for the page (a line shown with multiplicative)
  const pvOn = (vd) => !!vd.promoVoid && (typeof vd.promoVoid === 'object' || vd.promoVoid > 0);
  // Can the whole bet void? Every leg has a (non-quarter-line) void chance
  const wholeVoids = (vd, n) => { const f = vd.voids.filter((v) => !v.half); return f.length > 0 && (n === 1 || f.length === n); };
  const pvQ = (vd) => (typeof vd.promoVoid === 'object' ? DP.legP(vd.promoVoid.market, 'multiplicative') : vd.promoVoid);
  // A void's chance for the line note (a line is shown devigged with multiplicative)
  const voidQ = (v) => (v.market ? DP.legP(v.market, 'multiplicative') : v.q);
  const pctShort = (x) => `${Math.round(x * 1000) / 10}%`;

  // ---------- Kelly bankroll (CNO's Settings page, as the slip and Calc+) ----------
  let kellySet = { mult: 0.25, bankroll: null };
  let showSize = true;
  const kellyNow = () => (bookSize && bookSize.bankroll > 0 ? { bankroll: bookSize.bankroll, mult: bookSize.mult > 0 ? bookSize.mult : 0.25 } : kellySet);
  const multName = (m) => ({ 1: 'Full', 0.5: '½', 0.25: '¼', 0.125: '⅛' }[m] || `${m}×`);
  const EYE_ON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const EYE_OFF = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 4.4-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';

  // ---------- CNO's Devigger link ----------
  // CNO's Devigger has these four plus worst-case; the other five open there as worst-case
  const CNO_SEND = { multiplicative: 'multiplicative', additive: 'additive', power: 'power', shin: 'shin' };
  // What CNO's Devigger won't match: [short note beside the button, full explanation on hover]
  function sendWarnings() {
    const w = [];
    if (selected === 'mixed') w.push(['CNO can’t mix methods: pinned legs go as fair prices.', 'CNO’s Devigger can’t mix methods, so the pinned legs go to it as their fair prices (worst-case for the rest).']);
    else { const one = methodWarning(); if (one) w.push(one); }
    if (last && last.vd && last.vd.active && !last.promo.free) w.push(['No voids on CNO.', 'CNO’s Devigger doesn’t do voids, so its numbers won’t include them.']);
    return w;
  }
  function methodWarning() {
    if (selected === 'worst') return null; // Traditional is CNO's own worst-case
    if (selected === 'wcustom') {
      const extra = customUse.filter((m) => !DP.CNO_METHODS.includes(m)).map((m) => METHOD_NAME[m] || m);
      return ['CNO opens it as traditional worst-case.', `CNO’s worst-case uses the methods ticked in its own settings (the big four by default)${extra.length ? ` and can’t include ${extra.join(', ')}` : ''}, so its numbers can differ from your custom worst-case.`];
    }
    if (CNO_SEND[selected]) return null;
    const row = ROWS.find((r) => r[0] === selected);
    const name = row ? row[1] : 'this method';
    return [`CNO has no ${name}: opens as worst-case.`, `CNO’s Devigger doesn’t have ${name}, so the Devigger links (Open and View/Edit Devig) open it as worst-case.`];
  }
  function drawSendNote(flash) {
    const el = $('sendNote');
    if (!el) return;
    const w = sendWarnings();
    el.textContent = w.length ? `⚠ ${w.map((x) => x[0]).join(' ')}` : '';
    el.title = w.map((x) => x[1]).join(' ');
    el.hidden = !w.length;
    if (w.length && flash) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
  }
  // CNO can't do math inside HIT(), correlation or payout-table multipliers (23%-3.2% errors there),
  // so the link gets the worked-out number. Plain numbers go as they are.
  const plainNum = (x) => /^\s*[+-]?(\d+\.?\d*|\.\d+)\s*%?\s*$/.test(x);
  const trimNum = (v, d) => String(+v.toFixed(d));
  function cnoLegs(text) {
    let out = '', i = 0;
    const re = /HIT\(/gi;
    let m;
    while ((m = re.exec(text))) {
      let depth = 0, end = -1;
      for (let k = m.index + m[0].length - 1; k < text.length; k++) {
        if (text[k] === '(') depth++;
        else if (text[k] === ')' && --depth === 0) { end = k; break; }
      }
      if (end < 0) break;
      const inner = text.slice(m.index + m[0].length, end);
      if (!plainNum(inner)) {
        const v = DP.calc(inner);
        if (v > 0 && v < 1) { out += text.slice(i, m.index) + `${text.substr(m.index, 3)}(${trimNum(v * 100, 4)}%)`; i = end + 1; }
      }
      re.lastIndex = end + 1;
    }
    return out + text.slice(i);
  }
  function cnoCorr(text) {
    return DP.splitTop(text, ';').map((part) => {
      const eq = DP.splitTop(part, '=');
      const r = (x) => { if (plainNum(x)) return x.trim(); const v = DP.calc(x); return isFinite(v) ? trimNum(v, 6) : x.trim(); };
      if (eq.length === 1) return r(part);
      if (eq.length === 2 && /^\s*\d+\s*$/.test(eq[0])) return `${eq[0].trim()}=${r(eq[1])}`;
      return part.trim(); // worked out from an SGP price: no math to do
    }).join(';');
  }
  function cnoFinal(text) {
    return DP.splitTop(text, ';').map((part) => {
      const m = part.match(/^\s*([^=]+=)?\s*(.+?)\s*x\s*$/i);
      if (!m || /^#=/.test((m[1] || '').trim()) || plainNum(m[2])) return part.trim();
      const v = DP.calc(m[2]);
      return isFinite(v) ? `${(m[1] || '').trim()}${trimNum(v, 6)}x` : part.trim();
    }).join(';');
  }
  // ---------- NSL link: the whole calculation in the address (Copy link, QR, Copy for Discord) ----------
  // The website's page (the extension's own page has a private address). Short, to fit Discord posts:
  //   - the address is …/d (the site sends /d to devigger.html)
  //   - one-letter names, and only what isn't the default
  //   - "/", ":", ",", "(", ")", "^", "|", "=", ";", "@" left as they are (no %2F and so on), spaces as "+"
  //   - odds without their "+" (the page reads 156 as +156), legs joined by "," when that means the same
  // The page reads these and the long names too (legs, book, ...), and CNO's own (LegOdds, ...).
  const NSL_SITE = typeof CNO_LH_SITE_URL !== 'undefined' ? CNO_LH_SITE_URL : 'https://cnoslittlehelper.pages.dev/';
  function nslBase() {
    if (window.NSL_WEB && /^https?:$/.test(location.protocol)) {
      let site = '';
      try { site = new URL(NSL_SITE).host; } catch (e) { /* ignore */ }
      return location.host === site ? `${NSL_SITE}d` : location.origin + location.pathname; // a local copy: its own address
    }
    return `${NSL_SITE}d`;
  }
  // Values in a link: encoded, then the characters a link can carry as they are put back
  // No "%" in a link (an app passing it on can encode it again and garble it): it goes as _PCT_
  const linkVal = (v) => encodeURIComponent(String(v).replace(/%/g, '_PCT_')).replace(/%20/g, '+')
    .replace(/%(2F|3A|2C|28|29|5E|7C|3D|3B|40|2A)/gi, (m0, h) => String.fromCharCode(parseInt(h, 16)));
  // Odds without their "+" (after a separator, before a digit): -185/+156 -> -185/156
  const dropPlus = (t) => t.split('\n').map((line) => {
    const c = line.indexOf('//'); // a leg's name after // stays as typed
    const odds = c >= 0 ? line.slice(0, c) : line;
    return odds.replace(/(^|[\/,\s(:=;|^#])\+(?=\d)/g, '$1') + (c >= 0 ? line.slice(c) : '');
  }).join('\n');
  // Several lines of single legs (no names, no commas): one line, joined by ","
  const oneLine = (t) => {
    const lines = t.split('\n').map((x) => x.trim()).filter(Boolean);
    return lines.length > 1 && lines.every((x) => !/,|\/\//.test(x)) ? lines.join(',') : lines.join('\n');
  };
  const LETTER = (m) => (m === 'wcustom' ? 'cw' : m === 'mixed' ? 'mx' : (DP.METHOD_LETTER[m] || m));
  function nslUrl() {
    const q = [];
    const put = (k, v) => { const t = String(v == null ? '' : v).trim(); if (t) q.push(`${k}=${linkVal(t)}`); };
    put('l', oneLine(dropPlus($('legBox').value.trim())));
    const fin = $('finalBox').value.trim();
    // A payout table's "#=" (all legs) as the leg count, so the link holds no "#"
    const legsN = last && last.n ? last.n : 0;
    put('b', /=/.test(fin) ? (legsN ? fin.replace(/(^|;)\s*#\s*=/g, `$1${legsN}=`) : fin) : oneLine(dropPlus(fin)));
    const pk = $('promoSel').value;
    if (pk !== 'none') { q.push(`p=${pk}`); put('a', $('promoBox').value); }
    q.push(`o=${advOpen ? 'a' : 's'}`);
    if (advOpen) {
      put('c', $('corrBox').value);
      put('v', $('voidBox').value);
      put('q', $('promoVoidBox').value);
      if (voidRule === 'stays') q.push('k=0');
      else if (voidRule === 'min') { q.push('k=m'); put('ml', $('minLegs').value); put('mo', dropPlus($('minOdds').value.trim())); }
      if ($('promoBack').checked) q.push('pb=1');
      if ($('playKeep').checked) q.push('r=1');
      const pn = Object.keys(pins);
      if (pn.length) q.push(`x=${pn.map((i) => `${+i + 1}:${LETTER(pins[i])}`).join(',')}`);
    }
    if (selected !== 'worst') q.push(`m=${LETTER(selected)}`);
    if (customOn()) q.push(`w=${customUse.map(LETTER).join(',')}`);
    q.push(`e=${entryMode === 'text' ? 'x' : 't'}`);
    return `${nslBase()}?${q.join('&')}`;
  }
  // A method from an address: its key (shin), its letter (s), or CNO's DevigMethod name (worstcase)
  function methodFromUrl(v) {
    const t = String(v || '').trim().toLowerCase();
    if (!t) return '';
    const keys = ROWS.map((r) => r[0]).concat(['wcustom', 'mixed']);
    const k = keys.find((x) => x.toLowerCase() === t);
    if (k) return k;
    if (t === 'worstcase' || t === 'worst-case' || t === 'wc') return 'worst';
    if (t === 'custom' || t === 'cw') return 'wcustom';
    if (t === 'mx') return 'mixed';
    const byLetter = Object.keys(DP.METHOD_LETTER).find((x) => DP.METHOD_LETTER[x] === t);
    return byLetter || '';
  }
  function cnoUrl(L) {
    const enc = (s) => encodeURIComponent(s).replace(/%25/g, '_PCT_');
    let legText = DP.stripComments($('legBox').value);
    // The mix: CNO can't mix methods, so a pinned leg goes over as its fair price
    const mixRow = selected === 'mixed' && last ? last.rows.find((x) => x.key === 'mixed') : null;
    if (mixRow && mixRow.ok) legText = last.items.map((it, i) => (pins[i] ? am(mixRow.r.per[i]) : it.raw.trim())).join(',');
    const p = [`autofill=1`, `LegOdds=${enc(cnoLegs(legText))}`];
    const n = L ? L.items.length : 1;
    const pr = readPromo(n);
    let fin = pr.finalText;
    if (pr.surge && isPlainFinal(fin)) {
      try { const F = DP.readFinal(fin, n, perLine()); fin = decAm(F.dec + pr.surge / 100); } catch (e) { /* ignore */ }
    }
    let finOut = DP.stripComments(fin, /=/.test(fin) ? ';' : ',');
    finOut = /=/.test(finOut) ? finOut.replace(/^(#=)([^;]*)/, (m0, a, b) => a + drop1x(b)) : (isPlainFinal(finOut) ? drop1x(finOut) : finOut);
    if (!isPlainFinal(finOut)) finOut = cnoFinal(finOut);
    p.push(`FinalOdds=${enc(finOut || '+100')}`);
    const corr = advOpen ? cnoCorr(DP.stripComments($('corrBox').value, ';')) : '';
    if (corr) p.push('Correlation_Bool=1', `Correlation_Text=${enc(corr)}`);
    if (pr.boost) p.push('Boost_Bool=1', `Boost_Text=${enc(pctTxt(pr.boost.pct))}`, `Boost_Type=${pr.boost.all ? 1 : 0}`);
    // The method picked in the table. CNO's links don't carry one (it ignores this), so the
    // extension ticks it on CNO's page; worst-case is CNO's default and isn't sent.
    const cm = CNO_SEND[selected];
    if (cm) p.push(`DevigMethod=${cm}`);
    return `http://crazyninjamike.com/Public/sportsbooks/sportsbook_devigger.aspx?${p.join('&')}`;
  }

  // Book odds starts one line tall and grows with each line (one price per line)
  function growFinal() {
    const el = $('finalBox');
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
  }

  // ---------- compute ----------
  let timer = 0;
  function recalc() { clearTimeout(timer); timer = setTimeout(compute, 90); }

  function compute() {
    const note = $('lineNote'), res = $('results');
    const bad = (id, on) => $(id).classList.toggle('bad', !!on);
    const problems = [];
    let L;
    try { L = DP.readLegs($('legBox').value); bad('legBox', false); } catch (e) {
      bad('legBox', true);
      note.className = 'note warn'; note.textContent = e.message.charAt(0).toUpperCase() + e.message.slice(1) + '.';
      res.hidden = true; last = null; $('legMini').hidden = true;
      drawNegWarn([]);
      // AVG/MED/MIN/MAX with whole lines inside: say it in the red box, with a one-click fix
      const mb = e.message.match(/You probably meant (AVG|MED|MIN|MAX)b\(/);
      if (mb) {
        const el = $('negWarn');
        el.textContent = '';
        const bTag = document.createElement('b');
        bTag.textContent = `\u26A0 Did you mean ${mb[1]}b?`;
        el.appendChild(bTag);
        el.appendChild(document.createTextNode(` ${mb[1]}() takes single prices; ${mb[1]}b() takes whole lines like -110/+120. `));
        const fix = document.createElement('button');
        fix.type = 'button'; fix.className = 'link';
        fix.textContent = `Change to ${mb[1]}b`;
        fix.addEventListener('click', () => {
          $('legBox').value = toB($('legBox').value, mb[1]);
          if (entryMode === 'table') textToTable();
          recalc();
        });
        el.appendChild(fix);
        el.hidden = false;
        note.textContent = '';
      }
      return;
    }
    const items = L.items;
    const n = items.length;
    drawNegWarn(items);
    if (!n) { note.className = 'note'; note.textContent = ''; res.hidden = true; last = null; $('legMini').hidden = true; $('promoRead').textContent = ''; return; }
    // Every leg one price: already fair, so every method agrees (EV and Kelly still count)
    if (items.every((it) => !it.op && 'fixed' in it.legs[0])) {
      problems.push('Every leg is one price (already fair), so every method gives the same answer.' + (fromLink ? ' If this is a Discord post’s CNO comparison link, use its View/Edit Devig link to compare methods.' : ''));
    }
    let groups = [];
    if (advOpen) { try { groups = DP.readCorr($('corrBox').value, n); bad('corrBox', false); } catch (e) { bad('corrBox', true); problems.push(`Correlation: ${e.message}.`); } }
    const promo = readPromo(n);
    bad('promoBox', !!promo.err && !/payout table/.test(promo.err));
    if (promo.err) problems.push(promo.err);
    const boost = promo.boost || { pct: 0, all: false };
    let final = null;
    try {
      final = DP.readFinal(promo.err ? $('finalBox').value : promo.finalText, n, perLine()); bad('finalBox', false);
      // More or fewer prices than legs: multiplied into one price (as CNO does), with a warning.
      // The promo's own #= table isn't something you typed, so it's just "Book odds" then.
      if (final && final.countWarn) problems.push(promo.kind !== 'custom' ? final.countWarn.replace(/^"#=" in Book odds/, 'Book odds') : final.countWarn);
    } catch (e) { bad('finalBox', true); problems.push(e.message.endsWith('.') ? e.message : `Book odds: ${e.message}.`); }

    // The plain-words readout under the promo row (and the under-10% check)
    const read = $('promoRead');
    read.textContent = '';
    if (promo.read) {
      read.appendChild(document.createTextNode(promo.read));
      if (promo.cno) { const c = document.createElement('span'); c.className = 'cnoform'; c.textContent = `Devigger: ${promo.cno}`; read.appendChild(c); }
    }
    if (promo.low) {
      const w = document.createElement('span'); w.className = 'lowhint';
      w.appendChild(document.createTextNode(`${promo.low.text} `));
      const a = document.createElement('button'); a.type = 'button'; a.className = 'link';
      a.textContent = `Use ${promo.low.alt} instead`;
      const alt = promo.low.alt;
      a.addEventListener('click', () => { $('promoBox').value = alt; recalc(); });
      w.appendChild(a);
      read.appendChild(w);
    }

    const vd = readVoids(n);
    if (!advOpen) { vd.voids = []; vd.promoVoid = 0; vd.err = ''; }
    bad('voidBox', !!vd.err && !/promo void/.test(vd.err));
    bad('promoVoidBox', /promo void/.test(vd.err));
    if (vd.err) problems.push(`${vd.err}.`);
    const hasPromoKind = promo.kind !== 'none' && promo.kind !== 'free';
    if (!hasPromoKind) vd.promoVoid = 0;
    vd.active = vd.voids.length > 0 || pvOn(vd);
    advUi(n, promo, final, vd);
    const use = DP.CNO_METHODS.slice(); // Traditional worst-case (the custom one is its own row)

    // The line, leg by leg
    const desc = items.map((it, i) => `${n > 1 ? `leg ${i + 1}${it.name ? ` (${it.name})` : ''}: ` : ''}${DP.describe(it)}`);
    const extra = [];
    if (final && final.kind === 'split') extra.push(`Your bets: ${final.decs.map(decAm).join(final.op === 'xor' ? ' ^^ ' : ' || ')}.`);
    else if (final && final.kind === 'table' && promo.kind === 'custom') {
      const bits = [];
      if (final.r !== null) bits.push(`${Math.round(final.r * 1000) / 10}% back on a loss`);
      if (final.w > 0) bits.push(`${Math.round(final.w * 1000) / 10}% extra on a win`);
      if (final.n > 0) bits.push(`${Math.round(final.n * 1000) / 10}% either way`);
      const pays = Object.keys(final.pay).map(Number).sort((a, b) => b - a).map((k) => `${k === n ? 'all' : k} hit ${Math.round(final.pay[k] * 100) / 100}x`);
      extra.push(`Payouts: ${pays.join(', ')}${bits.length ? '; ' + bits.join(', ') : ''}.`);
    }
    if (vd.active && promo.free) problems.push('Voids aren\u2019t worked out for a free bet (a void gives the free bet back).');
    if (vd.active && !promo.free) {
      // Each leg's void chance is in the table under this; here only what the table doesn't show
      const bits = vd.voids.filter((v) => v.src).map((v) => `${n === 1 ? 'The void chance' : `Leg ${v.i + 1}'s void chance`} is from ${v.src}.`);
      const legVoids = vd.voids.some((v) => !v.half);
      if (hasPromoKind && n > 1 && legVoids) {
        if (vd.rule === 'lost') bits.push('A leg void loses the promo.');
        else if (vd.rule === 'min') bits.push(`A leg void loses the promo if fewer than ${vd.minLegs} leg${vd.minLegs === 1 ? '' : 's'}${vd.minDec > 1 ? ` or odds under ${decAm(vd.minDec)}` : ''} are left.`);
        else bits.push('The promo stays on the rest of the bet.');
      }
      const backDk = vd.rule === 'min' && n > 1 && legVoids;
      if (hasPromoKind && vd.back && (backDk || wholeVoids(vd, n))) bits.push(backDk ? 'If a void costs the promo (or the whole bet voids), it comes back (counted at this bet\u2019s EV).' : 'If the whole bet voids, the promo comes back (counted at this bet\u2019s EV).');
      if (pvOn(vd)) bits.push(`The promo voids on its own ${pctShort(pvQ(vd))} of the time${vd.promoVoid.src ? ` (from ${vd.promoVoid.src})` : ''} (the bet stands).`);
      extra.push(bits.join(' ') + ' Fair odds ignore voids; EV and Kelly count them.');
    }
    if (groups.length) {
      extra.push(`Correlation: ${groups.map((g) => `legs ${g.start + 1}${g.n > 1 ? `-${g.start + g.n}` : ''}${'r' in g ? ` r = ${g.r}` : g.oneWay ? ' (from the SGP price)' : ' (from every SGP combination, per method)'}`).join('; ')}.`);
    }
    note.className = 'note' + (problems.length ? ' warn' : '');
    // The legs themselves are in the little table under this (each leg's line on hover there)
    void desc;
    note.textContent = [...extra, ...problems].filter(Boolean).join(' ');

    // Every method
    const opts = { items, groups, final, boost: boost.pct > 0 ? boost : null, use, surge: promo.surge || 0, free: promo.free };
    if (vd.active && !promo.free) Object.assign(opts, { voids: vd.voids, promoVoid: vd.promoVoid, promoRule: n > 1 ? vd.rule : 'stays', minLegs: vd.minLegs, minDec: vd.minDec, keepReward: vd.keep, promoBack: vd.back && hasPromoKind }); // a single bet's void is the whole bet: the reward and promo-back boxes decide
    // Per-leg methods: a new number of legs clears them
    if (n !== pinN) { pins = {}; pinN = n; }
    const usePins = advOpen ? pins : {};
    const pinned = Object.keys(usePins).length > 0;
    if (!pinned && selected === 'mixed') selected = 'worst';
    const list = (pinned ? [['mixed', 'Mixed', 'Your mix']] : []).concat(ROWS);
    if (customOn()) list.splice(list.findIndex((x) => x[0] === 'worst') + 1, 0, ['wcustom', 'Custom worst-case']);
    if (!customOn() && selected === 'wcustom') selected = 'worst';
    const rows = list.map(([key, name, group]) => {
      let r;
      try {
        r = key === 'mixed' ? DP.evaluateVoids('worst', Object.assign({}, opts, { pins: usePins }))
          : key === 'wcustom' ? DP.evaluateVoids('worst', Object.assign({}, opts, { use: customUse }))
          : DP.evaluateVoids(key, opts);
      } catch (e) { r = { error: e.message }; }
      return { key, name, group, r, ok: !r.error && r.miss === undefined };
    });
    const fatal = rows.find((x) => x.r.error);
    if (fatal) { note.className = 'note warn'; note.textContent += ` ${fatal.r.error}.`; }

    last = { L, items, n, groups, final, promo, boost, vd, use, rows, hasBet: !!final && !fatal };
    drawAdvSum();
    setTimeout(drawRowReads, 0);
    drawTable();
    drawKpis();
    res.hidden = false;
  }

  // AVG( -> AVGb( (and MED/MIN/MAX), only for the calls that hold whole lines ("/" inside)
  function toB(text, fn) {
    const re = new RegExp(`\\b${fn}\\(`, 'gi');
    let out = '', last = 0, m;
    while ((m = re.exec(text))) {
      let depth = 0, end = -1;
      for (let i = m.index + m[0].length - 1; i < text.length; i++) {
        if (text[i] === '(') depth++;
        else if (text[i] === ')' && --depth === 0) { end = i; break; }
      }
      const inside = end > 0 ? text.slice(m.index + m[0].length, end) : '';
      if (/\//.test(inside)) { out += text.slice(last, m.index) + `${text.substr(m.index, fn.length)}b(`; last = m.index + m[0].length; }
    }
    return out + text.slice(last);
  }
  // Negative juice almost always means a typo (CNO's Devigger warns too), so say it under the box
  function drawNegWarn(items) {
    const el = $('negWarn');
    const bad = [];
    items.forEach((it, i) => {
      const js = DP.itemJuice(it);
      js.forEach((j, k) => {
        if (j !== null && j < -1e-9) {
          const which = items.length > 1 ? `leg ${i + 1}${it.name ? ` (${it.name})` : ''}` : 'this line';
          const side = js.length > 1 ? `, part ${k + 1}` : '';
          const raw = it.op ? (DP.splitTop(it.raw, it.op === 'xor' ? '^^' : '||')[k] || it.raw) : it.raw;
          bad.push({ which: which + side, raw: String(raw).trim(), j });
        }
      });
    });
    $('legBox').classList.toggle('negjuice', bad.length > 0);
    el.hidden = !bad.length;
    el.textContent = '';
    if (!bad.length) return;
    const b = document.createElement('b');
    b.textContent = `\u26A0 Negative juice on ${bad.map((x) => x.which).join(', ')}.`;
    el.appendChild(b);
    el.appendChild(document.createTextNode(` ${bad.map((x) => `${x.raw}: ${(x.j * 100).toFixed(1)}%`).join('; ')}. That usually means a typo, so double-check the odds; the numbers below may be wrong.`));
  }

  const legLabel = (i, items, cap) => `${cap ? 'L' : 'l'}eg ${i + 1}${items && items[i] && items[i].name ? ` (${items[i].name})` : ''}`;
  const METHOD_NAME = Object.fromEntries(ROWS.map((r) => [r[0], r[1]]));
  function mixText() {
    return Object.keys(pins).map(Number).sort((a, b) => a - b).map((i) => `leg ${i + 1} ${(METHOD_NAME[pins[i]] || pins[i]).toLowerCase()}`).join(', ');
  }
  // Which Advanced options apply to this bet
  function advUi(n, promo, final, vd) {
    const promoOn = promo.kind !== 'none' && promo.kind !== 'free';
    $('promoVoidRow').hidden = !promoOn;
    $('voidRuleRow').hidden = !(promoOn && n > 1);
    $('minLegs').placeholder = String(Math.max(1, n));
    // The reward-on-a-void and promo-back boxes only matter when the whole bet can void: a single
    // bet with a void chance, or a parlay where every leg has one (a quarter line doesn't void)
    const wholeCanVoid = !!vd && wholeVoids(vd, n);
    const reward = final && final.kind === 'table' && (final.n > 0 || final.w > 0);
    $('playKeepWrap').hidden = !(reward && wholeCanVoid);
    // "Lost below minimums" (DraftKings): a voided promo comes back, from a leg void or a whole-bet void
    const backDk = !!vd && vd.rule === 'min' && n > 1 && vd.voids.some((v) => !v.half);
    $('promoBackWrap').hidden = !(promoOn && !reward && (wholeCanVoid || backDk));
    $('promoBackTxt').textContent = backDk ? 'Promo comes back if the promo voids' : 'Promo comes back if the whole bet voids';
    $('playKeepTxt').textContent = `${promo.kind === 'winget' ? 'Win & Get reward' : promo.kind === 'betget' ? 'Bet & Get reward' : 'Reward'} still paid if the whole bet voids`;
    $('voidBox').placeholder = n === 1 ? '30%    or    plays 70%    or    +296/-107/+228 (void side first)' : '3: 23%    or    3: +296/-107/+228 (void side first)    or    2: plays 70%';
    $('pinNote').parentElement.hidden = n < 2;
    $('pinNote').textContent = n > MAX_LEG_COLS ? `leg columns are hidden for more than ${MAX_LEG_COLS} legs` : 'click a leg\u2019s cell in the table to use that method for just that leg';
    $('pinClear').hidden = !Object.keys(pins).length;
  }
  function setAdv(open) {
    advOpen = open;
    $('legTable').classList.toggle('novoid', !open);
    $('advBox').hidden = !open;
    $('modeSimple').setAttribute('aria-pressed', String(!open));
    $('modeAdv').setAttribute('aria-pressed', String(open));
    voidPlaces();
    drawAdvSum();
    compute();
  }
  // Text mode has the Void odds box; Table mode has the Void odds column instead
  function voidPlaces() {
    const table = entryMode === 'table';
    $('voidTextWrap').hidden = table;
    $('voidTableHint').hidden = !table;
  }
  // Anything Advanced uses that came in (a link, a post, another page): switch it on
  function autoAdv() {
    const has = $('corrBox').value.trim() || $('voidBox').value.trim() || $('promoVoidBox').value.trim();
    if (has && $('advBody').hidden) setAdvBody(true);
    if (has && !advOpen) setAdv(true);
  }
  // The Advanced panel's header folds it away (Advanced stays on; what's set is listed beside it)
  function setAdvBody(open) {
    $('advBody').hidden = !open;
    $('advHead').setAttribute('aria-expanded', String(open));
    drawAdvSum();
  }
  // In Simple: what Advanced holds that isn't being used
  function drawAdvSum() {
    const bits = [];
    if ($('corrBox').value.trim()) bits.push('correlation');
    const nv = $('voidBox').value.trim() ? $('voidBox').value.split(/[;,\n]/).filter((x) => x.trim()).length : 0;
    if (nv) bits.push(`${nv} void${nv === 1 ? '' : 's'}`);
    if ($('promoVoidBox').value.trim()) bits.push('the promo void');
    const np = Object.keys(pins).length;
    if (np) bits.push(`${np} pinned leg${np === 1 ? '' : 's'}`);
    const collapsed = $('advBody').hidden;
    $('advHeadSum').textContent = advOpen && collapsed && bits.length ? `\u00b7 ${bits.join(', ')}` : '';
    const el = $('advSum');
    el.hidden = advOpen || !bits.length;
    el.textContent = el.hidden ? '' : `Simple mode leaves out ${bits.join(', ')}. Switch to Advanced to use ${bits.length === 1 && !/s$/.test(bits[0]) ? 'it' : 'them'}.`;
  }
  function togglePin(i, key) {
    if (pins[i] === key) delete pins[i]; else { pins[i] = key; selected = 'mixed'; }
    if (!Object.keys(pins).length && selected === 'mixed') selected = 'worst';
    compute();
  }

  // ---------- table ----------
  function drawTable() {
    const { items, n, rows, hasBet, groups, promo, vd, final, use } = last;
    const showLegs = n > 1 && n <= MAX_LEG_COLS;
    const isFree = hasBet && !!promo.free;
    const voided = !!(vd && vd.active) && !isFree;
    const hasR = groups.length > 0;
    const hasEq = hasBet && final.kind !== 'simple' && !voided && !isFree;
    const hasPlays = hasBet && voided;
    const hasFb = hasBet && !isFree && rows.some((x) => x.r.fb !== null && x.r.fb !== undefined);

    const tbl = $('resTable');
    tbl.textContent = '';
    const head = tbl.createTHead().insertRow();
    const th = (t, title, short) => { const c = document.createElement('th'); if (short) longShort(c, t, short); else c.textContent = t; if (title) c.title = title; head.appendChild(c); return c; };
    const mh = isFree ? '' : 'mhide'; // a phone leaves out Win % and FB, unless the promo is a free bet
    th('Method');
    const qkTip = isFree ? 'Quarter of CNO\u2019s free-bet Kelly, in units (1u = 1% of bankroll)' : 'Quarter Kelly in units (1u = 1% of bankroll). Hover a row for full and half Kelly';
    if (isFree) th('Conversion', 'Free bet conversion: win chance × (odds − 1), as CNO’s FB%');
    else th('EV', voided ? 'EV per $1 counting the voids' : 'Expected value per $1 at your odds');
    th('QK', qkTip);
    if (hasFb) th('FB', 'Free-bet conversion: win chance × (odds − 1)').className = 'mhide';
    th(n > 1 ? 'Parlay FV' : 'FV', n > 1 ? 'Fair value (fair odds) for the parlay' : 'Fair value (fair odds) for your bet', n > 1 ? 'Parlay' : '');
    th('Win %', n > 1 ? 'Fair chance the parlay wins' : 'Fair chance your bet wins').className = mh;
    if (hasPlays) th('EV ignoring voids', 'EV ignoring voids (the bet as entered)');
    if (hasEq) th('Eq. odds', 'The odds this bet is worth as one plain bet: (1 + EV) / win chance');
    if (hasR) th('r', 'Correlation used (several groups: each group’s r)');
    if (showLegs) items.forEach((it, i) => th(`${it.name ? (it.name.length > 12 ? it.name.slice(0, 11) + '…' : it.name) : `Leg ${i + 1}`} FV`, `Fair value (fair odds) for ${it.name || `leg ${i + 1}`}`, `L${i + 1}`));
    const cols = head.cells.length;

    const body = tbl.createTBody();
    rows.forEach((row) => {
      if (row.group) {
        const g = body.insertRow(); g.className = 'grp';
        const c = g.insertCell(); c.colSpan = cols; c.textContent = row.group;
      }
      const tr = body.insertRow();
      tr.className = 'm' + (row.key === selected ? ' sel' : '');
      tr.dataset.key = row.key;
      tr.tabIndex = 0;
      tr.addEventListener('click', () => pick(row.key));
      tr.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(row.key); } });
      const fullName = row.key === 'worst' ? (customOn() ? 'Worst-case \u00b7 traditional' : 'Worst-case')
        : row.key === 'wcustom' ? 'Worst-case \u00b7 custom' : row.name;
      const nc = longShort(tr.insertCell(), fullName, row.key === 'worst' && customOn() ? 'WC trad' : (SHORT_NAME[row.key] || row.name));
      nc.title = fullName;
      const r = row.r;
      if (!row.ok) {
        const c = tr.insertCell(); c.colSpan = cols - 1; c.className = 'none';
        c.textContent = r.error ? 'No answer.' : `No answer: ${n > 1 ? `leg ${r.miss + 1}: ` : ''}${r.why || "this method can't price it (it would need a side below 0% or can't be solved)"}.`;
        return;
      }
      const cell = (t, cls) => { const c = tr.insertCell(); c.textContent = t; if (cls) c.className = cls; return c; };
      if (hasBet) {
        if (isFree) cell(`${(r.ev * 100).toFixed(1)}%`);
        else cell(signedPct1(r.ev), r.ev > 1e-9 ? 'pos' : (r.ev < -1e-9 ? 'neg' : ''));
        const qk = cell(units(r.kelly / 4));
        qk.title = `${isFree ? 'FB Kelly' : 'Full Kelly'} ${units(r.kelly)} \u00b7 Half ${units(r.kelly / 2)} \u00b7 Quarter ${units(r.kelly / 4)}`;
        if (hasFb) cell(r.fb !== null ? `${(r.fb * 100).toFixed(1)}%` : '–', 'mhide');
      } else { cell('–'); cell('–'); }
      cell(am(r.P));
      cell((r.P * 100).toFixed(1), mh);
      if (hasBet && hasPlays) cell(signedPct1(r.evPlays), r.evPlays > 1e-9 ? 'pos' : (r.evPlays < -1e-9 ? 'neg' : ''));
      if (hasBet && hasEq) cell(decAm(r.eqDec));
      if (hasR) cell(r.rs.map((x) => x.toFixed(3)).join(', '));
      if (showLegs) r.per.forEach((p, i) => {
        const c = cell(am(p));
        if (pins[i] && (pins[i] === row.key || row.key === 'mixed')) c.classList.add('pinned');
        // Advanced: click a leg's cell to use that method for just that leg
        if (advOpen && row.key !== 'mixed' && row.key !== 'wcustom') {
          c.classList.add('pin');
          c.title = pins[i] === row.key ? `Unpin leg ${i + 1}` : `Use ${row.name} for leg ${i + 1} only`;
          c.addEventListener('click', (e) => { e.stopPropagation(); togglePin(i, row.key); });
        }
      });
    });
  }
  function pick(key) {
    selected = key;
    setTimeout(drawRowReads, 0);
    document.querySelectorAll('#resTable tbody tr.m').forEach((tr) => tr.classList.toggle('sel', tr.dataset.key === key));
    drawKpis();
  }

  // ---------- KPI line ----------
  function drawKpis() {
    if (!last) return;
    drawLegMini();
    drawSendNote(false);
    drawPromoTag();
    const { rows, hasBet, promo, vd, n, final, boost } = last;
    const row = rows.find((x) => x.key === selected) || rows[0];
    const r = row.r;
    const isFree = hasBet && !!promo.free;
    const set = (id, t) => { $(id).textContent = t; };
    // The method goes on the line under the EV, where there's room for all of it
    const methTxt = (row.key === 'worst' || row.key === 'wcustom') && r.by && r.by.length ? `${row.name} (${r.by.join(', ')})` : row.name;
    $('kEvS').title = row.key === 'mixed' ? `${mixText()}; others worst-case` : '';
    $('kEvT').textContent = isFree ? 'Conversion' : 'EV';
    const evBox = $('kEv');
    evBox.classList.remove('pos', 'neg');
    const eye = $('kEye');
    if (!row.ok) {
      set('kEvV', 'No answer'); set('kEvS', `${methTxt}\npick another method below`);
      ['kQkV', 'kFairV', 'kSizeV', 'kOddsV'].forEach((id) => set(id, '–'));
      ['kQkS', 'kFairS', 'kSizeS', 'kOddsS'].forEach((id) => set(id, ''));
      eye.hidden = true;
      drawVerdict();
      return;
    }
    // EV (or a free bet's conversion)
    const others = rows.filter((x) => x.key !== 'worst' && x.key !== 'mixed' && x.key !== 'wcustom' && x.ok);
    if (hasBet) {
      set('kEvV', isFree ? `${(r.ev * 100).toFixed(1)}%` : signedPct1(r.ev));
      if (isFree || r.ev > 1e-9) evBox.classList.add('pos'); else if (r.ev < -1e-9) evBox.classList.add('neg');
      const posN = others.filter((x) => x.r.ev > 1e-9).length;
      set('kEvS', `${methTxt}\n${r.evPlays !== undefined ? `${signedPct1(r.evPlays)} ignoring voids` : isFree ? 'free bet' : `${posN} of ${others.length} +EV`}`);
    } else { set('kEvV', '–'); set('kEvS', `${methTxt}\nadd book odds for EV`); }
    // Kelly
    set('kQkT', isFree ? '\u00bc FB Kelly' : 'Quarter Kelly');
    set('kQkV', hasBet ? units(r.kelly / 4) : '–');
    set('kQkS', hasBet ? `Full ${units(r.kelly)}` : '');
    // Bet size: full Kelly x your Kelly multiplier x your bankroll (Book size here, else CNO's Settings)
    const ks = kellyNow();
    $('kSizeS').title = bookSize ? 'From your Book size (the button under the numbers)' : 'From CNO\u2019s Settings page';
    if (hasBet && ks.bankroll > 0) {
      const amt = r.kelly * ks.mult * ks.bankroll;
      set('kSizeV', showSize ? money(amt) : '$—');
      set('kSizeS', `${multName(ks.mult)} Kelly of ${showSize ? money(ks.bankroll) : '$—'}`);
      eye.hidden = false;
      eye.innerHTML = showSize ? EYE_ON : EYE_OFF;
    } else {
      set('kSizeV', '–');
      set('kSizeS', hasBet ? 'Set your Book size' : '');
      $('kSizeS').title = hasBet ? 'Use the Book size button under the numbers (or set it on CNO\u2019s Settings page)' : '';
      eye.hidden = true;
    }
    // Fair odds
    set('kFairV', am(r.P));
    set('kFairS', `${(r.P * 100).toFixed(1)}% ${vd && vd.active && !isFree ? 'to hit, ignoring voids' : 'to hit'}`);
    // Your odds: the original price small and struck through, then the boosted (or promo) price
    const oddsOut = (was, now) => {
      const el = $('kOddsV');
      el.textContent = '';
      if (was && was !== now) { const w = document.createElement('span'); w.className = 'was'; w.textContent = was; w.title = 'Before the promo'; el.appendChild(w); }
      el.appendChild(document.createTextNode(now));
    };
    if (hasBet && final.kind === 'simple') {
      const d0 = final.dec, d1 = d0 + (promo.surge || 0) / 100;
      const d = boost.pct > 0 ? (boost.all ? d1 * (1 + boost.pct) : 1 + (d1 - 1) * (1 + boost.pct)) : d1;
      const changed = Math.abs(d - d0) > 1e-9;
      oddsOut(changed ? decAm(d0) : '', decAm(d));
      set('kOddsS', changed ? (boost.pct > 0 ? 'boosted' : 'with the surge') : isFree ? 'as a free bet' : (r.fb !== null && r.fb !== undefined ? `FB ${(r.fb * 100).toFixed(1)}%` : (n > 1 ? 'the parlay' : '')));
    } else if (hasBet && r.eqDec) {
      // A reward promo: the plain price struck through, then what the bet is worth with the promo
      let was = '';
      if (promo.kind !== 'custom') { try { const F = DP.readFinal(DP.stripComments($('finalBox').value, ','), n, perLine()); if (F && F.kind === 'simple') was = decAm(F.dec); } catch (e) { /* ignore */ } }
      oddsOut(was, decAm(r.eqDec));
      set('kOddsS', 'with the promo');
    } else { oddsOut('', '–'); set('kOddsS', ''); }
    drawVerdict();
  }
  // The promo, as a label to the left of EV
  function drawPromoTag() {
    const el = $('kPromoTag');
    const { promo } = last;
    const k = promo.kind;
    const f = promo.f !== undefined ? PCT(promo.f) : '';
    const sv = promo.surge ? `${promo.surge > 0 ? '+' : ''}${promo.surge}` : '';
    // [emoji, big line, small line, full wording for the tooltip]
    const T = {
      boost: ['\u{1F680}', f, 'Profit boost', `${f} profit boost`],
      full: ['\u{1F4A5}', f, 'Full boost', `${f} full wager boost`],
      surge: ['\u26A1', sv, 'Odds surge', `Odds Surge: ${sv}`],
      free: ['\u{1F193}', '', 'Free bet', 'Free bet'],
      risk: ['\u{1F6E1}\uFE0F', f, 'Risk-free', `Risk-free: ${f} back if it loses`],
      betget: ['\u{1F381}', f, 'Bet & Get', `Bet & Get: ${f} bonus either way`],
      winget: ['\u{1F3C6}', f, 'Win & Get', `Win & Get: ${f} bonus if it wins`],
      insure: ['\u{1F9EF}', f, '1-leg miss', `1-leg miss: ${f} back if exactly one leg misses`],
      custom: ['\u{1F4CB}', '', 'Custom', 'Custom payout table']
    }[k];
    el.hidden = !T;
    $('kpis').classList.toggle('haspromo', !!T);
    if (!T) return;
    $('kPromoE').textContent = T[0];
    $('kPromoM').textContent = T[1] || '';
    $('kPromoM').hidden = !T[1];
    $('kPromoS').textContent = T[2];
    el.title = T[3];
  }
  function drawVerdict() {
    const { rows, hasBet, promo } = last;
    const v = $('verdict');
    v.textContent = ''; v.className = 'verdict';
    const sel = rows.find((x) => x.key === selected) || rows[0];
    const lostLine = hasBet && sel.ok && sel.r.voidInfo && sel.r.voidInfo.pPromoLost > 0
      ? `${pctShort(sel.r.voidInfo.pPromoLost)} chance the promo is lost to a void (EV ${signedPct1(sel.r.evPlays)} ignoring voids).` : '';
    const others = rows.filter((x) => x.key !== 'worst' && x.key !== 'mixed' && x.key !== 'wcustom' && x.ok);
    const none = rows.filter((x) => x.key !== 'worst' && x.key !== 'mixed' && x.key !== 'wcustom' && !x.ok).length;
    const bits = [];
    if (hasBet && others.length && !promo.free) {
      // The range takes in worst-case (and the mix) too, which usually sit below every single method
      const all = rows.filter((x) => x.ok);
      const evs = all.map((x) => x.r.ev);
      const lo = Math.min(...evs), hi = Math.max(...evs);
      const tag = (val) => { const x = all.find((r) => r.r.ev === val); return x && (x.key === 'worst' || x.key === 'mixed' || x.key === 'wcustom') ? ` (${x.key === 'worst' ? 'worst-case' : x.key === 'wcustom' ? 'custom worst-case' : 'mixed'})` : ''; };
      const range = `${signedPct1(lo)}${tag(lo)} to ${signedPct1(hi)}${tag(hi)}`;
      const posN = evs.filter((e) => e > 1e-9).length, negN = evs.filter((e) => e < -1e-9).length;
      if (posN && negN) { v.className = 'verdict warn'; bits.push(`The methods disagree on whether this bet is +EV: ${range}. Treat the edge as unknown.`); }
      else if (hi - lo > 5e-5) bits.push(`EV across the methods: ${range}.`);
    }
    if (none) bits.push(`${none} method${none === 1 ? '' : 's'} had no answer.`);
    if (rows.some((x) => x.r.corrApprox)) bits.push('With correlation and a payout table, all legs hitting uses the correlated chance and the other counts are scaled to fit.');
    if (last.n > MAX_LEG_COLS) bits.push(`Leg columns are hidden for ${last.n} legs.`);
    if (lostLine) bits.unshift(lostLine);
    // Worst-case (and the mix) price a void given as a line with whichever method gives the lowest EV
    if (sel.ok && sel.r.voidInfo && sel.r.voidInfo.qMethod) bits.splice(lostLine ? 1 : 0, 0, `${sel.key === 'mixed' ? 'The mix' : sel.key === 'wcustom' ? 'Custom worst-case' : 'Worst-case'} prices the void line with ${METHOD_NAME[sel.r.voidInfo.qMethod] || sel.r.voidInfo.qMethod}, the method that gives the lowest EV.`);
    if (sel.r && sel.r.voidInfo && sel.r.voidInfo.corrDropped) bits.push('When a correlated leg voids, the correlation worked out from the SGP price is dropped for the rest.');
    v.textContent = bits.join(' ');
  }

  // ---------- Copy for Discord ----------
  const PCT = (f) => `${Math.round(f * 1000) / 10}%`;
  function discordTag(withParlay) {
    const { promo, n } = last;
    const parts = [];
    if (withParlay && n > 1) parts.push(`\u{1F9FE} ${n}-LEG PARLAY`);
    const p = PROMO[promo.kind];
    if (promo.kind === 'free') parts.push('\u{1F193} FREE BET');
    else if (promo.kind === 'custom') parts.push('\u{1F4CB} CUSTOM PAYOUT');
    else if (promo.kind === 'surge' && promo.surge) parts.push(`${p.tag} ${promo.surge > 0 ? '+' : ''}${promo.surge} ${p.name}`);
    else if (p && p.tag && promo.f !== undefined) parts.push(promo.kind === 'boost' || promo.kind === 'full' ? `${p.tag} ${PCT(promo.f)} ${p.name}` : `${p.tag} ${p.name} ${PCT(promo.f)}`);
    else parts.push('\u{1F4C8} +EV');
    return parts.join('  ·  ');
  }
  function discordText(mini) {
    if (!last || !last.hasBet) return '';
    const { rows, promo, final, boost, n, L, groups, vd } = last;
    const row = rows.find((x) => x.key === selected) || rows[0];
    if (!row.ok) return '';
    const r = row.r;
    const url = nslUrl(); // the one Devigger link in the post: this calculation in the NSL Devigger
    const method = row.key === 'worst' || row.key === 'wcustom' ? `${row.key === 'wcustom' ? 'custom ' : ''}worst-case${r.by && r.by.length ? ` (${r.by.join(', ')})` : ''}`
      : row.key === 'mixed' ? `mixed (${mixText()}; others worst-case)` : row.name.toLowerCase();
    const isFree = !!promo.free;
    // The odds shown: the boosted / surged price, or a promo's equivalent odds
    let oddsTxt, d0 = null, dShown = null;
    if (final.kind === 'simple') {
      d0 = final.dec;
      const d1 = d0 + (promo.surge || 0) / 100;
      dShown = boost.pct > 0 ? (boost.all ? d1 * (1 + boost.pct) : 1 + (d1 - 1) * (1 + boost.pct)) : d1;
      oddsTxt = decAm(dShown);
    } else oddsTxt = decAm(r.eqDec);
    const evTxt = isFree ? `**Conversion: ${(r.ev * 100).toFixed(1)}%**` : `**EV: ${pct1(r.ev)}**`;
    if (mini) {
      return `-# ${discordTag(false)} · Odds: ${oddsTxt}; ${evTxt} · FV ${am(r.P)} (${row.key === 'worst' ? 'worst-case' : row.key === 'wcustom' ? 'custom worst-case' : row.key === 'mixed' ? 'mixed' : method}) · QK ${units(r.kelly / 4)} · [Devig](<${url}>)`;
    }
    const lines = [`-# ${discordTag(true)}`, ''];
    // The promo in words
    if (boost.pct > 0 && d0) lines.push(`${PCT(boost.pct)} ${boost.all ? 'full wager' : 'profit'} boost. ${decAm(d0)} boosted to ${decAm(dShown)}.`, '');
    else if (promo.surge && d0) lines.push(`${promo.surge > 0 ? '+' : ''}${promo.surge} Odds Surge. ${decAm(d0)} surged to ${decAm(dShown)}.`, '');
    else if (promo.read && promo.kind !== 'custom' && promo.kind !== 'free') lines.push(promo.read, '');
    else if (isFree) lines.push('Free bet.', '');
    lines.push(`Odds: ${oddsTxt}; ${evTxt}`, '');
    // Flex: the book odds (prices only; a typed table as is) and the combined price
    const finRaw = $('finalBox').value;
    const finTyped0 = DP.stripComments(finRaw, /=/.test(finRaw) ? ';' : ',');
    const finTyped = isPlainFinal(finTyped0) ? drop1x(finTyped0) : finTyped0;
    const showFlex = n > 1 || final.kind !== 'simple';
    if (showFlex) {
      let combined;
      if (final.kind === 'simple') combined = decAm(final.dec);
      else if (final.kind === 'table') combined = decAm(final.pay[n]);
      else combined = decAm(final.op === 'xor' ? 1 / final.decs.reduce((a, d) => a + 1 / d, 0) : 1 / (1 - final.decs.reduce((a, d) => a * (1 - 1 / d), 1)));
      // The combined price only when there's more than one price (or a table / split)
      const many = promo.kind === 'custom' || final.kind === 'split' || /[,;\n]/.test(DP.stripComments(finRaw).trim());
      lines.push(`Flex: \`${finTyped}\`${many ? ` (${combined})` : ''}`, '');
    }
    lines.push(`${showFlex ? 'Sharp: ' : ''}\`${DP.stripComments($('legBox').value)}\` (${(DP.sumJuice(last.items) * 100).toFixed(1)}% juice)`, '');
    if (groups.length) {
      lines.push(`Correlation: \`${DP.stripComments($('corrBox').value, ';')}\`${r.rs && r.rs.length ? ` (r = ${r.rs.map((x) => Math.round(x * 100) / 100).join(', ')})` : ''}`, '');
    }
    const k = r.kelly * 100;
    const kel = `Full=${k.toFixed(2)}u, 1/2=${(k / 2).toFixed(2)}u, 1/4=${(k / 4).toFixed(2)}u`;
    const fb = promo.kind === 'none' && r.fb !== null && r.fb !== undefined ? `, FB = ${(r.fb * 100).toFixed(1)}%` : '';
    lines.push(`FV: ${am(r.P)}; Method: ${method}; (${isFree ? 'FB Kelly: ' : ''}${kel}${fb})`, '');
    if (vd && vd.active && !isFree && r.voidInfo) {
      const bits = vd.voids.map((v, k) => `${n === 1 ? 'bet' : `leg ${v.i + 1}`} ${pctShort(r.voidInfo.qs[k])}`);
      if (pvOn(vd)) bits.push(`promo ${pctShort(r.voidInfo.q0)}`);
      lines.push(`-# Voids: ${bits.join(', ')}${r.voidInfo.pPromoLost > 0 ? ` (promo lost ${pctShort(r.voidInfo.pPromoLost)})` : ''}; EV ignoring voids: ${pct1(r.evPlays)}`, '');
    }
    // The methods, when they don't all agree
    const others = rows.filter((x) => x.key !== 'worst' && x.key !== 'mixed' && x.key !== 'wcustom' && x.ok);
    if (!isFree && others.length > 1) {
      const evs = others.map((x) => x.r.ev);
      // The range takes in worst-case (and the mix) too; the count is of the single methods
      const allEvs = rows.filter((x) => x.ok).map((x) => x.r.ev);
      const lo = Math.min(...allEvs), hi = Math.max(...allEvs);
      // Only when they really disagree: some + and some -, or a spread of a point or more
      if ((lo < -1e-9 && hi > 1e-9) || hi - lo >= 0.01) {
        const sg = (x) => `${x > 0 ? '+' : ''}${pct1(x)}`;
        lines.push(`-# NSL Devigger: ${evs.filter((e) => e > 1e-9).length} of ${others.length} methods +EV (${sg(lo)} to ${sg(hi)})`, '');
      }
    }
    lines.push(`[View/Edit in NSL Devigger](<${url}>)`);
    lines.push(typeof cnoShareGeneratedLine === 'function' ? cnoShareGeneratedLine() : "-# Generated by CNO's Little Helper");
    return lines.join('\n');
  }
  function drawCopyButton() {
    const b = $('copyFull');
    b.innerHTML = '';
    if (typeof cnoIconSvg === 'function') b.insertAdjacentHTML('beforeend', cnoIconSvg('discord', 16));
    const s = document.createElement('span');
    s.textContent = typeof cnoDiscordCopyLabel === 'function' ? cnoDiscordCopyLabel() : 'Copy for Discord';
    b.appendChild(s);
  }
  // Emojis in the post (the checkbox under Copy for Discord; saved)
  let postEmoji = true;
  const noEmoji = (t) => t.replace(/(?:\p{Extended_Pictographic}|\p{Regional_Indicator})(?:\uFE0F|\u200D(?:\p{Extended_Pictographic}))*\s?/gu, '');
  function doCopy(btn, mini) {
    // Mini: never any emojis; the full post follows the "Emojis in post" box
    const text = postEmoji && !mini ? discordText(mini) : noEmoji(discordText(mini));
    const label = btn.querySelector('span') || btn;
    const was = label.textContent;
    const done = (ok, why) => {
      label.textContent = ok ? 'Copied ✓' : (why || 'Copy failed');
      setTimeout(() => { if (btn.id === 'copyFull') drawCopyButton(); else label.textContent = was; }, 1600);
    };
    if (!text) { done(false, last && last.hasBet ? 'No answer to copy' : 'Add book odds first'); return; }
    const fitted = typeof cnoDiscordFit === 'function' ? cnoDiscordFit(() => text) : text;
    try {
      navigator.clipboard.writeText(fitted).then(() => { done(true); if (typeof cnoOpenDiscordChannel === 'function') cnoOpenDiscordChannel(); }, () => done(false));
    } catch (e) { done(false); }
  }
  // ---------- QR: the NSL Devigger link (the website), to open this on your phone ----------
  function qrSvg(text) {
    if (!window.CnoQRCode) return '';
    let qr;
    try { qr = window.CnoQRCode.create(text); } catch (e) { return ''; }
    const quiet = 4, dim = qr.size + quiet * 2;
    let path = '';
    for (let r = 0; r < qr.size; r++) for (let c = 0; c < qr.size; c++) if (qr.isDark(r, c)) path += `M${c + quiet} ${r + quiet}h1v1h-1z`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" width="300" height="300" shape-rendering="crispEdges"><rect width="${dim}" height="${dim}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
  }
  function closeQr() {
    const o = $('qrOverlay');
    if (o) o.remove();
    document.removeEventListener('mousedown', onQrDismiss, true);
    document.removeEventListener('keydown', onQrDismiss, true);
  }
  function onQrDismiss(e) { e.preventDefault(); e.stopPropagation(); closeQr(); }
  function openQr() {
    if (!$('legBox').value.trim()) { msg('Add the sharp leg odds first.', true); return; }
    const svg = qrSvg(nslUrl());
    if (!svg) { msg("Couldn't make a QR code for this link (it may be too long).", true); return; }
    closeQr();
    const o = document.createElement('div');
    o.id = 'qrOverlay';
    const box = document.createElement('div');
    box.className = 'box';
    const t = document.createElement('div'); t.className = 'qt'; t.textContent = 'NSL Devigger link';
    const sub = document.createElement('div'); sub.className = 'qs';
    const row = last && (last.rows.find((x) => x.key === selected) || last.rows[0]);
    const bits = [];
    if (last) bits.push(last.n > 1 ? `${last.n}-leg parlay` : 'single bet');
    if (last && last.hasBet) bits.push($('kOddsV').textContent.replace(/^(\S+?)([+-]\d+)$/, '$2') || '');
    if (row) bits.push(row.key === 'worst' ? 'worst-case' : row.name.toLowerCase());
    sub.textContent = bits.filter(Boolean).join(' \u00b7 ');
    const wrap = document.createElement('div'); wrap.innerHTML = svg;
    const h = document.createElement('div'); h.className = 'qh'; h.textContent = 'Scan with your phone. Click or press any key to close.';
    box.append(t, sub, wrap, h);
    o.appendChild(box);
    document.body.appendChild(o);
    setTimeout(() => {
      if (!$('qrOverlay')) return;
      document.addEventListener('mousedown', onQrDismiss, true);
      document.addEventListener('keydown', onQrDismiss, true);
    }, 0);
  }

  // For testing in a page: the texts as they'd be copied
  window.__dpDiscord = (mini) => discordText(!!mini);
  window.__dpLink = () => nslUrl();

  // ---------- table entry: one row per leg (sharp, book, void, name) ----------
  // The text boxes stay the real input: the table writes them (one leg per line, a "// name" per
  // line, the book prices one per line, the voids as "2: 23%"), so links, pasting, Copy for Discord
  // and CNO's link all work the same. A blank last row takes the next leg as you type.
  let entryMode = 'text';
  let finalTextOnly = ''; // Book odds holds something the table can't show (a payout table, ^^, a mismatch)
  const FIELDS = ['sharp', 'book', 'void', 'name'];
  const rowEls = () => Array.from($('ltRows').children);
  const realRows = () => rowEls().filter((r) => !r.classList.contains('ghost'));
  const cellOf = (r, f) => r.querySelector(`.lt-${f}`);
  const valOf = (r, f) => cellOf(r, f).value.trim();
  function makeRow(d, ghost) {
    const r = document.createElement('div');
    r.className = `lt-row${ghost ? ' ghost' : ''}`;
    const num = document.createElement('span'); num.className = 'lt-n';
    r.appendChild(num);
    const PH = { sharp: '-110/-110', book: '+150', void: '23%', name: 'name' };
    for (const f of FIELDS) {
      const i = document.createElement('input');
      i.type = 'text'; i.className = `lt-${f}${f === 'name' ? '' : ' mono'}`;
      i.autocomplete = 'off'; i.spellcheck = false;
      i.value = (d && d[f]) || '';
      i.placeholder = ghost ? PH[f] : '';
      i.setAttribute('aria-label', { sharp: 'Sharp odds', book: 'Book odds', void: 'Void odds', name: 'Name' }[f]);
      if (f === 'book' && finalTextOnly) { i.disabled = true; i.title = finalTextOnly; }
      if (f === 'void') i.title = 'Chance this leg voids (e.g., player questionable): 23%, plays 70%, or a line with the void side first like +296/-107/+228';
      i.addEventListener('input', () => onRowInput(r));
      i.addEventListener('keydown', (e) => onRowKey(e, r, f));
      i.addEventListener('paste', (e) => onRowPaste(e, r, f));
      r.appendChild(i);
    }
    const read = document.createElement('span'); read.className = 'lt-read';
    r.appendChild(read);
    const del = document.createElement('button');
    del.type = 'button'; del.className = 'lt-del'; del.textContent = '×'; del.tabIndex = -1;
    del.title = 'Remove this leg';
    del.addEventListener('click', () => { r.remove(); renumber(); tableToText(); });
    r.appendChild(del);
    return r;
  }
  function renumber() {
    let k = 0;
    rowEls().forEach((r) => { r.querySelector('.lt-n').textContent = r.classList.contains('ghost') ? '+' : String(++k); });
  }
  function ensureGhost() {
    const rs = rowEls();
    if (!rs.length || !rs[rs.length - 1].classList.contains('ghost')) $('ltRows').appendChild(makeRow(null, true));
    renumber();
  }
  function onRowInput(r) {
    if (r.classList.contains('ghost')) {
      r.classList.remove('ghost');
      r.querySelectorAll('input').forEach((i) => { i.placeholder = ''; });
      ensureGhost();
    }
    tableToText();
  }
  function onRowKey(e, r, f) {
    const rs = rowEls();
    const at = rs.indexOf(r);
    if (e.key === 'Enter') {
      // Same column, next leg (the blank row after the last)
      e.preventDefault();
      const next = rs[at + 1] || rs[at];
      if (next) cellOf(next, f).focus();
    } else if (e.key === 'Backspace' && f === 'sharp' && !r.classList.contains('ghost') && FIELDS.every((x) => !valOf(r, x))) {
      // An empty leg: Backspace removes it
      e.preventDefault();
      const prev = rs[at - 1];
      r.remove(); renumber(); tableToText();
      if (prev) { const c = cellOf(prev, 'sharp'); c.focus(); c.setSelectionRange(c.value.length, c.value.length); }
    }
  }
  function onRowPaste(e, r, f) {
    const t = (e.clipboardData || window.clipboardData).getData('text');
    if (!t) return;
    // A Devigger link or a Discord post: load it, as pasting into the text box does
    if (/LegOdds=|Sharp:\s*`/i.test(t)) {
      e.preventDefault();
      $('legBox').value = t;
      if (unpack(t)) { fromLink = true; autoAdv(); }
      textToTable();
      recalc();
      return;
    }
    // A block from a spreadsheet (cells split by tabs): fills across the columns, from the box
    // pasted into, and down the rows. Columns as shown (Simple mode has no Void column).
    if (/\t/.test(t)) {
      e.preventDefault();
      const cols = FIELDS.filter((x) => x !== 'void' || !$('legTable').classList.contains('novoid'));
      const start = Math.max(0, cols.indexOf(f));
      let grid = t.replace(/\r/g, '').split('\n').map((x) => x.split('\t').map((c) => c.trim()));
      grid = grid.filter((cells) => cells.some(Boolean));
      if (grid.length > 1 && grid[0].every((c) => !/\d/.test(c))) grid.shift(); // a heading row
      let row = r;
      grid.forEach((cells, k) => {
        if (k && !row.nextElementSibling) $('ltRows').appendChild(makeRow(null, true));
        if (k) row = row.nextElementSibling;
        if (row.classList.contains('ghost')) { row.classList.remove('ghost'); row.querySelectorAll('input').forEach((i) => { i.placeholder = ''; }); }
        cells.forEach((v, j) => {
          const col = cols[start + j];
          if (!col) return; // more cells than columns: the extra ones are left out
          if (col === 'sharp') {
            const c = v.indexOf('//');
            cellOf(row, 'sharp').value = (c >= 0 ? v.slice(0, c) : v).trim().replace(/,\s*$/, '');
            if (c >= 0) cellOf(row, 'name').value = v.slice(c + 2).trim(); // a // note names the leg
          } else if (col !== 'name' || v) cellOf(row, col).value = v.replace(/,\s*$/, ''); // a blank Name cell keeps the note
        });
      });
      ensureGhost();
      tableToText();
      autoAdv();
      return;
    }
    // Several lines: one per leg, from this row down
    const lines = t.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    if (lines.length < 2) return;
    e.preventDefault();
    let row = r;
    lines.forEach((line, k) => {
      if (k && !row.nextElementSibling) $('ltRows').appendChild(makeRow(null, true));
      if (k) row = row.nextElementSibling;
      if (row.classList.contains('ghost')) { row.classList.remove('ghost'); row.querySelectorAll('input').forEach((i) => { i.placeholder = ''; }); }
      if (f === 'sharp') {
        const c = line.indexOf('//');
        cellOf(row, 'sharp').value = (c >= 0 ? line.slice(0, c) : line).trim().replace(/,\s*$/, '');
        if (c >= 0) cellOf(row, 'name').value = line.slice(c + 2).trim();
      } else cellOf(row, f).value = line.replace(/,\s*$/, '');
    });
    ensureGhost();
    tableToText();
  }
  // Rows -> the text boxes. A row is one line of the leg text (it can hold more than one leg,
  // like "-110/-110, hit(98%)"), and Book odds gets one price per row; a blank one is "1x" (its
  // price is in another row). Voids go on each row's first leg.
  let tableWrote = null; // what the table last wrote, so Text and back gives the same rows
  const legCount = (code) => { try { return DP.readLegs(code).items.length || 1; } catch (e) { return 1; } };
  function rowData() {
    return realRows().map((r) => ({ sharp: valOf(r, 'sharp'), book: valOf(r, 'book'), void: valOf(r, 'void'), name: valOf(r, 'name') }));
  }
  function tableToText() {
    const data = rowData();
    const rows = data.filter((d) => d.sharp);
    $('legBox').value = rows.map((d) => d.sharp.replace(/,\s*$/, '') + (d.name ? ` // ${d.name.replace(/\/\//g, '/')}` : '')).join('\n');
    if (!finalTextOnly) {
      const pp = $('ppOn').checked ? $('parlayBox').value.trim() : '';
      const any = rows.some((d) => d.book);
      $('finalBox').value = pp || (any ? rows.map((d) => d.book || '1x').join('\n') : '');
      growFinal();
    }
    let at = 0;
    const vs = [];
    rows.forEach((d) => { if (d.void) vs.push(`${at + 1}: ${d.void}`); at += legCount(d.sharp); });
    $('voidBox').value = vs.join(', ');
    tableWrote = { leg: $('legBox').value, fin: $('finalBox').value, voids: $('voidBox').value, pp: $('parlayBox').value, ppOn: $('ppOn').checked, data };
    // A cell that can't be read on its own gets the red border
    rowEls().forEach((r) => {
      const sh = valOf(r, 'sharp');
      let badS = false, badB = false;
      if (sh) { try { DP.readLegs(sh); } catch (err) { badS = true; } }
      const bk = valOf(r, 'book');
      if (bk && !finalTextOnly) { try { DP.readFinal(bk, 1); } catch (err) { badB = true; } }
      cellOf(r, 'sharp').classList.toggle('bad', badS);
      cellOf(r, 'book').classList.toggle('bad', badB);
    });
    fromLink = false;
    recalc();
  }
  // The text boxes -> rows (switching to the table, a pasted link, a fix button)
  function textToTable() {
    // Back from Text with nothing changed there: the rows as they were (blank book odds and all)
    const w = tableWrote;
    if (w && w.leg === $('legBox').value && w.fin === $('finalBox').value && w.voids === $('voidBox').value) {
      finalTextOnly = '';
      $('parlayBox').value = w.pp;
      $('ppOn').checked = w.ppOn;
      $('ppOn').disabled = false;
      $('parlayBox').disabled = !w.ppOn;
      $('ltRows').textContent = '';
      w.data.forEach((d) => $('ltRows').appendChild(makeRow(d, false)));
      ensureGhost();
      $('ltNote').hidden = true;
      tableToTextQuiet();
      return;
    }
    const t = $('legBox').value;
    let lines = [];
    try { lines = DP.legLines(t); } catch (e) { lines = []; }
    let rows = lines.map((x) => ({ sharp: x.code, name: x.name, n: x.n }));
    // All on one line (a CNO link, a plain comma list): a row per leg. With more lines, a line is a
    // row, so "-110/-110, hit(98%)" on its own line stays one row.
    if (lines.length === 1 && lines[0].n > 1) {
      try {
        const items = DP.readLegs(t).items;
        if (items.length === lines[0].n) rows = items.map((it) => ({ sharp: it.raw.trim(), name: it.name || '', n: 1 }));
      } catch (e) { /* keep the line as one row */ }
    }
    const nItems = rows.reduce((a, d) => a + d.n, 0);
    // Book prices: one per row, one per leg (then each leg gets its own row), one for the parlay,
    // or text-only
    const fin = $('finalBox').value.trim();
    finalTextOnly = '';
    $('parlayBox').value = '';
    $('ppOn').checked = false;
    if (fin) {
      if (!isPlainFinal(fin)) finalTextOnly = 'Book odds use text-only syntax (a payout table, ^^ or ||): edit them in Text.';
      else {
        const list = DP.splitTop(DP.stripComments(fin, ','), ',').map((x) => x.trim()).filter(Boolean);
        const blank = (b) => (/^1(\.0*)?\s*x$/i.test(b) ? '' : b);
        if (list.length === rows.length && rows.length > 1) list.forEach((b, i) => { rows[i].book = blank(b); });
        else if (list.length === nItems && nItems !== rows.length) {
          // One price per leg on fewer lines: a row per leg so every price has a home
          let items = [];
          try { items = DP.readLegs(t).items; } catch (e) { items = []; }
          if (items.length === nItems) rows = items.map((it, i) => ({ sharp: it.raw.trim(), name: it.name || '', n: 1, book: blank(list[i]) }));
          else finalTextOnly = `Book odds has ${list.length} prices for ${rows.length} rows: fix them in Text.`;
        } else if (list.length === 1 && rows.length === 1) rows[0].book = blank(list[0]);
        else if (list.length === 1) { $('parlayBox').value = list[0]; $('ppOn').checked = true; }
        else finalTextOnly = `Book odds has ${list.length} prices for ${rows.length} rows: fix them in Text, or clear them to enter one per row here.`;
      }
    }
    // Voids: "2: 23%" names a leg; it goes on the row holding that leg (a single bet can leave out the leg)
    const vt = $('voidBox').value.trim();
    if (vt) {
      const starts = [];
      rows.reduce((a, d) => { starts.push(a); return a + d.n; }, 0);
      for (const part of vt.split(/[;,\n]/).map((x) => x.trim()).filter(Boolean)) {
        const m = part.match(/^(\d+)\s*:\s*(.+)$/);
        const leg = m ? +m[1] - 1 : (nItems === 1 ? 0 : -1);
        if (leg < 0) continue;
        let row = -1;
        starts.forEach((st, k) => { if (leg >= st) row = k; });
        if (row >= 0 && rows[row]) rows[row].void = (m ? m[2] : part).trim();
      }
    }
    $('ltRows').textContent = '';
    rows.forEach((d) => $('ltRows').appendChild(makeRow(d, false)));
    ensureGhost();
    $('ltNote').textContent = finalTextOnly;
    $('ltNote').hidden = !finalTextOnly;
    $('ppOn').disabled = !!finalTextOnly;
    $('parlayBox').disabled = !!finalTextOnly || !$('ppOn').checked;
    tableWrote = null;
    tableToTextQuiet();
  }
  // Mark bad cells without rewriting the text (right after building the rows)
  function tableToTextQuiet() {
    rowEls().forEach((r) => {
      const sh = valOf(r, 'sharp');
      let badS = false;
      if (sh) { try { DP.readLegs(sh); } catch (e) { badS = true; } }
      cellOf(r, 'sharp').classList.toggle('bad', badS);
    });
  }
  function setMode(m, save) {
    if (m === 'table' && $('promoSel').value === 'custom') { m = 'text'; if (save) msg('A custom payout table is typed in Book odds, so this stays in Text. Pick another promo to use the table.', false); }
    entryMode = m;
    const table = m === 'table';
    $('legTable').hidden = !table;
    $('legBox').hidden = table;
    $('finalWrap').hidden = table;
    $('betRow').classList.toggle('tablemode', table);
    voidPlaces();
    $('modeText').setAttribute('aria-pressed', String(!table));
    $('modeTable').setAttribute('aria-pressed', String(table));
    $('legCap').htmlFor = table ? '' : 'legBox';
    $('legCap').querySelector('.lc-long').textContent = table ? 'Legs' : 'Sharp leg odds';
    $('legNote').hidden = table || singleOn;
    syncLegCap2();
    if (table) textToTable();
    drawRowReads();
  }
  // ---------- single entry ----------
  // The legs' own caption, under the single box while it's on
  function syncLegCap2() {
    const table = entryMode === 'table';
    $('legCap2').htmlFor = table ? '' : 'legBox';
    $('legCap2').querySelector('.lc-long').textContent = table ? 'Legs' : 'Sharp leg odds';
    $('legNote2').hidden = table;
  }
  function applySingle(on) {
    singleOn = !!on;
    $('singleOn').checked = singleOn;
    $('singleBox').hidden = !singleOn;
    $('singleCap').hidden = !singleOn;
    $('singleNote').hidden = !singleOn;
    $('legCap').hidden = singleOn;
    $('legNote').hidden = singleOn || entryMode === 'table';
    $('legCap2Wrap').hidden = !singleOn;
    syncLegCap2();
  }
  // "s: -110/-110,-120/100; b: -108,-107": s and b in either order and any case, split at a ; or a new
  // line before the next s: / b:. No markers: it's all sharp odds. No b: = no book odds.
  function parseSingle(t) {
    const text = String(t || '');
    const re = /(^|[;\n])\s*([sb])\s*:/gi;
    const marks = [];
    let m;
    while ((m = re.exec(text))) marks.push({ k: m[2].toLowerCase(), at: m.index + m[1].length, body: re.lastIndex });
    const tidy = (x) => x.replace(/^[\s;,]+|[\s;,]+$/g, '');
    if (!marks.length) return { s: tidy(text), b: '' };
    const out = { s: '', b: '' };
    marks.forEach((mk, i) => {
      const end = i + 1 < marks.length ? marks[i + 1].at : text.length;
      const part = tidy(text.slice(mk.body, end));
      out[mk.k] = out[mk.k] ? `${out[mk.k]}, ${part}` : part;
    });
    return out;
  }
  function onSingleInput() {
    const p = parseSingle($('singleBox').value);
    $('legBox').value = p.s;
    $('finalBox').value = p.b;
    tableWrote = null;
    $('legBox').dispatchEvent(new Event('input'));
    $('finalBox').dispatchEvent(new Event('input'));
    if (entryMode === 'table') { textToTable(); recalc(); }
  }
  // Turning it on with odds already in: start the single box from them (when they fit on one line each)
  function singleFromBoxes() {
    const s = $('legBox').value.trim(), b = $('finalBox').value.trim();
    if (!s || /\/\//.test(s) || $('singleBox').value.trim()) return;
    const one = (x) => x.split(/\n+/).map((y) => y.trim()).filter(Boolean).join(', ');
    $('singleBox').value = `s: ${one(s)}${b && isPlainFinal(b) ? `; b: ${one(b)}` : ''}`;
  }
  // Each row's fair odds (the method picked below) and vig, after every calculation
  // ---------- each leg on its own, before any promo ----------
  // A group of legs (a row of the table, or a line of the text: "-110/-110, hit(98%)" is one): its
  // fair chance under the method picked below, its own book price, vig, void chance, and the EV of
  // betting it alone at that price (a void returns the stake). Boosts, rewards and surges aren't in it.
  function groupStats(first, k) {
    if (!last) return null;
    const sel = last.rows.find((x) => x.key === selected) || last.rows[0];
    const its = last.items.slice(first, first + k);
    if (!its.length) return null;
    const out = { first, k, items: its, name: its.map((it) => it.name).filter(Boolean).join(' · ') };
    out.p = sel && sel.ok && sel.r.per[first] !== undefined ? sel.r.per.slice(first, first + k).reduce((a, b) => a * b, 1) : NaN;
    const js = [].concat(...its.map((it) => DP.itemJuice(it))).filter((x) => x !== null);
    out.vig = js.length ? js.reduce((a, b) => a + b, 0) : null;
    out.negJuice = js.some((x) => x < -1e-9);
    const ld = last.final && last.final.legDecs;
    if (ld && ld.length === last.items.length) {
      const d = ld.slice(first, first + k).reduce((a, b) => a * b, 1);
      out.book = d > 1 + 1e-9 ? d : null; // only "1x": no price of its own
    } else out.book = null;
    const vd = last.vd;
    const vi = vd && vd.active ? vd.voids.findIndex((v) => v.i >= first && v.i < first + k) : -1;
    out.q = vi < 0 ? 0 : (sel && sel.r.voidInfo && isFinite(sel.r.voidInfo.qs[vi]) ? sel.r.voidInfo.qs[vi] : voidQ(vd.voids[vi]));
    out.half = vi < 0 ? null : vd.voids[vi].half || null;
    // A quarter line landing on the number pays half (x0.5) or half-wins (x(odds + 1) / 2) instead
    const hm = out.half && out.book ? (out.half === 'win' ? (out.book + 1) / 2 : 0.5) : 1;
    out.ev = out.book && isFinite(out.p) ? (1 - out.q) * (out.p * out.book - 1) + out.q * (hm - 1) : null;
    if (sel && sel.key === 'mixed') out.method = [...new Set(its.map((it, j) => (pins[first + j] ? METHOD_NAME[pins[first + j]] : 'Worst-case')))].join(', ');
    return out;
  }
  // EV as a chip: pale to strong green for +EV, red for -EV (full colour at 15% either way)
  function evChip(ev) {
    const c = document.createElement('span');
    c.className = 'evchip';
    c.textContent = signedPct1(ev);
    const a = Math.min(1, Math.abs(ev) / 0.15);
    if (Math.abs(ev) < 5e-4) c.classList.add('zero');
    else if (ev > 0) { c.style.background = `rgba(22,163,74,${0.12 + 0.5 * a})`; c.style.color = a > 0.55 ? '#fff' : '#14532d'; }
    else { c.style.background = `rgba(220,38,38,${0.12 + 0.5 * a})`; c.style.color = a > 0.55 ? '#fff' : '#7f1d1d'; }
    return c;
  }
  // The legs as the line note's little table: rows by line (all on one line: a row per leg)
  function legGroups() {
    if (!last) return [];
    let lines = [];
    try { lines = DP.legLines($('legBox').value); } catch (e) { lines = []; }
    const counts = lines.length === 1 && lines[0].n > 1 ? new Array(lines[0].n).fill(1) : lines.map((x) => x.n);
    if (counts.reduce((a, b) => a + b, 0) !== last.items.length) return last.items.map((it, i) => groupStats(i, 1));
    let at = 0;
    return counts.map((k) => { const g = groupStats(at, k); at += k; return g; }).filter(Boolean);
  }
  function drawLegMini() {
    const box = $('legMini');
    box.textContent = '';
    const gs = last && last.hasBet !== undefined ? legGroups() : [];
    if (!gs.length) { box.hidden = true; return; }
    const mixed = gs.some((g) => g.method);
    const anyVoid = gs.some((g) => g.q > 0);
    const tbl = document.createElement('table');
    const hr = tbl.createTHead().insertRow();
    ['Leg', 'Book', 'Fair', ...(mixed ? ['Method'] : []), 'Vig', ...(anyVoid ? ['Void'] : []), 'EV'].forEach((h) => { const th = document.createElement('th'); th.textContent = h; hr.appendChild(th); });
    const tb = tbl.createTBody();
    gs.forEach((g, i) => {
      const tr = tb.insertRow();
      tr.title = g.items.map((it) => DP.describe(it)).join('; ');
      const td = (t, cls) => { const c = tr.insertCell(); c.textContent = t; if (cls) c.className = cls; return c; };
      td(`${i + 1}${g.name ? ` ${g.name}` : ''}`, 'lm-leg');
      td(g.book ? decAm(g.book) : '—');
      td(isFinite(g.p) ? am(g.p) : '—');
      if (mixed) td(g.method || '');
      td(g.vig === null ? '—' : `${(g.vig * 100).toFixed(1)}%`, g.negJuice ? 'lm-neg' : '');
      if (anyVoid) { const c = td(g.q > 0 ? `${g.half ? '\u00bd ' : ''}${pctShort(g.q)}` : '—'); if (g.half && c) c.title = `Quarter line: lands on the whole number ${pctShort(g.q)} of the time (half-${g.half})`; }
      const evc = tr.insertCell();
      if (g.ev !== null) evc.appendChild(evChip(g.ev)); else evc.textContent = '—';
    });
    const cap = document.createElement('div');
    cap.className = 'lm-cap';
    cap.textContent = 'Each leg on its own at its book price, before any promo';
    box.append(tbl, cap);
    box.hidden = false;
  }

  function drawRowReads() {
    if (entryMode !== 'table') return;
    const rows = realRows().filter((r) => valOf(r, 'sharp'));
    const sel = last && (last.rows.find((x) => x.key === selected) || last.rows[0]);
    let at = 0;
    rows.forEach((r) => {
      const el = r.querySelector('.lt-read');
      el.textContent = ''; el.classList.remove('neg'); el.title = '';
      const k = legCount(valOf(r, 'sharp'));
      const its = last ? last.items.slice(at, at + k) : [];
      const first = at;
      at += k;
      if (!its.length) return;
      // EV (this row alone at its book price, before any promo), its fair odds (a row with a dummy
      // hit(): together) and vig
      const g = groupStats(first, k);
      const bits = [];
      if (g && isFinite(g.p)) bits.push(`FV ${am(g.p)}`);
      if (g && g.vig !== null) bits.push(`vig ${(g.vig * 100).toFixed(1)}%`);
      if (!valOf(r, 'book') && !($('ppOn').checked && $('parlayBox').value.trim()) && rows.some((x) => valOf(x, 'book'))) bits.push('no price');
      const chip = g && g.ev !== null && !($('ppOn').checked && $('parlayBox').value.trim()) ? evChip(g.ev) : null;
      if (chip) el.appendChild(chip);
      if (bits.length) el.appendChild(document.createTextNode(`${chip ? ' \u00b7 ' : ''}${bits.join(' \u00b7 ')}`));
      el.title = `${k > 1 ? `${k} legs in this row. ` : ''}EV: this row alone at its book odds, before any promo${g && g.q > 0 ? ' (counting its void)' : ''}.`;
      if (g && g.negJuice) { el.classList.add('neg'); el.title = 'Negative juice: check the odds'; }
    });
    realRows().filter((r) => !valOf(r, 'sharp')).forEach((r) => { r.querySelector('.lt-read').textContent = ''; });
  }


  // ---------- popups: What you can type, Book size, Custom worst-case ----------
  let popOpen = null, popFrom = null;
  // An open popup is one step in the page's history, so the phone's Back button (and the ← bar)
  // closes it instead of leaving the page
  let popPushed = false;
  const narrow = () => window.matchMedia('(max-width: 760px)').matches;
  function openPop(id) {
    if (popOpen) { popOpen.hidden = true; } else { popFrom = document.activeElement; }
    popOpen = $(id);
    $('popBg').hidden = false; popOpen.hidden = false;
    popOpen.scrollTop = 0;
    // Help: sections start closed on a phone, open on a computer
    if (id === 'helpPop') popOpen.querySelectorAll('details.hsec').forEach((d) => { d.open = !narrow(); });
    if (!popPushed) { try { history.pushState({ nslPop: 1 }, ''); popPushed = true; } catch (e) { /* ignore */ } }
    const f = popOpen.querySelector('input, select, button.primary') || popOpen.querySelector('.popx');
    if (f && !(id === 'helpPop' && narrow())) f.focus();
  }
  function closePop(fromHistory) {
    if (!popOpen) return;
    popOpen.hidden = true; $('popBg').hidden = true;
    popOpen = null;
    if (popPushed) { popPushed = false; if (fromHistory !== true) { try { history.back(); } catch (e) { /* ignore */ } } }
    if (popFrom && popFrom.focus) popFrom.focus();
  }
  window.addEventListener('popstate', () => { if (popOpen) { popPushed = false; closePop(true); } });
  // Book size
  function drawBookBtn() { $('bookBtn').classList.toggle('on', !!bookSize); }
  function openBook() {
    const k = kellyNow();
    $('bkBank').value = k.bankroll > 0 ? String(Math.round(k.bankroll * 100) / 100) : '';
    const opts = Array.from($('bkMult').options).map((o) => +o.value);
    const near = opts.reduce((a, b) => (Math.abs(b - k.mult) < Math.abs(a - k.mult) ? b : a), opts[0]);
    $('bkMult').value = String(near);
    $('bkFrom').textContent = bookSize
      ? `Saved here. CNO’s Settings say ${kellySet.bankroll > 0 ? money(kellySet.bankroll) : 'no bankroll'} at ${multName(kellySet.mult)} Kelly.`
      : (kellySet.bankroll > 0 ? 'Now from CNO’s Settings page. Save to use your own here.' : 'No bankroll on CNO’s Settings page yet.');
    openPop('bookPop');
  }
  function saveBook() {
    const raw = $('bkBank').value.replace(/[$,\s]/g, '');
    const bank = raw ? DP.calc(raw) : NaN;
    if (!(bank > 0)) { $('bkFrom').textContent = 'Enter a bankroll above 0.'; $('bkBank').focus(); return; }
    bookSize = { bankroll: bank, mult: +$('bkMult').value };
    try { chrome.storage.local.set({ [BOOK_KEY]: bookSize }); } catch (e) { /* ignore */ }
    drawBookBtn(); closePop(); drawKpis();
  }
  function resetBook() {
    bookSize = null;
    try { chrome.storage.local.remove(BOOK_KEY); } catch (e) { /* ignore */ }
    drawBookBtn(); closePop(); drawKpis();
  }
  // Custom worst-case
  function drawWcBtn() { $('wcBtn').classList.toggle('on', customOn()); }
  function drawWcPop() {
    const grid = $('wcGrid');
    const set = customUse && customUse.length ? customUse : DP.CNO_METHODS;
    grid.textContent = '';
    ROWS.filter((r) => r[0] !== 'worst').forEach(([key, name]) => {
      const l = document.createElement('label');
      if (DP.CNO_METHODS.includes(key)) l.className = 'big4';
      const cb = document.createElement('input');
      cb.type = 'checkbox'; cb.value = key; cb.checked = set.includes(key);
      cb.addEventListener('change', () => {
        const now = Array.from(grid.querySelectorAll('input:checked')).map((x) => x.value);
        if (!now.length) { cb.checked = true; wcWarn('Keep at least one method.'); return; }
        customUse = now;
        try { chrome.storage.local.set({ [WC_KEY]: customUse }); } catch (e) { /* ignore */ }
        wcWarn();
        if (customOn()) selected = 'wcustom';
        drawWcBtn(); compute();
      });
      l.append(cb, document.createTextNode(` ${name}`));
      grid.appendChild(l);
    });
    wcWarn();
  }
  function wcWarn(msg) {
    const el = $('wcWarn');
    const set = customUse && customUse.length ? customUse : DP.CNO_METHODS;
    const left = DP.CNO_METHODS.filter((m) => !set.includes(m)).map((m) => METHOD_NAME[m]);
    el.textContent = msg || (left.length ? `Custom leaves out ${left.join(', ')}, so it can show a higher EV than Traditional: it’s less cautious, not safer.` : '');
    el.hidden = !el.textContent;
  }
  function resetWc() {
    customUse = null;
    try { chrome.storage.local.remove(WC_KEY); } catch (e) { /* ignore */ }
    if (selected === 'wcustom') selected = 'worst';
    drawWcBtn(); drawWcPop(); compute();
  }

  // ---------- start-up ----------
  function qget(name) {
    const m = location.search.match(new RegExp('[?&]' + name + '=([^&#]*)', 'i'));
    if (!m) return '';
    let v;
    // A typed link can hold a bare "%" (9%,2): decode every escape that reads, leave the rest as typed
    const raw = m[1].replace(/\+/g, '%20');
    try { v = decodeURIComponent(raw); } catch (e) {
      v = raw.replace(/(%[0-9a-f]{2})+/gi, (run) => { try { return decodeURIComponent(run); } catch (e2) { return run; } });
    }
    return v.replace(/_PCT_/g, '%');
  }
  document.addEventListener('DOMContentLoaded', () => {
    // Your Little Helper settings (Discord channel) for Copy for Discord
    try { if (typeof refreshUserSettings === 'function') refreshUserSettings(drawCopyButton); } catch (e) { /* ignore */ }
    try {
      chrome.storage.local.get({ cno_promo_defaults: {}, cno_site_defaults_cache: null, sharpShowBetSize: true, nslOpenEntry: 'table', nslOpenMode: 'simple', nslPostEmoji: true, [WC_KEY]: null, [BOOK_KEY]: null, [SINGLE_KEY]: false }, (d) => {
        applySingle(!!(d && d[SINGLE_KEY]));
        postEmoji = !(d && d.nslPostEmoji === false);
        $('postEmoji').checked = postEmoji;
        if (d && Array.isArray(d[WC_KEY]) && !urlWc) customUse = d[WC_KEY].filter((m) => METHOD_NAME[m] && m !== 'worst');
        if (d && d[BOOK_KEY] && d[BOOK_KEY].bankroll > 0) bookSize = d[BOOK_KEY];
        drawWcBtn(); drawBookBtn();
        // How it opens (Settings > Devigger for bet links), unless the address says
        if (!urlEntry) setMode(d && d.nslOpenEntry === 'text' ? 'text' : 'table', false);
        if (!urlMode && d && d.nslOpenMode === 'adv' && !advOpen) setAdv(true);
        promoDefaults = (d && d.cno_promo_defaults) || {};
        const v = d && d.cno_site_defaults_cache && d.cno_site_defaults_cache.values;
        const num = (x) => (typeof cnoSharpNumber === 'function' ? cnoSharpNumber(x) : parseFloat(x));
        if (v) {
          const mult = num(v.TextBoxKellyMultiplier), bank = num(v.TextBoxKellyBankroll);
          kellySet = { mult: mult > 0 ? mult : 0.25, bankroll: bank > 0 ? bank : null };
        }
        showSize = !d || d.sharpShowBetSize !== false;
        promoUi();
        recalc();
      });
    } catch (e) { /* ignore */ }
    drawCopyButton();
    const leg = $('legBox');
    leg.addEventListener('input', () => {
      if (!unpack(leg.value)) { msg('', false); fromLink = false; } else autoAdv();
      recalc();
    });
    ['corrBox', 'promoBox'].forEach((id) => $(id).addEventListener('input', recalc));
    $('singleBox').addEventListener('input', onSingleInput);
    $('singleOn').addEventListener('change', () => {
      const on = $('singleOn').checked;
      if (on) singleFromBoxes();
      applySingle(on);
      try { chrome.storage.local.set({ [SINGLE_KEY]: on }); } catch (e) { /* ignore */ }
      if (on) $('singleBox').focus();
    });
    // Typing CNO's payout format in Book odds switches the dropdown to Custom
    $('finalBox').addEventListener('input', () => {
      growFinal();
      if (!isPlainFinal($('finalBox').value) && $('finalBox').value.trim() && $('promoSel').value !== 'custom') { $('promoSel').value = 'custom'; promoUi(); }
      recalc();
    });
    $('promoSel').addEventListener('change', () => {
      const k = $('promoSel').value;
      // A custom payout table is typed in Book odds, so that's Text mode
      if (k === 'custom' && entryMode === 'table') { setMode('text', false); msg('Custom payout tables are typed in Book odds, so this switched to Text.', false); }
      // Leaving Custom with one of our payout tables typed: back to plain prices
      if (k !== 'custom' && !isPlainFinal($('finalBox').value)) {
        const m = $('finalBox').value.trim().match(/^#=\s*([^;]+?)\s*;/);
        if (m) { $('finalBox').value = m[1]; growFinal(); }
      }
      $('promoBox').value = '';
      promoUi();
      recalc();
      if (PROMO[k].label) $('promoBox').focus();
    });
    ['voidBox', 'promoVoidBox'].forEach((id) => $(id).addEventListener('input', recalc));
    ['promoBack', 'playKeep'].forEach((id) => $(id).addEventListener('change', recalc));
    [['ruleStays', 'stays'], ['ruleLost', 'lost'], ['ruleMin', 'min']].forEach(([id, k]) => $(id).addEventListener('click', () => { setRule(k); recalc(); }));
    ['minLegs', 'minOdds'].forEach((id) => $(id).addEventListener('input', recalc));
    $('modeSimple').addEventListener('click', () => setAdv(false));
    $('advHead').addEventListener('click', () => setAdvBody($('advBody').hidden));
    $('modeAdv').addEventListener('click', () => setAdv(true));
    ['corrBox', 'voidBox', 'promoVoidBox'].forEach((id) => $(id).addEventListener('input', drawAdvSum));
    $('ppOn').addEventListener('change', () => {
      $('parlayBox').disabled = !$('ppOn').checked;
      if ($('ppOn').checked) $('parlayBox').focus();
      tableToText();
    });
    $('pinClear').addEventListener('click', () => { pins = {}; if (selected === 'mixed') selected = 'worst'; compute(); });
    $('qrBtn').addEventListener('click', openQr);
    $('modeText').addEventListener('click', () => setMode('text', true));
    $('modeTable').addEventListener('click', () => { setMode('table', true); const c = document.querySelector('#ltRows .lt-sharp'); if (c) c.focus(); });
    $('parlayBox').addEventListener('input', () => tableToText());
    $('helpBtn').addEventListener('click', () => openPop('helpPop'));
    // Clear all: the odds, promo and Advanced boxes (the modes and your settings stay), with an Undo
    $('clearAll').addEventListener('click', () => {
      const ids = ['singleBox', 'legBox', 'finalBox', 'promoBox', 'corrBox', 'voidBox', 'promoVoidBox', 'parlayBox', 'minLegs', 'minOdds'];
      const was = { vals: ids.map((id) => $(id).value), promo: $('promoSel').value, rule: voidRule, back: $('promoBack').checked, keep: $('playKeep').checked, ppOn: $('ppOn').checked, pins: Object.assign({}, pins), selected };
      if (!ids.some((id) => $(id).value.trim()) && was.promo === 'none' && !Object.keys(pins).length) return;
      const put = (v) => {
        ids.forEach((id, k) => { $(id).value = v.vals[k]; });
        $('promoSel').value = v.promo; setRule(v.rule); $('promoBack').checked = v.back; $('playKeep').checked = v.keep;
        $('ppOn').checked = v.ppOn; $('parlayBox').disabled = !v.ppOn;
        pins = Object.assign({}, v.pins); selected = v.selected;
        tableWrote = null; fromLink = false;
        growFinal(); promoUi(); drawAdvSum();
        if (entryMode === 'table') textToTable();
        compute();
      };
      put({ vals: ids.map(() => ''), promo: 'none', vk: true, keep: false, ppOn: false, pins: {}, selected: 'worst' });
      msg('Cleared.', false);
      const u = document.createElement('button');
      u.type = 'button'; u.className = 'undo'; u.textContent = 'Undo';
      u.addEventListener('click', () => { put(was); msg('', false); });
      $('loadMsg').appendChild(u);
    });
    // Shortcuts: Ctrl+Alt+T Text/Table, Ctrl+Alt+S Simple/Advanced, Ctrl+Alt+C Clear all (Mac: Cmd+Option or Ctrl+Option)
    const IS_MAC = /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || '');
    const keyName = (k) => (IS_MAC ? `⌘⌥${k}` : `Ctrl+Alt+${k}`);
    $('clearAll').title = `Clear all: the odds, promo and Advanced boxes (${keyName('C')})`;
    $('modeText').title = `Text or Table (${keyName('T')})`;
    $('modeTable').title = `Text or Table (${keyName('T')})`;
    $('modeSimple').title = `Simple or Advanced (${keyName('S')})`;
    $('modeAdv').title = `Voids, correlation, the promo’s own void chance and per-leg methods (${keyName('S')})`;
    document.addEventListener('keydown', (e) => {
      if (!e.altKey || !(e.ctrlKey || (IS_MAC && e.metaKey)) || e.shiftKey || popOpen) return;
      if (e.code === 'KeyT') { e.preventDefault(); setMode(entryMode === 'table' ? 'text' : 'table', true); }
      else if (e.code === 'KeyS') { e.preventDefault(); setAdv(!advOpen); }
      else if (e.code === 'KeyC') { e.preventDefault(); $('clearAll').click(); }
    });
    $('bookBtn').addEventListener('click', openBook);
    $('bkSave').addEventListener('click', saveBook);
    $('bkBank').addEventListener('keydown', (e) => { if (e.key === 'Enter') saveBook(); });
    $('bkReset').addEventListener('click', resetBook);
    $('wcBtn').addEventListener('click', () => { drawWcPop(); openPop('wcPop'); });
    $('wcDone').addEventListener('click', closePop);
    $('wcReset').addEventListener('click', resetWc);
    $('popBg').addEventListener('click', closePop);
    document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closePop));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && popOpen) closePop(); });
    $('kEye').addEventListener('click', () => {
      showSize = !showSize;
      try { chrome.storage.local.set({ sharpShowBetSize: showSize }); } catch (e) { /* ignore */ }
      drawKpis();
    });
    $('copyFull').addEventListener('click', () => doCopy($('copyFull'), false));
    $('copyMini').addEventListener('click', () => doCopy($('copyMini'), true));
    $('postEmoji').addEventListener('change', () => {
      postEmoji = $('postEmoji').checked;
      try { chrome.storage.local.set({ nslPostEmoji: postEmoji }); } catch (e) { /* ignore */ }
    });
    $('copyLink').addEventListener('click', () => {
      const b = $('copyLink');
      if (!$('legBox').value.trim()) { msg('Add the sharp leg odds first.', true); return; }
      const done = (ok) => { b.textContent = ok ? 'Copied \u2713' : 'Copy failed'; setTimeout(() => { b.textContent = 'Copy link'; }, 1600); };
      try { navigator.clipboard.writeText(nslUrl()).then(() => done(true), () => done(false)); } catch (e) { done(false); }
    });
    try { if (typeof cnoDiscordCopyHold === 'function') { cnoDiscordCopyHold($('copyFull')); cnoDiscordCopyHold($('copyMini')); } } catch (e) { /* ignore */ }
    $('openCno').addEventListener('click', () => {
      if (!$('legBox').value.trim()) { msg('Add the sharp leg odds first.', true); return; }
      let L = null;
      try { L = DP.readLegs($('legBox').value); } catch (e) { /* ignore */ }
      drawSendNote(true);
      window.open(cnoUrl(L), '_blank', 'noopener');
    });
    // ---- The address: a whole calculation ----
    // NSL's own. Copy link / QR / Discord use the short names (in brackets): l b p a o c v q k ml mo r pb x m w e,
    // with o=a|s (Advanced/Simple), e=t|x (Table/Text) and method letters (m a p s or pr js g bb, cw, mx).
    // Long names:
    //   legs, book            the Sharp leg odds and Book odds boxes, as typed (names after //)
    //   promo, amt            the promo (none boost full surge risk betget winget insure free custom) and its amount
    //   mode=adv              Advanced on (simple: off); corr, voids, pvoid: its boxes
    //   vkill=0|m             a leg void: the promo stays (0) or is lost below minimums (m); missing = lost
    //   minlegs, minodds      those minimums (ml, mo)
    //   keep=1, pback=1       "reward still paid" / "promo comes back" if the whole bet voids (r, pb)
    //   pins=1:shin,3:power   per-leg methods (leg numbers from 1)
    //   method                the selected method: worst, wcustom, mixed, or a method (or its letter)
    //   wc=m,a,p,s,jsd        a custom worst-case, for this visit (your saved one is left as is)
    //   entry=text|table      Text or Table entry
    // Also CNO's Devigger parameters (LegOdds, FinalOdds, Correlation_Bool/_Text, Boost_Bool/_Text/_Type,
    // DevigMethod), and the older ?odds=-1000/+650&bet=-850.
    const q2 = (long, short) => qget(long) || qget(short); // the long name or the short one
    const legsQ = q2('legs', 'l');
    const lo = qget('LegOdds') || qget('odds');
    if (legsQ) {
      leg.value = legsQ.trim();
      $('finalBox').value = q2('book', 'b').trim();
      growFinal();
      const pk = q2('promo', 'p').toLowerCase();
      $('promoSel').value = PROMO[pk] ? pk : 'none';
      $('promoBox').value = q2('amt', 'a').trim();
      $('corrBox').value = q2('corr', 'c').trim();
    } else if (lo) {
      leg.value = lo.trim();
      if (qget('Correlation_Bool') === '1') $('corrBox').value = qget('Correlation_Text').trim();
      else if (qget('cr')) $('corrBox').value = qget('cr').trim();
      setFromCno((qget('FinalOdds') || qget('bet')).trim(), qget('Boost_Bool') === '1' ? qget('Boost_Text') : (qget('bo') || qget('Boost')), qget('Boost_Type') || (qget('bf') === '1' ? '1' : ''));
      // A free bet (the extension's links: CNO's Devigger format has no way to say it)
      if (q2('promo', 'p').toLowerCase() === 'free') { $('promoSel').value = 'free'; $('promoBox').value = ''; promoUi(); }
    }
    // Voids, in either kind of link (the EV Bet Slip adds them to CNO's Devigger parameters)
    if (legsQ || lo) {
      $('voidBox').value = q2('voids', 'v').trim();
      $('promoVoidBox').value = q2('pvoid', 'q').trim();
      // k: 0 = the promo stays, m = lost below the minimums (ml, mo), missing = lost (older links)
      const kq = q2('vkill', 'k').trim().toLowerCase();
      if (kq || (legsQ && /^a/i.test(q2('mode', 'o').trim()))) setRule(kq === '0' ? 'stays' : kq === 'm' ? 'min' : 'lost');
      $('minLegs').value = q2('minlegs', 'ml').trim();
      $('minOdds').value = q2('minodds', 'mo').trim();
      if (q2('pback', 'pb') === '1') $('promoBack').checked = true;
      if (q2('keep', 'r') === '1') $('playKeep').checked = true;
    }
    const wcQ = q2('wc', 'w').split(/[,\s]+/).map(methodFromUrl).filter((m) => m && METHOD_NAME[m] && m !== 'worst');
    if (wcQ.length) { customUse = [...new Set(wcQ)]; urlWc = true; drawWcBtn(); }
    q2('pins', 'x').split(',').forEach((x) => {
      const m = x.match(/^\s*(\d+)\s*:\s*(\S+)\s*$/);
      const k = m && methodFromUrl(m[2]);
      if (m && k && METHOD_NAME[k] && k !== 'worst') pins[+m[1] - 1] = k;
    });
    if (Object.keys(pins).length) { try { pinN = DP.readLegs(leg.value).items.length; } catch (e) { /* ignore */ } }
    const mq = methodFromUrl(qget('method') || qget('m') || qget('DevigMethod'));
    if (mq) selected = mq; else if (Object.keys(pins).length) selected = 'mixed';
    const eRaw = q2('entry', 'e').toLowerCase();
    const eq = eRaw === 't' ? 'table' : eRaw === 'x' ? 'text' : eRaw;
    if (eq === 'table' || eq === 'text') { urlEntry = true; setMode(eq, false); }
    promoUi();
    const oRaw = q2('mode', 'o').toLowerCase();
    const modeQ = oRaw === 'a' ? 'adv' : oRaw === 's' ? 'simple' : oRaw;
    urlMode = /^(adv|simple)/.test(modeQ);
    setAdv(/^adv/.test(modeQ) ? true : /^simple/.test(modeQ) ? false
      : !!($('corrBox').value.trim() || $('voidBox').value.trim() || $('promoVoidBox').value.trim() || Object.keys(pins).length));
    compute();
  });
})();

