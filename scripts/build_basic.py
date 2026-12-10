"""Build basic/foods.json for Fuel Log: everyday foods (raw, cooked, grilled, skin on/off...) from USDA FoodData Central.

Sources (public domain bulk downloads, no key needed):
  SR Legacy foods            -> generic ingredients, raw and cooked
  Survey foods (FNDDS)       -> foods as people eat them ("Chicken breast, grilled, skin not eaten")
Each row: [name, src, kcal, protein, carbs, fat, satfat, fiber, sugar, sodium_mg, [[portion, grams], ...]] per 100 g.
"""
import io, json, os, re, sys, urllib.request, zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'basic')
UA = {'User-Agent': 'Mozilla/5.0 (FuelLog data builder)'}
PAGE = 'https://fdc.nal.usda.gov/download-datasets'
BASE = 'https://fdc.nal.usda.gov/fdc-datasets/'


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=600) as r:
        return r.read()


def find_zip(html, kind):
    names = sorted(set(re.findall(r'FoodData_Central_' + kind + r'_food_json_[\d-]+\.zip', html)))
    if not names:
        raise RuntimeError('no download link for ' + kind)
    return names[-1]


def load(kind):
    html = get(PAGE).decode('utf-8', 'replace')
    name = find_zip(html, kind)
    print('downloading', name, flush=True)
    z = zipfile.ZipFile(io.BytesIO(get(BASE + name)))
    data = json.loads(z.read(z.namelist()[0]))
    return next(v for v in data.values() if isinstance(v, list))


# micronutrients, in this order (app key MK): mono, poly, trans fat (g), cholesterol (mg), added sugar (g), potassium, calcium,
# iron, magnesium, zinc (mg), vitamin A RAE (ug), C (mg), D (ug), E (mg), K (ug), B12 (ug), folate DFE (ug), B6 (mg)
MICRO = ['645', '646', '605', '601', '539', '306', '301', '303', '304', '309', '320', '401', '328', '323', '430', '418', '435', '415']
NUM = {'208': 2, '203': 3, '205': 4, '204': 5, '606': 6, '291': 7, '269': 8, '307': 9}
SKIP = re.compile(r'^(Babyfood|Infant formula|Baby food)|, NFS$|Formulated bar, |, industrial|, commercial cake mix|USDA Commodity', re.I)


def r1(x):
    return round(x, 1)


def row(f, src):
    name = (f.get('description') or '').strip()
    if not name or SKIP.search(name):
        return None
    v = [0.0] * 10
    mic = {}
    have = False
    for n in f.get('foodNutrients', []):
        num = str((n.get('nutrient') or {}).get('number', ''))
        if num in MICRO and n.get('amount') is not None:
            mic[num] = n['amount']
        if num == '957' or num == '958':
            num = '208' if v[2] == 0 else 'x'
        if num == '268' and v[2] == 0:
            v[2] = (n.get('amount') or 0) / 4.184; have = True; continue
        if num in NUM and n.get('amount') is not None:
            v[NUM[num]] = n['amount']; have = True
    if not have or v[2] <= 0 and v[3] <= 0:
        return None
    ports, seen = [], set()
    for p in f.get('foodPortions', []):
        g = p.get('gramWeight') or 0
        desc = (p.get('portionDescription') or '').strip()
        if not desc or desc.lower().startswith('quantity not specified'):
            mu = ((p.get('measureUnit') or {}).get('name') or '')
            mu = '' if mu.lower() == 'undetermined' else mu
            amt = p.get('amount') or 1
            desc = ' '.join(x for x in [('' if amt == 1 else str(r1(amt))), mu, p.get('modifier') or ''] if x).strip()
        desc = re.sub(r'\([^)]*\)?', '', desc)
        desc = re.sub(r'\b(\d+)\.0\b', r'\1', desc)
        desc = re.sub(r',?\s*NS as to size', '', desc, flags=re.I)
        desc = re.sub(r'\s+', ' ', desc).strip(' ,')
        desc = re.sub(r'^1\s+(?=\D)', '', desc)
        if re.fullmatch(r'[\d.\s]+', desc or '0'):
            continue
        if not desc or g <= 0 or desc.lower() in seen or 'quantity not specified' in desc.lower() or desc.lower() == 'guideline amount per fl oz of beverage':
            continue
        seen.add(desc.lower()); ports.append([desc[:40], r1(g)])
    ports.sort(key=lambda p: (0 if 'medium' in p[0].lower() else 1, p[1]))
    mi = [(r1(mic[k]) if k in mic else None) for k in MICRO]
    return [name, src, round(v[2])] + [r1(x) for x in v[3:9]] + [round(v[9])] + [ports[:8], mi]


def main():
    rows = {}
    for kind, src in (('survey', 'F'), ('sr_legacy', 'S')):
        foods = load(kind)
        print(kind, len(foods), 'foods', flush=True)
        for f in foods:
            r = row(f, src)
            if not r:
                continue
            k = r[0].lower()
            if k not in rows:
                rows[k] = r
            else:  # same name in both sources: keep the first, add the other's portions (e.g. small / medium / large)
                have = {p[0].lower() for p in rows[k][10]}
                rows[k][10] = (rows[k][10] + [p for p in r[10] if p[0].lower() not in have])[:10]
                rows[k][10].sort(key=lambda p: (0 if re.search(r'\b(small|medium|large)\b', p[0], re.I) else 1, p[1]))
    out = sorted(rows.values(), key=lambda r: r[0].lower())
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, 'foods.json'), 'w') as fh:
        json.dump({'source': 'USDA FoodData Central (Survey/FNDDS + SR Legacy), public domain', 'items': out}, fh, ensure_ascii=False, separators=(',', ':'))
    print('wrote', len(out), 'foods', flush=True)


if __name__ == '__main__':
    sys.exit(main())
