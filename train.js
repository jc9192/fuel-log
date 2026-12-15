/* Fuel Log: Train tab (stage 1).
   Programs with lettered blocks (two exercises in a block = superset), a live workout screen with set logging,
   rest timer, interval timer, workout summary with a share image, and exercise history and PRs.
   Exercise library: Free Exercise DB (public domain), see scripts/build_exercises.py.
   Data lives in S.train {progs, logs, cx, set} and syncs through the same gist as the food log.
   The workout in progress lives in localStorage 'fuel-live' on this device until it is finished. */
(() => {
const F = window.FL; if (!F) return;
const { esc, num, r1, R, fmt, today, pd, addD, nid } = F;
const S = () => F.S;
const $ = s => document.querySelector(s);
const T = () => { const s = S(); if (!s.train) s.train = {}; const t = s.train; t.progs ||= {}; t.logs ||= {}; t.cx ||= {}; t.set ||= {}; return t; };
const save = () => F.saveLocal();
const LETTER = i => String.fromCharCode(65 + i);
const mmss = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
const durTxt = s => { const m = Math.round(s / 60); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; };
const cap = s => String(s || '').replace(/\b\w/g, c => c.toUpperCase());

/* ---------- exercise library ---------- */
let DB = null, DBP = null; const EXM = new Map();
function loadEx() {
  if (DB) return Promise.resolve(DB);
  if (!DBP) DBP = fetch('train/exercises.json').then(r => { if (!r.ok) throw new Error('ex'); return r.json(); }).then(j => {
    j.ex.forEach(a => EXM.set(a[0], { id: a[0], name: a[1], cat: a[2], equip: a[3], level: a[4], mech: a[5], pri: a[6], sec: a[7], steps: a[8], nimg: a[9], mode: a[10] }));
    DB = j; return j;
  }).catch(e => { DBP = null; throw e; });
  return DBP;
}
function ex(eid) {
  if (eid && eid.startsWith('c_')) { const c = T().cx[eid.slice(2)]; if (c) return { pri: [], sec: [], steps: [], equip: '', ...c, id: eid, custom: true, nimg: 0, mode: c.mode || 'r' }; }
  return EXM.get(eid) || { id: eid, name: String(eid || 'Exercise').replace(/_/g, ' '), pri: [], sec: [], steps: [], nimg: 0, mode: 'r', equip: '' };
}
const img = (eid, i = 0) => { const x = ex(eid); return DB && x.nimg > i ? DB.img + encodeURIComponent(x.id) + '/' + i + '.jpg' : ''; };
const thumb = (eid, cls = 'tth') => { const u = img(eid); return u ? `<img class="${cls}" src="${u}" alt="" loading="lazy">` : `<span class="${cls} none">${esc((ex(eid).name || '?')[0])}</span>`; };
const MUSCLES = ['abdominals', 'abductors', 'adductors', 'biceps', 'calves', 'chest', 'forearms', 'glutes', 'hamstrings', 'lats', 'lower back', 'middle back', 'neck', 'quadriceps', 'shoulders', 'traps', 'triceps'];
const EQUIP = ['barbell', 'dumbbell', 'cable', 'machine', 'body only', 'kettlebells', 'bands', 'e-z curl bar', 'medicine ball', 'exercise ball', 'foam roll', 'other'];
const modeOf = eid => ex(eid).mode || 'r';
const COLS = { r: ['Reps', 'lb'], t: ['Sec', 'lb'], c: ['Min', 'Miles'] };

/* ---------- built-in program (your current plan) ---------- */
const SEED = {
  id: 'hm-ab', name: 'Half marathon + full body', note: 'Two full body lifts a week on days off. Stop most sets with 1 to 2 reps left.',
  days: [
    { id: 'A', name: 'Full Body A', blocks: [
      [{ eid: 'Barbell_Squat', sets: 3, reps: '6-10', rest: 150 }],
      [{ eid: 'Barbell_Bench_Press_-_Medium_Grip', sets: 3, reps: '6-10', rest: 150 }],
      [{ eid: 'Bent_Over_Barbell_Row', sets: 3, reps: '8-12', rest: 120 }],
      [{ eid: 'Side_Lateral_Raise', sets: 3, reps: '12-20', rest: 60 }, { eid: 'Plank', sets: 3, reps: '30-45', rest: 60 }]] },
    { id: 'B', name: 'Full Body B', blocks: [
      [{ eid: 'Romanian_Deadlift', sets: 3, reps: '8-10', rest: 150 }],
      [{ eid: 'Standing_Military_Press', sets: 3, reps: '6-10', rest: 120 }],
      [{ eid: 'Pullups', sets: 3, reps: '5-10', rest: 120 }],
      [{ eid: 'Incline_Dumbbell_Press', sets: 3, reps: '8-12', rest: 90 }],
      [{ eid: 'Dumbbell_Lunges', sets: 2, reps: '8-12', rest: 90 }],
      [{ eid: 'Barbell_Curl', sets: 2, reps: '10-15', rest: 60 }, { eid: 'Triceps_Pushdown', sets: 2, reps: '10-15', rest: 60 }]] }],
  next: 0
};
function ensureSeed() { const t = T(); if (!Object.keys(t.progs).length) { t.progs[SEED.id] = JSON.parse(JSON.stringify(SEED)); t.set.active = SEED.id; save(); } }
const activeProg = () => { const t = T(); return t.progs[t.set.active] || Object.values(t.progs)[0] || null; };

/* ---------- history helpers ---------- */
const logsSorted = () => Object.values(T().logs).filter(l => l && l.start).sort((a, b) => b.start - a.start);
const work = s => s && s.t !== 'w';
const e1 = (w, r) => w > 0 && r > 0 ? (r === 1 ? w : w * (1 + Math.min(r, 12) / 30)) : 0;
function sessionsOf(eid, before = Infinity) {
  const out = []; logsSorted().forEach(l => { if (l.start >= before) return; l.blocks.forEach(b => b.forEach(x => { if (x.eid === eid && x.sets.length) out.push({ log: l, sets: x.sets }); })); });
  return out;
}
function bests(eid, before) {
  let w = 0, wr = 0, e = 0, reps = 0, d = '';
  sessionsOf(eid, before).forEach(({ log, sets }) => sets.filter(work).forEach(s => {
    const sw = num(s.w), sr = num(s.r);
    if (sw > w || (sw === w && sr > wr)) { w = sw; wr = sr; d = log.date; }
    e = Math.max(e, e1(sw, sr)); reps = Math.max(reps, sr);
  }));
  return { w, wr, e: R(e), reps, d };
}
const range = txt => { const m = String(txt || '').match(/(\d+)\s*(?:-|–|to)\s*(\d+)/); if (m) return [+m[1], +m[2]]; const n = parseInt(txt); return n ? [n, n] : null; };
const isLower = x => /quadriceps|hamstrings|glutes/.test((x.pri || []).join(' ')) && /barbell|machine|other/.test(x.equip || '');
// Double progression: once every working set reaches the top of the rep range, add weight; otherwise add reps.
function suggest(item) {
  const x = ex(item.eid), mode = x.mode || 'r', rg = range(item.reps), last = sessionsOf(item.eid)[0];
  if (!last) return { w: '', reps: [], txt: mode === 'r' ? `First time: pick a weight you can lift for ${item.reps || '8-12'} reps with 1 to 2 left in the tank.` : '' };
  const ws = last.sets.filter(work), lw = ws.length ? Math.max(...ws.map(s => num(s.w))) : 0;
  const lastTxt = ws.map(s => mode === 'c' ? `${s.r} min` : (num(s.w) ? `${s.w}×` : '') + s.r).join(', ');
  const when = pd(last.log.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  if (mode !== 'r' || !rg || !ws.length) return { w: lw || '', reps: ws.map(s => s.r), txt: `Last time (${when}): ${lastTxt}` };
  const top = ws.every(s => num(s.r) >= rg[1]);
  if (top && lw) {
    const inc = isLower(x) ? 10 : 5, nw = lw + inc;
    return { w: nw, reps: ws.map(() => rg[0]), up: true, txt: `Last time (${when}): ${lastTxt}. You hit ${rg[1]}+ on every set, so try ${nw} lb.` };
  }
  return { w: lw || '', reps: ws.map(s => s.r), txt: `Last time (${when}): ${lastTxt}. Same weight, aim for 1 more rep${ws.length > 1 ? ' on a set or two' : ''}.` };
}

/* ---------- live workout ---------- */
let LW = null;
try { LW = JSON.parse(localStorage.getItem('fuel-live') || 'null'); } catch (e) { LW = null; }
const saveLW = () => { try { LW ? localStorage.setItem('fuel-live', JSON.stringify(LW)) : localStorage.removeItem('fuel-live'); } catch (e) {} };
const elapsed = () => LW ? ((LW.pauseAt || Date.now()) - LW.start - (LW.pausedMs || 0)) / 1000 : 0;
function mkItem(it) {
  const sg = suggest(it), n = Math.max(1, it.sets || 3), rg = range(it.reps);
  return { eid: it.eid, reps: it.reps || '', rest: it.rest || 90, tempo: it.tempo || '', sug: sg.txt, up: !!sg.up,
    sets: Array.from({ length: n }, (_, i) => ({ t: 'n', r: '', w: '', pr: String(sg.reps[i] ?? sg.reps[sg.reps.length - 1] ?? (rg ? rg[0] : '')), pw: String(sg.w || ''), done: false })) };
}
function startWorkout(prog, di) {
  const day = prog && prog.days[di];
  LW = { id: nid('wk'), name: day ? day.name : 'Workout', progId: prog ? prog.id : '', dayIdx: day ? di : -1, start: Date.now(), pausedMs: 0, pauseAt: 0, restEnd: 0, restFor: 0,
    blocks: day ? day.blocks.map(b => b.map(mkItem)) : [] };
  saveLW(); V = 'live'; F.S.tab = 'train'; F.closeSheet(); F.render(); scrollTo(0, 0); wake(true);
  if (!day) openPicker('add');
}
const allSets = () => LW ? LW.blocks.flatMap((b, bi) => b.flatMap((x, ei) => x.sets.map((s, si) => ({ s, bi, ei, si })))) : [];
function curPos() { const a = allSets(); return a.find(o => !o.s.done) || null; }
function setLabel(sets, si) { const s = sets[si]; if (s.t === 'w') return 'W'; if (s.t === 'd') return 'D'; if (s.t === 'f') return 'F'; if (s.t === 'rp') return 'RP'; return String(sets.slice(0, si + 1).filter(x => x.t !== 'w').length); }
const TYPES = ['n', 'w', 'd', 'f', 'rp'], TNAME = { n: 'Working set', w: 'Warm-up', d: 'Drop set', f: 'To failure', rp: 'Rest-pause' };

/* ---------- views ---------- */
let V = 'home';
function render() {
  if (!DB) { $('#top').innerHTML = '<h1>Train</h1>'; $('#main').innerHTML = '<div class="spin" aria-label="Loading"></div>'; loadEx().then(() => F.S.tab === 'train' && render()).catch(() => { $('#main').innerHTML = '<div class="warn">Could not load the exercise library. Check your connection and try again.</div>'; }); return; }
  ensureSeed();
  if (V === 'live' && !LW) V = 'home';
  document.body.classList.toggle('tlive', V === 'live');
  const sg = $('#seg'); if (sg) sg.innerHTML = V === 'live' || V === 'edit' ? '' : `<div class="seg five" role="tablist">${[['home', 'Workout'], ['plan', 'Plan'], ['progs', 'Programs'], ['lib', 'Exercises'], ['hist', 'History']].map(([k, l]) => `<button role="tab" aria-selected="${k === V}" class="${k === V ? 'on' : ''}" data-t="${k}">${l}</button>`).join('')}</div>`;
  if (V === 'edit' && !PE) V = 'progs';
  ({ home: rHome, live: rLive, lib: rLib, hist: rHist, progs: rProgs, edit: rEdit, plan: rPlan })[V]();
  if (V !== 'live' && V !== 'edit') checkAwards();
}
function banner() {
  const bar = $('#tbar'); if (bar && !(F.S.tab === 'train' && V === 'live')) bar.remove();
  if (!LW || (F.S.tab === 'train' && V === 'live')) return '';
  return `<button class="tpill" data-t="resume"><b>Workout in progress</b> <span id="tPill">${mmss(elapsed())}</span><span class="go">Resume ›</span></button>`;
}
function rHome() {
  const P = activeProg(), t = T(), ls = logsSorted();
  $('#top').innerHTML = '<h1>Train</h1>';
  let h = '';
  if (!LW) h += todayPlanCard();
  if (LW) h += `<div class="card tnext"><h2>${esc(LW.name)}</h2><p class="note">In progress · ${durTxt(elapsed())} · ${allSets().filter(o => o.s.done).length} sets done</p><div class="btns"><button class="btn" data-t="resume">Resume workout</button></div></div>`;
  if (P) {
    const di = Math.min(P.next || 0, P.days.length - 1), day = P.days[di];
    h += `<div class="card tnext"><small class="eyebrow">${esc(P.name)}</small><h2>Next up: ${esc(day.name)}</h2>
      <ol class="tplan">${day.blocks.map((b, bi) => b.map((it, k) => `<li><span class="lt">${LETTER(bi)}${b.length > 1 ? k + 1 : ''}</span>${thumb(it.eid, 'tth sm')}<span class="nm">${esc(ex(it.eid).name)}</span><span class="sr">${it.sets} × ${esc(it.reps)}${modeOf(it.eid) === 't' ? ' s' : ''}</span></li>`).join('')).join('')}</ol>
      ${P.note ? `<p class="note">${esc(P.note)}</p>` : ''}
      <div class="btns"><button class="btn" data-t="start" data-d="${di}" ${LW ? 'disabled' : ''}>Start ${esc(day.name)}</button></div>
      ${P.days.length > 1 ? `<div class="minis">${P.days.map((d, i) => i === di ? '' : `<button class="chip" data-t="start" data-d="${i}" ${LW ? 'disabled' : ''}>Start ${esc(d.name)} instead</button>`).join('')}</div>` : ''}</div>`;
  }
  h += `<div class="topts"><button class="opt" data-t="empty" ${LW ? 'disabled' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>Empty workout</button>
    <button class="opt" data-t="lib"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 5h6v14H4zM14 5h6v14h-6z"/></svg>Exercise library</button>
    <button class="opt" data-t="ivl"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M9 2h6"/></svg>Interval timer</button></div>`;
  // this week
  const mon = addD(today(), -((pd(today()).getDay() + 6) % 7)), wk = ls.filter(l => l.date >= mon), mus = {};
  wk.forEach(l => l.blocks.forEach(b => b.forEach(x => { const n = x.sets.filter(work).length; (ex(x.eid).pri || []).forEach(m => mus[m] = (mus[m] || 0) + n); })));
  const ml = Object.entries(mus).sort((a, b) => b[1] - a[1]), mx = Math.max(1, ...ml.map(m => m[1]));
  h += `<div class="card"><h2>This week</h2><div class="kpis"><div><b>${wk.length}</b><small>workouts</small></div><div><b>${fmt(wk.reduce((a, l) => a + (l.vol || 0), 0))}</b><small>lb lifted</small></div></div>
    ${ml.length ? `<h3 class="sub">Working sets by muscle</h3><div class="mbars">${ml.map(([m, n]) => `<div class="mb"><span>${esc(cap(m))}</span><i style="width:${n / mx * 100}%"></i><b>${n}</b></div>`).join('')}</div>` : '<p class="note">Finish a workout and your sets per muscle show up here.</p>'}</div>`;
  h += `<div class="card"><h2>Recent workouts</h2>${ls.length ? `<div class="list">${ls.slice(0, 5).map(l => logRow(l)).join('')}</div>${ls.length > 5 ? '<div class="btns"><button class="btn alt" data-t="hist">See all workouts</button></div>' : ''}` : '<p class="note">No workouts yet.</p>'}</div>`;
  $('#main').innerHTML = h;
}
const logRow = l => `<button class="item" data-t="log" data-id="${esc(l.id)}"><span class="t"><b>${esc(l.name)}</b><small>${esc(pd(l.date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }))} · ${durTxt(l.dur || 0)} · ${l.nsets || 0} sets${l.prs && l.prs.length ? ` · ${l.prs.length} PR${l.prs.length > 1 ? 's' : ''}` : ''}</small></span><span class="kc">${fmt(l.vol || 0)} lb</span></button>`;
function rHist() {
  const ls = logsSorted();
  $('#top').innerHTML = '<h1>History</h1>';
  if (!ls.length) { $('#main').innerHTML = '<div class="card"><p class="note">No workouts yet. Finished workouts show up here.</p></div>'; return; }
  const by = {}; ls.forEach(l => { const k = l.date.slice(0, 7); (by[k] ||= []).push(l); });
  $('#main').innerHTML = Object.entries(by).map(([k, L]) => `<div class="card"><h2>${esc(pd(k + '-01').toLocaleDateString(undefined, { month: 'long', year: 'numeric' }))}</h2><p class="note">${L.length} workout${L.length > 1 ? 's' : ''} · ${fmt(L.reduce((a, l) => a + (l.vol || 0), 0))} lb · ${durTxt(L.reduce((a, l) => a + (l.dur || 0), 0))}</p><div class="list">${L.map(logRow).join('')}</div></div>`).join('');
}
function rLive() {
  const done = allSets().filter(o => o.s.done).length, tot = allSets().length;
  $('#top').innerHTML = `<div class="lvtop"><div class="lvc"><b id="tClock" class="num">${mmss(elapsed())}</b><span id="tCount">Set ${Math.min(done + 1, Math.max(tot, 1))}/${tot}</span></div><button class="btn alt sm" data-t="hide">Hide</button><button class="btn sm" data-t="finish">Finish</button></div>`;
  const cur = curPos();
  let h = `<input class="lvname" id="tName" value="${esc(LW.name)}" aria-label="Workout name">`;
  LW.blocks.forEach((b, bi) => {
    h += `<div class="blk"><div class="bl">${LETTER(bi)} series${b.length > 1 ? ' · superset' : ''}</div>`;
    b.forEach((it, ei) => {
      const x = ex(it.eid), mode = x.mode || 'r', [c1, c2] = COLS[mode], bs = bests(it.eid, LW.start);
      h += `<section class="tx${cur && cur.bi === bi && cur.ei === ei ? ' cur' : ''}" id="tx${bi}_${ei}" data-b="${bi}" data-e="${ei}">
        <div class="txh"><button class="thb" data-t="info" aria-label="Form tips">${thumb(it.eid)}</button><div class="txn"><h3>${b.length > 1 ? `<span class="lt">${LETTER(bi)}${ei + 1}</span>` : ''}${esc(x.name)}</h3>
        <small>${it.reps ? `Target ${it.sets.filter(work).length} × ${esc(it.reps)}${mode === 't' ? ' s' : ''}` : `${it.sets.length} sets`}${it.tempo ? ` · Tempo ${esc(it.tempo)}` : ''}</small></div></div>
        <div class="tchips"><button class="chip" data-t="info">Form tips</button><button class="chip" data-t="hist">History</button><button class="chip" data-t="prs">PRs</button><button class="chip" data-t="swap">Swap</button><button class="chip" data-t="exmenu">Move or edit</button></div>
        ${bs.w ? `<div class="tbest">Best: <b>${bs.w} lb × ${bs.wr}</b>${bs.e ? ` · est. 1-rep max <b>${bs.e} lb</b>` : ''}</div>` : ''}
        ${it.sug ? `<p class="tsug${it.up ? ' up' : ''}">${esc(it.sug)}</p>` : ''}
        <div class="srow sh"><span>Set</span><span>${c1}</span><span>${c2}</span><span>Rest</span><span></span></div>
        ${it.sets.map((s, si) => `<div class="srow${s.done ? ' done' : ''}${s.t !== 'n' ? ' ty-' + s.t : ''}" data-s="${si}">
          <button class="stype" data-t="stype" aria-label="${TNAME[s.t]}, tap to change">${setLabel(it.sets, si)}</button>
          <input data-f="r" inputmode="decimal" value="${esc(s.r)}" placeholder="${esc(s.pr)}" aria-label="${c1}">
          <input data-f="w" inputmode="decimal" value="${esc(s.w)}" placeholder="${esc(s.pw || (mode === 'r' ? 'lb' : ''))}" aria-label="${c2}">
          <span class="rs">${b.length > 1 && ei < b.length - 1 ? '→' : mmss(it.rest)}</span>
          <button class="chk" data-t="chk" aria-label="${s.done ? 'Undo set' : 'Log set'}" aria-pressed="${s.done}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M5 12l5 5 9-10"/></svg></button></div>`).join('')}
        <div class="sbtns"><button class="linkb" data-t="addset">+ Add set</button>${it.sets.length > 1 ? '<button class="linkb" data-t="rmset">Remove last set</button>' : ''}</div></section>`;
    });
    h += '</div>';
  });
  h += `<div class="btns"><button class="btn alt full" data-t="addex">+ Add exercise</button></div><p class="note" style="text-align:center">Tap the set number to mark a warm-up (W), drop set (D), set to failure (F) or rest-pause (RP).</p><div style="height:120px"></div>`;
  $('#main').innerHTML = h;
  drawBar();
}
function drawBar() {
  let bar = $('#tbar');
  if (!(F.S.tab === 'train' && V === 'live' && LW)) { if (bar) bar.remove(); return; }
  if (!bar) { bar = document.createElement('div'); bar.id = 'tbar'; document.body.appendChild(bar); }
  const rest = LW.restEnd ? (LW.restEnd - Date.now()) / 1000 : 0;
  bar.innerHTML = `<div class="rest${rest > 0 ? ' on' : ''}">${rest > 0 ? `<span>Rest</span><b id="tRest" class="num">${mmss(rest)}</b><button class="rb" data-t="rest" data-v="-15">−15</button><button class="rb" data-t="rest" data-v="15">+15</button><button class="rb" data-t="rest" data-v="0">Skip</button>` : `<span id="tRest">${LW.pauseAt ? 'Paused' : 'Tap ✓ after each set to start the rest timer'}</span>`}</div>
    <div class="ctl"><button data-t="ivl" aria-label="Interval timer"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M9 2h6"/></svg></button>
    <button data-t="nav" data-v="-1" aria-label="Previous exercise"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h2v14H6zM20 5v14L9 12z"/></svg></button>
    <button data-t="pause" class="big" aria-label="${LW.pauseAt ? 'Resume' : 'Pause'}">${LW.pauseAt ? '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4v16l13-8z"/></svg>' : '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>'}</button>
    <button data-t="nav" data-v="1" aria-label="Next exercise"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M16 5h2v14h-2zM4 5v14l11-7z"/></svg></button>
    <button data-t="addex" aria-label="Add exercise"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M12 5v14M5 12h14"/></svg></button></div>`;
}
function rLib() {
  $('#top').innerHTML = `<h1>Exercises</h1><button class="btn sm" data-t="newex">New exercise</button>`;
  $('#main').innerHTML = pickerHead() + '<div class="card list" id="tlist" style="padding:4px 12px"></div>';
  fillList();
}

/* ---------- picker / library list ---------- */
let PK = { mode: 'lib' }, LQ = { q: '', m: '', e: '' };
const pickerHead = () => `<div class="tfil"><input id="tq" type="search" placeholder="Search ${DB ? DB.ex.length + Object.keys(T().cx).length : ''} exercises" value="${esc(LQ.q)}" aria-label="Search exercises">
  <div class="grid2"><select id="tm" aria-label="Muscle"><option value="">All muscles</option>${MUSCLES.map(m => `<option value="${m}" ${LQ.m === m ? 'selected' : ''}>${cap(m)}</option>`).join('')}</select>
  <select id="te" aria-label="Equipment"><option value="">All equipment</option>${EQUIP.map(m => `<option value="${m}" ${LQ.e === m ? 'selected' : ''}>${cap(m)}</option>`).join('')}</select></div></div>`;
function allEx() { return [...Object.entries(T().cx).map(([k]) => ex('c_' + k)), ...EXM.values()]; }
function fillList() {
  const el = $('#tlist'); if (!el) return;
  const q = LQ.q.toLowerCase().trim(), words = q.split(/\s+/).filter(Boolean);
  let swapFor = null; if (PK.mode === 'swap' && LW) { const it = LW.blocks[PK.b][PK.e]; swapFor = ex(it.eid); } if (PK.mode === 'prog' && PK.swap && PE) { swapFor = ex(PE.days[PK.d].blocks[PK.swap[0]][PK.swap[1]].eid); }
  let list = allEx().filter(x => (!swapFor || x.id !== swapFor.id) && (!LQ.m || (x.pri || []).includes(LQ.m)) && (!LQ.e || x.equip === LQ.e) && words.every(w => x.name.toLowerCase().includes(w)));
  const used = new Map(); logsSorted().forEach(l => l.blocks.forEach(b => b.forEach(x => used.set(x.eid, (used.get(x.eid) || 0) + 1))));
  const score = x => (x.custom ? 50 : 0) + (used.get(x.id) || 0) * 5 + (swapFor && (x.pri || []).some(m => swapFor.pri.includes(m)) ? 100 + (x.mech === swapFor.mech ? 10 : 0) + (x.cat === swapFor.cat ? 10 : 0) + (/barbell|dumbbell|cable|machine/.test(x.equip) ? 5 : 0) : 0) + (q && x.name.toLowerCase().startsWith(q) ? 20 : 0) + (x.cat === 'strength' ? 3 : 0) + (x.level === 'beginner' ? 1 : 0);
  list = list.sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name)).slice(0, 80);
  el.innerHTML = (swapFor && !q && !LQ.m ? `<p class="note">Showing exercises for the same muscles as ${esc(swapFor.name)} first.</p>` : '') +
    (list.length ? list.map(x => `<button class="item" data-t="${PK.mode === 'lib' ? 'libinfo' : 'pick'}" data-id="${esc(x.id)}">${thumb(x.id)}<span class="t"><b>${esc(x.name)}</b><small>${esc([(x.pri || []).map(cap).join(', '), cap(x.equip)].filter(Boolean).join(' · '))}${used.get(x.id) ? ` · done ${used.get(x.id)}×` : ''}</small></span></button>`).join('') : '<p class="empty">No matches. Try fewer words, or make your own with New.</p>');
}
function openPicker(mode, b, e, extra) {
  PK = { mode, b, e, ...(extra || {}) }; LQ = { q: '', m: '', e: '' };
  F.openSheet(mode === 'swap' || (extra && extra.swap) ? 'Swap exercise' : 'Add exercise', pickerHead() + `<div class="btns" style="margin-top:0"><button class="btn alt" data-t="newex">Create your own exercise</button></div><div class="list" id="tlist"></div>`);
  fillList();
}
function pick(eid) {
  if (PK.mode === 'prog' && PE) { const d = PE.days[PK.d]; if (PK.swap) { const [bi, k] = PK.swap; d.blocks[bi][k] = { ...d.blocks[bi][k], eid }; } else d.blocks.push([defaultItem(eid)]); F.closeSheet(); return render(); }
  if (!LW) return;
  if (PK.mode === 'swap') {
    const it = LW.blocks[PK.b][PK.e], n = mkItem({ eid, sets: it.sets.length, reps: it.reps, rest: it.rest, tempo: it.tempo });
    n.sets.forEach((s, i) => { const o = it.sets[i]; if (o) s.t = o.t; });
    LW.blocks[PK.b][PK.e] = n;
  } else {
    const x = ex(eid), mode = x.mode || 'r';
    LW.blocks.push([mkItem({ eid, sets: 3, reps: mode === 't' ? '30-45' : mode === 'c' ? '' : x.mech === 'compound' ? '6-10' : '10-15', rest: mode === 'c' ? 0 : x.mech === 'compound' ? 120 : 75 })]);
  }
  saveLW(); F.closeSheet(); render();
  if (PK.mode !== 'swap') setTimeout(() => { const el = $(`#tx${LW.blocks.length - 1}_0`); el && el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 60);
}

/* ---------- exercise sheets ---------- */
function infoSheet(eid, canAdd) {
  const x = ex(eid), bs = bests(eid), n = sessionsOf(eid).length;
  const pics = x.nimg ? `<div class="tpics">${Array.from({ length: Math.min(2, x.nimg) }, (_, i) => `<img src="${img(eid, i)}" alt="${esc(x.name)} position ${i + 1}" class="${x.nimg > 1 ? 'f' + i : ''}">`).join('')}</div>` : '';
  F.openSheet(x.name, `${pics}
    <div class="facts"><div><b>${esc(cap((x.pri || [])[0] || '-'))}</b><small>main muscle</small></div><div><b>${esc(cap(x.equip || '-'))}</b><small>equipment</small></div><div><b>${bs.w ? bs.w + ' lb' : '-'}</b><small>best weight</small></div><div><b>${n}</b><small>sessions</small></div></div>
    ${(x.sec || []).length ? `<p class="note">Also works: ${esc(x.sec.map(cap).join(', '))}.</p>` : ''}
    ${(x.steps || []).length ? `<h3 class="sub">How to do it</h3><ol class="steps">${x.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>` : '<p class="note">No form notes for this one.</p>'}
    ${canAdd ? `<div class="btns"><button class="btn" data-t="pick" data-id="${esc(eid)}">Add to workout</button></div>` : ''}
    ${x.custom ? `<div class="btns"><button class="btn danger" data-t="delcx" data-id="${esc(eid)}">Delete this exercise</button></div>` : ''}
    ${x.custom ? '' : '<p class="note">Photos and steps: Free Exercise DB (public domain).</p>'}`);
}
function histSheet(eid) {
  const ss = sessionsOf(eid, LW ? LW.start : Infinity).slice(0, 15), x = ex(eid), mode = x.mode || 'r';
  F.openSheet('History', `<p class="note">${esc(x.name)}</p>${ss.length ? `<div class="list">${ss.map(({ log, sets }) => `<div class="hrow"><b>${esc(pd(log.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: log.date.slice(0, 4) === today().slice(0, 4) ? undefined : 'numeric' }))}</b><span>${sets.map(s => `<i class="${s.t !== 'n' ? 'ty' : ''}">${s.t !== 'n' ? setLabel([s], 0) + ' ' : ''}${mode === 'c' ? `${s.r} min${num(s.w) ? ' · ' + s.w + ' mi' : ''}` : (num(s.w) ? s.w + ' × ' : '') + s.r + (mode === 't' ? ' s' : '')}</i>`).join('')}</span></div>`).join('')}</div>` : '<p class="note">Nothing logged yet for this exercise.</p>'}`);
}
function prSheet(eid) {
  const x = ex(eid), bs = bests(eid, LW ? LW.start : Infinity), ss = sessionsOf(eid, LW ? LW.start : Infinity).reverse();
  const pts = ss.map(({ log, sets }) => [log.date, Math.max(0, ...sets.filter(work).map(s => e1(num(s.w), num(s.r))))]).filter(p => p[1] > 0);
  let chart = '';
  if (pts.length > 1) {
    const W = 320, H = 120, lo = Math.min(...pts.map(p => p[1])) * .95, hi = Math.max(...pts.map(p => p[1])) * 1.03, X = i => 8 + i * (W - 16) / (pts.length - 1), Y = v => H - 18 - (v - lo) / (hi - lo || 1) * (H - 34);
    chart = `<h3 class="sub">Estimated 1-rep max</h3><svg class="tch" viewBox="0 0 ${W} ${H}"><polyline fill="none" stroke="var(--exc)" stroke-width="2.5" points="${pts.map((p, i) => X(i) + ',' + Y(p[1])).join(' ')}"/>${pts.map((p, i) => `<circle cx="${X(i)}" cy="${Y(p[1])}" r="3" fill="var(--exc)"/>`).join('')}<text x="8" y="${H - 2}" font-size="11" fill="currentColor" opacity=".6">${esc(pts[0][0].slice(5))}</text><text x="${W - 8}" y="${H - 2}" font-size="11" text-anchor="end" fill="currentColor" opacity=".6">${R(pts[pts.length - 1][1])} lb</text></svg>`;
  }
  F.openSheet('Personal records', `<p class="note">${esc(x.name)}</p>${bs.w || bs.reps ? `<div class="kpis"><div><b>${bs.w ? bs.w + ' lb' : '-'}</b><small>heaviest${bs.w ? ` (× ${bs.wr}, ${esc(pd(bs.d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }))})` : ''}</small></div><div><b>${bs.e ? bs.e + ' lb' : '-'}</b><small>est. 1-rep max</small></div><div><b>${bs.reps || '-'}</b><small>most ${x.mode === 't' ? 'seconds' : x.mode === 'c' ? 'minutes' : 'reps'} in a set</small></div><div><b>${ss.length}</b><small>sessions</small></div></div>${chart}<p class="note">Estimated 1-rep max uses the Epley formula on sets of 12 reps or fewer. It's a guide, not a number to test.</p>` : '<p class="note">No records yet. They show up after your first session.</p>'}`);
}
function exMenu(bi, ei) {
  const b = LW.blocks[bi], it = b[ei];
  F.openSheet(ex(it.eid).name, `<div class="grid2"><label class="f">Target reps<input id="tmReps" value="${esc(it.reps)}" placeholder="e.g. 8-12"></label><label class="f">Rest (seconds)<input id="tmRest" inputmode="numeric" value="${esc(it.rest)}"></label></div>
    <label class="f" style="margin-top:10px">Tempo (optional)<input id="tmTempo" value="${esc(it.tempo)}" placeholder="e.g. 3/0/1/0 (down, pause, up, pause)"></label>
    <div class="btns"><button class="btn" data-t="mSave" data-b="${bi}" data-e="${ei}">Save</button></div>
    <div class="btns"><button class="btn alt" data-t="mUp" data-b="${bi}" data-e="${ei}" ${bi === 0 && ei === 0 ? 'disabled' : ''}>Move up</button><button class="btn alt" data-t="mDown" data-b="${bi}" data-e="${ei}" ${bi === LW.blocks.length - 1 && ei === b.length - 1 ? 'disabled' : ''}>Move down</button></div>
    <div class="btns">${b.length > 1 ? `<button class="btn alt" data-t="mSplit" data-b="${bi}" data-e="${ei}">Take out of superset</button>` : bi < LW.blocks.length - 1 ? `<button class="btn alt" data-t="mLink" data-b="${bi}" data-e="${ei}">Superset with the next exercise</button>` : ''}</div>
    <div class="btns"><button class="btn danger" data-t="mDel" data-b="${bi}" data-e="${ei}">Remove exercise</button></div>`);
}
function newExSheet() {
  F.openSheet('New exercise', `<label class="f">Name<input id="nxName" placeholder="e.g. Hammer Strength incline press"></label>
    <label class="f" style="margin-top:10px">How you log it<select id="nxMode"><option value="r">Reps and weight</option><option value="t">Time (seconds)</option><option value="c">Cardio (minutes and miles)</option></select></label>
    <div class="grid2" style="margin-top:10px"><label class="f">Main muscle<select id="nxMus">${MUSCLES.map(m => `<option value="${m}">${cap(m)}</option>`).join('')}</select></label>
    <label class="f">Equipment<select id="nxEq">${EQUIP.map(m => `<option value="${m}" ${m === 'machine' ? 'selected' : ''}>${cap(m)}</option>`).join('')}</select></label></div>
    <label class="f" style="margin-top:10px">Form notes (optional)<textarea id="nxSteps" rows="3" placeholder="One cue per line"></textarea></label>
    <div class="btns"><button class="btn" data-t="nxSave">Save exercise</button></div>`);
}

/* ---------- finishing, summary, share ---------- */
function finishSheet() {
  const left = allSets().filter(o => !o.s.done).length, dn = allSets().filter(o => o.s.done).length;
  F.openSheet('Finish workout?', `<p>${dn} set${dn === 1 ? '' : 's'} logged in ${durTxt(elapsed())}.${left ? ` ${left} unchecked set${left === 1 ? '' : 's'} will be left out.` : ''}</p>
    <div class="btns"><button class="btn" data-t="finishGo" ${dn ? '' : 'disabled'}>Finish and save</button><button class="btn alt" data-close>Keep going</button></div>
    <div class="btns"><button class="btn danger" data-t="discard">Discard workout</button></div>`);
}
function finish() {
  const end = LW.pauseAt || Date.now(), dur = R(elapsed()), date = F.ymd(new Date(LW.start));
  const blocks = LW.blocks.map(b => b.map(it => ({ eid: it.eid, name: ex(it.eid).name, reps: it.reps, sets: it.sets.filter(s => s.done).map(s => ({ t: s.t, r: num(s.r || s.pr), w: num(s.w || s.pw) })) })).filter(x => x.sets.length)).filter(b => b.length);
  let vol = 0, nsets = 0; const prs = [];
  blocks.forEach(b => b.forEach(x => {
    const ws = x.sets.filter(work); nsets += ws.length; if (modeOf(x.eid) === 'r') ws.forEach(s => vol += s.w * s.r);
    if (modeOf(x.eid) !== 'r') return;
    const pb = bests(x.eid, LW.start), cw = Math.max(0, ...ws.map(s => s.w)), ce = R(Math.max(0, ...ws.map(s => e1(s.w, s.r))));
    if (pb.w && cw > pb.w) prs.push({ eid: x.eid, name: x.name, k: 'Heaviest', v: cw + ' lb', was: pb.w + ' lb' });
    else if (pb.e && ce > pb.e) prs.push({ eid: x.eid, name: x.name, k: 'Est. 1-rep max', v: ce + ' lb', was: pb.e + ' lb' });
  }));
  const kcal = R(5 * F.curLb(date) * .4536 * dur / 3600);
  const log = { id: LW.id, name: LW.name.trim() || 'Workout', date, start: LW.start, end, dur, progId: LW.progId, dayIdx: LW.dayIdx, blocks, vol: R(vol), nsets, prs, kcal };
  const t = T(); t.logs[log.id] = log;
  const P = t.progs[LW.progId]; if (P && LW.dayIdx >= 0) P.next = (LW.dayIdx + 1) % P.days.length;
  // the workout's calories go into that day's exercise budget (editable on Today)
  const xs = F.exOf(date).filter(x => x.id !== 'w' + log.id);
  xs.push({ id: 'w' + log.id, act: 'lift', name: log.name, min: R(dur / 60), mi: '', kcal, wid: log.id });
  LW = null; saveLW(); wake(false); V = 'home';
  F.setEx(date, xs); // saves and re-renders
  summary(log, true);
}
function summary(l, fresh) {
  F.openSheet(fresh ? 'Workout saved' : l.name, `${fresh ? `<p class="note">${esc(l.name)} · ${esc(pd(l.date).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }))}</p>` : `<p class="note">${esc(pd(l.date).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }))}</p>`}
    <div class="facts"><div><b>${l.blocks.reduce((a, b) => a + b.length, 0)}</b><small>exercises</small></div><div><b>${l.nsets}</b><small>sets</small></div><div><b>${durTxt(l.dur)}</b><small>time</small></div><div><b>${fmt(l.vol)}</b><small>lb volume</small></div></div>
    ${l.prs && l.prs.length ? `<h3 class="sub">New records</h3>${l.prs.map(p => `<div class="prrow"><b>${esc(p.name)}</b><span>${esc(p.k)} ${esc(p.v)} <small>(was ${esc(p.was)})</small></span></div>`).join('')}` : ''}
    ${l.blocks.map((b, bi) => `<div class="sumb"><div class="bl">${LETTER(bi)} series</div>${b.map(x => `<div class="hrow"><b>${esc(x.name)}</b><span>${x.sets.map(s => `<i class="${s.t !== 'n' ? 'ty' : ''}">${s.t !== 'n' ? setLabel([s], 0) + ' ' : ''}${modeOf(x.eid) === 'c' ? `${s.r} min${s.w ? ' · ' + s.w + ' mi' : ''}` : (s.w ? s.w + ' × ' : '') + s.r + (modeOf(x.eid) === 't' ? ' s' : '')}</i>`).join('')}</span></div>`).join('')}</div>`).join('')}
    <p class="note">About ${fmt(l.kcal || 0)} kcal was added to that day's exercise on Today.</p>
    <div class="btns"><button class="btn" data-t="share" data-id="${esc(l.id)}">Share workout</button></div>
    ${fresh ? '' : `<div class="btns"><button class="btn danger" data-t="dellog" data-id="${esc(l.id)}">Delete workout</button></div>`}`);
}
// resolve a theme colour (may be light-dark()) to a plain rgb() the canvas understands
function cssVar(n) { const d = document.createElement('i'); d.style.color = `var(${n})`; document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c; }
async function share(l) {
  const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const field = cssVar('--field') || '#1c2447', acc = cssVar('--lime') || '#ffd166', ink = '#ffffff';
  try { await document.fonts.load('600 40px Outfit'); } catch (e) {}
  g.fillStyle = field; g.fillRect(0, 0, W, H);
  g.fillStyle = ink; g.font = '600 34px Inter, sans-serif'; g.globalAlpha = .75; g.fillText(pd(l.date).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }), 80, 130); g.globalAlpha = 1;
  g.font = '700 84px Outfit, sans-serif'; g.fillText(l.name.slice(0, 22), 80, 230);
  const st = [[l.blocks.reduce((a, b) => a + b.length, 0), 'exercises'], [l.nsets, 'sets'], [durTxt(l.dur), 'time'], [fmt(l.vol), 'lb volume']];
  st.forEach(([v, k], i) => { const x = 80 + i * 235; g.fillStyle = acc; g.font = '700 60px Outfit, sans-serif'; g.fillText(String(v), x, 350); g.fillStyle = ink; g.globalAlpha = .7; g.font = '500 28px Inter, sans-serif'; g.fillText(k, x, 392); g.globalAlpha = 1; });
  g.fillStyle = 'rgba(255,255,255,.15)'; g.fillRect(80, 440, W - 160, 2);
  let y = 520; const rows = l.blocks.flat();
  rows.slice(0, 9).forEach(x => {
    const ws = x.sets.filter(work), top = ws.reduce((a, s) => (s.w > a.w || (s.w === a.w && s.r > a.r)) ? s : a, { w: 0, r: 0 });
    g.fillStyle = ink; g.font = '600 38px Inter, sans-serif'; g.fillText(x.name.length > 30 ? x.name.slice(0, 29) + '…' : x.name, 80, y);
    g.globalAlpha = .75; g.font = '500 32px Inter, sans-serif'; g.textAlign = 'right';
    g.fillText(modeOf(x.eid) === 'r' ? `${ws.length} × ${top.w ? top.w + ' lb' : top.r + ' reps'}` : `${ws.length} sets`, W - 80, y); g.textAlign = 'left'; g.globalAlpha = 1;
    if ((l.prs || []).some(p => p.eid === x.eid)) { g.fillStyle = acc; g.font = '700 26px Inter, sans-serif'; g.fillText('NEW RECORD', 80, y + 36); y += 30; }
    y += 82;
  });
  if (rows.length > 9) { g.fillStyle = ink; g.globalAlpha = .7; g.font = '500 30px Inter, sans-serif'; g.fillText(`+ ${rows.length - 9} more`, 80, y); g.globalAlpha = 1; }
  g.fillStyle = ink; g.globalAlpha = .6; g.font = '600 30px Outfit, sans-serif'; g.fillText('Fuel Log', 80, H - 70); g.globalAlpha = 1;
  const blob = await new Promise(r => c.toBlob(r, 'image/png')), name = `workout-${l.date}.png`;
  const file = new File([blob], name, { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: l.name }); } catch (e) {} return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

