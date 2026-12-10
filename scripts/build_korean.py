"""Build korean/*.json for Fuel Log from Korea's national food nutrition database (MFDS, data.go.kr).

Datasets (free public standard data, no key needed for the portal's download endpoint):
  15100070  음식 (prepared dishes, incl. franchise menus)    -> korean/dishes.json
  15100065  원재료성식품 (raw ingredients)                    -> korean/ingredients.json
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
        probe_processed()
    except Exception as e:
        print('  probe failed', e)
    if meta['files']:
        json.dump(meta, open(os.path.join(OUT, 'index.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))


SAUCES = ('고추장', '된장', '간장', '쌈장', '춘장', '청국장', '액젓', '물엿', '올리고당', '조청', '참기름', '들기름', '맛술', '미림', '식초', '다시다', '굴소스')


def probe_processed():
    """Look at the 가공식품 dataset (15100066) to find generic Korean sauces (장류). Writes korean/_probe.json."""
    rows = fetch('15100066')
    cols = sorted({k for r in rows[:50] for k in r})
    hits = [r for r in rows if any(t in str(r.get('FOOD_NM') or '') for t in SAUCES)]
    out = {'total': len(rows), 'cols': cols, 'sample': rows[:3], 'hits': len(hits),
           'rows': [{k: v for k, v in r.items() if v not in (None, '', '-')} for r in hits[:400]]}
    json.dump(out, open(os.path.join(OUT, '_probe.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    print('  probe', len(rows), 'rows,', len(hits), 'sauce hits', flush=True)


if __name__ == '__main__':
    main()
