"""Collect restaurant menu nutrition into restaurants/*.json for the Fuel Log app.

Source: fastfoodnutrition.org, which compiles each chain's published nutrition info.
Chains with an entry in scripts/official_overrides.json use that official data instead.
Runs politely: one request at a time with a pause, backing off on HTTP 429.
"""
import json, os, re, sys, time, urllib.request, urllib.error
from html.parser import HTMLParser
from datetime import date, timedelta

BASE = 'https://fastfoodnutrition.org'
CHAINS = {'mcdonalds': "McDonald's", 'chick-fil-a': 'Chick-fil-A', 'taco-bell': 'Taco Bell', 'wendys': "Wendy's",
          'burger-king': 'Burger King', 'chipotle': 'Chipotle', 'subway': 'Subway', 'starbucks': 'Starbucks',
          'panera-bread': 'Panera Bread', 'five-guys': 'Five Guys', 'in-n-out-burger': 'In-N-Out Burger',
          'popeyes': 'Popeyes', 'kfc': 'KFC', 'panda-express': 'Panda Express', 'dominos-pizza': "Domino's",
          'pizza-hut': 'Pizza Hut', 'jack-in-the-box': 'Jack in the Box',
          # coffee, donut and smoothie shops
          'dunkin-donuts': "Dunkin'", 'caribou-coffee': 'Caribou Coffee', 'tim-hortons': 'Tim Hortons',
          'krispy-kreme': 'Krispy Kreme', 'jamba-juice': 'Jamba', 'smoothie-king': 'Smoothie King',
          'tropical-smoothie-cafe': 'Tropical Smoothie Cafe'}
SKIP = re.compile(r'^(calculator|healthy|weight-watchers|popular|gluten-free|discontinued|allergens|keto|vegan|vegetarian|low-carb|kids|menu-prices|coupons)$')
SKIPCAT = re.compile(r'menu hacks|secret menu|discontinued', re.I)
UA = 'FuelLogMenuBuilder/1.0 (personal nutrition app; monthly refresh)'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'restaurants')


def get(path):
    for k in range(6):
        time.sleep(0.6)
        req = urllib.request.Request(BASE + path, headers={'User-Agent': UA})
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.read().decode('utf-8', 'replace')
        except urllib.error.HTTPError as e:
            if e.code == 429 or e.code >= 500:
                time.sleep(10 * (k + 1)); continue
            raise
        except Exception:
            time.sleep(5 * (k + 1))
    raise RuntimeError('gave up on ' + path)


class MenuParser(HTMLParser):
    def __init__(self, slug):
        super().__init__(); self.slug = slug; self.cat = ''; self.items = []; self.seen = set()
        self.in_h = False; self.htext = ''; self.li = 0; self.a = None; self.atext = ''; self.skipdepth = 0
    def handle_starttag(self, tag, attrs):
        if tag in ('nav', 'header', 'footer'): self.skipdepth += 1
        if tag in ('h2', 'h3'): self.in_h = True; self.htext = ''
        if tag == 'li': self.li += 1
        if tag == 'a' and self.li and not self.skipdepth:
            m = re.match(r'^/' + re.escape(self.slug) + r'/([^/?#]+)', dict(attrs).get('href') or '')
            if m and not SKIP.match(m.group(1)) and m.group(1) not in self.seen:
                self.a = m.group(1); self.atext = ''
    def handle_endtag(self, tag):
        if tag in ('nav', 'header', 'footer') and self.skipdepth: self.skipdepth -= 1
        if tag in ('h2', 'h3') and self.in_h: self.in_h = False; self.cat = self.htext.strip()
        if tag == 'li' and self.li: self.li -= 1
        if tag == 'a' and self.a:
            self.seen.add(self.a); self.items.append(('/' + self.slug + '/' + self.a, self.atext.strip(), self.cat)); self.a = None
    def handle_data(self, d):
        if self.in_h: self.htext += d
        if self.a: self.atext += d


def num(s, key):
    m = re.search('"' + key + r'"\s*:\s*"([\d.]+)', s)
    return float(m.group(1)) if m else None


