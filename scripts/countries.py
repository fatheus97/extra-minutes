"""Připraví site/c/<ISO3>.json: úmrtnost (OSN WPP 2024) a rizikové faktory (WHO) pro každou zemi.
Spouští se ručně, když OSN vydá novou revizi. Potřebuje: pip install pyreadr pandas pycountry
Vstup: mx1dt.rda z https://github.com/PPgp/wpp2024 (CC BY 3.0 IGO). Použití: python scripts/countries.py cesta/mx1dt.rda"""
import json, math, sys, urllib.request, urllib.parse, pathlib, concurrent.futures as cf
import pyreadr, pycountry
YEARS = [2027, 2045, 2065, 2090]
WHO = {  # název: (indikátor, filtr věkové skupiny, dělitel)
  'smoke': ('M_Est_smk_curr', None, 100), 'over': ('NCD_BMI_25C', 'AGEGROUP_YEARS18-PLUS', 100),
  'obese': ('NCD_BMI_30C', 'AGEGROUP_YEARS18-PLUS', 100), 'diabetes': ('NCD_DIABETES_PREVALENCE_CRUDE', 'AGEGROUP_YEARS18-PLUS', 100),
  'lazy': ('NCD_PAC', 'AGEGROUP_YEARS18-PLUS', 100), 'sbp': ('BP_05', None, 1)}
def who(item):
    key, (code, age, div) = item
    with urllib.request.urlopen(f'https://ghoapi.azureedge.net/api/{code}', timeout=120) as r: rows = json.load(r)['value']
    rows = [r for r in rows if r['TimeDim'] and r['TimeDim'] <= 2026 and r['NumericValue'] is not None and r['Dim1'] in ('SEX_MLE', 'SEX_FMLE') and (age is None or r['Dim2'] == age)]
    best = {}
    for r in rows:
        k = (r['SpatialDim'], 'm' if r['Dim1'] == 'SEX_MLE' else 'z')
        if k not in best or r['TimeDim'] > best[k][0]: best[k] = (r['TimeDim'], r['NumericValue'] / div)
    return key, best
with cf.ThreadPoolExecutor(3) as ex: W = dict(ex.map(who, WHO.items()))
def fresher(sbp):
    """Skutečný průměr tlaku má WHO jen do roku 2009, věkově standardizovaný do 2015. Přičteme změnu, která mezi těmi roky nastala."""
    with urllib.request.urlopen('https://ghoapi.azureedge.net/api/BP_06', timeout=120) as r: rows = json.load(r)['value']
    std = {(r['SpatialDim'], 'm' if r['Dim1'] == 'SEX_MLE' else 'z', r['TimeDim']): r['NumericValue'] for r in rows if r['Dim1'] in ('SEX_MLE', 'SEX_FMLE') and r['NumericValue'] is not None}
    last = max(k[2] for k in std)
    return {(c, s): (last, v + std[c, s, last] - std[c, s, y]) if (c, s, y) in std and (c, s, last) in std else (y, v) for (c, s), (y, v) in sbp.items()}
W['sbp'] = fresher(W['sbp'])
mx = pyreadr.read_r(sys.argv[1])['mx1dt']; mx = mx[mx.year.isin(YEARS)]
out = pathlib.Path('site/c'); out.mkdir(exist_ok=True, parents=True); index, missing, all_ = [], {}, {}
for num, g in mx.groupby('country_code'):
    c = pycountry.countries.get(numeric=f'{num:03d}')
    if not c: continue
    d = {'y': YEARS}
    for s, col in (('m', 'mxM'), ('z', 'mxF')):
        d[s] = [[round(1000 * math.log(max(v, 1e-6))) for v in g[g.year == y].sort_values('age')[col]] for y in YEARS]
    risk, ok = {}, True
    for key, best in W.items():
        v = {s: best.get((c.alpha_3, s)) for s in 'mz'}
        if v['m'] and v['z']: risk[key] = {'m': round(v['m'][1], 4), 'z': round(v['z'][1], 4), 'y': v['m'][0]}
        else: missing.setdefault(key, []).append(c.alpha_3)
    index.append([c.alpha_2, c.alpha_3]); d['risk'] = risk
    all_[c.alpha_3] = d
# Chybějící hodnota = medián ostatních zemí, označený rokem 0.
import statistics as st
# Příjmová skupina země (0 bohatá … 3 chudá), z Natural Earth. Rozhoduje, které riziko rakoviny a mrtvice platí.
import urllib.request
geo = json.load(urllib.request.urlopen('https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson'))
# Roční průměr prachu PM2,5 (WHO), vážený počtem obyvatel.
air = {}
with urllib.request.urlopen('https://ghoapi.azureedge.net/api/SDGPM25', timeout=120) as r:
    for x in json.load(r)['value']:
        if x['SpatialDimType'] == 'COUNTRY' and x['Dim1'].endswith('_TOTL') and x['NumericValue'] is not None and x['TimeDim'] >= air.get(x['SpatialDim'], (0,))[0]: air[x['SpatialDim']] = (x['TimeDim'], round(x['NumericValue'], 1))
air_med = round(st.median(v[1] for v in air.values()), 1)
inc = {f['properties']['ADM0_A3']: f['properties']['INCOME_GRP'] for f in geo['features']} | {f['properties']['ISO_A3_EH']: f['properties']['INCOME_GRP'] for f in geo['features']}
INC = {**{k: 0 if v[0] in '12' else int(v[0]) - 2 for k, v in inc.items()}, **dict.fromkeys('BES GIB GLP GUF MTQ MYT REU'.split(), 0), 'TKL': 2}
med = {k: {s: round(st.median(v[1] for (_, x), v in b.items() if x == s), 4) for s in 'mz'} | {'y': 0} for k, b in W.items()}
for a3, d in all_.items():
    for k in WHO: d['risk'].setdefault(k, med[k])
    y, v = air.get(a3, (0, air_med)); d['risk']['pm'] = {'v': v, 'y': y}
    d['inc'] = INC[a3]
# Jeden soubor na počáteční písmeno kódu země: prohlížeč stáhne jen ten svůj.
for x in sorted({a[0] for a in all_}):
    (out / f'{x}.json').write_text(json.dumps({a: d for a, d in sorted(all_.items()) if a[0] == x}, separators=(',', ':')))
pathlib.Path('site/countries.json').write_text(json.dumps(sorted(index)))
print(len(index), 'zemí', {k: len(v) for k, v in missing.items()})
