// 오프라인 캐시. 앱 파일을 고친 뒤 올릴 때는 아래 버전 숫자를 하나 올려 주세요.
const CACHE = 'penquiz-v5';
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  // cache:'reload' → 브라우저에 남은 옛 파일 말고 서버에서 새로 받아 저장
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILES.map(u => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const timeout = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no('timeout'), ms))]);

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const mine = url.origin === location.origin;
  const font = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (!mine && !font) return;

  // 앱 화면(index.html): 인터넷이 되면 항상 새로 받아 오고, 안 되면 저장본을 연다
  const page = mine && (req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('/index.html'));
  if (page) {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const res = await timeout(fetch(req.url, { cache: 'no-cache' }), 4000);
        if (res && res.ok) { cache.put(req.url, res.clone()); return res; }
      } catch (_) {}
      return (await cache.match(req, { ignoreSearch: true })) ||
             (await cache.match('./index.html')) ||
             new Response('오프라인이에요. 인터넷이 될 때 한 번 열어 주세요.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    })());
    return;
  }

  // 아이콘·글꼴 등: 저장본을 먼저 쓰고 뒤에서 새로 받아 둔다
  e.respondWith(
    caches.open(CACHE).then(async cache => {
      const hit = await cache.match(req, { ignoreSearch: mine });
      const net = fetch(req).then(res => {
        if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
        return res;
      }).catch(() => null);
      if (hit) { e.waitUntil(net); return hit; }
      return (await net) || new Response('', { status: 504 });
    })
  );
});
