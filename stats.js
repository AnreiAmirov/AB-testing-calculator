/**
 * stats.js
 * Pure statistical functions — no DOM, no side effects.
 * Shared between index.html (browser) and stats.test.js (Node.js).
 *
 * Functions:
 *   normInvCDF(p)                   — inverse normal CDF
 *   normCDF(z), normSF(z)           — normal CDF and upper tail (exact via incomplete gamma)
 *   tSF(t,df), tInv(p,df)           — Student t upper tail and quantile
 *   chi2SF(x,df)                    — chi-squared upper tail
 *   ciSpec(alpha,tails)             — interval level that matches the chosen test
 *   ratioSums, deltaRatio, ratioDeltaTest — ratio of totals with delta-method SE
 *   relLiftCI(mA,seA,mB,seB,z)      — Fieller interval for the relative lift B/A − 1
 *   normPDF(x, mu, sigma)           — normal PDF
 *   mean(arr)                       — sample mean
 *   variance(arr)                   — sample variance (n-1)
 */

function normInvCDF(p) {
  const a = [0,-3.969683028665376e+01,2.209460984245205e+02,-2.759285104469687e+02,1.383577518672690e+02,-3.066479806614716e+01,2.506628277459239e+00];
  const b = [0,-5.447609879822406e+01,1.615858368580409e+02,-1.556989798598866e+02,6.680131188771972e+01,-1.328068155288572e+01];
  const c = [0,-7.784894002430293e-03,-3.223964580411365e-01,-2.400758277161838e+00,-2.549732539343734e+00,4.374664141464968e+00,2.938163982698783e+00];
  const d = [0,7.784695709041462e-03,3.224671290700398e-01,2.445134137142996e+00,3.754408661907416e+00];
  const pLow=0.02425, pHigh=1-pLow; let q,r;
  if(p<pLow){q=Math.sqrt(-2*Math.log(p));return(((((c[1]*q+c[2])*q+c[3])*q+c[4])*q+c[5])*q+c[6])/((((d[1]*q+d[2])*q+d[3])*q+d[4])*q+1);}
  else if(p<=pHigh){q=p-0.5;r=q*q;return(((((a[1]*r+a[2])*r+a[3])*r+a[4])*r+a[5])*r+a[6])*q/(((((b[1]*r+b[2])*r+b[3])*r+b[4])*r+b[5])*r+1);}
  else{q=Math.sqrt(-2*Math.log(1-p));return-(((((c[1]*q+c[2])*q+c[3])*q+c[4])*q+c[5])*q+c[6])/((((d[1]*q+d[2])*q+d[3])*q+d[4])*q+1);}
}
// ── Exact distribution functions (log-gamma, incomplete gamma and beta) ──
// Lanczos log-gamma (g=7, n=9): relative error < 1e-14 for x > 0.
function lgamma(x){
  const g=[0.99999999999980993,676.5203681218851,-1259.1392167224028,771.32342877765313,-176.61502916214059,12.507343278686905,-0.13857109526572012,9.9843695780195716e-6,1.5056327351493116e-7];
  if(x<0.5) return Math.log(Math.PI/Math.abs(Math.sin(Math.PI*x)))-lgamma(1-x);
  x-=1; let a=g[0]; const t=x+7.5;
  for(let i=1;i<9;i++) a+=g[i]/(x+i);
  return 0.5*Math.log(2*Math.PI)+(x+0.5)*Math.log(t)-t+Math.log(a);
}
// Regularized upper incomplete gamma Q(a,x) = Γ(a,x)/Γ(a) (series below a+1, continued fraction above).
function gammaQ(a,x){
  if(x<=0) return 1;
  if(x<a+1){ let sum=1/a,del=sum,ap=a;
    for(let n=0;n<500;n++){ ap+=1; del*=x/ap; sum+=del; if(Math.abs(del)<Math.abs(sum)*1e-15) break; }
    return Math.max(0,1-sum*Math.exp(-x+a*Math.log(x)-lgamma(a))); }
  let b=x+1-a,c=1e300,d=1/b,h=d;
  for(let i=1;i<500;i++){ const an=-i*(i-a); b+=2; d=an*d+b; if(Math.abs(d)<1e-300)d=1e-300; c=b+an/c; if(Math.abs(c)<1e-300)c=1e-300; d=1/d; const del=d*c; h*=del; if(Math.abs(del-1)<1e-15) break; }
  return Math.exp(-x+a*Math.log(x)-lgamma(a))*h;
}
// Regularized incomplete beta I_x(a,b) via Lentz continued fraction.
function betacf(a,b,x){
  let qab=a+b,qap=a+1,qam=a-1,c=1,d=1-qab*x/qap; if(Math.abs(d)<1e-300)d=1e-300; d=1/d; let h=d;
  for(let m=1;m<500;m++){ const m2=2*m;
    let aa=m*(b-m)*x/((qam+m2)*(a+m2)); d=1+aa*d; if(Math.abs(d)<1e-300)d=1e-300; c=1+aa/c; if(Math.abs(c)<1e-300)c=1e-300; d=1/d; h*=d*c;
    aa=-(a+m)*(qab+m)*x/((a+m2)*(qap+m2)); d=1+aa*d; if(Math.abs(d)<1e-300)d=1e-300; c=1+aa/c; if(Math.abs(c)<1e-300)c=1e-300; d=1/d; const del=d*c; h*=del;
    if(Math.abs(del-1)<1e-15) break; }
  return h;
}
function betaI(x,a,b){
  if(x<=0) return 0; if(x>=1) return 1;
  const bt=Math.exp(lgamma(a+b)-lgamma(a)-lgamma(b)+a*Math.log(x)+b*Math.log(1-x));
  return x<(a+1)/(a+b+2) ? bt*betacf(a,b,x)/a : 1-bt*betacf(b,a,1-x)/b;
}
// Upper tail P(Z > z) of the standard normal, accurate far into the tail (via Q(1/2, z²/2)).
function normSF(z){ return z>=0 ? 0.5*gammaQ(0.5,z*z/2) : 1-0.5*gammaQ(0.5,z*z/2); }
function normCDF(z){ return 1-normSF(z); }
// Student t: upper tail P(T > t) with df degrees of freedom (df may be fractional, as in Welch).
function tSF(t,df){ if(!isFinite(df)||df>1e7) return normSF(t); const p=0.5*betaI(df/(df+t*t),df/2,0.5); return t>=0?p:1-p; }
// Quantile of t: smallest t with P(T ≤ t) = p (bisection on tSF, 1e-12 precision).
function tInv(p,df){ if(!isFinite(df)||df>1e7) return normInvCDF(p); let lo=-1e3,hi=1e3;
  for(let i=0;i<200;i++){ const m=(lo+hi)/2; if(1-tSF(m,df)<p) lo=m; else hi=m; } return (lo+hi)/2; }
