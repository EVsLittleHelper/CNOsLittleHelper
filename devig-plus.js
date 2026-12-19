// ====================================================
// DEVIG+ : devig methods beyond CNO's four (used by devig-plus.html).
// Input: implied probabilities r_i = 1 / decimal odds (2 or more outcomes, any overround).
// Output: fair probabilities summing to 1, or null when a method has no answer for that line.
// Checked against independent implementations and published references (Dec 2026).
// ====================================================

function dpBisect(f, lo, hi, iters = 200) {
  let flo = f(lo);
  if (flo === 0) return lo;
  const fhi = f(hi);
  if (fhi === 0) return hi;
  if (!Number.isFinite(flo) || !Number.isFinite(fhi) || (flo > 0) === (fhi > 0)) return NaN; // root not inside the bracket
  for (let i = 0; i < iters; i++) {
    const m = (lo + hi) / 2;
    const fm = f(m);
    if (fm === 0) return m;
    if ((flo > 0) === (fm > 0)) { lo = m; flo = fm; } else hi = m;
  }
  return (lo + hi) / 2;
}
const dpSum = (a) => a.reduce((s, x) => s + x, 0);
// A method that would give a negative probability has no answer for that line: return null, never a bad number.
const dpNoNeg = (p) => (p.every(v => v >= 0 && v <= 1) ? p : null);

// ---- Existing four (copied from config.js for comparison) ----
function dpMultiplicative(r) { const S = dpSum(r); return r.map(x => x / S); }
function dpAdditive(r) { const S = dpSum(r); return dpNoNeg(r.map(x => x - (S - 1) / r.length)); }
function dpPower(r) {
  const k = dpBisect(k => dpSum(r.map(x => Math.pow(x, k))) - 1, 1e-6, 50);
  if (!Number.isFinite(k)) return null;
  return r.map(x => Math.pow(x, k));
}
function dpShin(r) {
  const S = dpSum(r);
  // Two algebraically equal forms of (sqrt(z^2 + 4(1-z)q) - z) / (2(1-z)); each is only stable on one side of z = 0:
  // z >= 0: conjugate 2q / (sqrt + z), no cancellation for tiny q (longshots); z < 0: the original (sqrt - z adds two positives).
  const f = (z, x) => {
    const q = x * x / S, w = Math.sqrt(z * z + 4 * (1 - z) * q);
    return z >= 0 ? 2 * q / (w + z) : (w - z) / (2 * (1 - z));
  };
  const z = dpBisect(z => dpSum(r.map(x => f(z, x))) - 1, -0.999, 0.999);
  if (!Number.isFinite(z)) return null;
  return r.map(x => f(z, x));
}

// ---- New candidates ----

// Odds ratio (Cheung 2015; Buchdahl's "Wisdom of the Crowd"): r/(1-r) = OR * p/(1-p) for one OR.
// Same as subtracting one constant from every side's log-odds (logit shift).
function dpOddsRatio(r) {
  const p = (c) => r.map(x => x / (c + x - c * x)); // p = r / (OR + r - OR*r)
  // sum p(c) is decreasing in c; OR < 1 when the line has negative vig
  const lc = dpBisect(lc => dpSum(p(Math.exp(lc))) - 1, -20, 20);
  if (!Number.isFinite(lc)) return null;
  return p(Math.exp(lc));
}

// Probit: one constant subtracted from every side's normal quantile: p = Phi(PhiInv(r) - c)
function dpProbit(r) {
  const q = r.map(x => dpNormInv(x));
  const c = dpBisect(c => dpSum(q.map(v => dpNormCdf(v - c))) - 1, -10, 10);
  if (!Number.isFinite(c)) return null;
  return q.map(v => dpNormCdf(v - c));
}

// Balanced book (Fingleton & Waldron 1999, a Shin variant: the book minimizes its worst case).
// Closed form: z = (S - 1) / (n - 1), p = (r - z) / (1 - z)
function dpBalancedBook(r) {
  const S = dpSum(r), n = r.length;
  const z = (S - 1) / (n - 1);
  return dpNoNeg(r.map(x => (x - z) / (1 - z)));
}

// Jensen-Shannon distance (Christopher D. Long): every side sits the same binary JS distance D from
// its implied probability (fair p below r when there's vig), D chosen so the p's sum to 1.
// Binary JS distance between p and r, written with log1p so it stays accurate when p and r are very close
// (the plain log(a/b) form cancels completely at tiny vig).
function dpBinJsd(p, r) {
  const s1 = p + r, s2 = 2 - p - r;
  let klp = 0, klr = 0; // KL(p||m) and KL(r||m), m = (p+r)/2
  if (p > 0) klp += p * Math.log1p((p - r) / s1);
  if (1 - p > 0) klp += (1 - p) * Math.log1p((r - p) / s2);
  if (r > 0) klr += r * Math.log1p((r - p) / s1);
  if (1 - r > 0) klr += (1 - r) * Math.log1p((p - r) / s2);
  return Math.sqrt(Math.max(0, klp / 2 + klr / 2));
}
function dpJsd(r) {
  const S = dpSum(r);
  if (Math.abs(S - 1) < 1e-12) return r.map(x => x / S); // no vig: nothing to remove
  const down = S > 1; // vig: fair below implied; negative vig: fair above implied
  const sideP = (D, x) => {
    if (D <= 0) return x;
    if (D >= dpBinJsd(down ? 0 : 1, x)) return down ? 0 : 1; // as far as it can go
    // binJsd(p, x) grows as p moves away from x; search on the correct side of x
    if (down) return dpBisect(p => dpBinJsd(p, x) - D, 1e-15, x, 64);
    return dpBisect(p => D - dpBinJsd(p, x), x, 1 - 1e-15, 64);
  };
  // largest D any side can take (p at the boundary)
  const Dmax = Math.min(...r.map(x => dpBinJsd(down ? 0 : 1, x)));
  // No answer when even the largest distance can't remove the vig (a side would go below 0)
  if ((down ? 1 : -1) * (dpSum(r.map(x => sideP(Dmax, x))) - 1) > 1e-12) return null;
  const D = dpBisect(D => (down ? 1 : -1) * (dpSum(r.map(x => sideP(D, x))) - 1), 0, Dmax, 64);
  return r.map(x => sideP(D, x));
}

