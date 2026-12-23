#!/usr/bin/env python3
"""Checks the calculator page with wrong, edge and awkward input. Run: python3 calc_test.py
Every case must end with a clear message or a correct number: no NaN or Infinity, no frozen page, no English text in the RU version."""
import re, sys, pathlib
from playwright.sync_api import sync_playwright

BASE = pathlib.Path(__file__).resolve().parent
URL = 'file://' + str(BASE / 'ab-testing.html')
BAD = re.compile(r'NaN|Infinity|∞|не число|undefined|\{[a-z]{1,2}\}')
fails, checks = [], 0


def check(name, cond, detail=''):
    global checks
    checks += 1
    if not cond:
        fails.append(f'{name}: {str(detail)[:260]}')


def english(text):
    return [l for l in text.split('\n') if not re.search('[а-яё]', l, re.I) and len(re.findall(r'\b[A-Za-z]{4,}\b', l)) > 2]


SET_CONV = """r=>{while(document.querySelectorAll('#conv-variants .variant-row').length<r.length)addConvVariant();
  document.querySelectorAll('#conv-variants .variant-row').forEach((e,i)=>{e.querySelector('.cv-users').value=r[i][0];e.querySelector('.cv-conv').value=r[i][1]});
  analyseConversion()}"""
SET_CONT = """r=>{document.querySelectorAll('#cont-variants .cv-raw-ta').forEach((e,i)=>e.value=r[i]);toggleCuped(r.length>2);
  if(r.length>2)document.querySelectorAll('#cont-variants .cv-pre-ta').forEach((e,i)=>e.value=r[i+2]);analyseContinuous()}"""
SET_PLAN = """r=>{selectPlanMetric(r.m,document.getElementById(r.m==='conversion'?'plan-btn-conversion':'plan-btn-continuous'));
  for(const k in r)if(k!=='m')document.getElementById(k).value=r[k];calcSampleSize()}"""

