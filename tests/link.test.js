// 내 전용 주소: 복사한 주소를 열기만 하면 연결 · "클립보드로 연결" · 해시는 주소창에서 제거
const { serve, mockGithub, TOKEN, launch, sleep } = require('./lib');
const assert = require('assert');
(async () => {
  const { srv, url } = await serve(); const br = await launch(); const gh = mockGithub();
  const dev = async (hash = '') => {
    const ctx = await br.newContext({ viewport: { width: 430, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'] });
    await ctx.route('https://api.github.com/**', gh.handle);
    const p = await ctx.newPage(); await p.goto(url + hash); await p.waitForSelector('.row'); return p;
  };
  const synced = p => p.waitForFunction(() => document.querySelector('#sync').dataset.k === 'synced', null, { timeout: 8000 });
  const items = p => p.evaluate(() => JSON.parse(localStorage.getItem('next-actions-v1')).lists.flatMap(l => l.items.map(x => x.t)));

  const A = await dev(); await A.click('#sync'); await A.fill('#shIn', TOKEN); await A.click('#shGo'); await synced(A);
  await A.keyboard.press('n'); await A.keyboard.type('링크로 옮길 메모'); await A.keyboard.press('Enter');
  await A.waitForFunction(() => document.querySelector('#sync').dataset.k === 'synced'); await sleep(600);
  await A.click('#sync'); await A.click('#shCopy'); await sleep(300);
  const link = await A.evaluate(() => navigator.clipboard.readText());
  assert(link.startsWith(url.replace(/\/$/, '') + '/#sync=na1.'), '전용 주소 형식: ' + link.slice(0, 60));
  assert(!link.includes(TOKEN), '토큰 원문이 그대로 노출되면 안 됨(인코딩)');

  // 1) 주소를 열기만 하면 연결 + 데이터 도착 + 주소창에서 해시 제거
  const B = await dev(link.slice(link.indexOf('#'))); await synced(B);
  assert((await items(B)).includes('링크로 옮길 메모'), '주소로 연 기기에 데이터 도착');
  assert.strictEqual(await B.evaluate(() => location.hash), '', '주소창에서 열쇠 제거');
  // 2) 다시 열 때는 기억(주소 없이도 연결 유지)
  await B.goto(url); await B.waitForSelector('.row'); await synced(B);
  // 3) 클립보드로 연결
  const C = await dev(); await C.evaluate(t => navigator.clipboard.writeText(t), link);
  await C.click('#sync'); await C.click('#shPaste'); await synced(C);
  assert((await items(C)).includes('링크로 옮길 메모'), '클립보드로 연결 후 데이터 도착');
  // 4) 클립보드에 엉뚱한 게 있으면 안내
  const D = await dev(); await D.evaluate(() => navigator.clipboard.writeText('안녕하세요')); await D.click('#sync'); await D.click('#shPaste');
  await D.waitForFunction(() => /전용 주소/.test(document.querySelector('#shErr').textContent));
  console.log('PASS link'); await br.close(); srv.close();
})().catch(e => { console.error('FAIL link:', e.message); process.exit(1); });
