// 메모 옮기기: 한 앱에서 내보내기 → 다른 앱(별도 저장소)에서 가져오기 (합치기 · 중복 없음 · 잘못된 입력 · 되돌리기)
const { serve, launch } = require('./lib');
const assert = require('assert');
(async () => {
  const { srv, url } = await serve(); const br = await launch();
  const mk = async () => { const c = await br.newContext({ viewport: { width: 430, height: 800 } }); const p = await c.newPage(); p.on('pageerror', e => { throw e; }); await p.goto(url); await p.waitForSelector('.row'); return p; };
  const all = p => p.evaluate(() => JSON.parse(localStorage.getItem('next-actions-v1')).lists.flatMap(l => l.items.map(x => (x.d ? '✓' : '') + x.t)));
  const lists = p => p.evaluate(() => JSON.parse(localStorage.getItem('next-actions-v1')).lists.map(l => l.name));
  const add = async (p, s) => { await p.keyboard.press('n'); await p.keyboard.type(s); await p.keyboard.press('Enter'); };

  // 보내는 앱: 항목 추가 + 하나 완료 처리
  const A = await mk(); await add(A, '옮길 메모 1'); await add(A, '옮길 메모 2'); await A.waitForTimeout(400);
  await A.keyboard.press('ArrowDown'); await A.keyboard.press('Space'); await A.waitForTimeout(400);
  await A.click('#sync'); await A.click('#shMore summary'); await A.click('#shExp');
  const json = await A.inputValue('#shBox'); const d = JSON.parse(json);
  assert(d.app === 'next-actions' && d.lists.length >= 3, '내보내기 형식');
  await A.waitForFunction(() => document.querySelector('#shMsg').textContent.length > 0, null, { timeout: 5000 });
  assert(/복사했어요|자동 복사가 안 돼요/.test(await A.textContent('#shMsg')), '내보내기 안내 문구');

  // 받는 앱(처음 켠 상태: 시드 목록만 있음)
  const B = await mk(); const seedItems = (await all(B)).length;
  await B.click('#sync'); await B.click('#shMore summary');
  await B.fill('#shBox', 'abc 이건 JSON이 아님'); await B.click('#shImp');
  assert(/찾지 못했어요/.test(await B.textContent('#shMsg')), '잘못된 입력 안내');
  assert.strictEqual((await all(B)).length, seedItems, '잘못된 입력은 아무것도 바꾸지 않음');

  await B.fill('#shBox', json); await B.click('#shImp'); await B.waitForTimeout(500);
  let b = await all(B);
  assert(b.includes('옮길 메모 1') && b.includes('✓옮길 메모 2'), '가져온 항목(완료 상태 포함): ' + b);
  assert(await B.evaluate(() => /가져왔어요/.test(document.querySelector('#toastTx').textContent)), '결과 토스트');
  // A 의 시드 목록은 id 가 달라 B 의 시드와 별개 목록으로 더해짐 (기존 메모는 그대로)
  assert((await lists(B)).filter(n => n === '지금').length === 2, '목록은 합쳐짐: ' + await lists(B));

  // 다시 가져와도 중복 없음
  const n1 = (await all(B)).length;
  await B.click('#sync'); await B.click('#shMore summary'); await B.fill('#shBox', json); await B.click('#shImp'); await B.waitForTimeout(400);
  assert.strictEqual((await all(B)).length, n1, '재가져오기는 중복을 만들지 않음');
  assert(await B.evaluate(() => /이미 모두 있어요/.test(document.querySelector('#toastTx').textContent)), '이미 있음 안내');

  // 되돌리기: 처음 가져온 상태를 취소 (새 앱 C 에서)
  const C = await mk(); const c0 = (await all(C)).length;
  await C.click('#sync'); await C.click('#shMore summary'); await C.fill('#shBox', json); await C.click('#shImp'); await C.waitForTimeout(400);
  assert((await all(C)).length > c0, '가져옴');
  await C.click('#undo'); await C.waitForTimeout(400);
  assert.strictEqual((await all(C)).length, c0, '되돌리기');
  console.log('PASS data'); await br.close(); srv.close();
})().catch(e => { console.error('FAIL data:', e.message); process.exit(1); });