/* ---------- sound, wake lock, timers ---------- */
let AC = null;
function unlockAudio() { try { if (!AC) { AC = new (window.AudioContext || window.webkitAudioContext)(); if (navigator.audioSession) navigator.audioSession.type = 'transient'; } if (AC.state === 'suspended') AC.resume(); } catch (e) {} }
function beep(n = 1, f = 880, len = .15) { if (!AC) return; for (let i = 0; i < n; i++) { const o = AC.createOscillator(), gn = AC.createGain(), t0 = AC.currentTime + i * (len + .1); o.frequency.value = f; o.connect(gn); gn.connect(AC.destination); gn.gain.setValueAtTime(.0001, t0); gn.gain.exponentialRampToValueAtTime(.35, t0 + .01); gn.gain.exponentialRampToValueAtTime(.0001, t0 + len); o.start(t0); o.stop(t0 + len + .02); } }
let WL = null;
async function wake(on) { try { if (on && 'wakeLock' in navigator && document.visibilityState === 'visible') { if (!WL) { WL = await navigator.wakeLock.request('screen'); WL.addEventListener('release', () => { WL = null; }); } } else if (!on && WL) { await WL.release(); WL = null; } } catch (e) { WL = null; } }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && LW && V === 'live' && F.S.tab === 'train') wake(true); });
function startRest(sec) { if (!LW || !sec) return; LW.restFor = sec; LW.restEnd = Date.now() + sec * 1000; saveLW(); drawBar(); }
// interval timer (EMOM, Tabata, custom)
let IV = null;
function ivlSheet() {
  const p = T().set.ivl || { work: 40, rest: 20, rounds: 8 };
  F.openSheet('Interval timer', `<div class="minis"><button class="chip" data-t="ivPre" data-v="60,0,10">EMOM 10 min</button><button class="chip" data-t="ivPre" data-v="20,10,8">Tabata 8 × 20/10</button><button class="chip" data-t="ivPre" data-v="40,20,8">40 on / 20 off</button><button class="chip" data-t="ivPre" data-v="30,30,10">30 / 30 × 10</button></div>
    <div class="grid3" style="margin-top:10px"><label class="f">Work (sec)<input id="ivW" inputmode="numeric" value="${p.work}"></label><label class="f">Rest (sec)<input id="ivR" inputmode="numeric" value="${p.rest}"></label><label class="f">Rounds<input id="ivN" inputmode="numeric" value="${p.rounds}"></label></div>
    <p class="note">Gives you a 10 second countdown, then beeps at each switch. Keep the app open while it runs.</p><div class="btns"><button class="btn" data-t="ivGo">Start</button></div>`);
}
function ivStart(work, rest, rounds) {
  T().set.ivl = { work, rest, rounds }; save(); unlockAudio(); F.closeSheet();
  IV = { work, rest, rounds, ph: 'prep', round: 1, end: Date.now() + 10000, paused: 0 };
  let o = $('#tiv'); if (!o) { o = document.createElement('div'); o.id = 'tiv'; document.body.appendChild(o); }
  o.innerHTML = `<div class="ivp" id="ivPh">Get ready</div><div class="ivt num" id="ivT">0:10</div><div class="ivr" id="ivR2"></div><div class="btns"><button class="btn alt" data-t="ivPause">Pause</button><button class="btn" data-t="ivStop">Stop</button></div>`;
  wake(true); ivDraw();
}
function ivDraw() {
  if (!IV) return; const o = $('#tiv'); if (!o) return;
  const left = IV.paused ? IV.paused : (IV.end - Date.now()) / 1000;
  o.className = 'ph-' + IV.ph; $('#ivPh').textContent = IV.ph === 'prep' ? 'Get ready' : IV.ph === 'work' ? 'Work' : IV.ph === 'rest' ? 'Rest' : 'Done';
  $('#ivT').textContent = IV.ph === 'done' ? '✓' : mmss(Math.ceil(left)); $('#ivR2').textContent = IV.ph === 'done' ? `${IV.rounds} rounds` : `Round ${IV.round} of ${IV.rounds}`;
}
function ivTick() {
  if (!IV || IV.paused || IV.ph === 'done') return;
  const left = (IV.end - Date.now()) / 1000, s = Math.ceil(left);
  if (s <= 3 && s >= 1 && IV.last !== s) { IV.last = s; beep(1, 660, .1); }
  if (left <= 0) {
    IV.last = 0;
    if (IV.ph === 'prep') { IV.ph = 'work'; IV.end += IV.work * 1000; beep(1, 990, .35); }
    else if (IV.ph === 'work') { if (IV.round >= IV.rounds) { IV.ph = 'done'; beep(3, 990, .2); if (!(LW && V === 'live')) wake(false); } else if (IV.rest > 0) { IV.ph = 'rest'; IV.end += IV.rest * 1000; beep(2, 520, .2); } else { IV.round++; IV.end += IV.work * 1000; beep(1, 990, .35); } }
    else if (IV.ph === 'rest') { IV.ph = 'work'; IV.round++; IV.end += IV.work * 1000; beep(1, 990, .35); }
  }
  ivDraw();
}
setInterval(() => {
  ivTick();
  if (!LW) return;
  const c = $('#tClock'); if (c) c.textContent = mmss(elapsed());
  const p = $('#tPill'); if (p) p.textContent = mmss(elapsed());
  if (LW.restEnd) {
    const left = (LW.restEnd - Date.now()) / 1000, r = $('#tRest');
    if (left <= 0) { LW.restEnd = 0; saveLW(); beep(3, 880, .18); drawBar(); const bar = $('#tbar'); if (bar) { bar.classList.add('flash'); setTimeout(() => bar.classList.remove('flash'), 1500); } }
    else if (r) r.textContent = mmss(left);
  }
}, 250);

