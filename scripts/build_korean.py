"""Build korean/*.json for Fuel Log from Korea's national food nutrition database (MFDS, data.go.kr).

Datasets (free public standard data, no key needed for the portal's download endpoint):
  15100070  음식 (prepared dishes, incl. franchise menus)    -> korean/dishes.json
  15100065  원재료성식품 (raw ingredients)                    -> korean/ingredients.json
  15100066  가공식품 (packaged foods; brand labels)            -> korean/sauces.json (typical 장류 = brand medians)
Values are converted from per-100 g/ml to per serving when the serving weight is known.
"""
import json, os, re, sys, time, urllib.parse, urllib.request
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'korean')
H = {'X-Requested-With': 'XMLHttpRequest', 'Accept': 'application/json', 'User-Agent': 'Mozilla/5.0 (FuelLog data builder)',
     'Referer': 'https://www.data.go.kr/'}


def get_json(url):
    for k in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=H), timeout=180) as r:
                return json.loads(r.read().decode('utf-8'))
        except Exception as e:
            print('  retry', k, e, flush=True); time.sleep(10 * (k + 1))
    raise RuntimeError('failed ' + url)


def fetch(pk):
    head = get_json(f'https://www.data.go.kr/download/columList.json?pk={pk}&ext=JSON')
    total = int(head['totalCount']); rows = []; page = 1
    while len(rows) < total:
        q = [('colNmList', c) for c in head['tableVO']['colNmList']] + [
            ('totalCount', total), ('svcTableNm', head['tableVO']['svcTableNm']), ('perPage', 10000), ('page', page)]
        batch = get_json('https://www.data.go.kr/download/standard.json?' + urllib.parse.urlencode(q))
        if not batch: break
        rows += batch; page += 1
        print(f'  {pk}: {len(rows)}/{total}', flush=True)
    return rows


def f(v):
    try:
        x = float(str(v).replace(',', ''))
        return x if x == x else None
    except Exception:
        return None


def amount(s):
    m = re.match(r'\s*([\d.]+)\s*(g|ml|mL)\b', str(s or ''))
    return (float(m.group(1)), m.group(2).lower()) if m else None


def rd(x, nd=1):
    if x is None: return None
    v = round(x, nd)
    return int(v) if v == int(v) else v


def convert(r, dish):
    base = amount(r.get('NUT_CON_SRTR_QUA')) or (100.0, 'g')
    size = amount(r.get('FOOD_SIZE')) or amount(r.get('SERV_SIZE'))
    if dish and size and size[0] > 0:
        m = size[0] / base[0]; serving = f'1 serving ({rd(size[0], 0)} {size[1]})'
    else:
        m = 1.0; serving = f'{rd(base[0], 0)} {base[1]}'
    n = lambda k, nd=1: rd(f(r.get(k)) * m, nd) if f(r.get(k)) is not None else None
    cal = n('ENERC', 0)
    if cal is None: return None
    name = re.sub(r'\s+', ' ', str(r.get('FOOD_NM') or '')).strip()
    if not name: return None
    rest = str(r.get('REST_NM') or '').strip()
    if rest in ('해당없음', '전국(대표)', '-'): rest = ''
    cat = str(r.get('FOOD_LV3_NM') or '').strip()
    # [name, category, brand, serving, cal, fat, satfat, sodium, carbs, fiber, sugar, protein]
    return [name, cat, rest, serving, cal, n('FATCE'), n('FASAT'), n('NAT', 0), n('CHOCDF'), n('FIBTG'), n('SUGAR'), n('PROT')]


