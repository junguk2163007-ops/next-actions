// 기본 동작: 추가 · 완료 · 삭제 · 되돌리기 · 저장 유지 · 오프라인 · 서비스워커
const { serve, launch } = require('./lib');
const assert = require('assert');
(async () => {
  const { srv, url } = await serve(); const br = await launch();
  const ctx = await br.newContext({ viewport: { width: 430, height: 800 }, hasTouch: true, isMobile: true });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(String(e))); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.goto(url); await p.waitForSelector('.row');
  const texts = () => p.$$eval('.row:not(.leaving)', r => r.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).map(x => (x.classList.contains('done') ? '✓' : '') + x.querySelector('.tx').textContent));
  const t0 = await texts(); assert(t0.length === 1, '시드 1행: ' + t0);
  // 새 항목(키보드 N)
  await p.keyboard.press('n'); await p.keyboard.type('테스트 하나'); await p.keyboard.press('Enter');
  await p.keyboard.press('n'); await p.keyboard.type('테스트 둘'); await p.keyboard.press('Enter');
  await p.waitForTimeout(450);
  let t = await texts(); assert.deepStrictEqual(t.slice(0, 2), ['테스트 둘', '테스트 하나'], '추가 순서: ' + t);
  // 터치 스와이프(오른쪽=완료, 왼쪽=삭제): CDP로 실제 터치 이벤트 발생
  const cdp = await ctx.newCDPSession(p);
  const swipe = async (idx, dx) => {
    const rows = await p.locator('.row:not(.leaving)').elementHandles();
    const boxes = await Promise.all(rows.map(r => r.boundingBox())); boxes.sort((a, b) => a.y - b.y);
    const box = boxes[idx];
    const x = box.x + 150, y = box.y + 30;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * i / 8, y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await p.waitForTimeout(450);
  };
  await swipe(0, 200);
  t = await texts(); assert(t.some(x => x.startsWith('✓') && x.includes('테스트 둘')), '완료 처리: ' + t);
  assert(t[t.length - 1].startsWith('✓'), '완료 항목은 아래로: ' + t);
  await swipe(0, -200);
  t = await texts(); assert(!t.some(x => x.includes('테스트 하나')), '삭제: ' + t);
  await p.click('#undo'); await p.waitForTimeout(400);
  t = await texts(); assert(t.some(x => x.includes('테스트 하나')), '되돌리기: ' + t);
  // 새로고침 후 유지
  await p.reload(); await p.waitForSelector('.row'); t = await texts(); assert(t.some(x => x.includes('테스트 하나')), '저장 유지: ' + t);
  // 서비스워커 + 오프라인
  await p.evaluate(() => navigator.serviceWorker.ready); await p.reload(); await p.waitForTimeout(500);
  await ctx.setOffline(true); await p.reload(); await p.waitForSelector('.row');
  t = await texts(); assert(t.length >= 2, '오프라인에서도 열림: ' + t);
  assert.deepStrictEqual(errs.filter(e => !/Failed to load resource|ERR_INTERNET/.test(e)), [], '콘솔 오류: ' + errs.join('|'));
  console.log('PASS app'); await br.close(); srv.close();
})().catch(e => { console.error('FAIL app:', e.message); process.exit(1); });