/* ---------- events ---------- */
const at = b => { const sec = b.closest('[data-b]'), row = b.closest('[data-s]'); return { bi: sec ? +sec.dataset.b : -1, ei: sec ? +sec.dataset.e : -1, si: row ? +row.dataset.s : -1 }; };
function scrollToEx(bi, ei) { const el = $(`#tx${bi}_${ei}`); if (el) { const y = el.getBoundingClientRect().top + scrollY - 70; scrollTo({ top: y, behavior: 'smooth' }); } }
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-t]'); if (!b || b.disabled) return;
  const a = b.dataset.t, { bi, ei, si } = at(b); const it = LW && bi >= 0 && LW.blocks[bi] ? LW.blocks[bi][ei] : null;
  if (a === 'resume') { F.S.tab = 'train'; V = 'live'; F.closeSheet(); F.render(); wake(true); const c = curPos(); if (c) setTimeout(() => scrollToEx(c.bi, c.ei), 60); return; }
  if (a === 'home') { V = 'home'; render(); return scrollTo(0, 0); }
  if (a === 'pgsub') { PG.sub = b.dataset.v; return progress(); }
  if (a === 'hist') { V = 'hist'; render(); return scrollTo(0, 0); }
  if (a === 'start') { const P = activeProg(); if (P && !LW) startWorkout(P, +b.dataset.d); return; }
  if (a === 'empty') { if (!LW) startWorkout(null, -1); return; }
  if (a === 'lib') { V = 'lib'; PK = { mode: 'lib' }; LQ = { q: '', m: '', e: '' }; render(); scrollTo(0, 0); return; }
  if (a === 'libinfo') return infoSheet(b.dataset.id, false);
  if (a === 'ivl') return ivlSheet();
  if (a === 'ivPre') { const [w, r, n] = b.dataset.v.split(','); $('#ivW').value = w; $('#ivR').value = r; $('#ivN').value = n; return; }
  if (a === 'ivGo') { const w = R(num($('#ivW').value)), r = R(num($('#ivR').value)), n = R(num($('#ivN').value)); if (w > 0 && n > 0) ivStart(w, r, n); return; }
  if (a === 'ivPause') { if (!IV) return; if (IV.paused) { IV.end = Date.now() + IV.paused * 1000; IV.paused = 0; b.textContent = 'Pause'; } else { IV.paused = Math.max(0, (IV.end - Date.now()) / 1000); b.textContent = 'Resume'; } ivDraw(); return; }
  if (a === 'ivStop') { IV = null; const o = $('#tiv'); if (o) o.remove(); if (!(LW && V === 'live')) wake(false); return; }
  if (a === 'log') { const l = T().logs[b.dataset.id]; if (l) summary(l, false); return; }
  if (a === 'share') { const l = T().logs[b.dataset.id]; if (l) share(l); return; }
  if (a === 'dellog') {
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Tap again to delete'; return; }
    const l = T().logs[b.dataset.id]; if (!l) return; delete T().logs[l.id];
    F.closeSheet(); F.setEx(l.date, F.exOf(l.date).filter(x => x.id !== 'w' + l.id)); F.toast('Workout deleted'); return;
  }
  if (a === 'newex') return newExSheet();
  if (a === 'nxSave') {
    const name = $('#nxName').value.trim(); if (!name) return $('#nxName').focus();
    const id = nid('x'); T().cx[id] = { name, mode: $('#nxMode').value, pri: [$('#nxMus').value], equip: $('#nxEq').value, steps: $('#nxSteps').value.split('\n').map(s => s.trim()).filter(Boolean) }; save();
    if ((LW || PE) && PK.mode !== 'lib') return pick('c_' + id);
    F.closeSheet(); return render();
  }
  if (a === 'delcx') { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Tap again to delete'; return; } delete T().cx[b.dataset.id.slice(2)]; save(); F.closeSheet(); return render(); }
  if (a === 'pick') return pick(b.dataset.id);
  if (a === 'progs') { V = 'progs'; render(); return scrollTo(0, 0); }
  if (a === 'plan') { V = 'plan'; render(); return scrollTo(0, 0); }
  if (a === 'pnew') return templateSheet();
  if (a === 'ptpl') return openEditor(newProgram(b.dataset.v), true);
  if (a === 'pact') { T().set.active = b.dataset.id; save(); F.toast('Active program changed'); return render(); }
  if (a === 'pedit') { const p = T().progs[b.dataset.id]; if (p) openEditor(p, false); return; }
  if (a === 'pdup') { const p = T().progs[b.dataset.id]; if (!p) return; const c = JSON.parse(JSON.stringify(p)); c.id = nid('p'); c.name = p.name + ' (copy)'; c.next = 0; T().progs[c.id] = c; save(); return render(); }
  if (PE && /^p/.test(a)) syncPE();
  if (a === 'pcancel') { PE = null; V = 'progs'; return render(); }
  if (a === 'psave') {
    const p = PE; if (!p.name.trim()) p.name = 'My program'; p.days = p.days.filter(d => d.name.trim() || d.blocks.length); if (!p.days.length) p.days = [{ name: 'Day 1', blocks: [] }];
    p.days.forEach((d, i) => { d.id = d.id || 'd' + i; d.name = d.name.trim() || 'Day ' + (i + 1); }); p.next = Math.min(p.next || 0, p.days.length - 1);
    const isNew = p._new; delete p._new; T().progs[p.id] = p; if (isNew && !LW) T().set.active = p.id; save(); PE = null; V = 'progs'; F.toast(isNew ? 'Program saved and set as active' : 'Program saved'); return render();
  }
  if (a === 'pdel') { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Tap again to delete'; return; } delete T().progs[PE.id]; if (T().set.active === PE.id) T().set.active = (Object.keys(T().progs)[0] || ''); save(); PE = null; V = 'progs'; return render(); }
  if (a === 'pdadd') { PE.days.push({ id: nid('d'), name: 'Day ' + (PE.days.length + 1), blocks: [] }); render(); return setTimeout(() => { const c = document.querySelectorAll('.pday'); c[c.length - 1] && c[c.length - 1].scrollIntoView({ behavior: 'smooth' }); }, 50); }
  if (a === 'padd') return openPicker('prog', 0, 0, { d: +b.dataset.d });
  if (a === 'pdmenu') { const di = +b.dataset.d; return F.openSheet(PE.days[di].name, `<div class="btns"><button class="btn alt" data-t="pdMove" data-d="${di}" data-v="-1" ${di ? '' : 'disabled'}>Move day earlier</button><button class="btn alt" data-t="pdMove" data-d="${di}" data-v="1" ${di < PE.days.length - 1 ? '' : 'disabled'}>Move day later</button></div><div class="btns"><button class="btn alt" data-t="pdCopy" data-d="${di}">Duplicate day</button></div><div class="btns"><button class="btn danger" data-t="pdDel" data-d="${di}">Delete day</button></div>`); }
  if (a === 'pdMove') { const di = +b.dataset.d, j = di + +b.dataset.v; [PE.days[di], PE.days[j]] = [PE.days[j], PE.days[di]]; F.closeSheet(); return render(); }
  if (a === 'pdCopy') { const di = +b.dataset.d, c = JSON.parse(JSON.stringify(PE.days[di])); c.id = nid('d'); c.name += ' (copy)'; PE.days.splice(di + 1, 0, c); F.closeSheet(); return render(); }
  if (a === 'pdDel') { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Tap again to delete'; return; } PE.days.splice(+b.dataset.d, 1); F.closeSheet(); return render(); }
  if (a === 'pitem') { const [bi, k] = b.dataset.v.split(',').map(Number); return pItemSheet(+b.dataset.d, bi, k); }
  if (/^pi/.test(a) && PE) {
    const di = +b.dataset.d, [bi, k, dir] = b.dataset.v.split(',').map(Number), d = PE.days[di], blk = d.blocks[bi], it = blk[k];
    if (a === 'piSave') { it.sets = Math.max(1, R(num($('#piSets').value)) || 1); it.reps = $('#piReps').value.trim(); it.rest = R(num($('#piRest').value)); it.tempo = $('#piTempo').value.trim(); }
    if (a === 'piDel') { blk.splice(k, 1); d.blocks = d.blocks.filter(x => x.length); }
    if (a === 'piSplit') { blk.splice(k, 1); d.blocks.splice(bi + 1, 0, [it]); }
    if (a === 'piLink') { const nb = d.blocks.splice(bi + 1, 1)[0]; blk.push(...nb); }
    if (a === 'piMove') { const j = k + dir; if (j >= 0 && j < blk.length) [blk[k], blk[j]] = [blk[j], blk[k]]; else { const t = bi + dir; if (t >= 0 && t < d.blocks.length) [d.blocks[bi], d.blocks[t]] = [d.blocks[t], d.blocks[bi]]; } }
    if (a === 'piSwap') return openPicker('prog', 0, 0, { d: di, swap: [bi, k] });
    F.closeSheet(); return render();
  }
  if (a === 'svSync') return stravaImport(true);
  if (a === 'svOff') { SV.put({ cid: SV.get().cid }); SV.msg = 'Disconnected. Imported activities stay in your log.'; return F.render(); }
  if (a === 'svCode') { const c = ($('#svCode').value || '').trim(); if (!c) return; const s = SV.get(); const cid = ($('#svId') || {}).value, sec = ($('#svSec') || {}).value; if (cid && sec) SV.put({ ...s, cid: cid.trim(), sec: sec.trim() }); SV.msg = 'Connecting…'; updStrava(); stravaToken({ code: c, grant_type: 'authorization_code' }).then(() => { SV.msg = ''; return stravaImport(true); }).catch(er => { SV.msg = er.message; }).finally(() => F.render()); return; }
  if (!LW) return;
  // live workout actions
  if (a === 'hide') { V = 'home'; F.S.tab = 'today'; wake(false); return F.render(); }
  if (a === 'finish') return finishSheet();
  if (a === 'finishGo') { F.closeSheet(); return finish(); }
  if (a === 'discard') { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Tap again to discard'; return; } LW = null; saveLW(); wake(false); V = 'home'; F.closeSheet(); return render(); }
  if (a === 'pause') { if (LW.pauseAt) { LW.pausedMs += Date.now() - LW.pauseAt; LW.pauseAt = 0; } else LW.pauseAt = Date.now(); saveLW(); return drawBar(); }
  if (a === 'rest') { const v = +b.dataset.v; if (!v) LW.restEnd = 0; else LW.restEnd = Math.max(Date.now() + 1000, LW.restEnd + v * 1000); saveLW(); return drawBar(); }
  if (a === 'nav') {
    const list = LW.blocks.flatMap((bb, i) => bb.map((_, j) => [i, j])); if (!list.length) return;
    const y = scrollY + 90; let k = list.findIndex(([i, j]) => { const el = $(`#tx${i}_${j}`); return el && el.getBoundingClientRect().top + scrollY > y; });
    k = k < 0 ? list.length : k; const tgt = +b.dataset.v > 0 ? list[Math.min(k, list.length - 1)] : list[Math.max(0, k - 2)];
    return scrollToEx(tgt[0], tgt[1]);
  }
  if (a === 'addex') return openPicker('add');
  if (!it) return;
  if (a === 'info') return infoSheet(it.eid, false);
  if (a === 'hist') return histSheet(it.eid);
  if (a === 'prs') return prSheet(it.eid);
  if (a === 'swap') return openPicker('swap', bi, ei);
  if (a === 'exmenu') return exMenu(bi, ei);
  if (a === 'stype') { const s = it.sets[si]; s.t = TYPES[(TYPES.indexOf(s.t) + 1) % TYPES.length]; saveLW(); F.toast(TNAME[s.t]); return render(); }
  if (a === 'chk') {
    unlockAudio(); const s = it.sets[si];
    if (s.done) { s.done = false; saveLW(); return render(); }
    if (s.r === '' && s.pr !== '') s.r = s.pr; if (s.w === '' && s.pw !== '') s.w = s.pw;
    if (s.r === '') { const inp = b.closest('.srow').querySelector('[data-f=r]'); inp.focus(); return; }
    s.done = true;
    // carry this set's numbers into the next empty set of the same exercise as its new placeholder
    const nx = it.sets[si + 1]; if (nx && !nx.done && nx.w === '' && s.w !== '') nx.pw = s.w;
    saveLW();
    const blk = LW.blocks[bi], lastInBlock = ei === blk.length - 1;
    if (lastInBlock && it.rest) startRest(s.t === 'w' ? Math.min(60, it.rest) : it.rest);
    render();
    if (!lastInBlock) setTimeout(() => scrollToEx(bi, ei + 1), 80);
    else if (it.sets.every(x => x.done) && blk.every(x => x.sets.every(y => y.done)) && LW.blocks[bi + 1]) setTimeout(() => scrollToEx(bi + 1, 0), 400);
    else if (blk.length > 1) setTimeout(() => scrollToEx(bi, 0), 80);
    return;
  }
  if (a === 'addset') { const l = it.sets[it.sets.length - 1] || { pr: '', pw: '' }; it.sets.push({ t: 'n', r: '', w: '', pr: l.r || l.pr, pw: l.w || l.pw, done: false }); saveLW(); return render(); }
  if (a === 'rmset') { it.sets.pop(); saveLW(); return render(); }
  if (a === 'mSave') { it.reps = $('#tmReps').value.trim(); it.rest = R(num($('#tmRest').value)); it.tempo = $('#tmTempo').value.trim(); saveLW(); F.closeSheet(); return render(); }
  if (a === 'mDel') { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Tap again to remove'; return; } LW.blocks[bi].splice(ei, 1); LW.blocks = LW.blocks.filter(x => x.length); saveLW(); F.closeSheet(); return render(); }
  if (a === 'mSplit') { const [x] = LW.blocks[bi].splice(ei, 1); LW.blocks.splice(bi + 1, 0, [x]); saveLW(); F.closeSheet(); return render(); }
  if (a === 'mLink') { const nb = LW.blocks.splice(bi + 1, 1)[0]; LW.blocks[bi].push(...nb); saveLW(); F.closeSheet(); return render(); }
  if (a === 'mUp' || a === 'mDown') {
    const flat = LW.blocks.map(bb => bb.length > 1 ? bb : bb[0]); // supersets move as a unit unless split first
    const blk = LW.blocks[bi];
    if (blk.length > 1) { const j = a === 'mUp' ? ei - 1 : ei + 1; if (j >= 0 && j < blk.length) { [blk[ei], blk[j]] = [blk[j], blk[ei]]; } else { const t = a === 'mUp' ? bi - 1 : bi + 1; if (t >= 0 && t < LW.blocks.length) [LW.blocks[bi], LW.blocks[t]] = [LW.blocks[t], LW.blocks[bi]]; } }
    else { const t = a === 'mUp' ? bi - 1 : bi + 1; if (t >= 0 && t < LW.blocks.length) [LW.blocks[bi], LW.blocks[t]] = [LW.blocks[t], LW.blocks[bi]]; }
    void flat; saveLW(); F.closeSheet(); return render();
  }
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'tq') { LQ.q = t.value; return fillList(); }
  if (t.id === 'tName' && LW) { LW.name = t.value; return saveLW(); }
  if (t.dataset && t.dataset.f && LW) { const { bi, ei, si } = at(t), it = LW.blocks[bi] && LW.blocks[bi][ei]; if (!it) return; it.sets[si][t.dataset.f] = t.value.replace(/[^\d.]/g, ''); saveLW(); }
});
document.addEventListener('change', e => { const t = e.target; if (t.id === 'tm') { LQ.m = t.value; fillList(); } if (t.id === 'te') { LQ.e = t.value; fillList(); } });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset && e.target.dataset.f) { e.preventDefault(); e.target.blur(); } });