// Chi-squared upper tail P(X > x) with df degrees of freedom.
function chi2SF(x,df){ return gammaQ(df/2,x/2); }
// Interval matched to the test: two-sided test at α ↔ (1−α) interval; one-sided at α ↔ (1−2α) two-sided interval.
// Returns the upper quantile probability and the interval level in %.
function ciSpec(alpha,tails){ return { q: tails===1 ? 1-alpha : 1-alpha/2, level: Math.round((1-alpha*(tails===1?2:1))*1000)/10 }; }
function mean(arr){return arr.reduce((s,v)=>s+v,0)/arr.length;}
function variance(arr){const m=mean(arr);return arr.reduce((s,v)=>s+(v-m)**2,0)/(arr.length-1);}

function normPDF(x, mu, sigma) {
  return Math.exp(-0.5*((x-mu)/sigma)**2) / (sigma * Math.sqrt(2*Math.PI));
}

// ───────────────────────────────────────────────────────────────────────────
// Higher-level test functions. These mirror EXACTLY the formulas used in the
// app's Analyse tab, so testing them here guarantees the live results are sound.
// All are pure (no DOM, no side effects).
// ───────────────────────────────────────────────────────────────────────────

/**
 * Two-proportion Z-test (unpooled standard error), as used for 2-group conversion.
 * @param {{n:number,c:number}} A  control: n exposed, c converted
 * @param {{n:number,c:number}} B  variant
 * @param {number} tails  1 or 2
 * @returns {{pA,pB,se,z,p,liftPct}}
 */
