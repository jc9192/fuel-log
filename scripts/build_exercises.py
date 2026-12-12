"""Build train/exercises.json from Free Exercise DB (public domain, Unlicense).
https://github.com/yuhonas/free-exercise-db  Usage: python3 scripts/build_exercises.py path/to/exercises.json
Images stay on GitHub (raw.githubusercontent.com, pinned commit) and are cached by the service worker when viewed."""
import json, sys, re
SRC_COMMIT = 'c8b21064cd8f2f36263125e21edb98eab00286b6'
d = json.load(open(sys.argv[1]))
TIMED = re.compile(r'\b(plank|hold|wall sit|dead hang)\b', re.I)
out = []
for e in sorted(d, key=lambda x: x['name'].lower()):
    imgs = e.get('images') or []
    assert all(i.startswith(e['id'] + '/') for i in imgs), e['id']
    cat = e.get('category') or ''
    # how a set is logged: r = reps x weight, t = seconds, c = cardio (time/distance)
    mode = 'c' if cat == 'cardio' else 't' if cat == 'stretching' or TIMED.search(e['name']) else 'r'
    out.append([e['id'], e['name'], cat, e.get('equipment') or '', e.get('level') or '', e.get('mechanic') or '',
                e.get('primaryMuscles') or [], e.get('secondaryMuscles') or [], e.get('instructions') or [], len(imgs), mode])
json.dump({'src': 'https://github.com/yuhonas/free-exercise-db', 'commit': SRC_COMMIT,
           'img': f'https://raw.githubusercontent.com/yuhonas/free-exercise-db/{SRC_COMMIT}/exercises/',
           'cols': ['id', 'name', 'cat', 'equip', 'level', 'mech', 'pri', 'sec', 'steps', 'nimg', 'mode'], 'ex': out},
          open('train/exercises.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(out), 'exercises')
