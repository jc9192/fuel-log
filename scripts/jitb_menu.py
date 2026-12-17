#!/usr/bin/env python3
"""Build restaurants/jack-in-the-box.json from Jack in the Box's official nutrition PDF.

fastfoodnutrition.org's Jack in the Box data is from 2022, so this reads the PDF linked
as "Nutrition & Allergens" on jackinthebox.com. If parsing yields too few items, the
existing file is left alone.
Rows: [cat, name, size, serving, cal, fat, sat, sodium, carb, fiber, sugar, protein]
PDF columns: allergens, serving (g), cal, cal from fat, fat, sat, trans, chol, sodium,
potassium, carb, fiber, sugar, protein.
"""
import io, json, os, re, sys, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'restaurants')
UA = {'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'}
FALLBACK = 'https://cdn.sanity.io/files/j2jr32rk/content-production/5cbdb27f7f3cd5978732e01d566d4e11e064f0e4.pdf'
NUM = r'(?:<\s*)?\d+(?:\.\d+)?'
ROW = re.compile(r'^(?P<name>.+?)\s+(?P<alg>(?:(?:[EFMSWPTNu]+|se)[,\.]?\s+){0,2})(?P<nums>(?:' + NUM + r'\s+){12}' + NUM + r')\s*$')


def fetch(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        return r.read()


def pdf_url():
    try:
        h = fetch('https://www.jackinthebox.com/menu').decode('utf-8', 'replace')
        m = re.findall(r'https://cdn\.sanity\.io/files/[^"\'\s<>]+\.pdf', h)
        if m: return m[0]
    except Exception as e:
        print('menu page fetch failed', e)
    return FALLBACK


def num(s):
    return float(s.replace('<', '').strip())


def clean(v):
    return int(v) if v == int(v) else v


def split_size(name):
    m = re.match(r'^(.*?)\s*[-–]\s*(Small|Medium|Large|Regular|\d+\s*(?:oz|fl\.? ?oz|pc\.?|pcs?)\.?)\s*$', name, re.I) \
        or re.match(r'^(.*?)\s*\((Small|Medium|Large|Regular|\d+\s*(?:oz|fl\.? ?oz|pc\.?|pcs?|piece)\.?)\)\s*$', name, re.I)
    return (m.group(1).strip(), m.group(2).strip()) if m else (name, '')


def parse_lines(lines):
    rows, cat = [], 'Menu'
    for ln in lines:
        ln = re.sub(r'[®©™*†‡]', '', ln).replace('\u2019', "'").strip()
        if not ln: continue
        m = ROW.match(ln)
        if not m:
            if not re.search(r'\d{2,}', ln) and len(ln) < 45 and not re.search(r'contain|information|regions|not include', ln, re.I):
                cat = ln.strip(' :')
            continue
        v = [num(x) for x in m.group('nums').split()]
        serv, cal, _cff, fat, sat, _tr, _chol, na, _k, carb, fib, sug, pro = v
        name, size = split_size(m.group('name').strip(' .'))
        rows.append([cat, name, size, ('%d g' % serv) if serv else '', clean(cal), clean(fat), clean(sat), clean(na),
                     clean(carb), clean(fib), clean(sug), clean(pro)])
    return rows


def main():
    import pdfplumber
    url = pdf_url(); print('PDF:', url)
    pdf = pdfplumber.open(io.BytesIO(fetch(url)))
    rows = []
    for page in pdf.pages:
        w = page.width
        if os.environ.get('JITB_DUMP'):
            ws = page.dedupe_chars().extract_words(x_tolerance=1.5, keep_blank_chars=False)
            print('WORDS ' + json.dumps([[x['text'], round(x['x0'], 1), round(x['x1'], 1), round(x['top'], 1), round(x['bottom'], 1)] for x in ws], ensure_ascii=False))
            print('PAGE', w, page.height)
        for half in (page.crop((0, 0, w / 2, page.height)), page.crop((w / 2, 0, w, page.height))):
            lines = (half.extract_text(layout=False) or '').splitlines()
            if os.environ.get('JITB_DEBUG'): print('\n'.join(lines[:400]))
            rows += parse_lines(lines)
    print('Jack in the Box rows:', len(rows))
    for r in rows[:15]: print(' ', r)
    if len(rows) < 100:
        print('too few rows, keeping existing file'); return 1
    seen, items = set(), []
    for r in rows:
        k = (r[1].lower(), r[2].lower())
        if k not in seen: seen.add(k); items.append(r)
    json.dump({'id': 'jack-in-the-box', 'name': 'Jack in the Box', 'items': items},
              open(os.path.join(OUT, 'jack-in-the-box.json'), 'w'), separators=(',', ':'))
    idx_path = os.path.join(OUT, 'index.json'); idx = json.load(open(idx_path))
    for c in idx['chains']:
        if c['id'] == 'jack-in-the-box': c['count'] = len(items); c['updated'] = 'official'
    json.dump(idx, open(idx_path, 'w'), separators=(',', ':'))
    print('wrote', len(items), 'Jack in the Box rows')
    return 0


if __name__ == '__main__':
    sys.exit(main())
