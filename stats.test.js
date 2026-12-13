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
console.log(`${checks - fails}/${checks} checks passed`);
process.exit(fails ? 1 : 0);
