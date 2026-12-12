#!/usr/bin/env python3
"""Build restaurants/starbucks.json from Starbucks' own US menu (starbucks.com).

The fastfoodnutrition.org Starbucks page stopped updating in 2023, so this reads
the menu and each product's nutrition from starbucks.com instead. If anything
looks wrong (too few items), the existing file is left alone.
Rows: [cat, name, size, serving, cal, fat, sat, sodium, carb, fiber, sugar, protein]
"""
import json, os, re, sys, time, urllib.request, urllib.error

BASE = 'https://www.starbucks.com'
HDR = {'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
       'Accept': 'application/json', 'X-Requested-With': 'XMLHttpRequest', 'Referer': BASE + '/menu'}
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'restaurants')
SKIPCAT = re.compile(r'at home coffee|whole bean|via|shopping bag|merchandise', re.I)
DEBUG = os.environ.get('SBUX_DEBUG')


def get(path):
    for k in range(5):
        time.sleep(0.4)
        try:
            req = urllib.request.Request(BASE + path, headers=HDR)
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.loads(r.read().decode('utf-8', 'replace'))
        except urllib.error.HTTPError as e:
            if e.code in (404, 410): raise
            time.sleep(5 * (k + 1))
        except Exception:
            time.sleep(5 * (k + 1))
    raise RuntimeError('gave up on ' + path)


def walk_products(node, cats, out):
    if isinstance(node, list):
        for x in node: walk_products(x, cats, out)
        return
    if not isinstance(node, dict): return
    name = node.get('name') or node.get('displayName')
    if 'productNumber' in node and 'formCode' in node:
        out.append((node['productNumber'], node['formCode'], node.get('name', ''), list(cats)))
        return
    sub = cats + [name] if isinstance(name, str) and name else cats
    for k, v in node.items():
        if isinstance(v, (list, dict)): walk_products(v, sub, out)


FIELDS = [('cal', r'^calories$|^calorie$|energy'), ('sat', r'saturated'), ('fat', r'total ?fat|^fat$'),
          ('na', r'sodium'), ('fib', r'fiber|fibre'), ('sug', r'^sugars?$|total sugar'),
          ('carb', r'carbohydrate|^carbs?$'), ('pro', r'protein')]


def numval(v):
    if isinstance(v, (int, float)): return v
    if isinstance(v, str):
        m = re.match(r'\s*<?\s*([\d.]+)', v)
        if m: return float(m.group(1))
    return None


def nutrients(obj):
    """Find nutrient values anywhere in obj, whether keyed ({'calories': {...}}) or listed
    ([{'displayName': 'Total Fat', 'value': 7}])."""
    found = {}
    def label_match(label):
        l = re.sub(r'[^a-z ]', '', re.sub(r'([a-z])([A-Z])', r'\1 \2', label).lower()).strip()
        if 'calories from fat' in l or 'trans' in l or 'daily' in l or 'added' in l: return None
        for key, rx in FIELDS:
            if re.search(rx, l): return key
        return None
    def rec(o):
        if isinstance(o, dict):
            lab = o.get('displayName') or o.get('name') or o.get('id') or o.get('type')
            if isinstance(lab, str):
                key = label_match(lab)
                if key and key not in found:
                    for vk in ('value', 'displayValue', 'amount', 'quantity'):
                        n = numval(o.get(vk))
                        if n is not None: found[key] = n; break
            for k, v in o.items():
                key = label_match(k)
                if key and key not in found:
                    n = numval(v)
                    if n is None and isinstance(v, dict):
                        for vk in ('value', 'displayValue', 'amount', 'quantity'):
                            n = numval(v.get(vk))
                            if n is not None: break
                    if n is not None: found[key] = n
                if isinstance(v, (dict, list)): rec(v)
        elif isinstance(o, list):
            for x in o: rec(x)
    rec(obj)
    return found


def clean(v):
    return int(v) if isinstance(v, float) and v == int(v) else v