/* ---------- split templates ---------- */
const I = (eid, sets, reps, rest) => ({ eid, sets, reps, rest });
const TEMPLATES = [
  { k: 'hm', name: 'Half marathon + full body', days: 2, about: 'Two full body lifts around your running. Legs stay light enough for long runs.', make: () => JSON.parse(JSON.stringify(SEED)) },
  { k: 'fb3', name: 'Full body, 3 days', days: 3, about: 'Each muscle three times a week. Good for building strength with little time.', make: () => ({ name: 'Full body, 3 days', note: 'Rotate A, B, C. Stop most sets with 1 to 2 reps left.', days: [
    { name: 'Full Body A', blocks: [[I('Barbell_Squat', 3, '6-10', 150)], [I('Barbell_Bench_Press_-_Medium_Grip', 3, '6-10', 150)], [I('Bent_Over_Barbell_Row', 3, '8-12', 120)], [I('Side_Lateral_Raise', 2, '12-20', 60), I('Hammer_Curls', 2, '10-15', 60)]] },
    { name: 'Full Body B', blocks: [[I('Romanian_Deadlift', 3, '8-10', 150)], [I('Standing_Military_Press', 3, '6-10', 120)], [I('Wide-Grip_Lat_Pulldown', 3, '8-12', 90)], [I('Leg_Extensions', 2, '12-15', 60), I('Triceps_Pushdown', 2, '10-15', 60)]] },
    { name: 'Full Body C', blocks: [[I('Leg_Press', 3, '10-15', 120)], [I('Incline_Dumbbell_Press', 3, '8-12', 90)], [I('Seated_Cable_Rows', 3, '10-12', 90)], [I('Lying_Leg_Curls', 2, '10-15', 60), I('Face_Pull', 2, '12-20', 60)]] }] }) },
  { k: 'ul', name: 'Upper / lower, 4 days', days: 4, about: 'Upper body and lower body twice each. A classic for muscle growth.', make: () => ({ name: 'Upper / lower', note: 'Upper, Lower, rest, Upper, Lower. Strength days first, volume days second.', days: [
    { name: 'Upper 1', blocks: [[I('Barbell_Bench_Press_-_Medium_Grip', 4, '6-8', 150)], [I('Bent_Over_Barbell_Row', 4, '6-10', 120)], [I('Seated_Dumbbell_Press', 3, '8-12', 90)], [I('Wide-Grip_Lat_Pulldown', 3, '10-12', 90)], [I('Barbell_Curl', 2, '10-12', 60), I('Triceps_Pushdown', 2, '10-15', 60)]] },
    { name: 'Lower 1', blocks: [[I('Barbell_Squat', 4, '6-8', 180)], [I('Romanian_Deadlift', 3, '8-10', 150)], [I('Leg_Press', 3, '10-15', 120)], [I('Lying_Leg_Curls', 3, '10-15', 60), I('Standing_Calf_Raises', 3, '10-15', 60)]] },
    { name: 'Upper 2', blocks: [[I('Incline_Dumbbell_Press', 3, '8-12', 120)], [I('Seated_Cable_Rows', 3, '10-12', 90)], [I('Pullups', 3, '6-10', 120)], [I('Side_Lateral_Raise', 3, '12-20', 60), I('Face_Pull', 3, '12-20', 60)], [I('Hammer_Curls', 2, '10-15', 60), I('EZ-Bar_Skullcrusher', 2, '10-12', 60)]] },
    { name: 'Lower 2', blocks: [[I('Barbell_Deadlift', 3, '5-8', 180)], [I('Split_Squat_with_Dumbbells', 3, '8-12', 90)], [I('Leg_Extensions', 3, '12-15', 60), I('Seated_Leg_Curl', 3, '12-15', 60)], [I('Seated_Calf_Raise', 3, '12-20', 60), I('Hanging_Leg_Raise', 3, '10-15', 60)]] }] }) },
  { k: 'ppl', name: 'Push / pull / legs', days: 6, about: 'Push, pull, legs, then repeat. Run it 3 days for one round a week or 6 for two.', make: () => ({ name: 'Push / pull / legs', note: 'Do the days in order; 3 a week or 6 a week both work.', days: [
    { name: 'Push', blocks: [[I('Barbell_Bench_Press_-_Medium_Grip', 4, '6-10', 150)], [I('Seated_Dumbbell_Press', 3, '8-12', 120)], [I('Incline_Dumbbell_Press', 3, '8-12', 90)], [I('Side_Lateral_Raise', 3, '12-20', 60)], [I('Triceps_Pushdown', 3, '10-15', 60), I('Dips_-_Triceps_Version', 2, '8-12', 60)]] },
    { name: 'Pull', blocks: [[I('Pullups', 4, '6-10', 120)], [I('Bent_Over_Barbell_Row', 3, '8-10', 120)], [I('Seated_Cable_Rows', 3, '10-12', 90)], [I('Face_Pull', 3, '12-20', 60)], [I('Barbell_Curl', 3, '8-12', 60), I('Hammer_Curls', 2, '10-15', 60)]] },
    { name: 'Legs', blocks: [[I('Barbell_Squat', 4, '6-10', 180)], [I('Romanian_Deadlift', 3, '8-10', 150)], [I('Leg_Press', 3, '10-15', 120)], [I('Leg_Extensions', 3, '12-15', 60), I('Lying_Leg_Curls', 3, '10-15', 60)], [I('Standing_Calf_Raises', 4, '10-15', 60)]] }] }) },
  { k: 'bro', name: 'Body part split, 5 days', days: 5, about: 'One muscle group a day, lots of volume. Classic bodybuilding style.', make: () => ({ name: 'Body part split', note: 'Chest, back, shoulders, legs, arms. Each muscle once a week, so push each session hard.', days: [
    { name: 'Chest', blocks: [[I('Barbell_Bench_Press_-_Medium_Grip', 4, '6-10', 150)], [I('Incline_Dumbbell_Press', 4, '8-12', 120)], [I('Dumbbell_Flyes', 3, '10-15', 90)], [I('Cable_Crossover', 3, '12-15', 60)]] },
    { name: 'Back', blocks: [[I('Pullups', 4, '6-10', 120)], [I('Bent_Over_Barbell_Row', 4, '8-10', 120)], [I('One-Arm_Dumbbell_Row', 3, '10-12', 90)], [I('Wide-Grip_Lat_Pulldown', 3, '10-12', 90)], [I('Barbell_Shrug', 3, '10-15', 60)]] },
    { name: 'Shoulders', blocks: [[I('Standing_Military_Press', 4, '6-10', 150)], [I('Side_Lateral_Raise', 4, '12-20', 60)], [I('Reverse_Flyes', 3, '12-20', 60)], [I('Face_Pull', 3, '12-20', 60)]] },
    { name: 'Legs', blocks: [[I('Barbell_Squat', 4, '6-10', 180)], [I('Leg_Press', 3, '10-15', 120)], [I('Romanian_Deadlift', 3, '8-10', 150)], [I('Leg_Extensions', 3, '12-15', 60), I('Lying_Leg_Curls', 3, '10-15', 60)], [I('Standing_Calf_Raises', 4, '10-15', 60)]] },
    { name: 'Arms', blocks: [[I('Barbell_Curl', 3, '8-12', 60), I('Close-Grip_Barbell_Bench_Press', 3, '8-12', 60)], [I('Incline_Dumbbell_Curl', 3, '10-12', 60), I('EZ-Bar_Skullcrusher', 3, '10-12', 60)], [I('Hammer_Curls', 3, '10-15', 60), I('Triceps_Pushdown', 3, '10-15', 60)]] }] }) },
  { k: 'blank', name: 'Start from scratch', days: 0, about: 'An empty program. Add your own days and exercises.', make: () => ({ name: 'My program', note: '', days: [{ name: 'Day 1', blocks: [] }] }) }
];
function newProgram(k) {
  const tp = TEMPLATES.find(t => t.k === k) || TEMPLATES[TEMPLATES.length - 1], p = tp.make();
  p.id = nid('p'); p.next = 0; p.days.forEach((d, i) => { d.id = d.id || 'd' + i; });
  if (k === 'hm') p.name = SEED.name + ' (copy)';
  return p;
}

