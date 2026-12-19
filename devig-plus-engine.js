// ====================================================
// DEVIG+ ENGINE: reads CNO Devigger text (Leg Odds, Final Odds, Correlation, Boost) and works out
// every method's fair chance, EV, Kelly and FB. No page code here (devig-plus-page.js draws it).
// Follows CNO's Devigger, checked against its answers (Dec 2026):
// - Leg Odds: legs split by ","; sides by "/", your side first; "^" joins sides you'd win on;
//   "^^" joins legs where only one can win (chances add), "||" legs where either is enough
//   (1 - both lose). One price = already fair. AVG/MED/MIN/MAX(), AVGb/MEDb/MINb/MAXb() (with "x"
//   for a missing side and "Name:" labels), HIT(math). Juice for a one-sided line: +285/15%,
//   10%/+285, +285/[-116/-106] (that market's juice), -270/[-135=-110/-110] (the alt line's juice,
//   per method), +600/% (CNO's estimate from its historical table, copied Dec 2026). Comments:
//   "//" to the end of a line and /* ... */.
// - Correlation: "0.2" (all legs), "2=0.2" (the next 2 legs), "+300=+125,+150" (from a same game
//   parlay's price and its legs' one-sided prices), "124/525/900/118=-120/-105,100/-125" (from every
//   combination of the SGP and both sides of each leg, per method); several split by ";".
//   CNO's model: P = P0 + r(min p - P0) for r >= 0, P = P0 + r(P0 - max(0, sum p - (n-1))) for r < 0,
//   P0 = the legs multiplied. r from prices is the same formula backwards.
// - Final Odds: one price per leg (multiplied) or one for all; "k=odds" / "k=2x" payout tables
//   ("#" = all legs), "r=" (paid on a loss), "w=" (extra on a win), "n=" (paid either way), values
//   with math ($25/$50*70%); "a^^b" / "a||b" prices for "^^" / "||" legs (equal stakes).
// - Kelly and FB as CNO: EV / (equivalent odds - 1), equivalent odds = (1 + EV) / P.
// ====================================================
const DP_JUICE_TABLE = '-10000:4.89,-9750:4.93,-9500:4.96,-9250:5,-9000:5.04,-8750:5.09,-8500:5.13,-8250:5.18,-8000:5.23,-7750:5.28,-7500:5.34,-7250:5.37,-7000:5.4,-6750:5.43,-6500:5.47,-6250:5.5,-6000:5.54,-5750:5.58,-5500:5.63,-5250:5.68,-5000:5.74,-4750:5.93,-4500:6.15,-4250:6.38,-4000:6.65,-3750:6.68,-3500:6.71,-3250:6.74,-3000:6.77,-2950:6.77,-2900:6.76,-2850:6.75,-2800:6.74,-2750:6.73,-2700:6.72,-2650:6.71,-2600:6.7,-2550:6.69,-2500:6.68,-2450:6.71,-2400:6.74,-2350:6.76,-2300:6.79,-2250:6.82,-2200:6.86,-2150:6.89,-2100:6.93,-2050:6.96,-2000:7,-1950:6.99,-1900:6.98,-1850:6.97,-1800:6.96,-1750:6.95,-1700:6.94,-1650:6.97,-1600:7.01,-1550:7.05,-1500:7.09,-1450:7.11,-1400:7.13,-1350:7.12,-1300:7.11,-1250:7.09,-1200:7.08,-1150:7.07,-1100:7.05,-1050:7.1,-1000:7.15,-995:7.16,-990:7.16,-985:7.17,-980:7.17,-975:7.18,-970:7.18,-965:7.19,-960:7.19,-955:7.2,-950:7.21,-945:7.21,-940:7.22,-935:7.22,-930:7.23,-925:7.24,-920:7.24,-915:7.25,-910:7.25,-905:7.26,-900:7.27,-895:7.27,-890:7.28,-885:7.29,-880:7.29,-875:7.3,-870:7.31,-865:7.31,-860:7.32,-855:7.33,-850:7.33,-845:7.34,-840:7.35,-835:7.35,-830:7.36,-825:7.37,-820:7.38,-815:7.38,-810:7.39,-805:7.4,-800:7.4,-795:7.41,-790:7.42,-785:7.42,-780:7.43,-775:7.43,-770:7.44,-765:7.45,-760:7.45,-755:7.46,-750:7.47,-745:7.51,-740:7.55,-735:7.6,-730:7.64,-725:7.68,-720:7.73,-715:7.77,-710:7.82,-705:7.86,-700:7.91,-695:7.89,-690:7.87,-685:7.86,-680:7.84,-675:7.82,-670:7.8,-665:7.78,-660:7.76,-655:7.74,-650:7.72,-645:7.74,-640:7.76,-635:7.78,-630:7.81,-625:7.83,-620:7.85,-615:7.87,-610:7.89,-605:7.91,-600:7.94,-595:7.91,-590:7.88,-585:7.84,-580:7.81,-575:7.78,-570:7.74,-565:7.71,-560:7.68,-555:7.64,-550:7.61,-545:7.61,-540:7.61,-535:7.61,-530:7.61,-525:7.61,-520:7.61,-515:7.61,-510:7.61,-505:7.61,-500:7.61,-495:7.61,-490:7.61,-485:7.61,-480:7.61,-475:7.61,-470:7.64,-465:7.68,-460:7.72,-455:7.75,-450:7.79,-445:7.76,-440:7.72,-435:7.69,-430:7.65,-425:7.62,-420:7.62,-415:7.62,-410:7.63,-405:7.63,-400:7.64,-395:7.64,-390:7.64,-385:7.65,-380:7.65,-375:7.65,-370:7.66,-365:7.66,-360:7.66,-355:7.66,-350:7.67,-345:7.67,-340:7.67,-335:7.67,-330:7.68,-325:7.68,-320:7.68,-315:7.68,-310:7.68,-305:7.69,-300:7.69,-295:7.69,-290:7.69,-285:7.7,-280:7.72,-275:7.73,-270:7.74,-265:7.76,-260:7.77,-255:7.78,-250:7.79,-245:7.82,-240:7.85,-235:7.88,-230:7.91,-225:7.94,-220:7.97,-215:7.63,-210:8.06,-205:8.2,-200:8.33,-195:8.25,-190:8.17,-185:8.09,-180:8,-175:7.91,-170:7.82,-165:7.72,-160:8.05,-155:8,-150:7.95,-145:7.89,-140:7.84,-135:7.77,-130:7.74,-125:7.94,-120:7.94,-115:7.94,-110:7.94,-105:7.74,-100:7.81,100:7.81,105:7.91,110:7.99,115:8.05,120:7.72,125:7.9,130:8.07,135:8.21,140:8.33,145:8.16,150:8.04,155:7.96,160:7.21,165:7.42,170:7.62,175:7.79,180:7.78,185:7.76,190:7.74,195:7.72,200:7.69,205:7.71,210:7.73,215:7.74,220:7.75,225:7.75,230:7.75,235:7.75,240:7.74,245:7.73,250:7.72,255:7.7,260:7.68,265:7.66,270:7.64,275:7.62,280:7.71,285:7.79,290:7.73,295:7.67,300:7.61,305:7.61,310:7.62,315:7.62,320:7.62,325:7.62,330:7.61,335:7.61,340:7.72,345:7.83,350:7.93,355:7.89,360:7.85,365:7.81,370:7.76,375:7.72,380:7.79,385:7.85,390:7.91,395:7.83,400:7.75,405:7.68,410:7.61,415:7.54,420:7.47,425:7.45,430:7.44,435:7.42,440:7.41,445:7.4,450:7.39,455:7.38,460:7.36,465:7.35,470:7.34,475:7.32,480:7.31,485:7.29,490:7.27,495:7.26,500:7.24,505:7.22,510:7.2,515:7.19,520:7.17,525:7.15,530:7.13,535:7.11,540:7.09,545:7.07,550:7.05,555:7.06,560:7.07,565:7.08,570:7.09,575:7.1,580:7.1,585:7.11,590:7.11,595:7.12,600:7.12,605:7.12,610:7.13,615:7.13,620:7.13,625:7.13,630:7.12,635:7.11,640:7.1,645:7.09,650:7.08,655:7.07,660:7.06,665:7.04,670:7.03,675:7.02,680:7,685:6.99,690:6.97,695:6.96,700:6.95,705:6.95,710:6.96,715:6.97,720:6.97,725:6.98,730:6.99,735:6.99,740:6.99,745:7,750:7,755:6.99,760:6.97,765:6.95,770:6.94,775:6.92,780:6.91,785:6.89,790:6.88,795:6.86,800:6.84,805:6.83,810:6.81,815:6.8,820:6.78,825:6.76,830:6.75,835:6.73,840:6.71,845:6.7,850:6.68,855:6.69,860:6.71,865:6.72,870:6.73,875:6.74,880:6.74,885:6.75,890:6.76,895:6.77,900:6.77,905:6.77,910:6.77,915:6.76,920:6.76,925:6.75,930:6.75,935:6.74,940:6.73,945:6.73,950:6.72,955:6.72,960:6.71,965:6.7,970:6.7,975:6.69,980:6.68,985:6.67,990:6.67,995:6.66,1000:6.65,1025:6.52,1050:6.4,1075:6.27,1100:6.16,1125:6.05,1150:5.94,1175:5.83,1200:5.73,1225:5.68,1250:5.64,1275:5.59,1300:5.54,1325:5.49,1350:5.45,1375:5.4,1400:5.35,1425:5.29,1450:5.23,1475:5.17,1500:5.11,1525:5.06,1550:5,1575:4.95,1600:4.89,1625:4.85,1650:4.82,1675:4.78,1700:4.74,1725:4.71,1750:4.67,1775:4.64,1800:4.6,1825:4.56,1850:4.51,1875:4.47,1900:4.43,1925:4.38,1950:4.34,1975:4.3,2000:4.26,2025:4.22,2050:4.18,2075:4.13,2100:4.09,2125:4.05,2150:4.01,2175:3.97,2200:3.93,2225:3.89,2250:3.86,2275:3.82,2300:3.79,2325:3.75,2350:3.72,2375:3.68,2400:3.65,2425:3.62,2450:3.58,2475:3.55,2500:3.52,2525:3.49,2550:3.46,2575:3.43,2600:3.4,2625:3.37,2650:3.35,2675:3.32,2700:3.29,2725:3.26,2750:3.24,2775:3.21,2800:3.19,2825:3.16,2850:3.14,2875:3.11,2900:3.09,2925:3.07,2950:3.04,2975:3.02,3000:3,3100:2.91,3200:2.83,3300:2.75,3400:2.68,3500:2.61,3600:2.54,3700:2.48,3800:2.42,3900:2.36,4000:2.31,4100:2.26,4200:2.21,4300:2.16,4400:2.11,4500:2.07,4600:2.03,4700:1.99,4800:1.95,4900:1.91,5000:1.88,5100:1.84,5200:1.81,5300:1.78,5400:1.75,5500:1.72,5600:1.69,5700:1.66,5800:1.63,5900:1.61,6000:1.58,6100:1.56,6200:1.53,6300:1.51,6400:1.49,6500:1.46,6600:1.44,6700:1.42,6800:1.4,6900:1.38,7000:1.36,7100:1.35,7200:1.33,7300:1.31,7400:1.29,7500:1.28,7600:1.26,7700:1.25,7800:1.23,7900:1.22,8000:1.2,8100:1.19,8200:1.17,8300:1.16,8400:1.15,8500:1.13,8600:1.12,8700:1.11,8800:1.1,8900:1.08,9000:1.07,9100:1.06,9200:1.05,9300:1.04,9400:1.03,9500:1.02,9600:1.01,9700:1,9800:0.99,9900:0.98,10000:0.97,12500:0.78,15000:0.65,20000:0.49,25000:0.39,30000:0.33,50000:0.2';
const DP = (function () {
  'use strict';

  // ---------- odds helpers ----------
  const imp = (a) => (a < 0 ? -a / (-a + 100) : 100 / (a + 100));
  const probToAm = (p) => (p >= 0.5 ? -(p / (1 - p)) * 100 : ((1 - p) / p) * 100);
  const roundAway = (x) => (x < 0 ? -Math.round(-x) : Math.round(x));
  const roundP = (p) => imp(roundAway(probToAm(p))); // to whole American odds, as CNO's functions do
  const err = (msg) => { const e = new Error(msg); e.dp = true; throw e; };

  // ---------- math: numbers, %, $, + - * / and ( ) ----------
  function calc(text) {
    const s = String(text == null ? '' : text).replace(/\s+/g, '').replace(/\$/g, '');
    let i = 0;
    const num = () => {
      const m = s.slice(i).match(/^\d*\.?\d+(?:e[-+]?\d+)?/i);
      if (!m) throw 0;
      i += m[0].length;
      let v = parseFloat(m[0]);
      if (s[i] === '%') { i++; v /= 100; }
      return v;
    };
    const factor = () => {
      if (s[i] === '+') { i++; return factor(); }
      if (s[i] === '-') { i++; return -factor(); }
      if (s[i] === '(') {
        i++;
        const v = expr();
        if (s[i] !== ')') throw 0;
        i++;
        if (s[i] === '%') { i++; return v / 100; }
        return v;
      }
      return num();
    };
    const term = () => {
      let v = factor();
      while (s[i] === '*' || s[i] === '/') { const op = s[i++]; const w = factor(); v = op === '*' ? v * w : v / w; }
      return v;
    };
    function expr() {
      let v = term();
      while (s[i] === '+' || s[i] === '-') { const op = s[i++]; const w = term(); v = op === '+' ? v + w : v - w; }
      return v;
    }
    try { const v = expr(); return i === s.length && isFinite(v) ? v : NaN; } catch (e) { return NaN; }
  }

  // Split at a separator outside ( ) and [ ]
  function splitTop(text, sep) {
    const out = [];
    let d = 0, cur = '';
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '(' || c === '[') d++;
      else if (c === ')' || c === ']') d = Math.max(0, d - 1);
      if (!d && text.startsWith(sep, i)) { out.push(cur); cur = ''; i += sep.length - 1; continue; }
      cur += c;
    }
    out.push(cur);
    return out.map((x) => x.trim());
  }
  const hasTop = (text, sep) => splitTop(text, sep).length > 1;

  // Comments: /* ... */ anywhere, "//" to the end of a line. Each new line counts as the separator
  // (a comma between legs; ";" in a correlation or payout table), unless the line already ends with
  // one or is inside ( ) / [ ].
  const depthOf = (t) => { let d = 0; for (const c of t) { if (c === '(' || c === '[') d++; else if (c === ')' || c === ']') d = Math.max(0, d - 1); } return d; };
  function stripComments(text, sep) {
    const joiner = sep || ',';
    const lines = String(text || '').replace(/\/\*[\s\S]*?\*\//g, ' ').split(/\r?\n/)
      .map((l) => { const i = l.indexOf('//'); return (i >= 0 ? l.slice(0, i) : l).replace(/\s+/g, ' ').trim(); }).filter(Boolean);
    let out = '';
    for (const l of lines) {
      if (!out) { out = l; continue; }
      const open = depthOf(out) > 0 || /[,;/(^|=]$/.test(out) || /^[,;/)^|=]/.test(l);
      out += open ? ' ' + l : joiner + l;
    }
    return out.trim();
  }
  // Leg names from "//" notes: one note per line names that line's (last) leg; a single note with
  // "|" in it is CNO's "Leg1 | Leg2" list
  // The leg text line by line: [{ code, name, n }], n = how many legs the line holds (a
  // "-110/-110, hit(98%)" line is one line with two legs). A line that leaves a bracket open or
  // ends in / ^ | ( = ; carries on to the next one.
  function legLines(text) {
    const raw = String(text || '').replace(/\/\*[\s\S]*?\*\//g, ' ').split(/\r?\n/);
    const out = [];
    let code = '', name = '';
    const open = (t) => (t.split('(').length - t.split(')').length) > 0 || (t.split('[').length - t.split(']').length) > 0;
    const flush = () => {
      const t = code.replace(/,\s*$/, '').trim();
      if (t) {
        let n;
        try { n = readLegs(t).items.length; } catch (e) { n = splitTop(t, ',').filter((x) => x.trim()).length; }
        out.push({ code: t, name: name.trim(), n });
      }
      code = ''; name = '';
    };
    for (const l of raw) {
      const i = l.indexOf('//');
      const c = (i >= 0 ? l.slice(0, i) : l).trim();
      if (i >= 0) name = l.slice(i + 2);
      if (!c && !code) { if (i >= 0 && out.length && !out[out.length - 1].name) out[out.length - 1].name = name.trim(); name = ''; continue; }
      code = code ? `${code} ${c}` : c;
      if (open(code) || /[\/^|(=;]\s*$/.test(code)) continue;
      flush();
    }
    flush();
    return out;
  }
  function legNames(text) {
    const lines = String(text || '').replace(/\/\*[\s\S]*?\*\//g, ' ').split(/\r?\n/);
    const notes = lines.filter((l) => l.includes('//'));
    if (notes.length === 1 && lines.filter((l) => l.split('//')[0].trim()).length <= 1) {
      return notes[0].split('//').slice(1).join('//').split('|').map((x) => x.trim());
    }
    const names = [];
    for (const l of lines) {
      const i = l.indexOf('//');
      const code = (i >= 0 ? l.slice(0, i) : l).trim();
      const n = code ? splitTop(code.replace(/,\s*$/, ''), ',').filter(Boolean).length : 0;
      for (let k = 0; k < n; k++) names.push(k === n - 1 && i >= 0 ? l.slice(i + 2).trim() : '');
      if (!n && i >= 0 && names.length && !names[names.length - 1]) names[names.length - 1] = l.slice(i + 2).trim();
    }
    return names;
  }

  // ---------- one price ----------
  // American (+150, -110, 150) or decimal (1.91) -> chance (with vig); "x" -> null (missing)
  function oddsP(tok) {
    const t = String(tok).trim();
    if (/^x$/i.test(t)) return null;
    if (!/^[+-]?\d*\.?\d+$/.test(t)) err(`couldn't read "${t}" as odds`);
    const n = parseFloat(t);
    if (Math.abs(n) >= 100) return imp(n);
    if (!/^[+-]/.test(t) && n > 1) return 1 / n;
    return err(`couldn't read "${t}" as odds`);
  }
  // An odds expression: a price, AVG/MED/MIN/MAX(...), HIT(math)
  function atomP(tok) {
    const t = String(tok).trim();
    let m = t.match(/^(AVG|MED|MIN|MAX)\(([\s\S]*)\)$/i);
    if (m) {
      const args = splitTop(m[2], ',').map((a) => a.replace(/^[^:()[\]]*:\s*/, '')).filter(Boolean);
      // Whole lines (-110/+120) inside AVG/MED/MIN/MAX: that's the "b" version (AVGb), as in CNO
      const line = args.find((a) => /\//.test(a));
      if (line) {
        const fn = m[1].toUpperCase();
        err(`${fn}() takes single prices, but "${line.trim()}" is a whole line. You probably meant ${fn}b(${m[2].trim()}), which averages whole lines`.replace('averages', fn === 'AVG' ? 'averages' : fn === 'MED' ? 'takes the median of' : fn === 'MIN' ? 'takes the shortest of' : 'takes the longest of'));
      }
      const ps = args.map(atomP).filter((p) => p !== null);
      if (!ps.length) err(`${m[1].toUpperCase()}() needs at least one price`);
      return aggregate(m[1], ps);
    }
    m = t.match(/^HIT\(([\s\S]*)\)$/i);
    if (m) {
      // As in CNO, a plain number with no % sign is a percent (HIT(20) and HIT(.198) are 20% and
      // 0.198%); with math in it, it's the chance itself (HIT(18/61) is 29.5%)
      const v = /^\s*\+?(\d+\.?\d*|\.\d+)\s*$/.test(m[1]) ? parseFloat(m[1]) / 100 : calc(m[1]);
      if (!(v > 0 && v < 1)) err(`HIT(${m[1]}) isn't a chance between 0% and 100%`);
      return roundP(v);
    }
    return oddsP(t);
  }
  function aggregate(fn, ps) {
    const f = fn.toUpperCase();
    if (f === 'MIN') return Math.max(...ps); // the shortest odds
    if (f === 'MAX') return Math.min(...ps); // the longest odds
    if (f === 'MED') {
      const s = ps.slice().sort((a, b) => a - b), k = s.length;
      return roundP(k % 2 ? s[(k - 1) / 2] : (s[k / 2 - 1] + s[k / 2]) / 2);
    }
    return roundP(ps.reduce((a, b) => a + b, 0) / ps.length);
  }

  // ---------- CNO's estimated juice (/%) ----------
  let juiceKeys = null, juiceVals = null;
  function estJuice(p) {
    if (!juiceKeys) {
      const rows = DP_JUICE_TABLE.split(',').map((x) => x.split(':').map(Number)).sort((a, b) => a[0] - b[0]);
      juiceKeys = rows.map((r) => r[0]); juiceVals = rows.map((r) => r[1]);
    }
    const a = probToAm(p);
    const k = juiceKeys, v = juiceVals;
    if (a <= k[0]) return v[0] / 100;
    if (a >= k[k.length - 1]) return (v[v.length - 1] * k[k.length - 1] / a) / 100;
    // -100 and +100 are the same price
    const x = a > -100 && a < 100 ? 100 : a;
    for (let i = 0; i < k.length - 1; i++) {
      if (x >= k[i] && x <= k[i + 1]) {
        if (k[i] < 0 && k[i + 1] > 0) return v[i] / 100;
        return (v[i] + (v[i + 1] - v[i]) * (x - k[i]) / (k[i + 1] - k[i])) / 100;
      }
    }
    return v[v.length - 1] / 100;
  }

  // ---------- legs ----------
  // A side: a list of atoms joined by "^"; an atom is { p } or a juice spec
  function readAtom(tok) {
    const t = tok.trim();
    if (t === '%') return { est: true };
    let m = t.match(/^([\d.]+)\s*%$/);
    if (m) return { juice: parseFloat(m[1]) / 100 };
    m = t.match(/^\[([\s\S]*)\]$/);
    if (m) {
      const inner = m[1];
      const eq = splitTop(inner, '=');
      if (eq.length === 2) return { alt: { a: atomP(eq[0]), mkt: splitTop(eq[1], '/').map(atomP) } };
      return { juiceFrom: splitTop(inner, '/').map(atomP) };
    }
    const p = atomP(t);
    if (p === null) err('"x" only works inside AVGb()/MEDb()/MINb()/MAXb()');
    return { p };
  }
  function readSide(part) { return splitTop(part, '^').map(readAtom); }

  // One leg -> { fixed: p } or { sides: [[atom..], ..] } (your side first)
  function readLeg(text) {
    const t = text.trim();
    if (!t) err('a leg is empty');
    const m = t.match(/^(AVG|MED|MIN|MAX)B\(([\s\S]*)\)$/i);
    if (m) {
      const books = splitTop(m[2], ',').filter(Boolean).map((b) => b.replace(/^[^:()[\]/]*:\s*/, ''))
        .map((b) => splitTop(b, '/').map((part) => splitTop(part, '^').map(atomP)));
      const shape = books[0].map((s) => s.length).join(',');
      if (books.some((b) => b.map((s) => s.length).join(',') !== shape)) err(`every book in ${m[1].toUpperCase()}b() needs the same sides`);
      const sides = books[0].map((side, si) => side.map((_, ai) => {
        const ps = books.map((b) => b[si][ai]).filter((p) => p !== null);
        if (!ps.length) err(`a side in ${m[1].toUpperCase()}b() has no prices`);
        return { p: aggregate(m[1], ps) };
      }));
      return sides.length === 1 ? { fixed: sides[0].reduce((a, x) => a + x.p, 0) } : { sides };
    }
    const sides = splitTop(t, '/').map(readSide);
    const specs = sides.flat().filter((a) => !('p' in a));
    if (sides.length === 1) {
      if (specs.length) err(`"${t}": juice needs the other side, like +285/15%`);
      return { fixed: sides[0].reduce((a, x) => a + x.p, 0) };
    }
    if (specs.length) {
      if (sides.length !== 2 || specs.length !== 1 || sides.some((s) => s.length !== 1)) err(`"${t}": juice works on a 2-way line with one price, like +285/15%`);
    }
    return { sides };
  }

  // A leg's sides as chances for a method (juice specs resolved; "[a=..]" depends on the method)
  function legProbs(L, fair) {
    const flat = L.sides.map((s) => s.map((a) => a));
    const specAt = flat.findIndex((s) => !('p' in s[0]));
    if (specAt >= 0) {
      const spec = flat[specAt][0];
      const known = flat[1 - specAt][0].p;
      let J;
      if ('juice' in spec) J = spec.juice;
      else if (spec.est) J = estJuice(known);
      else if (spec.juiceFrom) J = Math.round((spec.juiceFrom.reduce((a, b) => a + b, 0) - 1) * 10000) / 10000; // CNO uses it to 0.01%
      else {
        // The alt line's juice: the J that makes this method's devig of (alt price, 1 + J - alt)
        // land on its devig of the 2-way market at the same point
        const f0 = fair(spec.alt.mkt);
        if (!f0) return null;
        const target = f0[0], a = spec.alt.a;
        const g = (j) => { const f = fair([a, 1 + j - a]); return f ? f[0] - target : NaN; };
        let lo = 0, hi = a - 1e-9; // the other side stays under 100%
        const glo = g(lo), ghi = g(hi);
        if (!(glo > 0 && ghi < 0)) return null;
        for (let i = 0; i < 100; i++) { const mid = (lo + hi) / 2; if (g(mid) > 0) lo = mid; else hi = mid; }
        J = Math.round((lo + hi) / 2 * 10000) / 10000; // CNO uses it to 0.01%
      }
      flat[specAt] = [{ p: 1 + J - known }];
    }
    return flat.map((s) => s.map((a) => a.p));
  }

  // ---------- methods ----------
  const CNO_METHODS = ['multiplicative', 'additive', 'power', 'shin'];
  const ALL_METHODS = CNO_METHODS.concat(['oddsRatio', 'probit', 'jsd', 'goto', 'balancedBook']);
  function fairFn(method) {
    if (CNO_METHODS.includes(method)) {
      return (ps) => {
        if (!ps.every((x) => x > 0 && x < 1)) return null;
        let f;
        try { f = cnoDevigLocal(ps, method); } catch (e) { return null; }
        return f && f.every((x) => Number.isFinite(x) && x > 0 && x < 1) ? f : null;
      };
    }
    return (ps) => {
      let f;
      try { f = dpDevig(ps, method); } catch (e) { return null; }
      return f && f.every((x) => Number.isFinite(x) && x > 0 && x < 1) ? f : null;
    };
  }
  // A leg's chance of winning for a method, or null
  function legP(L, method) {
    if ('fixed' in L) return L.fixed > 0 && L.fixed < 1 ? L.fixed : null;
    const fair = fairFn(method);
    const sides = legProbs(L, fair);
    if (!sides) return null;
    const flat = sides.flat();
    if (!flat.every((x) => x > 0 && x < 1)) return null;
    const f = fair(flat);
    if (!f) return null;
    return f.slice(0, sides[0].length).reduce((a, b) => a + b, 0);
  }
  // An item (a leg, or legs joined by ^^ / ||)
  function itemP(item, method) {
    const ps = item.legs.map((L) => legP(L, method));
    if (ps.some((p) => p === null)) return null;
    if (item.op === 'xor') { const s = ps.reduce((a, b) => a + b, 0); return s > 0 && s <= 1 ? s : null; }
    if (item.op === 'or') return 1 - ps.reduce((a, p) => a * (1 - p), 1);
    return ps[0];
  }
  // Worst-case: the lowest chance among the methods it uses (per leg, as CNO)
  function itemWorst(item, use) {
    const ps = use.map((m) => itemP(item, m)).filter((p) => p !== null);
    return ps.length ? Math.min(...ps) : null;
  }
  // Which method gave it (CNO's "worst-case (m, p)" letters; ties go to the first in the list)
  const METHOD_LETTER = { multiplicative: 'm', additive: 'a', power: 'p', shin: 's', oddsRatio: 'or', probit: 'pr', jsd: 'js', goto: 'g', balancedBook: 'bb' };
  function itemWorstBy(item, use) {
    let best = null, by = null;
    for (const m of use) { const p = itemP(item, m); if (p !== null && (best === null || p < best - 1e-12)) { best = p; by = m; } }
    return by;
  }
  // The legs' juice added up, as CNO's "Σ(Market Juice)" (one prices: none)
  function sumJuice(items) {
    let j = 0;
    for (const it of items) for (const L of it.legs) {
      if ('fixed' in L) continue;
      try { const s = legProbs(L, fairFn('multiplicative')); if (s) j += s.flat().reduce((a, b) => a + b, 0) - 1; } catch (e) { /* ignore */ }
    }
    return j;
  }
  // The juice of each market in an item (one for a plain leg; one per side of a ^^ / || leg),
  // null where a market's juice can't be worked out (one price, or it can't be devigged)
  function itemJuice(item) {
    return item.legs.map((L) => {
      if ('fixed' in L) return null;
      try { const s = legProbs(L, fairFn('multiplicative')); return s ? s.flat().reduce((a, b) => a + b, 0) - 1 : null; } catch (e) { return null; }
    });
  }
  const itemChance = (item, method, use) => (method === 'worst' ? itemWorst(item, use) : itemP(item, method));

  function readLegs(text) {
    const body = stripComments(text);
    if (!body) return { items: [] };
    const names = legNames(text);
    const items = splitTop(body.split(';')[0], ',').map((raw, i) => {
      if (!raw) err(`leg ${i + 1} is empty`);
      const xor = splitTop(raw, '^^'), or = splitTop(raw, '||');
      if (xor.length > 1 && or.length > 1) err(`leg ${i + 1}: use "^^" or "||", not both`);
      const op = xor.length > 1 ? 'xor' : or.length > 1 ? 'or' : '';
      const parts = op === 'xor' ? xor : op === 'or' ? or : [raw];
      let legs;
      try { legs = parts.map(readLeg); } catch (e) { if (e.dp) err(`leg ${i + 1}: ${e.message}`); throw e; }
      return { op, legs, raw, name: names[i] || '' };
    });
    return { items };
  }

  // ---------- correlation ----------
  function applyR(ps, r) {
    const P0 = ps.reduce((a, b) => a * b, 1);
    if (r >= 0) return P0 + r * (Math.min(...ps) - P0);
    const lo = Math.max(0, ps.reduce((a, b) => a + b, 0) - (ps.length - 1));
    return P0 + r * (P0 - lo);
  }
  function deriveR(Pc, ps) {
    const P0 = ps.reduce((a, b) => a * b, 1);
    if (Pc >= P0) { const d = Math.min(...ps) - P0; return d > 0 ? (Pc - P0) / d : 0; }
    const lo = Math.max(0, ps.reduce((a, b) => a + b, 0) - (ps.length - 1));
    return P0 - lo > 0 ? (Pc - P0) / (P0 - lo) : 0;
  }
  // -> groups [{ start, n, r | oneWay {Pc, ps} | multi {sgp, legs} }]
  function readCorr(text, nItems) {
    const t = stripComments(text, ';');
    if (!t) return [];
    const parts = splitTop(t, ';').filter(Boolean);
    const groups = [];
    let at = 0;
    for (const part of parts) {
      const eq = splitTop(part, '=');
      if (eq.length === 1) {
        const r = calc(part);
        if (!isFinite(r) || r < -1 || r > 1) err(`correlation "${part}" isn't between -1 and 1`);
        groups.push({ start: 0, n: nItems, r });
        at = nItems;
        continue;
      }
      if (eq.length !== 2) err(`couldn't read correlation "${part}"`);
      const [left, right] = eq;
      if (/^\d+$/.test(left)) {
        const n = parseInt(left, 10), r = calc(right);
        if (!isFinite(r) || r < -1 || r > 1) err(`correlation "${part}": r isn't between -1 and 1`);
        groups.push({ start: at, n, r });
        at += n;
        continue;
      }
      const legsTxt = splitTop(right, ',');
      const sgpLeg = readLeg(left);
      if ('fixed' in sgpLeg) {
        // One-way: the SGP's price and its legs' one-sided prices, all as the book has them
        const ps = legsTxt.map((x) => { const L = readLeg(x); if (!('fixed' in L)) err(`correlation "${part}": one-way legs take one price each`); return L.fixed; });
        groups.push({ start: at, n: ps.length, oneWay: { Pc: sgpLeg.fixed, ps } });
        at += ps.length;
      } else {
        const legs = legsTxt.map(readLeg);
        groups.push({ start: at, n: legs.length, multi: { sgp: { op: '', legs: [sgpLeg] }, legs: legs.map((L) => ({ op: '', legs: [L] })) } });
        at += legs.length;
      }
    }
    if (at > nItems) err(`the correlation covers ${at} legs but there ${nItems === 1 ? 'is 1 leg' : `are ${nItems} legs`}`);
    return groups;
  }
  function groupR(g, method, use) {
    if ('r' in g) return g.r;
    if (g.oneWay) return deriveR(g.oneWay.Pc, g.oneWay.ps);
    const Pc = itemChance(g.multi.sgp, method, use);
    const ps = g.multi.legs.map((it) => itemChance(it, method, use));
    if (Pc === null || ps.some((p) => p === null)) return null;
    return deriveR(Pc, ps);
  }

  // ---------- final odds ----------
  const decOf = (tok) => { const p = atomP(tok); if (p === null) err('"x" isn\'t a price'); return 1 / p; };
  // In a list of final prices, "1x" is a leg with no price of its own (its price is in another one)
  const priceOf = (tok) => { const m = /x\s*$/i.test(String(tok).trim()) ? multOf(tok) : null; return m !== null && m >= 1 ? m : decOf(tok); };
  const multOf = (tok) => {
    const t = String(tok).trim();
    if (/x$/i.test(t)) { const v = calc(t.slice(0, -1)); if (!isFinite(v)) err(`couldn't read "${t}"`); return v; }
    return null;
  };
  // A list of prices as CNO prices it: one is used as typed; more are multiplied and rounded to
  // whole American odds
  const listDec = (decs) => {
    const d = decs.reduce((a, b) => a * b, 1);
    return decs.length > 1 && d > 1 ? 1 / roundP(1 / d) : d;
  };
  // One price per line of legs: the line's price on its first leg, even money (1) on the rest
  const lineMatch = (nPrices, nItems, perLine) => !!perLine && perLine.length > 1 && nPrices === perLine.length
    && perLine.reduce((a, b) => a + b, 0) === nItems && nPrices !== nItems;
  const byLine = (decs, perLine) => decs.flatMap((d, k) => [d].concat(new Array(perLine[k] - 1).fill(1)));
  // A Final odds price count that doesn't match the legs (CNO multiplies them anyway)
  function countWarn(nPrices, nLegs, dec, key) {
    const am = dec >= 2 ? `+${Math.round((dec - 1) * 100)}` : `${Math.round(-100 / (dec - 1))}`;
    return `${key ? `"${key}=" in Book odds` : 'Book odds'} has ${nPrices} prices but there ${nLegs === 1 ? 'is 1 leg' : `are ${nLegs} legs`}, so they're multiplied into one price (${am}), as CNO does.`;
  }
  // -> { kind: 'simple', dec } | { kind: 'table', pay: {k: return}, r, w, n } | { kind: 'split', op, decs }
  function readFinal(text, nItems, perLine) {
    // Lines join with ";" in a payout table (it always has an "="), otherwise with ","
    const t = stripComments(text, /=/.test(String(text || '').replace(/\/\/.*$/gm, '')) ? ';' : ',');
    if (!t) return null;
    const xor = splitTop(t, '^^'), or = splitTop(t, '||');
    if (xor.length > 1 || or.length > 1) {
      const list = xor.length > 1 ? xor : or;
      return { kind: 'split', op: xor.length > 1 ? 'xor' : 'or', decs: list.map(priceOf) };
    }
    const parts = splitTop(t, ';').filter(Boolean);
    const isTable = parts.some((p) => hasTop(p, '=')) || (parts.length === 1 && /x$/i.test(parts[0]) && splitTop(parts[0], ',').length === 1);
    if (!isTable) {
      if (parts.length > 1) err('use ";" only in a payout table, like #=+300;r=0.7x');
      const list = splitTop(parts[0], ',');
      // A count that doesn't match the legs: multiply them all into one price anyway, as CNO does
      // More than one price: CNO multiplies them and rounds to whole American odds (+439.73 -> +440)
      const dec = listDec(list.map(priceOf));
      const out = { kind: 'simple', dec, perLeg: list.length > 1 };
      if (list.length === nItems) out.legDecs = list.map(priceOf);
      else if (lineMatch(list.length, nItems, perLine)) out.legDecs = byLine(list.map(priceOf), perLine);
      if (list.length !== 1 && !out.legDecs) out.countWarn = countWarn(list.length, nItems, dec);
      return out;
    }
    const T = { kind: 'table', pay: {}, r: null, w: 0, n: 0 };
    for (const part of parts) {
      const eq = splitTop(part, '=');
      if (eq.length === 1) { const m = multOf(part); if (m === null) err(`couldn't read "${part}"`); T.pay[nItems] = m; continue; }
      const [k, v] = eq;
      const key = k.trim().toLowerCase();
      if (key === 'r' || key === 'w' || key === 'n') {
        let m = multOf(v);
        if (m === null) m = calc(v);
        if (!isFinite(m)) err(`couldn't read "${part}"`);
        if (key === 'r') T.r = m; else T[key] += m;
        continue;
      }
      const hits = key === '#' ? nItems : parseInt(key, 10);
      if (!(hits >= 0 && hits <= nItems) || !/^(#|\d+)$/.test(key)) err(`"${part}": the number of legs must be 0 to ${nItems} (or #)`);
      const m = multOf(v);
      if (m !== null) T.pay[hits] = m;
      else {
        const list = splitTop(v, ',');
        T.pay[hits] = listDec(list.map(priceOf));
        if (hits === nItems && list.length === nItems) T.legDecs = list.map(priceOf);
        else if (hits === nItems && lineMatch(list.length, nItems, perLine)) T.legDecs = byLine(list.map(priceOf), perLine);
        if (list.length !== 1 && list.length !== hits && !T.legDecs && !T.countWarn) T.countWarn = countWarn(list.length, hits, T.pay[hits], k.trim());
      }
    }
    if (T.pay[nItems] === undefined) err(`the payout table needs a payout for all ${nItems} legs hitting (#=...)`);
    return T;
  }

  // Kelly (log-optimal) over a set of outcomes [{ p, ret }]: the stake that grows a bankroll fastest
  function kellyOf(outs) {
    const xs = outs.filter((x) => x.p > 0).map((x) => ({ p: x.p, g: x.ret - 1 }));
    const slope = (f) => xs.reduce((a, x) => a + x.p * x.g / (1 + f * x.g), 0);
    if (!(slope(0) > 0)) return 0;
    const worst = Math.min(...xs.map((x) => x.g));
    if (worst >= 0) return 1; // can't lose
    let lo = 0, hi = -1 / worst * (1 - 1e-9);
    for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (slope(m) > 0) lo = m; else hi = m; }
    return Math.min(1, (lo + hi) / 2);
  }

  // Chance of exactly k legs hitting (independent legs)
  function hitDist(ps) {
    let d = [1];
    for (const p of ps) {
      const n = new Array(d.length + 1).fill(0);
      d.forEach((x, k) => { n[k] += x * (1 - p); n[k + 1] += x * p; });
      d = n;
    }
    return d;
  }

  // ---------- everything for one method ----------
  // opts: { items, groups, final, boost: { pct, all }, use (worst-case methods) }
  function evaluate(method, o) {
    const ps = o.items.map((it, i) => itemChance(it, (o.pins && o.pins[i]) || method, o.use));
    const missAt = ps.findIndex((p) => p === null);
    if (missAt >= 0) return { miss: missAt, per: ps };
    // Correlation groups
    let P = 1;
    const covered = new Array(ps.length).fill(false);
    const rs = [];
    for (const g of o.groups) {
      const r = groupR(g, method, o.use);
      if (r === null) return { miss: g.start, per: ps, why: "couldn't work out the correlation" };
      const sub = ps.slice(g.start, g.start + g.n);
      const pg = sub.length > 1 ? applyR(sub, r) : sub[0];
      if (!(pg > 0 && pg <= 1)) return { miss: g.start, per: ps, why: 'the correlation pushes the chance outside 0-100%' };
      P *= pg;
      rs.push(r);
      for (let i = g.start; i < g.start + g.n; i++) covered[i] = true;
    }
    ps.forEach((p, i) => { if (!covered[i]) P *= p; });
    const out = { per: ps, P, rs };
    if (method === 'worst') {
      const order = Object.keys(METHOD_LETTER);
      const used = new Set(o.items.map((it, i) => (o.pins && o.pins[i] ? null : itemWorstBy(it, o.use))).filter(Boolean));
      out.by = order.filter((m) => used.has(m)).map((m) => METHOD_LETTER[m]);
    }
    const F = o.final;
    if (!F) return out;
    const b = o.boost && o.boost.pct > 0 ? o.boost : null;
    // (No profit, no boost: a ticket cut to even or below by a half-loss pays as it is)
    const boostDec = (d) => (!b || d <= 1 ? d : b.all ? d * (1 + b.pct) : 1 + (d - 1) * (1 + b.pct));
    let ev, promo = false;
    let outs; // the bet's outcomes if he plays: [{ p, ret (per $1 staked, stake included) }]
    // Odds Surge: adds that much profit per $100 (-110 + 100 = +191), as CNO's calc
    const surged = (d) => (o.surge ? d + o.surge / 100 : d);
    if (o.surge && !(F.kind === 'simple' && surged(F.dec) > 1)) err('Odds Surge needs plain book odds, and can\'t take them below even');
    // Free bet (CNO's Free Bet box): the stake isn't returned, so the number is the conversion,
    // P x (odds - 1), and CNO's FB Kelly, P^2 b / (P b + 1 - P)
    if (o.free) {
      if (F.kind === 'table') err('a free bet takes plain book odds, not a payout table');
      const d = F.kind === 'simple' ? boostDec(surged(F.dec)) : boostDec(1 / roundP(1 / (F.op === 'xor' ? 1 / F.decs.reduce((a, x) => a + 1 / x, 0) : 1 / (1 - F.decs.reduce((a, x) => a * (1 - 1 / x), 1)))));
      const bb = d - 1;
      out.free = true;
      out.ev = P * bb;
      out.kelly = P * P * bb / (P * bb + 1 - P);
      out.eqDec = null;
      out.fb = null;
      return out;
    }
    if (F.kind === 'simple') {
      ev = P * boostDec(surged(F.dec)) - 1;
      outs = [{ p: P, ret: boostDec(surged(F.dec)) }, { p: 1 - P, ret: 0 }];
    } else if (F.kind === 'split') {
      // As CNO: "^^" prices pay as one bet at 1 / sum(1/d) (stakes split so any win pays the same),
      // "||" prices at 1 / (1 - product of (1 - 1/d)), the book's own chance of at least one win
      const D0 = F.op === 'xor' ? 1 / F.decs.reduce((a, d) => a + 1 / d, 0) : 1 / (1 - F.decs.reduce((a, d) => a * (1 - 1 / d), 1));
      const D = 1 / roundP(1 / D0); // to whole American odds, as CNO
      ev = P * boostDec(D) - 1;
      outs = [{ p: P, ret: boostDec(D) }, { p: 1 - P, ret: 0 }];
    } else {
      // Payout table: chance of each number of legs hitting (independent legs; with correlation,
      // all-hit is the correlated chance and the rest are scaled to fit)
      const n = ps.length;
      let dist = hitDist(ps);
      if (o.groups.length && dist[n] < 1) {
        const rest = (1 - P) / (1 - dist[n]);
        dist = dist.map((x, k) => (k === n ? P : x * rest));
      }
      let ev0 = -1;
      outs = dist.map((x, k) => {
        let ret = k === n ? F.pay[k] + F.w : (F.pay[k] !== undefined ? F.pay[k] : (F.r !== null ? F.r : 0));
        ret += F.n;
        ev0 += x * ret;
        return { p: x, ret };
      });
      // A boost goes on the bet's equivalent odds, as CNO
      ev = b ? P * boostDec((1 + ev0) / P) - 1 : ev0;
      if (b) outs[n].ret += (ev - ev0) / P; // the boost's extra, paid when all legs hit
      promo = F.r !== null || F.w > 0 || F.n > 0 || Object.keys(F.pay).length > 1;
    }
    const eq = (1 + ev) / P;
    out.ev = ev;
    out.eqDec = eq;
    out.kelly = ev > 0 && eq > 1 ? ev / (eq - 1) : 0;
    out.fb = promo ? null : P * (eq - 1);
    // He might not play (player props): the bet voids, the stake comes back, plus the Bet & Get
    // reward (n=) when the book still pays it. EV = plays x EV + sits x reward; Kelly over all the
    // outcomes (a void that pays the reward is a sure win, so it can raise the stake a lot).
    const pl = o.play;
    if (pl && pl.p < 1) {
      const voidRet = 1 + (pl.keepReward && F.kind === 'table' ? F.n : 0);
      const all = outs.map((x) => ({ p: x.p * pl.p, ret: x.ret })).concat([{ p: 1 - pl.p, ret: voidRet }]);
      out.evPlays = ev;
      out.ev = all.reduce((a, x) => a + x.p * x.ret, 0) - 1;
      // A void with nothing extra leaves the bankroll as it was: the stake stays the one if he plays
      if (voidRet > 1) out.kelly = kellyOf(all);
      out.eqDec = null;
      out.fb = null;
      out.voided = true;
    }
    out.outs = outs; // the bet's own outcomes, for the void layer
    out.corrApprox = F.kind === 'table' && o.groups.length > 0 && Object.keys(F.pay).some((k) => +k !== ps.length);
    return out;
  }

  // Voids (advanced): a leg can void (a push, a player out) and the promo can void on its own.
  // o.voids = [{ i, q } or { i, market }] (market: a line whose first price is the void, devigged
  // with this method; multiplicative for worst-case and the mix), o.promoVoid = chance the promo
  // voids with the bet still standing, o.keepReward = a whole-bet void still pays the Bet & Get or
  // Win & Get reward. What a leg void does to the promo: o.promoRule = 'stays' (most books),
  // 'lost', or 'min' (DraftKings: lost if the legs left are fewer than o.minLegs or their odds are
  // under o.minDec); the older o.voidKillsPromo = true is 'lost'. o.promoBack = a whole-bet void
  // gives the promo back, so that case is worth the bet's own EV (counted in EV, not in Kelly); with
  // 'min' (DraftKings) a promo lost to a leg void comes back too.
  // A quarter line (Asian handicap / total) is { i, q (or market), half: 'loss' | 'win' }: with
  // chance q the result lands on the whole number and the leg pays half (x0.5) or half-wins
  // (x(odds + 1) / 2); that isn't a void, so the promo stays. Every combination is priced
  // with evaluate() (a voided leg drops out with its price) and the outcomes are combined.
  // Without voids this is evaluate() itself.
  // Worst-case (and the mix, which is worst-case for its other legs): a void given as a line is
  // devigged with each method worst-case uses, and the lowest EV is kept
  function evaluateVoids(method, o) {
    const lines = (o.voids || []).some((v) => v && v.market) || (o.promoVoid && typeof o.promoVoid === 'object');
    if (method !== 'worst' || !lines) return evaluateVoidsWith(method, o, null);
    const use = (o.use && o.use.length ? o.use : CNO_METHODS);
    let best = null;
    for (const m of use) {
      let r;
      try { r = evaluateVoidsWith(method, o, m); } catch (e) { continue; }
      if (r.miss !== undefined || !(isFinite(r.ev))) continue;
      if (!best || r.ev < best.ev) { best = r; best.voidInfo.qMethod = m; }
    }
    return best || evaluateVoidsWith(method, o, 'multiplicative');
  }
  function evaluateVoidsWith(method, o, qmFor) {
    const V = (o.voids || []).filter((v) => v && v.i >= 0 && v.i < o.items.length);
    // The promo's own void chance: a number, or { market } (a line whose first price voids the promo)
    const pvMarket = o.promoVoid && typeof o.promoVoid === 'object' ? o.promoVoid.market : null;
    if (!V.length && !pvMarket && !(o.promoVoid > 0)) return evaluate(method, o);
    const base = evaluate(method, o);
    if (base.miss !== undefined || !o.final) return base;
    if (o.free) err("voids aren't worked out for a free bet");
    const F = o.final;
    if (F.kind === 'split') err('voids need plain book odds (or one of the promos), not ^^ or ||');
    const qm = qmFor || (ALL_METHODS.includes(method) ? method : 'multiplicative');
    const q0 = pvMarket ? legP(pvMarket, qm) : (o.promoVoid > 0 ? o.promoVoid : 0);
    if (!(q0 >= 0 && q0 < 1)) err('the promo void chance has to be 0 to under 100%');
    const qs = V.map((v) => {
      const q = v.market ? legP(v.market, qm) : v.q;
      if (!(q >= 0 && q <= 1)) err(`leg ${v.i + 1}: the void chance has to be 0 to 100%`);
      return q;
    });
    const n = o.items.length;
    const hasPromo = !!(o.boost && o.boost.pct > 0) || !!o.surge
      || (F.kind === 'table' && (F.r !== null || F.w > 0 || F.n > 0 || Object.keys(F.pay).length > 1));
    const plainAll = F.kind === 'simple' ? F.dec : (F.legDecs ? F.legDecs.reduce((a, d) => a * d, 1) : F.pay[n]);
    // Each leg's own book price (a single bet's is the bet's)
    const legDecs = F.legDecs || (n === 1 ? [F.kind === 'simple' ? F.dec : F.pay[1]] : null);
    const needDecs = () => { if (!legDecs) err('to work out a leg void, give one final price per leg (so the parlay can be repriced without it)'); };
    const rule = o.promoRule || (o.voidKillsPromo ? 'lost' : 'stays');
    if (rule === 'min' && o.minDec > 1) needDecs();
    const halfMult = (v) => (v.half === 'win' ? (legDecs[v.i] + 1) / 2 : 0.5);
    if (V.some((v) => v.half)) needDecs();
    let corrDropped = false;
    // What a whole ticket of fixed multipliers pays (every leg voided or landed on a quarter line)
    const payFixed = (d, on) => {
      let x = d;
      if (on && d > 1) {
        if (o.surge) x += o.surge / 100;
        const b = o.boost && o.boost.pct > 0 ? o.boost : null;
        if (b) x = b.all ? x * (1 + b.pct) : 1 + (x - 1) * (1 + b.pct);
      }
      if (on && F.kind === 'table') x += (F.n || 0) + (d > 1 ? (F.w || 0) : 0);
      return x;
    };
    const scen = (voided, promoOn, halved) => {
      halved = halved || new Map();
      const keep = [];
      for (let i = 0; i < n; i++) if (!voided.has(i) && !halved.has(i)) keep.push(i);
      if (!keep.length) return null;
      let hm = 1;
      halved.forEach((m) => { hm *= m; });
      let final, d = null;
      if (voided.size || halved.size) {
        needDecs();
        d = keep.reduce((a, i) => a * legDecs[i], 1) * hm;
        final = promoOn && F.kind === 'table' ? { kind: 'table', pay: { [keep.length]: d }, r: F.r, w: F.w, n: F.n } : { kind: 'simple', dec: d };
      } else final = promoOn || F.kind === 'simple' ? F : { kind: 'simple', dec: plainAll };
      const at = new Map(keep.map((i, k) => [i, k]));
      const groups = [];
      for (const g of o.groups) {
        const idx = [];
        for (let i = g.start; i < g.start + g.n; i++) if (at.has(i)) idx.push(at.get(i));
        if (idx.length === g.n) groups.push(Object.assign({}, g, { start: idx[0] }));
        else if (idx.length) {
          // A leg of a correlated group voided: a set r carries over; one worked out from the SGP price can't
          if ('r' in g && idx.length > 1) groups.push({ start: idx[0], n: idx.length, r: g.r });
          else corrDropped = true;
        }
      }
      let pins = null;
      if (o.pins) { pins = {}; for (const k of Object.keys(o.pins)) if (at.has(+k)) pins[at.get(+k)] = o.pins[k]; }
      return evaluate(method, Object.assign({}, o, { items: keep.map((i) => o.items[i]), groups, final, pins,
        // (A ticket cut to even or below has no profit for a boost or surge to add to)
        boost: promoOn && !(d !== null && d <= 1) ? o.boost : null, surge: promoOn && !(d !== null && d <= 1) ? o.surge : 0, play: null }));
    };
    const all = [], real = [];
    let rewardOnVoid = false;
    let pPromoLost = 0, pAnyVoid = 0, pHalf = 0, credit = 0;
    const k = V.length;
    if (k > 10) err('at most 10 legs can have a void chance');
    for (let mask = 0; mask < (1 << k); mask++) {
      let pS = 1;
      const voided = new Set();
      const halved = new Map();
      for (let j = 0; j < k; j++) {
        if (mask & (1 << j)) {
          pS *= qs[j];
          if (V[j].half) halved.set(V[j].i, halfMult(V[j])); else voided.add(V[j].i);
        } else pS *= 1 - qs[j];
      }
      if (!(pS > 0)) continue;
      if (voided.size) pAnyVoid += pS;
      if (halved.size) pHalf += pS;
      // Does a leg void take the promo? (When every leg voids there's no rest of the bet: the
      // reward and promo-back boxes decide.) A quarter line landing on the number isn't a void.
      let lose = false;
      if (voided.size && voided.size < n) {
        if (rule === 'lost') lose = true;
        else if (rule === 'min') {
          const left = n - voided.size;
          if (o.minLegs > 0 && left < o.minLegs) lose = true;
          if (o.minDec > 1) {
            let dl = 1;
            for (let i = 0; i < n; i++) if (!voided.has(i)) dl *= legDecs[i];
            if (dl < o.minDec - 1e-9) lose = true;
          }
        }
      }
      // The promo stays only if no leg void took it and its own void didn't happen
      const pOn = !hasPromo ? 1 : (lose ? 0 : 1 - q0);
      for (const [on, w] of [[true, pOn], [false, 1 - pOn]]) {
        if (!(w > 0)) continue;
        if (hasPromo && !on) pPromoLost += pS * w;
        // DraftKings ("lost below minimums") gives the voided promo back: worth this bet's EV (EV only)
        if (hasPromo && !on && lose && rule === 'min' && o.promoBack) credit += pS * w * Math.max(0, base.ev);
        if (voided.size === n) {
          const ret = 1 + (o.keepReward && on && F.kind === 'table' ? (F.n || 0) + (F.w || 0) : 0);
          if (ret > 1) rewardOnVoid = true;
          // The promo given back: worth what this bet is worth, if it's worth anything (EV only)
          else if (o.promoBack && on && hasPromo) credit += pS * w * Math.max(0, base.ev);
          all.push({ p: pS * w, ret });
          real.push({ p: pS * w, ret });
          continue;
        }
        if (voided.size + halved.size === n) {
          // Nothing left to win or lose: every other leg voided and the rest landed on their numbers
          let dm = 1;
          halved.forEach((m) => { dm *= m; });
          const ret = payFixed(dm, on);
          if (ret > 1) rewardOnVoid = true;
          all.push({ p: pS * w, ret });
          real.push({ p: pS * w, ret });
          continue;
        }
        const r = voided.size || halved.size || !on ? scen(voided, on, halved) : base;
        if (r.miss !== undefined) return Object.assign({}, base, { miss: r.miss, why: r.why || "couldn't price a voided version of the bet" });
        // Each case as one plain bet at its equivalent odds (exact for plain odds; for a payout
        // table it's CNO's own way of sizing it)
        all.push({ p: pS * w * r.P, ret: r.eqDec }, { p: pS * w * (1 - r.P), ret: 0 });
        (r.outs || []).forEach((x) => real.push({ p: pS * w * x.p, ret: x.ret }));
      }
    }
    const out = Object.assign({}, base);
    out.evPlays = base.ev;
    out.ev = all.reduce((a, x) => a + x.p * x.ret, 0) - 1 + credit;
    // A void that pays a reward is a sure gain, so size on the bet's real outcomes (as before);
    // otherwise each case as one plain bet at its equivalent odds, which is CNO's own sizing
    out.kelly = kellyOf(rewardOnVoid ? real : all);
    delete out.outs;
    out.eqDec = null;
    out.fb = null;
    out.voided = true;
    out.voidInfo = { qs, q0, pAnyVoid, pHalf, pPromoLost: hasPromo ? pPromoLost : 0, corrDropped, promoBack: credit > 0 };
    return out;
  }

  // A short description of an item for the page: "2-way, vig 4.76%", "one price (fair)", ...
  function describe(item) {
    if (item.op) return `${item.legs.length} legs joined by ${item.op === 'xor' ? '^^ (only one can win)' : '|| (either is enough)'}`;
    const L = item.legs[0];
    if ('fixed' in L) return 'one price (fair)';
    const spec = L.sides.flat().find((x) => !('p' in x));
    let vig = null;
    try { const sides = legProbs(L, fairFn('multiplicative')); if (sides) vig = sides.flat().reduce((x, y) => x + y, 0) - 1; } catch (e) { /* ignore */ }
    const parts = [`${L.sides.length}-way`];
    if (L.sides[0].length > 1) parts.push(`${L.sides[0].length} sides joined by ^`);
    if (spec) parts.push(spec.est ? "CNO's estimated juice" : spec.alt ? 'alt-line juice' : spec.juiceFrom ? "another market's juice" : 'set juice');
    if (vig !== null) parts.push(`vig ${(vig * 100).toFixed(2)}%${vig < 0 ? ' (negative: check the odds)' : ''}`);
    return parts.join(', ');
  }

  return { describe, sumJuice, itemJuice, METHOD_LETTER, calc, splitTop, stripComments, legNames, readLegs, legLines, readCorr, readFinal, evaluate, evaluateVoids, estJuice, itemChance, legP,
    CNO_METHODS, ALL_METHODS, probToAm, imp };
})();
if (typeof module !== 'undefined') module.exports = { DP };