def parse_item(h):
    m = re.search(r'"NutritionInformation"([\s\S]*?)\}', h)
    if not m: return None
    s = m.group(1)
    cal = num(s, 'calories')
    if cal is None: return None
    ss = re.search(r'"servingSize"\s*:\s*"([^"]*)"', s)
    pr = re.search(r'Protein:?\s*(?:<[^>]*>\s*)*([\d.]+)\s*g', h)
    clean = lambda v: (int(v) if v is not None and v == int(v) else v)
    return [(ss.group(1).strip() if ss else ''), clean(cal), clean(num(s, 'fatContent')), clean(num(s, 'saturatedFatContent')),
            clean(num(s, 'sodiumContent')), clean(num(s, 'carbohydrateContent')), clean(num(s, 'fiberContent')),
            clean(num(s, 'sugarContent')), clean(float(pr.group(1))) if pr else None]


UPDATED = {}


def scrape(slug):
    page = get('/' + slug)
    m = re.search(r'Updated:\s*(\d{1,2})/(\d{1,2})/(\d{4})', page)
    if m: UPDATED[slug] = '%s-%02d-%02d' % (m.group(3), int(m.group(1)), int(m.group(2)))
    p = MenuParser(slug); p.feed(page)
    rows = []
    for path, name, cat in p.items:
        if SKIPCAT.search(cat or ''): continue
        name = re.sub(r'\s*Nutrition Facts[\s\S]*$', '', re.sub(r'[®©™]', '', name)).strip()
        try:
            h = get(path)
        except Exception as e:
            print('  skip', path, e); continue
        n = parse_item(h)
        if n:
            rows.append([cat or 'Menu', name, ''] + n); continue
        subs = []
        for m in re.finditer(r'href="(' + re.escape(path) + r'/[^"#?]+)"', h):
            if m.group(1) not in subs: subs.append(m.group(1))
        for s in subs[:6]:
            try:
                sn = parse_item(get(s))
            except Exception:
                continue
            if sn: rows.append([cat or 'Menu', name, s.rsplit('/', 1)[-1].replace('-', ' ')] + sn)
    return rows


def main():
    only = sys.argv[1:]
    overrides = json.load(open(os.path.join(ROOT, 'scripts', 'official_overrides.json')))
    os.makedirs(OUT, exist_ok=True)
    idx_path = os.path.join(OUT, 'index.json')
    old = {c['id']: c for c in json.load(open(idx_path))['chains']} if os.path.exists(idx_path) else {}
    for slug, label in CHAINS.items():
        if only and slug not in only: continue
        if slug in overrides:
            rows = [r[:12] for r in overrides[slug]]
        else:
            print('scraping', slug, flush=True)
            try:
                rows = scrape(slug)
            except Exception as e:
                print('  failed', slug, e); continue
        seen = set(); items = []
        for r in rows:
            k = (r[1].lower(), r[2].lower())
            if k in seen: continue
            seen.add(k); items.append(r)
        if len(items) < 5 and slug in old:
            print('  too few items, keeping previous file'); continue
        cats = []
        for i in items:
            if i[0] not in cats: cats.append(i[0])
        items.sort(key=lambda i: cats.index(i[0]))
        json.dump({'id': slug, 'name': label, 'items': items}, open(os.path.join(OUT, slug + '.json'), 'w'), separators=(',', ':'))
        old[slug] = {'id': slug, 'name': label, 'count': len(items)}
        if slug in UPDATED: old[slug]['updated'] = UPDATED[slug]
        elif slug in overrides: old[slug]['updated'] = 'official'
        print(' ', slug, len(items), 'items', flush=True)
    chains = [old[s] for s in CHAINS if s in old]
    for c in chains:
        if c.get('updated', 'official') != 'official' and c['updated'] < (date.today() - timedelta(days=365)).isoformat():
            print('STALE SOURCE:', c['name'], 'last updated', c['updated'], flush=True)
    json.dump({'collected': date.today().strftime('%B %Y'),
               'source': "fastfoodnutrition.org (compiled from each chain's published nutrition info); In-N-Out from its official January 2026 guide",
               'chains': chains}, open(idx_path, 'w'), separators=(',', ':'))


if __name__ == '__main__':
    main()