/* ---------- programs list + editor ---------- */
let PE = null; // program being edited (a copy until saved)
function rProgs() {
  const t = T(), P = Object.values(t.progs);
  $('#top').innerHTML = `<h1>Programs</h1><button class="btn sm" data-t="pnew">New program</button>`;
  $('#main').innerHTML = P.map(p => { const on = (activeProg() || {}).id === p.id; return `<div class="card${on ? ' pon' : ''}">
    <div class="phd"><div><h2>${esc(p.name)}</h2><p class="note" style="margin-top:2px">${p.days.length} day${p.days.length === 1 ? '' : 's'} · ${esc(p.days.map(d => d.name).join(', '))}</p></div>${on ? '<span class="badge">Active</span>' : ''}</div>
    ${p.note ? `<p class="note">${esc(p.note)}</p>` : ''}
    <div class="btns">${on ? '' : `<button class="btn" data-t="pact" data-id="${esc(p.id)}">Use this program</button>`}<button class="btn alt" data-t="pedit" data-id="${esc(p.id)}">Edit</button><button class="btn alt" data-t="pdup" data-id="${esc(p.id)}">Copy</button></div></div>`; }).join('') +
    '<p class="note" style="text-align:center">The active program is what Workout shows as Next up.</p>';
}
function templateSheet() {
  F.openSheet('New program', `<p class="note">Start from a template and change anything you like.</p><div class="list">${TEMPLATES.map(t => `<button class="item" data-t="ptpl" data-v="${t.k}"><span class="t"><b>${esc(t.name)}</b><small>${esc(t.about)}</small></span>${t.days ? `<span class="kc">${t.days}d</span>` : ''}</button>`).join('')}</div>`);
}
function openEditor(p, isNew) { PE = JSON.parse(JSON.stringify(p)); PE._new = !!isNew; V = 'edit'; F.closeSheet(); render(); scrollTo(0, 0); }
function rEdit() {
  const p = PE;
  $('#top').innerHTML = `<button class="btn alt sm" data-t="pcancel">Cancel</button><h1 style="flex:1;text-align:center;font-size:20px">${p._new ? 'New program' : 'Edit program'}</h1><button class="btn sm" data-t="psave">Save</button>`;
  $('#main').innerHTML = `<label class="f">Program name<input id="peName" value="${esc(p.name)}"></label>
    <label class="f" style="margin-top:10px">Notes (optional)<input id="peNote" value="${esc(p.note || '')}" placeholder="e.g. 2 days a week around runs"></label>
    ${p.days.map((d, di) => `<div class="card pday" data-d="${di}"><div class="phd"><input class="dname" data-pe="dname" value="${esc(d.name)}" aria-label="Day name"><button class="x" data-t="pdmenu" data-d="${di}" aria-label="Day options">⋯</button></div>
      ${d.blocks.length ? `<ol class="tplan">${d.blocks.map((b, bi) => b.map((it, k) => `<li><button class="prow" data-t="pitem" data-d="${di}" data-v="${bi},${k}"><span class="lt">${LETTER(bi)}${b.length > 1 ? k + 1 : ''}</span>${thumb(it.eid, 'tth sm')}<span class="nm">${esc(ex(it.eid).name)}</span><span class="sr">${it.sets} × ${esc(it.reps || '-')}${modeOf(it.eid) === 't' ? ' s' : ''}</span></button></li>`).join('')).join('')}</ol>` : '<p class="note">No exercises yet.</p>'}
      <div class="btns"><button class="btn alt" data-t="padd" data-d="${di}">+ Add exercise</button></div></div>`).join('')}
    <div class="btns"><button class="btn alt full" data-t="pdadd">+ Add a day</button></div>
    ${p._new ? '' : `<div class="btns"><button class="btn danger" data-t="pdel">Delete program</button></div>`}<div style="height:30px"></div>`;
}
function pItemSheet(di, bi, k) {
  const d = PE.days[di], b = d.blocks[bi], it = b[k];
  F.openSheet(ex(it.eid).name, `<div class="grid3"><label class="f">Sets<input id="piSets" inputmode="numeric" value="${esc(it.sets)}"></label><label class="f">Reps${modeOf(it.eid) === 't' ? ' (sec)' : ''}<input id="piReps" value="${esc(it.reps || '')}" placeholder="8-12"></label><label class="f">Rest (sec)<input id="piRest" inputmode="numeric" value="${esc(it.rest || '')}"></label></div>
    <label class="f" style="margin-top:10px">Tempo (optional)<input id="piTempo" value="${esc(it.tempo || '')}" placeholder="e.g. 3/0/1/0"></label>
    <div class="btns"><button class="btn" data-t="piSave" data-d="${di}" data-v="${bi},${k}">Save</button></div>
    <div class="btns"><button class="btn alt" data-t="piMove" data-d="${di}" data-v="${bi},${k},-1">Move up</button><button class="btn alt" data-t="piMove" data-d="${di}" data-v="${bi},${k},1">Move down</button></div>
    <div class="btns">${b.length > 1 ? `<button class="btn alt" data-t="piSplit" data-d="${di}" data-v="${bi},${k}">Take out of superset</button>` : bi < d.blocks.length - 1 ? `<button class="btn alt" data-t="piLink" data-d="${di}" data-v="${bi},${k}">Superset with the next exercise</button>` : ''}<button class="btn alt" data-t="piSwap" data-d="${di}" data-v="${bi},${k}">Swap exercise</button></div>
    <div class="btns"><button class="btn danger" data-t="piDel" data-d="${di}" data-v="${bi},${k}">Remove</button></div>`);
}
function syncPE() { if (!PE) return; const n = $('#peName'), o = $('#peNote'); if (n) PE.name = n.value; if (o) PE.note = o.value; document.querySelectorAll('[data-pe=dname]').forEach(i => { const d = PE.days[+i.closest('[data-d]').dataset.d]; if (d) d.name = i.value; }); }
function defaultItem(eid) { const x = ex(eid), mode = x.mode || 'r'; return I(eid, 3, mode === 't' ? '30-45' : mode === 'c' ? '' : x.mech === 'compound' ? '6-10' : '10-15', mode === 'c' ? 0 : x.mech === 'compound' ? 120 : 75); }

/* ---------- Strava ---------- */
// Your own Strava API app (Single User tier). Keys and tokens stay on this device (localStorage 'fuel-strava').
const SV = { get: () => { try { return JSON.parse(localStorage.getItem('fuel-strava') || '{}'); } catch (e) { return {}; } }, put: o => { try { localStorage.setItem('fuel-strava', JSON.stringify(o)); } catch (e) {} }, msg: '', busy: false };
const SAPI = 'https://www.strava.com';
const REDIR = location.origin + location.pathname, CBURL = new URL('strava.html', REDIR).href;
const SPORT = { Run: 'run', TrailRun: 'run', VirtualRun: 'run', Walk: 'walk', Hike: 'hike', Ride: 'cycle', VirtualRide: 'cycle', EBikeRide: 'cycle', GravelRide: 'cycle', MountainBikeRide: 'cycle', Swim: 'swim', Rowing: 'row', Elliptical: 'ellip', Yoga: 'yoga', Pilates: 'yoga',
  Pickleball: 'pickle', Tennis: 'sport', Padel: 'sport', Badminton: 'sport', Squash: 'sport', Racquetball: 'sport', TableTennis: 'sport', Soccer: 'sport', Basketball: 'sport', Volleyball: 'sport',
  HighIntensityIntervalTraining: 'hiit', Crossfit: 'hiit', Workout: 'other', StairStepper: 'other', Golf: 'walk' };
