// Runs in Node: compares stats.js against reference values computed with SciPy (stats_ref.json).
// Usage: node stats.test.js   — exits with code 1 on any mismatch.
const S = require('./stats.js');
const ref = require('./stats_ref.json');
let fails = 0, checks = 0;
function near(name, got, want, rel = 1e-6, abs = 1e-12) {
  checks++;
  const ok = Math.abs(got - want) <= Math.max(abs, rel * Math.abs(want));
  if (!ok) { fails++; console.log(`FAIL ${name}: got ${got}, want ${want}`); }
}
ref.normSF.forEach(([z, p]) => near(`normSF(${z})`, S.normSF(z), p));
ref.tSF.forEach(([t, df, p]) => near(`tSF(${t},${df})`, S.tSF(t, df), p));
ref.tInv.forEach(([p, df, q]) => near(`tInv(${p},${df})`, S.tInv(p, df), q, 1e-7));
ref.chi2SF.forEach(([x, df, p]) => near(`chi2SF(${x},${df})`, S.chi2SF(x, df), p));
ref.welch.forEach(([n1, m1, s1, n2, m2, s2, p]) =>
  near(`welchT n=${n1}/${n2}`, S.welchT({ n: n1, mean: m1, sd: s1 }, { n: n2, mean: m2, sd: s2 }).p, p));
ref.ztest.forEach(([a, b, c, d, p]) => near(`twoPropZTest ${b}/${a} vs ${d}/${c}`, S.twoPropZTest({ n: a, c: b }, { n: c, c: d }).p, p));
ref.chi2conv.forEach(([v, chi, df, p]) => {
  const r = S.chiSquaredConversion(v);
  near(`chi2 stat k=${v.length}`, r.chi2, chi, 1e-9); near(`chi2 p k=${v.length}`, r.p, p);
});
// Interval level must match the test: two-sided α=0.05 → 95%, one-sided α=0.05 → 90%.
const c1 = S.ciSpec(0.05, 2), c2 = S.ciSpec(0.05, 1), c3 = S.ciSpec(0.01, 2);
near('ciSpec level 2-sided', c1.level, 95); near('ciSpec q 2-sided', c1.q, 0.975);
near('ciSpec level 1-sided', c2.level, 90); near('ciSpec q 1-sided', c2.q, 0.95);
near('ciSpec level α=0.01', c3.level, 99);
// Ratio of totals: delta-method SE and test against NumPy reference.
{
  const d = ref.delta;
  const r = S.ratioDeltaTest(S.ratioSums(d.A), S.ratioSums(d.B), 2);
  near('delta R_A', r.A.R, d.RA, 1e-9); near('delta R_B', r.B.R, d.RB, 1e-9);
  near('delta SE A', r.A.se, d.seA, 1e-7); near('delta SE B', r.B.se, d.seB, 1e-7);
  near('delta z', r.z, d.z, 1e-7); near('delta p', r.p, d.p, 1e-6);
  const rl = S.relLiftCI(r.A.R, r.A.se, r.B.R, r.B.se, 1.959963984540054);
  near('delta rel lift', rl.rel, d.rel, 1e-9); near('delta rel SE', rl.se, d.serel, 1e-7);
  near('Fieller lo', rl.lo, d.fieller[0], 1e-7); near('Fieller hi', rl.hi, d.fieller[1], 1e-7);
  // consistency: interval excludes 0  <=>  two-sided test significant at the same level
  checks++; if ((rl.lo > 0 || rl.hi < 0) !== (r.p < 0.05)) { fails++; console.log('FAIL verdict/interval disagree'); }
  const [pa, sa, pb, sb, zq, lo, hi] = ref.relLift;
  const c = S.relLiftCI(pa, sa, pb, sb, zq);
  near('relLiftCI lo', c.lo, lo, 1e-9); near('relLiftCI hi', c.hi, hi, 1e-9);
}
// Property: for 2000 random conversion tests the relative interval excludes 0 iff p < α.
{
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  let bad = 0;
  for (let i = 0; i < 2000; i++) {
    const nA = 200 + Math.floor(rnd() * 20000), nB = 200 + Math.floor(rnd() * 20000);
    const pA = 0.01 + rnd() * 0.3, pB = pA * (0.85 + rnd() * 0.3);
    const cA = Math.round(nA * pA), cB = Math.round(nB * pB);
    for (const [alpha, tails] of [[0.05, 2], [0.1, 2], [0.01, 2], [0.05, 1]]) {
      const t = S.twoPropZTest({ n: nA, c: cA }, { n: nB, c: cB }, tails);
      const cs = S.ciSpec(alpha, tails), z = S.normInvCDF(cs.q);
      const a = cA / nA, b = cB / nB;
      const ci = S.relLiftCI(a, Math.sqrt(a * (1 - a) / nA), b, Math.sqrt(b * (1 - b) / nB), z);
      const sig = tails === 2 ? t.p < alpha : (t.p < alpha);
      const excl = tails === 2 ? (ci.lo > 0 || ci.hi < 0) : ci.lo > 0;
      if (Math.abs(t.p - alpha) > 1e-9 && sig !== excl && !(tails === 1 && b < a)) bad++;
    }
  }
  checks++; if (bad) { fails++; console.log(`FAIL verdict/interval disagree in ${bad} random cases`); }
}
// CUPED: θ, correlation, adjusted group means/SD and the Welch p-value on adjusted values, against NumPy/SciPy.
{
  const c = ref.cuped;
  const r = S.cupedAdjust([{ y: c.yA, x: c.xA }, { y: c.yB, x: c.xB }]);
  near('cuped theta', r.theta, c.theta, 1e-9); near('cuped rho', r.rho, c.rho, 1e-9);
  near('cuped var reduction', r.varReduction, c.red, 1e-9);
  const A = { n: r.adj[0].length, mean: S.mean(r.adj[0]), sd: Math.sqrt(S.variance(r.adj[0])) };
  const B = { n: r.adj[1].length, mean: S.mean(r.adj[1]), sd: Math.sqrt(S.variance(r.adj[1])) };
  near('cuped mean A', A.mean, c.meanA, 1e-9); near('cuped mean B', B.mean, c.meanB, 1e-9);
  near('cuped sd A', A.sd, c.sdA, 1e-9); near('cuped sd B', B.sd, c.sdB, 1e-9);
  near('cuped welch p', S.welchT(A, B).p, c.p, 1e-6);
  // with x unrelated to y the adjustment must leave the data almost unchanged (θ≈0)
  const z = S.cupedAdjust([{ y: [1, 2, 3, 4], x: [5, 5, 5, 5] }, { y: [2, 3, 4, 5], x: [5, 5, 5, 5] }]);
  near('cuped zero-variance x', z.theta, 0, 0, 1e-12);
}
console.log(`${checks - fails}/${checks} checks passed`);
process.exit(fails ? 1 : 0);
