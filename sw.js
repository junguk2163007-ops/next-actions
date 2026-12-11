/* Tempo · 오프라인 실행용 서비스 워커 (앱 파일만 캐시, 동기화 요청은 건드리지 않음) */
const V = 'na-shell-v3';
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
  e.respondWith((async () => {
    const c = await caches.open(V);
    const store = () => fetch(r, { cache: 'no-cache' }).then(res => { if (res && res.ok) c.put(r, res.clone()); return res; });
    const isDoc = r.mode === 'navigate' || u.pathname.endsWith('/') || u.pathname.endsWith('index.html');
    if (isDoc) {                                       // 앱 문서: 네트워크 우선(새 버전 즉시 반영), 오프라인/느리면(3초) 캐시
      try {
        return await Promise.race([store(), new Promise((_, rej) => setTimeout(rej, 3000))]);
      } catch (_) {
        const hit = (await c.match(r, { ignoreSearch: true })) || (await c.match('index.html'));
        return hit || store().catch(() => Response.error());
      }
    }
    const hit = await c.match(r, { ignoreSearch: true });  // 아이콘 등: 캐시 먼저, 뒤에서 갱신
    const net = store().catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    return (await net) || Response.error();
  })());
});

// 알림을 누르면 열려 있는 앱 창으로 가고, 없으면 새로 연다
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    for (const c of cs) if ('focus' in c) return c.focus();
    return self.clients.openWindow('./');
  }));
});