function stravaAuthURL() { const s = SV.get(); return `${SAPI}/oauth/authorize?client_id=${encodeURIComponent(s.cid || '')}&response_type=code&redirect_uri=${encodeURIComponent(CBURL)}&approval_prompt=auto&scope=activity:read_all`; }
async function stravaToken(body) {
  const s = SV.get(), r = await fetch(SAPI + '/oauth/token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_id: s.cid, client_secret: s.sec, ...body }) });
  if (!r.ok) throw new Error(r.status === 400 || r.status === 401 ? 'Strava rejected the keys or the code. Check the Client ID and Secret, then connect again.' : 'Strava returned an error (' + r.status + ').');
  const j = await r.json(); const o = { ...SV.get(), at: j.access_token, rt: j.refresh_token || s.rt, exp: j.expires_at }; if (j.athlete) o.who = [j.athlete.firstname, j.athlete.lastname].filter(Boolean).join(' '); SV.put(o); return o;
}
async function stravaAccess() { let s = SV.get(); if (!s.rt) throw new Error('Not connected.'); if (!s.at || (s.exp || 0) * 1000 < Date.now() + 60e3) s = await stravaToken({ grant_type: 'refresh_token', refresh_token: s.rt }); return s.at; }
async function stravaImport(manual) {
  let s = SV.get(); if (!s.rt || SV.busy) return;
  if ((s.map || 0) < 2) { s = { ...s, map: 2, lastAct: 0, last: 0 }; SV.put(s); } // more sports are imported now: look back 30 days once
  if (!manual && Date.now() - (s.last || 0) < 15 * 60e3) return;
  SV.busy = true; SV.msg = 'Checking Strava…'; updStrava();
  try {
    const tok = await stravaAccess(), after = Math.floor(((s.lastAct || 0) ? s.lastAct - 3 * 864e5 : Date.now() - 30 * 864e5) / 1000);
    let all = [];
    for (let pg = 1; pg <= 5; pg++) { const r = await fetch(`${SAPI}/api/v3/athlete/activities?after=${after}&per_page=100&page=${pg}`, { headers: { Authorization: 'Bearer ' + tok } }); if (!r.ok) throw new Error(r.status === 401 ? 'Strava access expired. Connect again.' : r.status === 429 ? 'Strava rate limit hit. It will try again later.' : 'Strava returned an error (' + r.status + ').'); const a = await r.json(); all = all.concat(a); if (a.length < 100) break; }
    const D = F.S.days; let n = 0, newest = s.lastAct || 0;
    all.forEach(a => {
      const act = SPORT[a.sport_type || a.type]; if (!act) return; // lifting is logged in Train, so Strava weight sessions are skipped
      const d = String(a.start_date_local || '').slice(0, 10); if (!/^\d{4}-\d\d-\d\d$/.test(d)) return;
      newest = Math.max(newest, Date.parse(a.start_date) || 0);
      const id = 's' + a.id, day = D[d] || { date: d, entries: [] }, xs = day.ex || [];
      if (xs.some(x => x.id === id)) return;
      const mi = r1(num(a.distance) / 1609.344 * 100) / 100, min = Math.round(num(a.moving_time) / 60);
      // skip if you already typed this one in by hand (same day, same kind, distance or time within 20%)
      const near = (a, b) => a > 0 && b > 0 && Math.abs(a - b) <= Math.max(a, b) * .2;
      if (xs.some(x => !x.sid && x.act === act && (near(num(x.mi), mi) || near(num(x.min), min)))) return;
      const kcal = a.calories ? R(a.calories) : F.estKcal(act, min, mi, F.curLb(d));
      xs.push({ id, sid: String(a.id), act, name: a.name || 'Strava activity', min, mi: mi ? r1(mi) : '', kcal, hr: a.average_heartrate ? R(a.average_heartrate) : undefined, src: 'strava' });
      D[d] = { ...day, ex: xs }; n++;
    });
    SV.put({ ...SV.get(), last: Date.now(), lastAct: newest });
    SV.msg = n ? `Imported ${n} new activit${n === 1 ? 'y' : 'ies'}.` : 'Up to date.';
    if (n) { save(); F.render(); checkAwards(); }
  } catch (e) { SV.msg = e.message || 'Could not reach Strava.'; }
  SV.busy = false; updStrava();
}
function updStrava() { const e = $('#svmsg'); if (e) e.textContent = stravaText(); }
function stravaText() { const s = SV.get(); if (SV.msg) return SV.msg; if (!s.rt) return 'Not connected.'; return `Connected${s.who ? ' as ' + s.who : ''}.${s.last ? ' Last checked ' + new Date(s.last).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + '.' : ''}`; }
function settingsCard() {
  const s = SV.get();
  return `<form class="card" id="svForm"><h2>Strava</h2><p class="note">Brings your runs, walks and rides into Today's exercise and Progress automatically. Uses your own Strava API app (strava.com/settings/api). Keys stay on this phone. In your Strava API app, set Authorization Callback Domain to <b>${esc(location.hostname)}</b>.</p>
    ${s.rt ? '' : `<div class="grid2" style="margin-top:10px"><label class="f">Client ID<input id="svId" inputmode="numeric" autocomplete="off" value="${esc(s.cid || '')}"></label><label class="f">Client Secret<input id="svSec" type="password" autocomplete="off" value="${esc(s.sec || '')}"></label></div>`}
    <div class="btns">${s.rt ? '<button class="btn" type="button" data-t="svSync">Check now</button><button class="btn alt" type="button" data-t="svOff">Disconnect</button>' : '<button class="btn">Connect Strava</button>'}</div>
    ${s.rt ? '' : `<details class="note" style="margin-top:10px"><summary>Got a code instead?</summary><p>If Strava opened in Safari and showed you a code, paste it here.</p><div class="step"><input id="svCode" autocomplete="off" placeholder="Code from Strava" style="font-size:16px;font-family:Inter"><button class="btn" type="button" data-t="svCode" style="flex:none">Use code</button></div></details>`}
    <p class="note" id="svmsg">${esc(stravaText())}</p></form>`;
}
// Strava sends you back to the app with ?code=... after you approve.
async function stravaReturn() {
  const u = new URL(location.href), code = u.searchParams.get('code'), scope = u.searchParams.get('scope') || '', err = u.searchParams.get('error');
  if (!code && !err) return;
  history.replaceState(null, '', REDIR);
  F.S.tab = 'settings';
  if (err) { SV.msg = 'Strava connection was cancelled.'; F.render(); return; }
  const s = SV.get();
  if (!s.cid || !s.sec) { // opened in a browser that doesn't have your keys (for example Safari instead of the home screen app)
    F.render(); F.openSheet('Almost done', `<p>Strava sent this code. Copy it, open Fuel Log from your home screen, and paste it under Settings, Strava, "Got a code instead?"</p><input readonly value="${esc(code)}" onclick="this.select()" style="font-size:15px"><div class="btns"><button class="btn" type="button" onclick="navigator.clipboard&&navigator.clipboard.writeText('${esc(code)}');this.textContent='Copied'">Copy code</button></div>`); return;
  }
  if (!/activity:read/.test(scope)) { SV.msg = 'Please allow "View data about your activities" when Strava asks, then connect again.'; F.render(); return; }
  try { SV.msg = 'Connecting…'; F.render(); await stravaToken({ code, grant_type: 'authorization_code' }); SV.msg = ''; await stravaImport(true); } catch (e) { SV.msg = e.message; }
  F.render();
}
document.addEventListener('submit', e => {
  if (e.target.id !== 'svForm') return; e.preventDefault();
  const cid = ($('#svId') || {}).value, sec = ($('#svSec') || {}).value;
  if (!cid || !sec || !/^\d+$/.test(cid.trim())) { SV.msg = 'Paste the Client ID (a number) and the Client Secret from strava.com/settings/api.'; return updStrava(); }
  SV.put({ ...SV.get(), cid: cid.trim(), sec: sec.trim() }); SV.msg = 'Opening Strava… After you tap Authorize, close the Strava page to come back here.'; updStrava();
  const url = stravaAuthURL(), w = window.open(url, '_blank');
  if (!w) location.assign(url);
});
// The Strava page (strava.html) either connects by itself or hands the code back here.
async function stravaUseCode(code) {
  try { localStorage.removeItem('fuel-strava-code'); } catch (e) {}
  if (SV.get().rt || SV.busyCode) return; SV.busyCode = true;
  try { F.S.tab = 'settings'; SV.msg = 'Connecting…'; F.render(); await stravaToken({ code, grant_type: 'authorization_code' }); SV.msg = ''; await stravaImport(true); } catch (e) { SV.msg = e.message; }
  SV.busyCode = false; F.render();
}
function stravaCheckBack() {
  if (SV.get().rt && /^Opening Strava/.test(SV.msg)) { SV.msg = ''; F.S.tab = 'settings'; F.render(); return stravaImport(true); }
  let c = null; try { c = JSON.parse(localStorage.getItem('fuel-strava-code') || 'null'); } catch (e) {}
  if (c && c.code && Date.now() - c.t < 10 * 60e3) return stravaUseCode(c.code);
}
window.addEventListener('message', e => { if (e.origin !== location.origin || !e.data) return; if (e.data.stravaCode) stravaUseCode(e.data.stravaCode); else if (e.data.stravaDone) stravaCheckBack(); });
window.addEventListener('storage', e => { if (e.key === 'fuel-strava' || e.key === 'fuel-strava-code') stravaCheckBack(); });
window.addEventListener('focus', () => stravaCheckBack());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { stravaCheckBack(); stravaImport(false); } });

/* ---------- Plan: month calendar around your shifts, monthly goal and medals ---------- */
// Plan weeks run Sun to Sat from Dec 6 2026, so race day (Sat Feb 6) ends week 9. Long runs per week, then race week.
const RACE = { start: '2026-12-06', date: '2027-02-06', long: [6, 7, 6, 8, 9, 7, 10, 7],
  qual: ['3 mi easy + 6 strides', '1 mi easy, 1.5 mi tempo, 1 mi easy', '3 mi easy + 6 strides (easy week)', '1 mi easy, 2 mi tempo, 1 mi easy', '1 mi easy, 2.5 mi tempo, 1 mi easy', '3 mi easy + 6 strides (easy week)', '1 mi easy, 3 mi tempo, 1 mi easy', '1 mi easy, 1.5 mi tempo, 1 mi easy (taper)'] };
