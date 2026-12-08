// 맥(데스크톱) 동작: 넓은 창에서도 430px 폰 폭 · 마우스 드래그 · 트랙패드 가로 스크롤(wheel) · 키보드
const { serve, launch } = require('./lib');
const assert = require('assert');
const fs = require('fs'), path = require('path');
const SHOTS = process.env.SHOTS_DIR;

(async () => {
  const { srv, url } = await serve(); const br = await launch();
  const ctx = await br.newContext({ viewport: { width: 1280, height: 800 } });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  await p.goto(url); await p.waitForSelector('.row');
  const order = () => p.evaluate(() => [...document.querySelectorAll('.row:not(.leaving)')].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).map(x => (x.classList.contains('done') ? '✓' : '') + x.querySelector('.tx').textContent));
  for (const s of ['첫째', '둘째', '셋째']) { await p.keyboard.press('n'); await p.keyboard.type(s); await p.keyboard.press('Enter'); }
  await p.waitForTimeout(450);

  // 1) 넓은 창에서도 콘텐츠 폭 430px, 가운데 정렬
  const box = await p.evaluate(() => { const r = document.querySelector('#content').getBoundingClientRect(); return { w: Math.round(r.width), x: Math.round(r.left) }; });
  assert.strictEqual(box.w, 430, '콘텐츠 폭 430: ' + box.w); assert.strictEqual(box.x, 425, '가운데 정렬: ' + box.x);
  if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, 'mac-wide.png') }); }

  // 2) 마우스 드래그로 오른쪽 스와이프 = 완료
  const rowBox = async idx => { const rs = await p.locator('.row:not(.leaving)').elementHandles(); const bs = await Promise.all(rs.map(r => r.boundingBox())); bs.sort((a, b) => a.y - b.y); return bs[idx]; };
  let b = await rowBox(0);
  await p.mouse.move(b.x + 150, b.y + 30); await p.mouse.down();
  for (let i = 1; i <= 10; i++) await p.mouse.move(b.x + 150 + i * 20, b.y + 30);
  await p.mouse.up(); await p.waitForTimeout(450);
  let o = await order(); assert(o[o.length - 1] === '✓셋째', '마우스 스와이프 완료: ' + o);

  // 3) 트랙패드 두 손가락 가로 스크롤(wheel) 왼쪽 = 삭제
  b = await rowBox(0);
  await p.mouse.move(b.x + 200, b.y + 30);
  for (let i = 0; i < 12; i++) { await p.mouse.wheel(25, 0); await p.waitForTimeout(16); }   // deltaX>0 → 왼쪽으로 밀기
  await p.waitForTimeout(700);
  o = await order(); assert(!o.includes('둘째'), '트랙패드 왼쪽 스와이프 삭제: ' + o);

  // 4) 키보드: ↓ 선택 → Space 완료 → ⌘Z 되돌리기(삭제)
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('Space'); await p.waitForTimeout(450);
  o = await order(); assert(o.filter(x => x.startsWith('✓')).length === 2, '키보드 완료: ' + o);
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('Backspace'); await p.waitForTimeout(400);
  await p.keyboard.press('Control+z'); await p.waitForTimeout(450);
  const after = await order(); assert.strictEqual(after.length, o.length, '⌘Z/Ctrl+Z 되돌리기: ' + after);

  // 5) 좁은 창(맥 앱 창을 폰 크기로 줄인 경우)
  await p.setViewportSize({ width: 430, height: 900 }); await p.waitForTimeout(300);
  const w2 = await p.evaluate(() => Math.round(document.querySelector('#content').getBoundingClientRect().width)); assert.strictEqual(w2, 430);
  if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'mac-narrow.png') });
  assert.deepStrictEqual(errs, [], '페이지 오류');
  console.log('PASS desktop'); await br.close(); srv.close();
})().catch(e => { console.error('FAIL desktop:', e.message); process.exit(1); });
