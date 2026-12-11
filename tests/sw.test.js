// 서비스워커: 새 배포가 "다음에 열 때"가 아니라 바로 반영되는지(네트워크 우선) + 오프라인에서는 캐시로 열리는지
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const { launch, ROOT } = require('./lib');
(async () => {
  let marker = 'v1';
  const srv = http.createServer((q, r) => {
    const p = decodeURIComponent(q.url.split('?')[0]); const f = path.join(ROOT, p === '/' ? 'index.html' : p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
    let body = fs.readFileSync(f);
    if (f.endsWith('index.html')) body = Buffer.from(body.toString().replace(/var VER='[^']+'/, `var VER='${marker}'`).replace('</body>', `<i id="mk">${marker}</i></body>`));
    r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html' : f.endsWith('.js') ? 'text/javascript' : f.endsWith('.png') ? 'image/png' : 'application/json' }); r.end(body);
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const url = 'http://127.0.0.1:' + srv.address().port + '/';
  const br = await launch(); const ctx = await br.newContext(); const p = await ctx.newPage();
  const mk = () => p.evaluate(() => document.querySelector('#mk') && document.querySelector('#mk').textContent);
  await p.goto(url); await p.waitForSelector('.row'); await p.evaluate(() => navigator.serviceWorker.ready); await p.reload(); await p.waitForTimeout(500);
  assert.strictEqual(await mk(), 'v1');
  marker = 'v2';                                   // 새 버전 배포
  await p.reload(); await p.waitForSelector('.row');
  assert.strictEqual(await mk(), 'v2', '새 배포가 첫 번째 열기에서 바로 보여야 함(캐시 먼저 방식이면 v1)');
  // 오래 열어 둔 창: 새 버전이 배포된 뒤 창으로 돌아오면(focus) 스스로 새로고침
  await p.evaluate(() => { window.__stay = 1; });
  marker = 'v3';
  await p.evaluate(() => window.dispatchEvent(new Event('focus')));
  await p.waitForFunction(() => !window.__stay, null, { timeout: 8000 });         // 새로고침되면 사라짐
  await p.waitForSelector('.row'); assert.strictEqual(await mk(), 'v3', '포커스만으로 새 버전 반영');
  // 입력 중이면 새로고침하지 않고 기다림
  marker = 'v4'; await p.keyboard.press('n'); await p.keyboard.type('입력 중'); await p.evaluate(() => { window.__stay = 1; window.dispatchEvent(new Event('focus')); });
  await p.waitForTimeout(1500); assert(await p.evaluate(() => window.__stay === 1), '입력 중에는 새로고침하지 않음');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await p.reload(); await p.waitForSelector('.row');
  await ctx.setOffline(true); await p.reload(); await p.waitForSelector('.row');
  assert.strictEqual(await mk(), 'v4', '오프라인에서는 마지막으로 받은 버전으로 열림');
  console.log('PASS sw'); await br.close(); srv.close();
})().catch(e => { console.error('FAIL sw:', e.message); process.exit(1); });