def main():
    os.makedirs(OUT, exist_ok=True)
    meta = {'built': date.today().isoformat(), 'source': 'Korea Ministry of Food and Drug Safety, National Food Nutrition Database (data.go.kr)', 'files': {}}
    for pk, fname, dish in (('15100070', 'dishes', True), ('15100065', 'ingredients', False)):
        print('fetching', fname, flush=True)
        try:
            rows = fetch(pk)
        except Exception as e:
            print('  failed', e); continue
        items = []; seen = set()
        for r in rows:
            it = convert(r, dish)
            if not it: continue
            k = (it[0], it[2], it[3])
            if k in seen: continue
            seen.add(k); items.append(it)
        if len(items) < 100:
            print('  too few rows, keeping previous file'); continue
        items.sort(key=lambda i: (i[2] != '', i[0]))
        json.dump({'items': items}, open(os.path.join(OUT, fname + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        meta['files'][fname] = len(items)
        print(' ', fname, len(items), flush=True)
    try:
        gen = generic_sauces(fetch('15100066'))
        if len(gen) >= 5:
            json.dump({'items': gen}, open(os.path.join(OUT, 'sauces.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
            meta['files']['sauces'] = len(gen)
        else:
            print('  too few generic sauces, keeping previous file')
    except Exception as e:
        print('  generic sauces failed', e)
    if meta['files']:
        json.dump(meta, open(os.path.join(OUT, 'index.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))


# Generic Korean sauces: the national DB only has brand labels for these, so a "typical" entry is the
# median per 100 g/ml of domestic products in the group. Portions use USDA tbsp/tsp weights of the closest food
# (miso 17 g, corn syrup 20 g, sesame oil 13.6 g); liquids labelled per 100 ml use 15 ml / 5 ml.
#   (name, lv4 categories or None, name must contain one of, name must not contain, tbsp g, tsp g)
PASTE_X = ('분말', '가루', '파우더', '소스', '볶음', '찌개', '국', '환', '양념장', '비빔', '닭갈비', '떡볶이', '불고기')
GENERIC = [
    ('고추장 (gochujang), typical', ('고추장', '혼합장'), ('고추장',), PASTE_X + ('초고추장', '쌈장', '저당', '당0'), 17, 5.7),
    ('초고추장 (chogochujang), typical', None, ('초고추장',), ('분말',), 17, 5.7),
    ('된장 (doenjang), typical', ('된장',), ('된장',), PASTE_X + ('쌈장', '청국장', '저염'), 17, 5.7),
    ('쌈장 (ssamjang), typical', None, ('쌈장',), PASTE_X, 17, 5.7),
    ('춘장 (chunjang), typical', None, ('춘장',), PASTE_X + ('짜장',), 17, 5.7),
    ('청국장 (cheonggukjang), typical', None, ('청국장',), PASTE_X, 17, 5.7),
    ('진간장 (jin soy sauce), typical', ('간장',), ('진간장',), ('소스', '저염', '맛간장'), 16, 5.3),
    ('양조간장 (brewed soy sauce), typical', ('간장',), ('양조간장',), ('소스', '저염', '맛간장', '진간장'), 16, 5.3),
    ('국간장 (soup soy sauce), typical', ('간장',), ('국간장', '조선간장', '집간장', '재래간장', '재래식간장'), ('소스', '저염'), 16, 5.3),
    ('참기름 (sesame oil), typical', ('참기름',), ('참기름',), ('혼합', '향미'), 13.6, 4.5),
    ('들기름 (perilla oil), typical', ('들기름',), ('들기름',), ('혼합', '캡슐'), 13.6, 4.5),
    ('멸치액젓 (anchovy fish sauce), typical', None, ('멸치액젓',), ('소스',), 18, 6),
    ('까나리액젓 (sand lance fish sauce), typical', None, ('까나리액젓',), ('소스',), 18, 6),
    ('굴소스 (oyster sauce), typical', None, ('굴소스',), (), 18, 6),
    ('물엿 (corn syrup), typical', None, ('물엿',), (), 20, 7),
    ('올리고당 (oligosaccharide syrup), typical', None, ('올리고당',), (), 20, 7),
    ('조청 (rice syrup), typical', None, ('조청',), ('고추장', '과자', '유과', '약과', '떡'), 20, 7),
    ('맛술 (cooking wine, mirin), typical', None, ('맛술', '미림'), ('소스',), 15, 5),
]
NUT = ('ENERC', 'FATCE', 'FASAT', 'NAT', 'CHOCDF', 'FIBTG', 'SUGAR', 'PROT')


def median(v):
    v = sorted(v); n = len(v)
    return None if n < 3 else (v[n // 2] if n % 2 else (v[n // 2 - 1] + v[n // 2]) / 2)


def generic_sauces(rows):
    out = []
    for name, cats, must, nots, tb, ts in GENERIC:
        grp = []
        for r in rows:
            nm = str(r.get('FOOD_NM') or '')
            if cats and str(r.get('FOOD_LV4_NM') or '') not in cats: continue
            if not any(t in nm for t in must) or any(t in nm for t in nots): continue
            if str(r.get('IMPT_YN') or 'N') == 'Y': continue
            base = amount(r.get('NUT_CON_SRTR_QUA'))
            if not base or base[0] != 100 or f(r.get('ENERC')) is None: continue
            grp.append((base[1], r))
        if len(grp) < 5:
            print('  generic', name, 'only', len(grp), 'products, skipped', flush=True); continue
        unit = max(('g', 'ml'), key=lambda u: sum(1 for x in grp if x[0] == u))
        grp = [r for u, r in grp if u == unit]
        if len(grp) < 5: continue
        vals = [median([f(r.get(k)) for r in grp if f(r.get(k)) is not None]) for k in NUT]
        if vals[0] is None: continue
        nd = [0, 1, 1, 0, 1, 1, 1, 1]
        cal, fat, sat, na, carb, fib, sug, pro = [rd(v, d) if v is not None else None for v, d in zip(vals, nd)]
        ports = [['1 tbsp', tb], ['1 tsp', ts]] if unit == 'g' else [['1 tbsp (15 ml)', 15], ['1 tsp (5 ml)', 5]]
        out.append([name, '장류·양념 (median of %d Korean brands)' % len(grp), '', '100 ' + unit,
                    cal, fat, sat, na, carb, fib, sug, pro, ports])
        print('  generic', name, len(grp), 'products', unit, cal, flush=True)
    return out


if __name__ == '__main__':
    main()
