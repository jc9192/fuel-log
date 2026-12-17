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



def clean(v):
    return int(v) if v == int(v) else v


COLS = [256, 288, 318, 347, 376, 404, 429, 455, 485, 516, 545, 569, 592, 617]  # allergens, then the 13 numbers
CATFIX = {'bever ages': 'Beverages', 'old-fa shioned shake s & desserts': 'Old-Fashioned Shakes & Desserts',
          'di pping sauces': 'Dipping Sauces', 'sa ndwich sauces': 'Sandwich Sauces'}


def split_size(name):
    m = re.match(r'^(Rg|Lg|Sm|Md)\.? (.*?)\s*-\s*(\d+\s*(?:fl\.? ?)?oz\.?)$', name, re.I)
    if m: return m.group(2).strip(), m.group(3).replace('oz.', 'oz')
    m = re.match(r'^(.*?)\s*[-–]\s*(Sm|Small|Md|Medium|Lg|Large|Rg|Regular)\.?\s*$', name, re.I) \
        or re.match(r'^(.*?)\s*\((Small|Medium|Large|Regular|\d+\s*(?:oz|fl\.? ?oz|pc\.?|pcs?|piece)\.?)\)\s*$', name, re.I)
    if m:
        sz = {'sm': 'Small', 'md': 'Medium', 'lg': 'Large', 'rg': 'Regular'}.get(m.group(2).lower(), m.group(2))
        return m.group(1).strip(), sz
    m = re.match(r'^(.*?)\s*[-–]\s*(\d+\s*(?:fl\.? ?)?oz\.?)$', name, re.I)
    if m: return m.group(1).strip(), m.group(2)
    return name, ''


def val(v):
    v = v.replace('<', '').strip()
    if v in ('--', '-'): return 0
    if v.startswith('.'): v = '0' + v
    return float(v) if re.fullmatch(r'\d+(\.\d+)?', v) else None


def clean(v):
    return int(v) if v == int(v) else v


def parse_words(w, W, H):
    """Rows by vertical position, numbers into columns by x position (the PDF's text order is scrambled)."""
    out, skipped = [], []
    k = W / 1296
    for lo, hi in ((0, W / 2), (W / 2, W)):
        ws = [x for x in w if lo <= x[1] < hi]
        cols = [(c + (0 if lo == 0 else 592)) * k for c in COLS]
        body = sorted([x for x in ws if x[3] > (240 if lo == 0 else 150) * k], key=lambda x: (x[3], x[1]))
        lines = []
        for x in body:
            if lines and abs(lines[-1][0] - x[3]) < 3: lines[-1][1].append(x)
            else: lines.append([x[3], [x]])
        recs = []
        for top, xs in lines:
            name = ' '.join(x[0] for x in sorted(xs, key=lambda x: x[1]) if x[1] < cols[0] - 8)
            vals = [''] * 13
            for x in xs:
                if x[1] < cols[1] - 12: continue
                c = min(range(1, 14), key=lambda i: abs(cols[i] - 2 - x[1]))
                vals[c - 1] += x[0]
            recs.append((name.strip(), vals if any(vals) else None))
        cat, pend = 'Menu', ''
        for i, (name, vals) in enumerate(recs):
            if vals is None:
                if not name or re.search(r'contain|information|region|include|^[*^#~>]|served|varies|^20\d\d', name, re.I): continue
                nxt = recs[i + 1] if i + 1 < len(recs) else ('', None)
                if nxt[1] is not None and not nxt[0]: pend = (pend + ' ' + name).strip()
                else: cat = CATFIX.get(name.strip(' :').lower(), name.strip(' :')); pend = ''
                continue
            nm = (pend + ' ' + name).strip(); pend = ''
            nm = re.sub(r'(\s+(?:[SEMWFTPNu]+(?:ss|u)?|ss|se))+$', '', nm)
            nm = re.sub(r'[®©™*^]', '', nm).replace('\u2019', "'")
            nm = re.sub(r'\s+', ' ', nm).strip(' .')
            v = [val(x) for x in vals]
            if not nm or any(v[j] is None for j in (1, 3, 4, 7, 9, 12)):
                if nm and any(vals[1:]): skipped.append(nm)
                continue
            serv, cal, _cff, fat, sat, _tr, _ch, na, _k, carb, fib, sug, pro = v
            if abs(cal - (9 * fat + 4 * (carb + pro))) > 0.25 * cal + 25:
                skipped.append(nm); continue
            base, size = split_size(nm)
            size = re.sub(r'(\d)\s*(fl\.?\s*)?oz', lambda m: m.group(1) + (' fl oz' if m.group(2) else ' oz'), size)
            cat = re.sub(r'[®©™]', '', cat).replace('\u2019', "'")
            out.append([cat, base, size, ('%d g' % serv) if serv else '', clean(cal), clean(fat), clean(sat), clean(na),
                        clean(carb), clean(fib or 0), clean(sug or 0), clean(pro)])
    return out, skipped


def main():
    import pdfplumber
    url = pdf_url(); print('PDF:', url)
    pdf = pdfplumber.open(io.BytesIO(fetch(url)))
    rows, skipped = [], []
    for page in pdf.pages:
        ws = page.dedupe_chars().extract_words(x_tolerance=1.5)
        r, sk = parse_words([[x['text'], x['x0'], x['x1'], x['top'], x['bottom']] for x in ws], page.width, page.height)
        rows += r; skipped += sk
    if skipped: print('skipped (garbled in PDF):', '; '.join(skipped))
    print('Jack in the Box rows:', len(rows))
    for r in rows[:15]: print(' ', r)
    if len(rows) < 100:
        print('too few rows, keeping existing file'); return 1
    seen, items = {}, []
    for r in rows:  # items repeat across sections; keep the first, but take the larger serving weight if one copy lost a digit
        k = (r[1].lower(), r[2].lower())
        if k not in seen: seen[k] = r; items.append(r)
        elif r[4] == seen[k][4] and len(r[3]) > len(seen[k][3]): seen[k][3] = r[3]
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