function twoPropZTest(A, B, tails = 2) {
  const pA = A.c / A.n, pB = B.c / B.n;
  const se = Math.sqrt(pA*(1-pA)/A.n + pB*(1-pB)/B.n);
  const z = (pB - pA) / se;
  const p = tails === 2 ? 2*normSF(Math.abs(z)) : normSF(z);
  return { pA, pB, se, z, p, liftPct: (pB-pA)/pA*100 };
}

/**
 * Chi-squared statistic for a k-variant conversion table, exact p-value from the
 * chi-squared distribution (regularized incomplete gamma).
 * @param {Array<{n:number,c:number}>} variants
 * @returns {{chi2,df,p}}
 */
function chiSquaredConversion(variants) {
  const total = variants.reduce((s,v)=>s+v.n, 0);
  const totalConv = variants.reduce((s,v)=>s+v.c, 0);
  const pPool = totalConv / total;
  let chi2 = 0;
  for (const v of variants) {
    const exp = v.n * pPool;
    chi2 += (v.c-exp)**2/exp + ((v.n-v.c)-v.n*(1-pPool))**2/(v.n*(1-pPool));
  }
  const df = variants.length - 1;
  const p = chi2SF(chi2, df);
  return { chi2, df, p };
}

/**
 * Holm–Bonferroni step-down across (k-1) variant-vs-control comparisons.
 * @param {Array<{n:number,c:number}>} variants  index 0 = control
 * @param {number} alpha
 * @returns {{ comparisons: Array<{i,p,thr,significant,lift}>, bestIdx }}
 */
function holmBonferroni(variants, alpha = 0.05) {
  const A = { ...variants[0], p: variants[0].c/variants[0].n };
  const k = variants.length - 1;
  const comps = [];
  for (let i = 1; i < variants.length; i++) {
    const v = { ...variants[i], p: variants[i].c/variants[i].n };
    const seAB = Math.sqrt(A.p*(1-A.p)/A.n + v.p*(1-v.p)/v.n);
    const zAB = (v.p - A.p) / seAB;
    const pvAB = 2*normSF(Math.abs(zAB));
    comps.push({ i, p: pvAB, lift: (v.p-A.p)/A.p*100 });
  }
  const ordered = comps.slice().sort((a,b)=>a.p-b.p);
  let stillRejecting = true;
  ordered.forEach((c, rank) => {
    const thr = alpha / (k - rank);
    c.thr = thr;
    c.significant = stillRejecting && c.p < thr;
    if (!c.significant) stillRejecting = false;
  });
  // best variant: highest rate among significant positive-lift winners
  let bestIdx = -1, bestRate = -Infinity;
  comps.forEach(c => {
    const rate = variants[c.i].c/variants[c.i].n;
    if (c.significant && c.lift > 0 && rate > bestRate) { bestRate = rate; bestIdx = c.i; }
  });
  return { comparisons: comps, bestIdx };
}

/**
 * Welch's t-test (unequal variances): p-value from Student's t with
 * Welch–Satterthwaite degrees of freedom — matches the app's runWelchT.
 * @param {{n,mean,sd}} A
 * @param {{n,mean,sd}} B
 * @param {number} tails
 * @returns {{se,t,df,p,liftPct}}
 */
function welchT(A, B, tails = 2) {
  const se = Math.sqrt(A.sd**2/A.n + B.sd**2/B.n);
  const t = (B.mean - A.mean) / se;
  const df = (A.sd**2/A.n + B.sd**2/B.n)**2 /
             ((A.sd**2/A.n)**2/(A.n-1) + (B.sd**2/B.n)**2/(B.n-1));
  const p = tails === 2 ? 2*tSF(Math.abs(t), df) : tSF(t, df);
  return { se, t, df, p, liftPct: (B.mean-A.mean)/A.mean*100 };
}

// Export for Node.js test runner (no effect in browser)