// Goto conversion (Kaito Goto): every side reduced by the same number of "standard errors",
// se_i = sqrt(1 - r_i) (matches the package's published examples). Closed form.
function dpGoto(r) {
  const S0 = dpSum(r);
  if (Math.abs(S0 - 1) < 1e-12) return r.map(x => x / S0);
  if (S0 < 1) return null; // package refuses lines with no vig to remove
  const se = r.map(x => Math.sqrt(1 - x));
  const step = (dpSum(r) - 1) / dpSum(se);
  return dpNoNeg(r.map((x, i) => x - se[i] * step));
}

// ---- Normal distribution helpers (double precision) ----
function dpErfc(x) {
  // W. J. Cody's rational approximations (as in many libms), accurate to ~1e-16 relative
  const ax = Math.abs(x);
  let res;
  if (ax < 0.5) {
    const t = x * x;
    const p = [3.16112374387056560e00, 1.13864154151050156e02, 3.77485237685302021e02, 3.20937758913846947e03, 1.85777706184603153e-1];
    const q = [2.36012909523441209e01, 2.44024637934444173e02, 1.28261652607737228e03, 2.84423683343917062e03];
    let num = p[4] * t, den = t;
    for (let i = 0; i < 3; i++) { num = (num + p[i]) * t; den = (den + q[i]) * t; }
    const erf = x * (num + p[3]) / (den + q[3]);
    return 1 - erf;
  } else if (ax < 4) {
    const c = [5.64188496988670089e-1, 8.88314979438837594e00, 6.61191906371416295e01, 2.98635138197400131e02, 8.81952221241769090e02, 1.71204761263407058e03, 2.05107837782607147e03, 1.23033935479799725e03, 2.15311535474403846e-8];
    const d = [1.57449261107098347e01, 1.17693950891312499e02, 5.37181101862009858e02, 1.62138957456669019e03, 3.29079923573345963e03, 4.36261909014324716e03, 3.43936767414372164e03, 1.23033935480374942e03];
    let num = c[8] * ax, den = ax;
    for (let i = 0; i < 7; i++) { num = (num + c[i]) * ax; den = (den + d[i]) * ax; }
    res = (num + c[7]) / (den + d[7]);
  } else {
    const p = [3.05326634961232344e-1, 3.60344899949804439e-1, 1.25781726111229246e-1, 1.60837851487422766e-2, 6.58749161529837803e-4, 1.63153871373020978e-2];
    const q = [2.56852019228982242e00, 1.87295284992346725e00, 5.27905102951428412e-1, 6.05183413124413191e-2, 2.33520497626869185e-3];
    const z = 1 / (ax * ax);
    let num = p[5] * z, den = z;
    for (let i = 0; i < 4; i++) { num = (num + p[i]) * z; den = (den + q[i]) * z; }
    res = z * (num + p[4]) / (den + q[4]);
    res = (1 / Math.sqrt(Math.PI) - res) / ax;
  }
  // multiply by exp(-x^2) carefully
  const xsq = Math.trunc(ax * 16) / 16;
  const del = (ax - xsq) * (ax + xsq);
  res = Math.exp(-xsq * xsq) * Math.exp(-del) * res;
  return x < 0 ? 2 - res : res;
}
function dpNormCdf(x) { return 0.5 * dpErfc(-x / Math.SQRT2); }
function dpNormInv(p) {
  // Acklam's approximation, then two Halley steps on dpNormCdf
  const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
  const b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
  const c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
  const d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
  const pl = 0.02425;
  let x;
  if (p < pl) { const q = Math.sqrt(-2 * Math.log(p)); x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  else if (p <= 1 - pl) { const q = p - 0.5, t = q * q; x = (((((a[0] * t + a[1]) * t + a[2]) * t + a[3]) * t + a[4]) * t + a[5]) * q / (((((b[0] * t + b[1]) * t + b[2]) * t + b[3]) * t + b[4]) * t + 1); }
  else { const q = Math.sqrt(-2 * Math.log(1 - p)); x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  for (let i = 0; i < 2; i++) {
    const e = dpNormCdf(x) - p;
    const u = e * Math.sqrt(2 * Math.PI) * Math.exp(x * x / 2);
    x = x - u / (1 + x * u / 2);
  }
  return x;
}

const DP_METHODS = {
  multiplicative: dpMultiplicative, additive: dpAdditive, power: dpPower, shin: dpShin,
  oddsRatio: dpOddsRatio, probit: dpProbit, balancedBook: dpBalancedBook, jsd: dpJsd, goto: dpGoto
};
// Input: implied probabilities (1 / decimal odds). Anything that isn't a clean line returns null.
function dpValid(r) {
  return Array.isArray(r) && r.length >= 2 && r.every(x => typeof x === 'number' && Number.isFinite(x) && x > 0 && x < 1);
}
function dpDevig(r, method) {
  const f = DP_METHODS[method];
  if (!f || !dpValid(r)) return null;
  const p = f(r);
  return p && p.every(Number.isFinite) ? p : null;
}

if (typeof module !== 'undefined') module.exports = { dpDevig, DP_METHODS, dpNormCdf, dpNormInv, dpBinJsd };
