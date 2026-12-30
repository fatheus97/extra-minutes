# Příčiny úmrtí lidí od 30 let v každé zemi, WHO Global Health Estimates. Doplní je do site/c/*.json.
# Spouští se po countries.py (ten soubory zemí přepisuje): python3 scripts/causes.py [složka na stažená data]
import collections, concurrent.futures as cf, json, pathlib, sys, urllib.parse, urllib.request
YEAR = 2023
URL = 'https://xmart-api-public.who.int/DEX_CMS/GHE_FULL?'
AGES = ' or '.join(f"DIM_AGEGROUP_CODE eq '{a}'" for a in ['Y_GE85'] + [f'Y{a}T{a + 4}' for a in range(30, 85, 5)])
tmp = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '.cache/ghe'); tmp.mkdir(parents=True, exist_ok=True)

def get(iso):
    f = tmp / f'{iso}-{YEAR}.json'
    if f.exists(): return json.loads(f.read_text())
    q = {'$filter': f"DIM_COUNTRY_CODE eq '{iso}' and DIM_YEAR_CODE eq {YEAR} and (FLAG_RANKABLE eq 1 or DIM_GHECAUSE_CODE eq 0) and ({AGES})",
         '$select': 'DIM_SEX_CODE,DIM_GHECAUSE_CODE,DIM_GHECAUSE_TITLE,VAL_DTHS_COUNT_NUMERIC'}
    rows, url = [], URL + urllib.parse.urlencode(q)
    while url:
        for go in range(4):
            try: d = json.load(urllib.request.urlopen(url, timeout=40)); break
            except Exception:
                if go == 3: raise
        rows += d['value']; url = d.get('@odata.nextLink')
    sums, names = collections.Counter(), {}
    for r in rows:
        s = {'MALE': 'm', 'FEMALE': 'z'}.get(r['DIM_SEX_CODE'])
        if s: sums[f"{s}{r['DIM_GHECAUSE_CODE']}"] += r['VAL_DTHS_COUNT_NUMERIC'] or 0; names[r['DIM_GHECAUSE_CODE']] = r['DIM_GHECAUSE_TITLE']
    out = {'sums': sums, 'names': names}; f.write_text(json.dumps(out)); return out

files = {f: json.loads(f.read_text()) for f in pathlib.Path('site/c').glob('?.json')}
isos = [a for d in files.values() for a in d]
with cf.ThreadPoolExecutor(8) as ex: got = dict(zip(isos, ex.map(get, isos)))
used, none = {}, []
for f, d in files.items():
    for iso, c in d.items():
        s = got[iso]['sums']; c.pop('dead', None)
        if not s.get('m0') or not s.get('z0'): none.append(iso); continue
        c['dead'] = {'y': YEAR}
        for x in 'mz':
            top = sorted(((v / s[x + '0'], int(k[1:])) for k, v in s.items() if k[0] == x and k[1:] != '0'), reverse=True)[:10]
            c['dead'][x] = [[k, round(v, 4)] for v, k in top]
            used.update({k: got[iso]['names'][str(k) if str(k) in got[iso]['names'] else k] for _, k in top})
    f.write_text(json.dumps(d, separators=(',', ':')))
print(len(isos) - len(none), 'zemí, bez dat', len(none)); print(json.dumps(used, indent=0))