// ── Ratio of totals (delta method) and relative lift ──────────────────────
// A ratio metric such as revenue/orders or clicks/views is Σx / Σy over users.
// Sufficient statistics per group: n users, Σx, Σy, Σx², Σy², Σxy.
function ratioSums(pairs){
  const s={n:0,sx:0,sy:0,sxx:0,syy:0,sxy:0};
  for(const [x,y] of pairs){ s.n++; s.sx+=x; s.sy+=y; s.sxx+=x*x; s.syy+=y*y; s.sxy+=x*y; }
  return s;
}
// Ratio R = Σx/Σy and its delta-method variance:
// Var(R) ≈ (σx²/ȳ² − 2·x̄·σxy/ȳ³ + x̄²·σy²/ȳ⁴) / n   (sample variances and covariance, n−1)
function deltaRatio(s){
  const n=s.n, mx=s.sx/n, my=s.sy/n;
  const vx=(s.sxx-n*mx*mx)/(n-1), vy=(s.syy-n*my*my)/(n-1), cxy=(s.sxy-n*mx*my)/(n-1);
  const R=mx/my;
  const v=(vx/(my*my) - 2*mx*cxy/Math.pow(my,3) + mx*mx*vy/Math.pow(my,4))/n;
  return { n, R, var:Math.max(v,0), se:Math.sqrt(Math.max(v,0)), meanX:mx, meanY:my, sdX:Math.sqrt(vx), sdY:Math.sqrt(vy), cov:cxy };
}
// Interval for the relative lift B/A − 1 (Fieller's method). It is the set of ρ with
// |mB − ρ·mA| / √(seB² + ρ²·seA²) ≤ z, so it excludes 0 exactly when the test on mB − mA
// (with SE √(seA² + seB²)) is significant — verdict and interval never disagree.
// Falls back to the delta-method interval when mA itself is not clearly away from zero.
function relLiftCI(mA, seA, mB, seB, zq){
  const rel=mB/mA-1, seDelta=Math.sqrt(seB*seB/(mA*mA) + mB*mB*seA*seA/Math.pow(mA,4));
  const a=mA*mA-zq*zq*seA*seA, c=mB*mB-zq*zq*seB*seB, disc=mA*mA*mB*mB-a*c;
  if(a>0 && disc>=0){
    const r=Math.sqrt(disc), lo=(mA*mB-r)/a-1, hi=(mA*mB+r)/a-1;
    return { rel, se:seDelta, lo:Math.min(lo,hi), hi:Math.max(lo,hi), method:'fieller' };
  }
  return { rel, se:seDelta, lo:rel-zq*seDelta, hi:rel+zq*seDelta, method:'delta' };
}
// Two-group test on the ratio of totals; z-test on the difference of ratios.
function ratioDeltaTest(sA, sB, tails=2){
  const A=deltaRatio(sA), B=deltaRatio(sB);
  const diff=B.R-A.R, se=Math.sqrt(A.var+B.var), z=diff/se;
  const p= tails===2 ? 2*normSF(Math.abs(z)) : normSF(z);
  return { A, B, diff, se, z, p, liftPct:(B.R-A.R)/A.R*100 };
}

// ── CUPED: variance reduction with the same metric measured before the test ──
// y = metric during the test, x = the same metric before it (one pair per unit, same order).
// θ = cov(y, x) / var(x) over all units of all groups together; adjusted y' = y − θ·(x − x̄).
// The adjustment has mean zero overall, so the difference between groups keeps its meaning
// while the noise explained by past behaviour is removed.
function cupedAdjust(groups){
  let n=0, sx=0, sy=0;
  for(const g of groups){ for(let i=0;i<g.y.length;i++){ n++; sx+=g.x[i]; sy+=g.y[i]; } }
  const mx=sx/n, my=sy/n; let cxy=0, vx=0, vy=0;
  for(const g of groups){ for(let i=0;i<g.y.length;i++){ const dx=g.x[i]-mx, dy=g.y[i]-my; cxy+=dx*dy; vx+=dx*dx; vy+=dy*dy; } }
  const theta = vx>0 ? cxy/vx : 0, rho = (vx>0&&vy>0) ? cxy/Math.sqrt(vx*vy) : 0;
  const adj = groups.map(g => g.y.map((v,i) => v - theta*(g.x[i]-mx)));
  const se2 = arrs => arrs.reduce((s,a)=>s+variance(a)/a.length,0);
  const varReduction = 1 - se2(adj)/se2(groups.map(g=>g.y));
  return { theta, rho, xMean:mx, adj, varReduction };
}

