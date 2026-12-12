const C='fuel-v51';const FILES=['./','index.html','train.js','strava.html','train/exercises.json','zxing.min.js','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C&&k!=='fuel-img').map(k=>caches.delete(k)))));self.clients.claim()});
// Network first, skipping the browser's HTTP cache so a new version shows up on the next open.
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);
  // Exercise photos (Free Exercise DB on GitHub): keep a copy once seen so they work offline at the gym.
  if(u.hostname==='raw.githubusercontent.com'&&u.pathname.startsWith('/yuhonas/free-exercise-db/')){e.respondWith(caches.open('fuel-img').then(c=>c.match(e.request).then(r=>r||fetch(e.request).then(n=>{if(n.ok||n.type==='opaque')c.put(e.request,n.clone());return n}))));return}
  if(u.origin!==location.origin||e.request.method!=='GET')return;
  const big=/\/(basic|korean|restaurants|train)\//.test(u.pathname);
  e.respondWith(fetch(e.request,big?{}:{cache:'no-cache'}).then(r=>{const cp=r.clone();caches.open(C).then(c=>c.put(e.request,cp));return r}).catch(()=>caches.match(e.request).then(r=>r||caches.match('index.html'))))});