def find_key(o, key):
    if isinstance(o, dict):
        if o.get(key): return o[key]
        for v in o.values():
            r = find_key(v, key)
            if r: return r
    elif isinstance(o, list):
        for v in o:
            r = find_key(v, key)
            if r: return r
    return None


def serving(size):
    s = find_key(size, 'servingSize')
    if isinstance(s, dict):
        v = s.get('displayValue') or s.get('value')
        u = s.get('servingSizeUnitAbbreviation') or s.get('unit') or s.get('unitOfMeasure') or ''
        if v: return ('%s %s' % (v, u)).strip()
    if isinstance(s, (str, int, float)): return str(s)
    return ''


def product_rows(num, form, name, cat):
    d = get('/apiproxy/v1/ordering/%s/%s' % (num, form))
    prods = d.get('products') if isinstance(d, dict) else None
    p = prods[0] if prods else d
    name = re.sub(r'[®©™]', '', p.get('name') or name).strip()
    rows = []
    sizes = p.get('sizes') or []
    for s in sizes:
        n = nutrients(s)
        if 'cal' not in n: continue
        code = s.get('sizeCode') or s.get('name') or ''
        if len(sizes) == 1 and not re.search(r'short|tall|grande|venti|trenta|kids', str(code), re.I): code = ''
        rows.append([cat, name, str(code), serving(s)] + [clean(n.get(k)) for k in ('cal', 'fat', 'sat', 'na', 'carb', 'fib', 'sug', 'pro')])
    if not rows:
        n = nutrients(p)
        if 'cal' in n:
            rows.append([cat, name, '', ''] + [clean(n.get(k)) for k in ('cal', 'fat', 'sat', 'na', 'carb', 'fib', 'sug', 'pro')])
    return rows, d


def main():
    menu = get('/apiproxy/v1/ordering/menu')
    prods = []
    walk_products(menu, [], prods)
    print('starbucks.com menu:', len(prods), 'product entries', flush=True)
    # items also listed under 'The Latest' (Trending, Holiday...) get their regular category
    prods.sort(key=lambda p: any(re.search(r'latest|trending|holiday|featured|no added sugar', c or '', re.I) for c in p[3]))
    seen = set(); items = []; shown = 0; empty = 0; full = 0
    for num, form, name, cats in prods:
        cats = [c for c in cats if c and c.lower() not in ('menus', 'menu')]
        if any(SKIPCAT.search(c) for c in cats): continue
        if (num, form) in seen: continue
        seen.add((num, form))
        cat = cats[-1] if cats else 'Menu'
        try:
            rows, raw = product_rows(num, form, name, cat)
        except Exception as e:
            print('  skip', num, form, name, e); continue
        if not rows: empty += 1
        if rows and not full:
            full = 1; print('  sample with nutrition', json.dumps(raw)[:3000], flush=True)
        if (DEBUG or not rows) and shown < 3:
            shown += 1
            print('  sample', num, form, name, 'rows', len(rows), json.dumps(raw)[:2500], flush=True)
        items.extend(rows)
    print('starbucks.com rows:', len(items), '| products without published nutrition:', empty, flush=True)
    path = os.path.join(OUT, 'starbucks.json')
    if len(items) < 100:
        print('too few rows, keeping existing starbucks.json'); return 1
    cats = []
    for i in items:
        if i[0] not in cats: cats.append(i[0])
    items.sort(key=lambda i: cats.index(i[0]))
    json.dump({'id': 'starbucks', 'name': 'Starbucks', 'items': items}, open(path, 'w'), separators=(',', ':'))
    idx_path = os.path.join(OUT, 'index.json')
    idx = json.load(open(idx_path))
    for c in idx['chains']:
        if c['id'] == 'starbucks': c['count'] = len(items); c['updated'] = 'official'
    json.dump(idx, open(idx_path, 'w'), separators=(',', ':'))
    print('wrote', len(items), 'Starbucks rows')
    return 0


if __name__ == '__main__':
    sys.exit(main())