// ── Input parsing: numbers typed, pasted or read from a file ──────────────
// A comma can be a decimal mark (1,5), a list separator (1,5,7) or a thousands mark (1,500).
// These functions decide from the whole input and report "ambiguous" instead of guessing silently.
const NUM_RE=/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;
const THOU_RE=/^[+-]?[1-9]\d{0,2}(,\d{3})+$/;            // 1,234 or 1,234,567
const THOU_DOT_RE=/^[+-]?[1-9]\d{0,2}(,\d{3})+\.\d+$/;   // 1,234.50
function numClean(t){
  return String(t).replace(/^\uFEFF/,'').replace(/\u2212/g,'-')
    .replace(/^([ \t]*[+-]?\d{1,3})((?:[\u00a0\u202f\u2009]\d{3})+)(?=[ \t]*$|[.,;\t])/gm,(m,a,b)=>a+b.replace(/[\u00a0\u202f\u2009]/g,''));
}
function toNum(tok,decimalComma){
  const x=decimalComma ? tok.replace(',','.') : tok;
  return NUM_RE.test(x) ? Number(x) : NaN;
}
// A list of values → { vals, comma:'decimal'|'list'|null } or { err:'bad'|'ambiguous', sample }.
function parseNumberList(text){
  const t=numClean(text), lines=t.split(/\n+/).map(l=>l.trim()).filter(Boolean);
  // "1 200" on its own line: a thousands space or two values?
  if(lines.length>1){
    const sp=lines.find(l=>/^[+-]?[1-9]\d{0,2}( \d{3})+([.,]\d+)?$/.test(l));
    if(sp && lines.every(l=>/^[+-]?(\d{1,3}( \d{3})+|\d+)([.,]\d+)?$/.test(l))) return { err:'ambiguous', sample:sp };
  }
  const chunks=t.split(/[\s;]+/).map(c=>c.replace(/^,+|,+$/g,'')).filter(Boolean);
  const inner=chunks.filter(c=>c.includes(','));
  let comma=null, toks=chunks;
  if(inner.length){
    const td=inner.find(c=>THOU_DOT_RE.test(c));
    if(td) return { err:'ambiguous', sample:td };
    const multi=inner.some(c=>c.indexOf(',')!==c.lastIndexOf(','));
    if(chunks.length===1){
      if(!multi) return { err:'ambiguous', sample:inner[0] };
      comma='list';
    } else if(multi){
      if(inner.every(c=>THOU_RE.test(c))) return { err:'ambiguous', sample:inner[0] };
      comma='list';
    } else if(chunks.some(c=>c.includes('.'))) comma='list';
    else if(inner.every(c=>THOU_RE.test(c))) return { err:'ambiguous', sample:inner[0] };
    else comma='decimal';
    if(comma==='list') toks=chunks.flatMap(c=>c.split(',')).filter(Boolean);
  }
  const vals=[];
  for(const k of toks){ const v=toNum(k,comma==='decimal'); if(!isFinite(v)) return { err:'bad', sample:k }; vals.push(v); }
  return { vals, comma };
}
// One pair per line (numerator, denominator) → { pairs, comma } or { err, sample }.
function parseNumberPairs(text){
  const lines=numClean(text).split(/\n+/).map(l=>l.trim()).filter(Boolean);
  let rows=lines.map(l=>l.split(/[\s;]+/).map(c=>c.replace(/^,+|,+$/g,'')).filter(Boolean)), comma=null;
  if(rows.length && rows.every(r=>r.length===1)) rows=rows.map(r=>r[0].split(','));      // "2450,3"
  else {
    const wc=rows.flat().filter(c=>c.includes(','));
    if(wc.length){
      if(rows.flat().some(c=>c.includes('.')) || wc.every(c=>THOU_RE.test(c))) return { err:'ambiguous', sample:wc[0] };
      comma='decimal';
    }
  }
  const pairs=[];
  for(let i=0;i<rows.length;i++){
    if(rows[i].length!==2) return { err:'shape', sample:lines[i] };
    const x=toNum(rows[i][0],comma==='decimal'), y=toNum(rows[i][1],comma==='decimal');
    if(!isFinite(x)||!isFinite(y)||y<0) return { err:'bad', sample:lines[i] };
    pairs.push([x,y]);
  }
  return { pairs, comma };
}
// Reader for one column of a file: looks at the whole column once, then converts cell by cell.
// hint 'decimal' — a comma is known to be a decimal mark (a CSV separated by semicolons).
// Returns { read(cell) → number or NaN } or { err:'ambiguous', sample }.
function columnReader(cells,hint){
  const norm=c=>String(c).replace(/\u2212/g,'-').replace(/[\s\u00a0\u202f\u2009]/g,'');
  const st=cells.filter(c=>typeof c==='string'&&c.trim()!=='').map(norm), wc=st.filter(c=>c.includes(','));
  let drop='', dec='';                                      // characters to remove / to read as the decimal mark
  if(wc.length){
    const both=wc.filter(c=>c.includes('.'));
    if(both.length){
      const dotLast=both.every(c=>c.lastIndexOf('.')>c.lastIndexOf(',')), commaLast=both.every(c=>c.lastIndexOf(',')>c.lastIndexOf('.'));
      if(dotLast) drop=','; else if(commaLast){ drop='.'; dec=','; } else return { err:'ambiguous', sample:both[0] };
    } else if(wc.some(c=>c.indexOf(',')!==c.lastIndexOf(','))) drop=',';
    else if(wc.every(c=>THOU_RE.test(c)) && hint!=='decimal') return { err:'ambiguous', sample:wc[0] };
    else dec=',';
  }
  return { read:c=>{
    if(typeof c==='number') return c;
    if(c==null||typeof c==='boolean') return NaN;
    let x=norm(c); if(drop) x=x.split(drop).join(''); if(dec) x=x.replace(dec,'.');
    return NUM_RE.test(x)?Number(x):NaN;
  } };
}
// CSV text → { rows, hint }. Guesses the separator from the header and understands quoted cells.
function parseCSV(text){
  text=text.replace(/^\uFEFF/,'');
  const first=text.split(/\r?\n/)[0], cnt=c=>first.split(c).length-1;
  const sep=cnt(';')>cnt(',')?';':cnt('\t')>cnt(',')?'\t':',';
  const rows=[]; let row=[], cell='', q=false;
  const endRow=()=>{ row.push(cell); cell=''; if(row.some(c=>c.trim()!=='')) rows.push(row); row=[]; };
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(q){ if(ch==='"'){ if(text[i+1]==='"'){ cell+='"'; i++; } else q=false; } else cell+=ch; }
    else if(ch==='"'&&cell.trim()==='') { q=true; cell=''; }
    else if(ch===sep){ row.push(cell); cell=''; }
    else if(ch==='\n') endRow();
    else if(ch!=='\r') cell+=ch;
  }
  if(cell!==''||row.length) endRow();
  // "A,1,5" under a two-column header: the comma is both the separator and the decimal mark
  const w=rows.length?rows[0].length:0, extra=rows.slice(1).find(r=>r.slice(w).some(c=>c.trim()!==''));
  return { rows, hint:sep===';'?'decimal':null, extra:extra?extra.join(sep):null };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    normInvCDF, normCDF, normSF, normPDF, mean, variance,
    lgamma, gammaQ, betaI, tSF, tInv, chi2SF, ciSpec,
    ratioSums, deltaRatio, relLiftCI, ratioDeltaTest,
    twoPropZTest, chiSquaredConversion, holmBonferroni, welchT, cupedAdjust,
    parseNumberList, parseNumberPairs, columnReader, parseCSV
  };
}