with sync_playwright() as p:
    b = p.chromium.launch()

    def fresh(query='?tab=analyse&lang=ru', w=1280):
        pg = b.new_page(viewport={'width': w, 'height': 900})
        pg.js = []
        pg.on('pageerror', lambda e: pg.js.append(str(e)))
        pg.goto(URL + query, wait_until='domcontentloaded')
        pg.wait_for_timeout(350)
        if 'analyse' in query:
            pg.evaluate("window.__dySetView('classic', true)")
        return pg

    def run(pg, js, arg, box):
        pg.evaluate(js, arg)
        pg.wait_for_timeout(60)                       # charts are drawn after the result: a frozen page would stop here
        return pg.evaluate("i=>document.getElementById(i).innerText", box)

    pg = fresh()
    check('link with lang=ru: the button offers EN', pg.evaluate("document.getElementById('lang-label').textContent") == 'EN')
    # ── conversion ──
    for rows, want in [([[1000, 0], [1000, 0]], 'Ни в одной группе'), ([[100, 100], [100, 100]], '100%'), ([[1000, 50], [1000, 1200]], 'Группа B: конверсий'),
                       ([[1000, -5], [1000, 50]], 'Группа A'), ([[1000.5, 5], [1000, 50]], 'Группа A'), ([[0, 0], [1000, 50]], 'Группа A'), ([['', ''], [1000, 50]], 'Заполните')]:
        t = run(pg, SET_CONV, rows, 'conv-result')
        check(f'conv {rows}', want in t and 'p =' not in t and not BAD.search(t), t)
    t = run(pg, SET_CONV, [[1000, 0], [1000, 8]], 'conv-result')
    check('conv: zero control', '+0.80 п.п.' in t and 'Разница B − A' in t and not BAD.search(t), t)
    t = run(pg, SET_CONV, [[50000, 2500], [50000, 2200]], 'conv-result')
    check('conv: worse is not called "not significant"', 'значимо хуже' in t and 'ещё не значим' not in t and 'в худшую сторону' in t, t)
    pg.evaluate("document.getElementById('a-prereg-mde').value=30;document.getElementById('a-monthly-visitors').value=1e5;document.getElementById('a-avg-order').value=50")
    t = run(pg, SET_CONV, [[50000, 2500], [50000, 2800]], 'conv-result')
    check('conv: preregistered effect in Russian', 'меньше, чем планировали' in t and not english(t) and not BAD.search(t), (english(t), t))
    t = run(pg, SET_CONV, [[50000, 2500], [50000, 2520]], 'conv-result')
    check('conv: projection shows a possible loss', '−$' in t, t)
    for rows in ([[1000, 0], [1000, 0], [1000, 20]], [[1000, 0], [1000, 0], [1000, 0]], [[1000, 50], [1000, 51], [1000, 10]]):
        t = run(pg, SET_CONV, rows, 'conv-result')
        check(f'conv multi {rows}', len(t) > 40 and not BAD.search(t), t)
    check('conv multi: a significantly worse variant is not the best one', 'Лучший вариант' not in t, t)

    # ── continuous ──
    err = [(['5\n5\n5', '5\n5\n5'], 'все значения одинаковы'), (['5\n5\n5', '6\n6\n6'], 'все значения одинаковы'), (['0\n0\n0', '0\n0\n0'], 'все значения одинаковы'),
           (['1\n2\nabc\n4', '3\n4\n5'], '«abc»'), (['1,234\n5,678', '1\n2'], '«1,234»'), (['1,5\n2,5', '1,2,3'], 'по-разному'), (['1', '2 3'], 'минимум два'), (['', ''], 'Вставьте'),
           (['1 2 3', '2 3 4', '1 2', '2 3 4'], 'до теста — 2'), (['1 2 3', '2 3 4', '1 x 3', '2 3 4'], '«x»'), (['1 2 3', '2 3 4', '1 2 3', '2 3 4'], 'одинаковы')]
    for v, want in err:
        t = run(pg, SET_CONT, v, 'cont-result')
        check(f'cont {v}', want in t and 'p =' not in t and not BAD.search(t), t)
    dec = run(pg, SET_CONT, ['1,5\n2,5\n3,5', '2,5\n3,5\n4,7'], 'cont-result')
    dot = run(pg, SET_CONT, ['1.5\n2.5\n3.5', '2.5\n3.5\n4.7'], 'cont-result')
    pv = lambda s: re.search(r'p [=<] [\d.]+', s).group(0)
    check('cont: decimal comma equals decimal dot', pv(dec) == pv(dot) and '2.50' in dec and '3.57' in dec and 'десятичный знак' in dec, (pv(dec), pv(dot)))
    t = run(pg, SET_CONT, ['0\n0\n0\n0\n100\n5\n900', '0\n0\n0\n10\n500\n50\n3000'], 'cont-result')
    check('cont: warnings are in Russian', 'равны нулю' in t and 'Большой разброс' in t and not english(t), english(t))
    neg = ['\n'.join(str(-10 + d) for d in (-1, 0, 1, -.5, .5) * 6), '\n'.join(str(-5 + d) for d in (-1, 0, 1, -.5, .5) * 6)]
    t = run(pg, SET_CONT, neg, 'cont-result')
    check('cont: with a negative mean −5 beats −10', 'вариант победил' in t and 'Разница B − A' in t and not BAD.search(t), t)

    # ── ratio ──
    RD = "r=>{selectAnalyseMetric('ratio',document.querySelectorAll('#tab-analyse .plan-metric-btn')[2]);setRatioInput('pairs');document.querySelectorAll('.rd-pairs').forEach((e,i)=>e.value=r[i]);analyseRatio()}"
    a = run(pg, RD, ['2450,50 3\n890,10 1\n0 0\n3120 4', '2780,25 3\n1010 1\n0 0\n3300 4'], 'ratio-result')
    c = run(pg, RD, ['2450.50 3\n890.10 1\n0 0\n3120 4', '2780.25 3\n1010 1\n0 0\n3300 4'], 'ratio-result')
    check('ratio: decimal comma equals decimal dot', pv(a) == pv(c) and not BAD.search(a), (pv(a), pv(c)))
    for v, want in [(['1 1\n1 1', '1 1\n1 1'], 'одинаковы'), (['1 2 3\n4 5 6', '1 2\n3 4'], 'ровно два числа'), (['5 0\n4 0', '1 2\n3 4'], 'больше нуля'), (['2,450 3\n1,890 1', '1 2\n3 4'], 'по-разному')]:
        t = run(pg, RD, v, 'ratio-result')
        check(f'ratio {v}', want in t and not BAD.search(t), t)
    t = run(pg, "r=>{setRatioInput('sums');document.querySelectorAll('#ratio-delta .rd-group').forEach(g=>['n','sx','sy','sxx','syy','sxy'].forEach((k,i)=>g.querySelector('.rd-'+k).value=r[i]));analyseRatio()}", [100, 5000, 200, 1000, 600, 9000], 'ratio-result')
    check('ratio: impossible sums', 'сумма квадратов' in t, t)

    # ── CSV files ──
    UP = "([txt,enc,m])=>{const by=enc==='utf'?new TextEncoder().encode(txt):new Uint8Array(enc);handleExcelFile(new File([by],'t.csv'),m)}"
    def up(txt, metric, box, enc='utf'):
        pg.evaluate("i=>{document.getElementById(i).innerHTML=''}", box)
        pg.evaluate(UP, [txt, enc, metric]); pg.wait_for_timeout(200)
        return pg.evaluate("i=>document.getElementById(i).innerText", box)
    t = up('group;value\nA;1,5\nA;2,5\nB;3,5\nB;4,5\n', 'continuous', 'cont-upload-status')
    check('csv: 1,5 with semicolons', '2.00' in t and '4.00' in t, t)
    cp = 'группа;значение\nконтроль;1,5\nконтроль;2,5\nтест;3,5\nтест;4,5\n'
    t = up('', 'continuous', 'cont-upload-status', list(cp.encode('cp1251')))
    check('csv: Windows-1251', 'контроль' in t and '2.00' in t, t)
    t = up('group,value\nA,1,5\nB,2,5\n', 'continuous', 'cont-upload-status')
    check('csv: comma is both separator and decimal', 'больше ячеек' in t, t)
    t = up('group,exposed,converted\nA,1000,50\nB,1000,1200\n', 'conversion', 'conv-upload-status')
    check('csv: more conversions than users', 'Пропущено строк: 1' in t or 'Нужно' in t, t)
    check('analyse tab: no JS errors', not pg.js, pg.js)

    # ── planner ──
    pl = fresh('?tab=plan&lang=ru')
    ERR = "document.getElementById('plan-error')?document.getElementById('plan-error').innerText:''"
    for inp, want in [({'m': 'conversion', 'p-conv-base': '', 'p-conv-mde': ''}, 'Базовая конверсия'), ({'m': 'conversion', 'p-conv-base': '0', 'p-conv-mde': '10'}, 'Базовая конверсия'),
                      ({'m': 'conversion', 'p-conv-base': '5', 'p-conv-mde': '0'}, 'не может быть нулевым'), ({'m': 'conversion', 'p-conv-base': '80', 'p-conv-mde': '50'}, '120%'),
                      ({'m': 'continuous', 'p-cont-mean': '0', 'p-cont-sd': '5', 'p-cont-mde': '5'}, 'среднее'), ({'m': 'continuous', 'p-cont-mean': '10', 'p-cont-sd': '0', 'p-cont-mde': '5'}, 'Стандартное'),
                      ({'m': 'continuous', 'p-cont-mean': '10', 'p-cont-sd': '5', 'p-cont-mde': '5', 'p-cont-cuped': '100'}, 'CUPED')]:
        pl.evaluate(SET_PLAN, inp)
        t = pl.evaluate(ERR)
        check(f'plan {inp}', want in t and pl.evaluate("document.getElementById('plan-result').classList.contains('hidden')"), t)
    t = run(pl, SET_PLAN, {'m': 'conversion', 'p-conv-base': '6', 'p-conv-mde': '15'}, 'plan-result')
    check('plan: works again after errors', re.search(r'11\D?693', t) and pl.evaluate(ERR) == '' and 'п.п.' in t, t)
    t = run(pl, SET_PLAN, {'m': 'continuous', 'p-cont-mean': '10', 'p-cont-sd': '5', 'p-cont-mde': '5', 'p-cont-cuped': ''}, 'plan-result')
    check('plan: empty CUPED means 0', re.search(r'1\D?570', t), t)
    check('plan: no JS errors', not pl.js, pl.js)

    # ── share links: the page opened from the link must show the same result ──
    def share(pg, box):
        pg.evaluate("window.__dySetView('classic',true);copyShareLink()"); pg.wait_for_timeout(60)
        url = pg.url
        o = b.new_page(viewport={'width': 1280, 'height': 900}); errs = []
        o.on('pageerror', lambda e: errs.append(str(e)))
        o.goto(url, wait_until='domcontentloaded'); o.wait_for_timeout(600)
        r = o.evaluate("i=>document.getElementById(i).innerText", box)
        hist = o.evaluate("localStorage.getItem('abcalc-history')"); o.close()
        return url, r, errs, hist
    head = lambda s: re.sub(r'\s+', '', s)[:900]
    s1 = fresh()
    want = run(s1, SET_CONV, [[5000, 240], [5000, 300], [5000, 290]], 'conv-result')
    url, got, errs, _ = share(s1, 'conv-result')
    check('share: conversion', head(want) == head(got) and not errs, (url, want, got, errs))
    s1.evaluate("selectAnalyseMetric('continuous',document.querySelectorAll('#tab-analyse .plan-metric-btn')[1])")
    want = run(s1, SET_CONT, ['12 15 9 20 14 11', '14 18 13 22 15 16', '11 14 9 18 13 10', '11 15 12 18 13 14'], 'cont-result')
    url, got, errs, _ = share(s1, 'cont-result')
    check('share: CUPED', head(want) == head(got) and 'CUPED' in got and 'θ' in got and not errs, (url, want, got, errs))
    check('share: no per-user values, totals after #', '#m=cont' in url and url.count('_') < 12, url)
    s1.evaluate("selectAnalyseMetric('ratio',document.querySelectorAll('#tab-analyse .plan-metric-btn')[2])")
    want = run(s1, RD, ['2450 3\n890 1\n0 0\n3120 4', '2780 3\n1010 1\n0 0\n3300 4'], 'ratio-result')
    url, got, errs, _ = share(s1, 'ratio-result')
    check('share: ratio', head(want) == head(got) and not errs, (url, want, got, errs))
    s1.locator('#ratio-delta .rd-pairs').first.fill('1 1\n2 2')
    s1.evaluate("copyShareLink()"); s1.wait_for_timeout(50)
    check('share: stale result is not shared', '#' not in s1.url and 'без данных' in s1.evaluate("document.getElementById('share-toast').textContent"), s1.url)
    evil = fresh('?tab=analyse&lang=ru#m=conv&d=1000-<img src=x onerror=alert(1)>_1000-50&a=0.05&t=2')
    check('share: a broken link is refused', 'Заполните' in evil.evaluate("document.getElementById('conv-result').innerText") and not evil.js, evil.js)
    b.close()

print(f'{checks - len(fails)}/{checks} calculator checks passed')
for f in fails:
    print('FAIL', f)
sys.exit(1 if fails else 0)
