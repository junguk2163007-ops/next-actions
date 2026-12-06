/* 다음 행동 · 오프라인 실행용 서비스 워커 (앱 파일만 캐시, 동기화 요청은 건드리지 않음) */
const V = 'na-shell-v1';
const SHELL = ['./', 'index.html', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin !== location.origin) return;          // GitHub API 등 외부 요청은 그대로 통과
  e.respondWith(
    caches.open(V).then(async c => {
      const hit = await c.match(r, { ignoreSearch: true });
      const net = fetch(r, { cache: 'no-cache' }).then(res => {
        if (res && res.ok) c.put(r, res.clone());
        return res;
      }).catch(() => null);
      if (hit) { e.waitUntil(net); return hit; }       // 캐시 먼저(즉시 실행), 뒤에서 갱신
      const res = await net;
      return res || (r.mode === 'navigate' ? c.match('index.html') : Response.error());
    })
  );
});