const PT = { L: 'Long run', A: 'Lift A + easy jog', B: 'Quality run + Lift B', E: 'Easy run (optional)', R: 'Rest', X: 'Race day', S: 'Shakeout run', W: 'Work' };
const PS = { L: 'Long', A: 'Lift A', B: 'Run+B', E: 'Easy', R: '', X: 'RACE', S: 'Shake' };
const PL = () => { const t = T(); const p = t.set.plan ||= {}; p.work ||= {}; p.ov ||= {}; p.aw ||= {}; p.wk ||= {}; return p; };
const monOf2 = d => addD(d, -pd(d).getDay()); // plan weeks run Sunday to Saturday (your work week)
const wkIdx = mon => Math.round((pd(mon) - pd(RACE.start)) / 864e5 / 7);
function weekInfo(mon) {
  const i = wkIdx(mon);
  if (i >= 0 && i < RACE.long.length) return { i, long: RACE.long[i], qual: RACE.qual[i], race: false };
  if (i === RACE.long.length) return { i, long: 0, qual: '', race: true };
  return { i, long: i < 0 ? 6 : 6, qual: '1 mi easy, 2 mi tempo, 1 mi easy', race: false, off: true };
}
function detail(k, w) {
  if (k === 'L') return `${w.long} mi easy, 11:00 to 12:00 per mile`;
  if (k === 'A') return 'Full Body A, then a 2 to 3 mi easy jog (or jog first)';
  if (k === 'B') return `Run first: ${w.qual}. Tempo pace 9:30 to 9:50. Then Full Body B.`;
  if (k === 'E') return '2 to 3 mi easy, only if you feel fresh';
  if (k === 'X') return 'Half marathon. Start at 10:30 to 10:45 per mile and hold it.';
  if (k === 'S') return '2 mi very easy + 4 short strides';
  if (k === 'R') return 'Rest, walk or stretch';
  return '';
}
const planCache = new Map();
function planWeek(mon) {
  const p = PL(), w = weekInfo(mon), days = Array.from({ length: 7 }, (_, j) => addD(mon, j));
  const key = mon + JSON.stringify(days.map(d => [p.work[d] || 0, p.ov[d] || ''])); if (planCache.has(key)) return planCache.get(key);
  const out = {};
  days.forEach(d => { out[d] = p.work[d] ? 'W' : null; if (p.ov[d]) out[d] = p.ov[d]; });
  if (w.race) {
    const race = days.includes(RACE.date) ? RACE.date : null; if (race) out[race] = 'X';
    const free = days.filter(d => out[d] === null);
    const pre = race ? addD(race, -1) : null; if (pre && out[pre] === null) out[pre] = 'S';
    const early = free.find(d => out[d] === null && (!race || d <= addD(race, -4))); if (early) out[early] = 'A';
    const mid = free.find(d => out[d] === null && (!race || (d > addD(race, -4) && d < addD(race, -1)))); if (mid) out[mid] = 'E';
    days.forEach(d => { if (out[d] === null) out[d] = 'R'; });
  } else {
    const need = ['L', 'B', 'A'].filter(k => !days.some(d => out[d] === k)), free = days.filter(d => out[d] === null);
    const at = Object.fromEntries(days.filter(d => out[d] && out[d] !== 'W').map(d => [d, out[d]]));
    let best = null;
    const score = m => { let s = 0; const ty = d => m[d] || at[d];
      days.forEach((d, j) => { const a = ty(d), b = j < 6 ? ty(days[j + 1]) : null;
        if (a === 'B' && b === 'L') s += 10; if (a === 'L' && b === 'B') s += 6; if (a === 'L' && b === 'A') s += 1; if (a && b && 'AB'.includes(a) && 'AB'.includes(b)) s += 2; if (a === 'A' && b === 'L') s += 1; });
      need.forEach(k => { if (!Object.values(m).includes(k)) s += { L: 30, B: 25, A: 20 }[k]; });
      Object.entries(m).forEach(([d, k]) => { if (k === 'L') s += (6 - days.indexOf(d)) * .05; });
      return s; };
    const rec = (i, m, used) => { if (i === free.length) { const s = score(m); if (!best || s < best.s) best = { s, m: { ...m } }; return; }
      rec(i + 1, m, used); need.forEach(k => { if (used.has(k)) return; m[free[i]] = k; used.add(k); rec(i + 1, m, used); used.delete(k); delete m[free[i]]; }); };
    rec(0, {}, new Set());
    Object.assign(out, best ? best.m : {});
    const L = days.find(d => out[d] === 'L'); let e = 0;
    days.forEach(d => { if (out[d] !== null) return; const near = L && (d === addD(L, -1) || d === addD(L, 1)); if (!near && e < 1) { out[d] = 'E'; e++; } else out[d] = 'R'; });
  }
  const res = { w, out, days }; planCache.set(key, res); return res;
}
// what you actually did, per week: runs from Today's exercise (typed or Strava), lifts from Train logs
function weekDone(mon) {
  const { w, out, days } = planWeek(mon), end = addD(mon, 6), D = F.S.days || {};
  const rs = []; days.forEach(d => ((D[d] || {}).ex || []).forEach(x => { if (x.act === 'run' && num(x.mi) > 0) rs.push({ d, mi: num(x.mi) }); }));
  const lifts = Object.values(T().logs).filter(l => l.date >= mon && l.date <= end).sort((a, b) => a.date < b.date ? -1 : 1);
  const done = {}, plan = days.filter(d => 'LABX'.includes(out[d] || '-'));
  const longest = rs.slice().sort((a, b) => b.mi - a.mi)[0];
  const Ld = plan.find(d => out[d] === 'L'); if (Ld && longest && longest.mi >= w.long * .8) done[Ld] = longest.d;
  const Xd = plan.find(d => out[d] === 'X'); if (Xd && rs.some(r => r.d === Xd && r.mi >= 10)) done[Xd] = Xd;
  const liftDays = plan.filter(d => out[d] === 'A' || out[d] === 'B'); lifts.slice(0, liftDays.length).forEach((l, i) => { done[liftDays[i]] = l.date; });
  return { done, plan, out, w };
}
function monthStats(ym) {
  const first = ym + '-01', nx = pd(first); nx.setMonth(nx.getMonth() + 1); const last = addD(F.ymd(nx), -1);
  let plan = 0, done = 0, mon = monOf2(first); const doneDays = {};
  while (mon <= last) { const r = weekDone(mon); r.plan.forEach(d => { if (d < first || d > last) return; plan++; if (r.done[d]) { done++; doneDays[d] = 1; } }); mon = addD(mon, 7); }
  return { plan, done, doneDays, first, last };
}
const MEDALS = [{ k: 3, at: 1, n: 'Gold', c: '#f5c542' }, { k: 2, at: .8, n: 'Silver', c: '#c7d0dc' }, { k: 1, at: .6, n: 'Bronze', c: '#d08a4e' }];
const medalOf = st => st.plan ? MEDALS.find(m => st.done / st.plan >= m.at - 1e-9) || null : null;
const medalSvg = (m, sz = 44) => `<svg width="${sz}" height="${sz}" viewBox="0 0 48 48" aria-hidden="true"><path d="M15 3h7l4 13h-7zM33 3h-7l-4 13h7z" fill="${m ? '#4a62d8' : 'var(--line)'}"/><circle cx="24" cy="30" r="15" fill="${m ? m.c : 'var(--track)'}" stroke="${m ? 'rgba(0,0,0,.18)' : 'var(--line)'}" stroke-width="2"/><path d="M24 21l2.6 5.4 5.9.8-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z" fill="${m ? 'rgba(255,255,255,.85)' : 'var(--line)'}"/></svg>`;
let PM = null, PMARK = false;
function rPlan() {
  const p = PL(), ym = PM || today().slice(0, 7), st = monthStats(ym), m = medalOf(st), pct = st.plan ? st.done / st.plan : 0;
  const nextM = MEDALS.slice().reverse().find(x => pct < x.at - 1e-9), need = nextM ? Math.ceil(nextM.at * st.plan - st.done - 1e-9) : 0;
  $('#top').innerHTML = '<h1>Plan</h1>';
  const T0 = today(), monthName = pd(ym + '-01').toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  let h = `<div class="card plgoal"><div class="plring">${ringSvg(pct)}<b>${st.done}<small>/${st.plan}</small></b></div><div class="plg"><small class="eyebrow">${esc(monthName)} goal</small><h2>${st.done >= st.plan && st.plan ? 'Perfect month!' : `${st.plan - st.done} session${st.plan - st.done === 1 ? '' : 's'} to go`}</h2>
    <p class="note">${m ? `${m.n} medal earned. ` : ''}${nextM ? `${need} more for ${nextM.n}.` : 'Every planned session done.'}</p><div class="plmed">${MEDALS.slice().reverse().map(x => `<span class="${m && m.k >= x.k ? 'on' : ''}" title="${x.n}">${medalSvg(m && m.k >= x.k ? x : null, 30)}</span>`).join('')}</div></div></div>`;
  // calendar
  const first = ym + '-01', start = monOf2(first), lastD = st.last, weeks = [];
  for (let mon = start; mon <= lastD; mon = addD(mon, 7)) weeks.push(mon);
  h += `<div class="card"><div class="plnav"><button class="btn alt sm" data-pl="prev" aria-label="Previous month">‹</button><b>${esc(monthName)}</b><button class="btn alt sm" data-pl="next" aria-label="Next month">›</button></div>
    <div class="btns"><button class="btn ${PMARK ? '' : 'alt'}" data-pl="mark">${PMARK ? 'Done marking shifts' : 'Mark my shifts'}</button></div>
    ${PMARK ? '<p class="note">Tap each day you work. Sessions move to your days off as you go.</p>' : ''}
    <div class="cal"><div class="cdh">${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(x => `<span>${x}</span>`).join('')}</div>
    ${weeks.map(mon => { const r = weekDone(mon); return `<div class="cwk">${Array.from({ length: 7 }, (_, j) => { const d = addD(mon, j), k = r.out[d], inM = d.slice(0, 7) === ym, dn = r.done[d];
      return `<button class="cd${inM ? '' : ' om'}${d === T0 ? ' td' : ''}${k === 'W' ? ' wk' : ''}${dn ? ' dn' : ''} k${k}" data-pl="day" data-d="${d}"><i>${+d.slice(8)}</i>${k === 'W' ? '<em>Work</em>' : PS[k] ? `<em>${PS[k]}</em>` : ''}${dn ? '<s>✓</s>' : ''}${p.ov[d] && k !== 'W' ? '<u></u>' : ''}</button>`; }).join('')}</div>`; }).join('')}</div>
    <p class="note pllg"><span class="kL">Long run</span> <span class="kA">Lift A + jog</span> <span class="kB">Quality run + Lift B</span> <span class="kE">Easy, optional</span></p></div>`;
  // this week list
  const mon0 = monOf2(T0), r0 = weekDone(mon0);
  h += `<div class="card"><h2>This week${r0.w.race ? ': race week' : r0.w.i >= 0 && r0.w.i < 8 ? ` (week ${r0.w.i + 1} of 9)` : ''}</h2><div class="list">${Array.from({ length: 7 }, (_, j) => addD(mon0, j)).map(d => { const k = r0.out[d]; if (k === 'W' || k === 'R') return ''; return `<button class="item${d < T0 && !r0.done[d] && 'LABX'.includes(k) ? ' miss' : ''}" data-pl="day" data-d="${d}"><span class="t"><b>${r0.done[d] ? '✓ ' : ''}${esc(PT[k])}</b><small>${esc(pd(d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }))} · ${esc(detail(k, r0.w))}</small></span></button>`; }).join('') || '<p class="note">No sessions planned. Mark your shifts first.</p>'}</div></div>`;
  // trophy shelf
  const past = Object.entries(p.aw).filter(([k]) => k < ym || k === ym).sort().reverse().slice(0, 12);
  if (past.length) h += `<div class="card"><h2>Medals</h2><div class="shelf">${past.map(([k, lv]) => { const x = MEDALS.find(q => q.k === lv); return `<div>${medalSvg(x, 44)}<small>${esc(pd(k + '-01').toLocaleDateString(undefined, { month: 'short', year: '2-digit' }))}</small></div>`; }).join('')}</div></div>`;
  h += `<p class="note">Long runs, lifts and quality runs count toward the goal. Easy runs are a bonus. Runs come from Today's exercise or Strava, lifts from finished workouts. Bronze at 60%, Silver at 80%, Gold for every session.</p>`;
  $('#main').innerHTML = h;
}
function ringSvg(f) { const r = 30, c = 2 * Math.PI * r; return `<svg viewBox="0 0 72 72" width="72" height="72"><circle cx="36" cy="36" r="${r}" fill="none" stroke="var(--track)" stroke-width="8"/><circle cx="36" cy="36" r="${r}" fill="none" stroke="var(--exc)" stroke-width="8" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - Math.min(1, f))}" transform="rotate(-90 36 36)"/></svg>`; }
function planDaySheet(d) {
  const p = PL(), r = planWeek(monOf2(d)), k = r.out[d], w = r.w, dn = weekDone(monOf2(d)).done[d];
  const opts = ['auto', 'L', 'A', 'B', 'E', 'R'];
  F.openSheet(pd(d).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }), `
    <div class="card" style="margin:0 0 12px"><b>${k === 'W' ? 'Work day' : esc(PT[k])}</b>${dn ? ' ✓ done' : ''}<p class="note">${k === 'W' ? 'Nothing planned. Sessions go on your days off.' : esc(detail(k, w))}</p></div>
    <label class="tgl"><input type="checkbox" data-pl="work" data-d="${d}" ${p.work[d] ? 'checked' : ''}> I'm working this day</label>
    ${p.work[d] ? '' : `<h3 class="sub">Session</h3><div class="minis">${opts.map(o => `<button class="chip${(p.ov[d] || 'auto') === o ? ' on' : ''}" data-pl="ov" data-d="${d}" data-v="${o}">${o === 'auto' ? 'Auto' : esc(PT[o])}</button>`).join('')}</div><p class="note">Auto lets the plan pick. If you choose a session, the rest of the week fits around it.</p>`}
    ${(k === 'A' || k === 'B') && d === today() && !LW ? `<div class="btns"><button class="btn" data-pl="go" data-v="${k}">Start ${k === 'A' ? 'Full Body A' : 'Full Body B'}</button></div>` : ''}`);
}
// celebrate when a medal is first reached (or a full week is done)
function confetti() {
  const c = document.createElement('canvas'); c.className = 'confetti'; c.width = innerWidth * 2; c.height = innerHeight * 2; document.body.appendChild(c);
  const g = c.getContext('2d'), cols = ['#f5c542', '#7ee0b5', '#8aa4ff', '#ff8fab', '#ffffff'], P = Array.from({ length: 140 }, () => ({ x: Math.random() * c.width, y: -Math.random() * c.height * .5, v: 4 + Math.random() * 6, a: Math.random() * 6, s: 8 + Math.random() * 10, c: cols[Math.floor(Math.random() * cols.length)] }));
  const t0 = performance.now(); (function f(t) { g.clearRect(0, 0, c.width, c.height); P.forEach(q => { q.y += q.v; q.x += Math.sin(q.a += .05) * 2; g.fillStyle = q.c; g.save(); g.translate(q.x, q.y); g.rotate(q.a); g.fillRect(-q.s / 2, -q.s / 4, q.s, q.s / 2); g.restore(); }); if (t - t0 < 3500) requestAnimationFrame(f); else c.remove(); })(t0);
}
function checkAwards() {
  if (!DB) return; const p = PL(), T0 = today(), ym = T0.slice(0, 7), st = monthStats(ym), m = medalOf(st);
  const anyMarked = Object.keys(p.work).some(d => d.slice(0, 7) === ym); if (!anyMarked) return; // only once you've planned the month
  if (m && (p.aw[ym] || 0) < m.k) {
    p.aw[ym] = m.k; save(); confetti();
    F.openSheet(`${m.n} medal!`, `<div style="text-align:center">${medalSvg(m, 120)}<h2>${m.k === 3 ? 'Perfect month' : m.n + ' for ' + esc(pd(ym + '-01').toLocaleDateString(undefined, { month: 'long' }))}</h2><p class="note">${st.done} of ${st.plan} planned sessions done${m.k < 3 ? `. ${Math.ceil(MEDALS[m.k === 2 ? 0 : 1].at * st.plan - st.done)} more for ${MEDALS[m.k === 2 ? 0 : 1].n}.` : '. Every single one.'}</p><div class="btns"><button class="btn" type="button" data-pl="close">Nice</button></div></div>`);
    return;
  }
  const mon = monOf2(T0), r = weekDone(mon), all = r.plan.length && r.plan.every(d => r.done[d]);
  if (all && !p.wk[mon]) { p.wk[mon] = 1; save(); confetti(); F.toast('Week complete. Every planned session done!'); }
}
function todayPlanCard() {
  const p = PL(), T0 = today(); if (!Object.keys(p.work).length) return `<button class="card plcta" data-pl="open"><b>Plan your month</b><small>Mark your shifts and get long runs, lifts and quality runs placed on your days off.</small></button>`;
  const r = weekDone(monOf2(T0)), k = r.out[T0], st = monthStats(T0.slice(0, 7));
  return `<button class="card pltoday" data-pl="open"><small class="eyebrow">Today · ${st.done}/${st.plan} this month</small><b>${r.done[T0] ? '✓ ' : ''}${k === 'W' ? 'Work day. Rest up.' : esc(PT[k])}</b>${k !== 'W' ? `<small>${esc(detail(k, r.w))}</small>` : ''}</button>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-pl]'); if (!b) return; const a = b.dataset.pl, d = b.dataset.d, p = PL();
  if (a === 'open') { F.S.tab = 'train'; V = 'plan'; F.render(); return scrollTo(0, 0); }
  if (a === 'prev' || a === 'next') { const cur = pd((PM || today().slice(0, 7)) + '-15'); cur.setMonth(cur.getMonth() + (a === 'prev' ? -1 : 1)); PM = F.ymd(cur).slice(0, 7); return render(); }
  if (a === 'mark') { PMARK = !PMARK; return render(); }
  if (a === 'day') { if (PMARK) { if (p.work[d]) delete p.work[d]; else { p.work[d] = 1; delete p.ov[d]; } save(); return render(); } return planDaySheet(d); }
  if (a === 'ov') { if (b.dataset.v === 'auto') delete p.ov[d]; else p.ov[d] = b.dataset.v; save(); planDaySheet(d); return render(); }
  if (a === 'go') { F.closeSheet(); const P = activeProg(); if (P) { const i = P.days.findIndex(x => /\bB\b/.test(x.name) === (b.dataset.v === 'B')); const bt = document.createElement('button'); bt.dataset.t = 'start'; bt.dataset.d = String(Math.max(0, i)); document.body.appendChild(bt); bt.click(); bt.remove(); } return; }
  if (a === 'close') { F.closeSheet(); return; }
});
document.addEventListener('change', e => { const b = e.target; if (!b.dataset || b.dataset.pl !== 'work') return; const p = PL(), d = b.dataset.d; if (b.checked) { p.work[d] = 1; delete p.ov[d]; } else delete p.work[d]; save(); planDaySheet(d); if (V === 'plan' && F.S.tab === 'train') render(); });

/* ---------- Progress > Training ---------- */
const paceTxt = m => { if (!(m > 0)) return '-'; const s = Math.round(m * 60); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
function runs() {
  const out = []; const D = F.S.days || {};
  Object.keys(D).sort().forEach(d => (D[d].ex || []).forEach(x => { if (x.act === 'run' && num(x.mi) > 0) out.push({ date: d, mi: num(x.mi), min: num(x.min), pace: num(x.min) > 0 ? num(x.min) / num(x.mi) : 0, name: x.name }); }));
  return out;
}
const monOf = d => addD(d, -((pd(d).getDay() + 6) % 7));
function barsSvg(vals, labels, { unit = '', color = 'var(--exc)', hi = -1, fmtV = v => r1(v) } = {}) {
  const W = 340, H = 150, n = vals.length, mx = Math.max(1, ...vals), bw = (W - 8) / n;
  return `<svg class="tch" viewBox="0 0 ${W} ${H}" role="img">${vals.map((v, i) => { const h = v / mx * (H - 40), x = 4 + i * bw; return `<rect x="${x + 3}" y="${H - 18 - h}" width="${bw - 6}" height="${Math.max(h, v ? 2 : 0)}" rx="4" fill="${i === hi ? color : `color-mix(in srgb, ${color} 55%, transparent)`}"/>${v ? `<text x="${x + bw / 2}" y="${H - 22 - h}" font-size="11" text-anchor="middle" fill="currentColor">${fmtV(v)}</text>` : ''}<text x="${x + bw / 2}" y="${H - 4}" font-size="10" text-anchor="middle" fill="currentColor" opacity=".6">${esc(labels[i])}</text>`; }).join('')}</svg>`;
}
function lineSvg(pts, { invert = false, fmtV = v => R(v), color = 'var(--exc)' } = {}) {
  if (pts.length < 2) return '';
  const W = 340, H = 150, vs = pts.map(p => p[1]), lo = Math.min(...vs), hi = Math.max(...vs), pad = (hi - lo || 1) * .15, a = lo - pad, b = hi + pad;
  const X = i => 14 + i * (W - 28) / (pts.length - 1), Y = v => { const t = (v - a) / (b - a); return 14 + (invert ? t : 1 - t) * (H - 42); };
  const best = invert ? vs.indexOf(lo) : vs.indexOf(hi), last = pts.length - 1;
  return `<svg class="tch" viewBox="0 0 ${W} ${H}" role="img"><polyline fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" points="${pts.map((p, i) => X(i) + ',' + Y(p[1])).join(' ')}"/>${pts.map((p, i) => `<circle cx="${X(i)}" cy="${Y(p[1])}" r="${i === best || i === last ? 4 : 2.5}" fill="${color}"/>`).join('')}
    <text x="${X(best)}" y="${Y(vs[best]) - 8}" font-size="11" text-anchor="${X(best) > W - 50 ? 'end' : X(best) < 50 ? 'start' : 'middle'}" fill="currentColor">${fmtV(vs[best])}</text>${best !== last ? `<text x="${X(last)}" y="${Y(vs[last]) + 16}" font-size="11" text-anchor="end" fill="currentColor">${fmtV(vs[last])}</text>` : ''}
    <text x="14" y="${H - 4}" font-size="10" fill="currentColor" opacity=".6">${esc(pts[0][0].slice(5).replace('-', '/'))}</text><text x="${W - 14}" y="${H - 4}" font-size="10" text-anchor="end" fill="currentColor" opacity=".6">${esc(pts[last][0].slice(5).replace('-', '/'))}</text></svg>`;
}
let PG = { lift: '', sub: 'run' };
function progress() {
  document.body.classList.remove('tlive');
  if (!DB) { $('#top').innerHTML = '<h1>Training</h1>'; $('#main').innerHTML = '<div class="spin" aria-label="Loading"></div>'; loadEx().then(() => F.S.tab === 'tprog' && progress()).catch(() => {}); return; }
  $('#top').innerHTML = '';
  const R0 = runs(), T0 = today(), wk0 = monOf(T0), weeks = Array.from({ length: 8 }, (_, i) => addD(wk0, -7 * (7 - i)));
  let h = `<div class="subseg">${[['run', 'Running'], ['lift', 'Lifting']].map(([k, l]) => `<button class="chip${k === PG.sub ? ' on' : ''}" data-t="pgsub" data-v="${k}" aria-pressed="${k === PG.sub}">${l}</button>`).join('')}</div>`;
  // running
  const miW = weeks.map(w => R0.filter(r => r.date >= w && r.date < addD(w, 7)).reduce((a, r) => a + r.mi, 0));
  const paced = R0.filter(r => r.pace > 3 && r.pace < 25), last20 = paced.slice(-20), thisWk = R0.filter(r => r.date >= wk0);
  const best = paced.length ? paced.reduce((a, r) => r.pace < a.pace ? r : a) : null, longest = R0.length ? R0.reduce((a, r) => r.mi > a.mi ? r : a) : null;
  const recentAvg = last20.slice(-5), avgP = recentAvg.length ? recentAvg.reduce((a, r) => a + r.min, 0) / recentAvg.reduce((a, r) => a + r.mi, 0) : 0;
  if (PG.sub === 'run') h += `<div class="card">${R0.length ? `<div class="kpis"><div><b>${r1(thisWk.reduce((a, r) => a + r.mi, 0))} mi</b><small>this week (${thisWk.length} run${thisWk.length === 1 ? '' : 's'})</small></div><div><b>${paceTxt(avgP)}</b><small>avg mile, last ${recentAvg.length} runs</small></div><div><b>${best ? paceTxt(best.pace) : '-'}</b><small>fastest mile pace${best ? ` (${r1(best.mi)} mi)` : ''}</small></div><div><b>${longest ? r1(longest.mi) + ' mi' : '-'}</b><small>longest run</small></div></div>
    <h3 class="sub">Miles per week</h3>${barsSvg(miW, weeks.map(w => w.slice(5).replace('-', '/')), { hi: 7 })}
    ${last20.length > 1 ? `<h3 class="sub">Mile pace per run (higher on the chart = faster)</h3>${lineSvg(last20.map(r => [r.date, r.pace]), { invert: true, fmtV: paceTxt })}<p class="note">Easy runs should sit around 11:00 to 12:00. Faster isn't the goal on easy days; it's for your one quality run a week.</p>` : ''}
    <h3 class="sub">Recent runs</h3><div class="list">${R0.slice(-6).reverse().map(r => `<div class="hrow"><b>${esc(pd(r.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }))}</b><span><i>${r1(r.mi)} mi</i><i>${r.min ? durTxt(r.min * 60) : ''}</i><i>${r.pace ? paceTxt(r.pace) + ' /mi' : ''}</i></span></div>`).join('')}</div>`
    : '<p class="note">Log a run under Exercise on Today with minutes and miles, and your weekly miles and mile pace show up here. Strava import comes later.</p>'}</div>`;
  // lifting
  const L = logsSorted(), seen = new Map();
  L.slice().reverse().forEach(l => l.blocks.forEach(b => b.forEach(x => { if (modeOf(x.eid) !== 'r') return; const e = Math.max(0, ...x.sets.filter(work).map(s => e1(num(s.w), num(s.r)))); if (!e) return; const o = seen.get(x.eid) || { eid: x.eid, pts: [], n: 0 }; o.pts.push([l.date, e]); o.n++; seen.set(x.eid, o); })));
  const lifts = [...seen.values()].sort((a, b) => b.n - a.n);
  if (!PG.lift || !seen.has(PG.lift)) PG.lift = lifts[0] ? lifts[0].eid : '';
  const sel = seen.get(PG.lift);
  const setsW = weeks.slice(-2).map(w => { const m = {}; L.filter(l => l.date >= w && l.date < addD(w, 7)).forEach(l => l.blocks.forEach(b => b.forEach(x => { const n = x.sets.filter(work).length; (ex(x.eid).pri || []).forEach(k => m[k] = (m[k] || 0) + n); }))); return m; });
  const musc = [...new Set([...Object.keys(setsW[0]), ...Object.keys(setsW[1])])].sort((a, b) => (setsW[1][b] || 0) - (setsW[1][a] || 0)), mx = Math.max(1, ...musc.map(m => Math.max(setsW[0][m] || 0, setsW[1][m] || 0)));
  if (PG.sub === 'lift') h += `<div class="card">${lifts.length ? `<div class="kpis"><div><b>${L.filter(l => l.date >= wk0).length}</b><small>workouts this week</small></div><div><b>${L.length}</b><small>workouts total</small></div></div>
    <h3 class="sub">Estimated 1-rep max</h3><select id="pgLift" aria-label="Exercise">${lifts.map(o => `<option value="${esc(o.eid)}" ${o.eid === PG.lift ? 'selected' : ''}>${esc(ex(o.eid).name)} (${o.n})</option>`).join('')}</select>
    ${sel && sel.pts.length > 1 ? lineSvg(sel.pts, { fmtV: v => R(v) + ' lb' }) : `<p class="note">${sel ? `${R(sel.pts[0][1])} lb so far. The chart starts after your second session.` : ''}</p>`}
    <h3 class="sub">Personal records</h3><div class="list">${lifts.slice(0, 12).map(o => { const b = bests(o.eid); return `<div class="hrow"><b>${esc(ex(o.eid).name)}</b><span><i>${b.w} lb × ${b.wr}</i><i>est. 1RM ${b.e} lb</i></span></div>`; }).join('')}</div>
    ${musc.length ? `<h3 class="sub">Working sets per muscle: last week vs this week</h3><div class="mbars two">${musc.map(m => `<div class="mb"><span>${esc(cap(m))}</span><span class="pair"><i class="lw" style="width:${(setsW[0][m] || 0) / mx * 100}%"></i><i style="width:${(setsW[1][m] || 0) / mx * 100}%"></i></span><b>${setsW[0][m] || 0} → ${setsW[1][m] || 0}</b></div>`).join('')}</div>` : ''}`
    : '<p class="note">Finish a workout in Train and your lifts, records and weekly sets show up here.</p>'}</div>`;
  $('#main').innerHTML = h;
}
document.addEventListener('change', e => { if (e.target.id === 'pgLift') { PG.lift = e.target.value; progress(); } });
/* ---------- styles ---------- */
const css = document.createElement('style');
css.textContent = `
body.tlive .tabs{display:none}body.tlive .toast{bottom:calc(150px + env(safe-area-inset-bottom))}body.tlive .wrap{padding-bottom:170px}
.tpill{display:flex;align-items:center;gap:10px;width:100%;border:0;border-radius:14px;background:var(--field);color:var(--fieldInk);padding:12px 14px;margin-top:10px;font-size:14px;cursor:pointer}.tpill .go{margin-left:auto;font-weight:600;color:var(--lime)}
.eyebrow{display:block;font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--mute);margin-bottom:2px}
.tplan{list-style:none;margin:12px 0 0;padding:0;display:grid;gap:8px}.tplan li{display:flex;align-items:center;gap:10px;font-size:15px}.tplan .nm{flex:1}.tplan .sr{color:var(--mute);font-size:14px;white-space:nowrap}
.lt{display:inline-grid;place-items:center;min-width:26px;height:22px;padding:0 4px;border-radius:7px;background:var(--track);font-size:12px;font-weight:700;margin-right:6px;flex:none}
.tth{width:48px;height:48px;border-radius:10px;object-fit:cover;background:#fff;flex:none;display:grid;place-items:center;font-weight:700;color:var(--mute)}.tth.sm{width:34px;height:34px;border-radius:8px}.tth.none{background:var(--track)}
.topts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:14px}.topts .opt{background:var(--card)}.opt:disabled{opacity:.5}
.sub{font-size:13px;text-transform:uppercase;letter-spacing:.05em;color:var(--mute);margin:16px 0 8px;font-family:Inter,sans-serif}
.mbars{display:grid;gap:6px}.mb{display:grid;grid-template-columns:100px 1fr 28px;align-items:center;gap:8px;font-size:13px}.mb i{display:block;height:10px;border-radius:5px;background:var(--exc)}.mb b{text-align:right;font-weight:600}
.lvtop{display:flex;align-items:center;gap:8px;width:100%}.lvc{flex:1;display:flex;align-items:baseline;gap:12px}.lvc b{font-size:28px}.lvc span{color:var(--mute);font-weight:600}
.btn.sm{min-height:40px;padding:0 14px;font-size:14px}
.lvname{font-family:Outfit,Inter,sans-serif;font-size:22px;font-weight:700;border:0;background:none;padding:4px 0;margin-bottom:4px}
.blk{margin-top:14px}.bl{font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--mute);margin:0 0 6px 4px}
.tx{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:14px;margin-bottom:10px;scroll-margin-top:70px}.tx.cur{border-color:var(--exc);box-shadow:0 0 0 1px var(--exc)}
.txh{display:flex;gap:12px;align-items:center}.thb{border:0;padding:0;background:none;cursor:pointer}.txh .tth{width:64px;height:64px}.txn h3{font-size:17px;line-height:1.25}.txn small{color:var(--mute);font-size:13px}
.tchips{display:flex;gap:6px;overflow-x:auto;margin:10px -14px 0;padding:0 14px;scrollbar-width:none}.tchips::-webkit-scrollbar{display:none}.tchips .chip{cursor:pointer;color:var(--ink)}
.tbest{margin-top:10px;font-size:13px;background:color-mix(in srgb,var(--exc) 14%,var(--card));border-radius:10px;padding:7px 10px;text-align:center}
.tsug{font-size:13px;color:var(--mute);margin:8px 0 0}.tsug.up{color:var(--ink);font-weight:500}
.srow{display:grid;grid-template-columns:44px 1fr 1fr 48px 46px;gap:8px;align-items:center;margin-top:8px}.srow.sh{font-size:12px;color:var(--mute);margin-top:12px}.srow.sh span{text-align:center}
.srow input{text-align:center;font-family:Outfit,Inter,sans-serif;font-size:18px;font-weight:600;padding:9px 4px}.srow input::placeholder{color:var(--mute);opacity:.7;font-weight:500}
.stype{height:40px;border-radius:10px;border:0;background:var(--track);font-weight:700;cursor:pointer;color:var(--ink)}
.ty-w .stype{background:color-mix(in srgb,var(--carb) 30%,var(--card))}.ty-d .stype,.ty-rp .stype{background:color-mix(in srgb,var(--exc) 30%,var(--card))}.ty-f .stype{background:color-mix(in srgb,var(--pro) 30%,var(--card))}
.rs{text-align:center;font-size:13px;color:var(--mute)}
button.chk{width:44px;height:44px;border-radius:50%;border:2px solid var(--line);background:none;display:grid;place-items:center;cursor:pointer;color:var(--mute)}button.chk svg{width:20px;height:20px}
.srow.done button.chk{background:var(--exc);border-color:var(--exc);color:#10142a}.srow.done input{background:color-mix(in srgb,var(--exc) 10%,var(--bg));border-color:transparent}
.sbtns{display:flex;justify-content:space-between;margin-top:10px;font-size:14px}.sbtns .linkb{color:var(--mute);text-decoration:none}
#tbar{position:fixed;left:0;right:0;bottom:0;z-index:6;background:var(--card);border-top:1px solid var(--line);padding:0 8px calc(8px + env(safe-area-inset-bottom));max-width:640px;margin:0 auto;transition:background .3s}
#tbar.flash{background:color-mix(in srgb,var(--exc) 40%,var(--card))}
#tbar .rest{display:flex;align-items:center;justify-content:center;gap:10px;min-height:46px;font-size:13px;color:var(--mute)}#tbar .rest.on{color:var(--ink)}#tbar .rest b{font-size:26px;min-width:64px}
.rb{border:1px solid var(--line);background:var(--bg);border-radius:10px;padding:6px 10px;font-weight:600;cursor:pointer;color:var(--ink)}
#tbar .ctl{display:flex;justify-content:space-around;align-items:center}#tbar .ctl button{border:0;background:none;width:52px;height:52px;display:grid;place-items:center;cursor:pointer;color:var(--ink)}#tbar .ctl svg{width:26px;height:26px}
#tbar .ctl .big{width:60px;height:60px;border-radius:50%;background:var(--field);color:var(--fieldInk)}
.tfil{display:grid;gap:8px;position:sticky;top:52px;z-index:1;background:var(--card);padding:6px 0}#main .tfil{background:var(--bg);top:0}
.tpics{position:relative;aspect-ratio:4/3;border-radius:14px;overflow:hidden;background:#fff}.tpics img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}
.tpics img.f1{animation:tflip 2.4s steps(1) infinite}@keyframes tflip{0%{opacity:0}50%{opacity:1}}
.steps{margin:0;padding-left:20px;display:grid;gap:8px;font-size:15px;line-height:1.45}
.hrow{display:grid;grid-template-columns:90px 1fr;gap:10px;padding:9px 0;border-top:1px solid var(--line);font-size:14px}.hrow span{display:flex;flex-wrap:wrap;gap:4px 10px}.hrow i{font-style:normal;white-space:nowrap}.hrow i.ty{color:var(--mute)}
.sumb .hrow{grid-template-columns:minmax(0,1fr) minmax(0,1.3fr)}.sumb .bl{margin-top:14px}
.prrow{display:flex;justify-content:space-between;gap:10px;padding:8px 12px;border-radius:12px;background:color-mix(in srgb,var(--carb) 18%,var(--card));margin-top:6px;font-size:14px}.prrow small{color:var(--mute)}
.tch{width:100%;height:auto;color:var(--ink)}
#tiv{position:fixed;inset:0;z-index:40;display:grid;place-content:center;justify-items:center;gap:8px;background:var(--field);color:var(--fieldInk);padding:24px;text-align:center}
#tiv.ph-work{background:#1f7a52}#tiv.ph-rest{background:#8a5a12}#tiv.ph-done{background:var(--field)}
.ivp{font-size:28px;font-weight:700;text-transform:uppercase;letter-spacing:.08em}.ivt{font-size:min(30vw,180px);font-weight:700;line-height:1}.ivr{font-size:18px;opacity:.85}
#tiv .btns{width:min(360px,80vw)}#tiv .btn.alt{background:rgba(255,255,255,.18);color:#fff}#tiv .btn{background:#fff;color:#111}
.mbars.two .mb{grid-template-columns:100px 1fr 52px}.pair{display:grid;gap:3px}.pair i{display:block;height:7px;border-radius:4px;background:var(--exc)}.pair i.lw{opacity:.4}
#main select#pgLift{margin-bottom:6px}
.phd{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}.badge{background:var(--exc);color:#10142a;border-radius:999px;padding:4px 10px;font-size:12px;font-weight:700;white-space:nowrap}.card.pon{border-color:var(--exc)}
.dname{font-family:Outfit,Inter,sans-serif;font-size:18px;font-weight:700;border:0;background:none;padding:4px 0}.prow{display:flex;align-items:center;gap:10px;width:100%;border:0;background:none;padding:2px 0;text-align:left;cursor:pointer;color:var(--ink);font-size:15px}.prow .nm{flex:1}.prow .sr{color:var(--mute);font-size:14px;white-space:nowrap}
.seg.five button{font-size:13px;padding:8px 2px}
.plgoal{display:flex;gap:16px;align-items:center}.plring{position:relative;width:72px;height:72px;flex:none}.plring b{position:absolute;inset:0;display:grid;place-items:center;font-size:20px;font-family:Outfit,Inter,sans-serif}.plring b small{font-size:12px;color:var(--mute);font-weight:500;position:absolute;top:44px}.plg h2{margin:2px 0}.plg .note{margin:2px 0 6px}.plmed{display:flex;gap:6px}.plmed span{opacity:.5}.plmed span.on{opacity:1}
.plnav{display:flex;align-items:center;justify-content:space-between}.plnav b{font-size:17px}
.cal{margin-top:10px}.cdh,.cwk{display:grid;grid-template-columns:repeat(7,1fr);gap:4px}.cdh span{text-align:center;font-size:12px;color:var(--mute);padding:2px 0}.cwk{margin-top:4px}
.cd{position:relative;border:1px solid var(--line);background:var(--card);border-radius:10px;min-height:52px;padding:3px 2px;display:flex;flex-direction:column;align-items:center;gap:2px;color:var(--ink);cursor:pointer;font:inherit}
.cd i{font-style:normal;font-size:12px;color:var(--mute)}.cd em{font-style:normal;font-size:10.5px;font-weight:700;line-height:1.1;text-align:center}.cd.om{opacity:.4}.cd.td{outline:2px solid var(--ink);outline-offset:-1px}
.cd.wk{background:var(--track);border-color:transparent}.cd.wk em{color:var(--mute);font-weight:500}
.cd.kL{background:color-mix(in srgb,var(--exc) 30%,var(--card))}.cd.kA{background:color-mix(in srgb,var(--fat) 28%,var(--card))}.cd.kB{background:color-mix(in srgb,var(--pro) 26%,var(--card))}.cd.kE em{color:var(--mute);font-weight:500}.cd.kX{background:var(--lime);color:#111}.cd.kX i{color:#111}
.cd s{text-decoration:none;position:absolute;top:2px;right:4px;font-size:11px;font-weight:800;color:var(--ink)}.cd.dn{border-color:var(--ink)}.cd u{position:absolute;bottom:3px;width:4px;height:4px;border-radius:50%;background:var(--ink);opacity:.5}
.pllg span{display:inline-block;margin:2px 8px 2px 0}.pllg span::before{content:'';display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:4px;vertical-align:-1px}.pllg .kL::before{background:color-mix(in srgb,var(--exc) 30%,var(--card));border:1px solid var(--exc)}.pllg .kA::before{background:color-mix(in srgb,var(--fat) 28%,var(--card));border:1px solid var(--fat)}.pllg .kB::before{background:color-mix(in srgb,var(--pro) 26%,var(--card));border:1px solid var(--pro)}.pllg .kE::before{border:1px solid var(--line)}
.item.miss b{color:var(--mute);text-decoration:line-through}
.shelf{display:flex;flex-wrap:wrap;gap:12px}.shelf div{display:flex;flex-direction:column;align-items:center;font-size:12px;color:var(--mute)}
.plcta,.pltoday{display:flex;flex-direction:column;gap:3px;text-align:left;width:100%;cursor:pointer;color:var(--ink);font:inherit}.plcta b,.pltoday b{font-size:17px}.plcta small,.pltoday small{color:var(--mute)}.pltoday{border-left:4px solid var(--exc)}
.tgl{display:flex;gap:10px;align-items:center;font-weight:600;padding:6px 0}.tgl input{width:22px;height:22px}
.confetti{position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:9999}
@media(max-width:380px){.srow{grid-template-columns:40px 1fr 1fr 40px 42px;gap:6px}.topts .opt{font-size:13px}}`;
document.head.appendChild(css);

window.TR = { render, banner, progress, settingsCard, home: () => { V = LW ? 'live' : 'home'; } };
if (LW) F.render(); // show the "workout in progress" banner after a reload
stravaReturn().then(() => { stravaCheckBack(); stravaImport(false); });
})();
