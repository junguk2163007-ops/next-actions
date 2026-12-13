// 목록 도구: 이름 변경 안내(F2·밑줄) · Simplenote용 텍스트 동기화 · 알림(고른 목록) · 작은 창(항상 위) · 배경화면 파일
const { serve, launch } = require('./lib');
const assert = require('assert');
const fs = require('fs'), path = require('path');
(async () => {
  const { srv, url } = await serve(); const br = await launch();
  const ctx = await br.newContext({ viewport: { width: 1000, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.addInitScript(() => {            // 헤드리스 크롬은 알림 권한을 줄 수 없어서 알림 API 를 모의 (앱이 보내는 제목·내용·tag 를 검증)
    window.__notifs = {};
    Object.defineProperty(Notification, 'permission', { get: () => 'granted' });
    Notification.requestPermission = () => Promise.resolve('granted');
    ServiceWorkerRegistration.prototype.showNotification = function (t, o) { window.__notifs[o.tag] = { t, b: o.body, silent: o.silent }; return Promise.resolve(); };
    ServiceWorkerRegistration.prototype.getNotifications = function (f) { const x = window.__notifs[f && f.tag]; return Promise.resolve(x ? [{ close() { delete window.__notifs[f.tag]; } }] : []); };
  });
  await ctx.addInitScript(() => {            // 작은 창(Document PiP) 모의: iframe 의 window 를 돌려줌
    Object.defineProperty(window, 'documentPictureInPicture', { configurable: true, value: { requestWindow: () => new Promise(res => {
      const f = document.createElement('iframe'); f.id = 'fakepip'; f.style.cssText = 'position:fixed;right:0;bottom:0;width:340px;height:480px;z-index:99';
      document.body.appendChild(f); res(f.contentWindow); }) } });
  });
  const p = await ctx.newPage(); p.on('pageerror', e => { throw e; });
  await p.goto(url); await p.waitForSelector('.row');
  await p.evaluate(() => navigator.serviceWorker.ready);
  const data = () => p.evaluate(() => JSON.parse(localStorage.getItem('next-actions-v1')).lists);
  const listOf = async n => (await data()).find(l => l.name === n);
  const add = async s => { await p.keyboard.press('n'); await p.keyboard.type(s); await p.keyboard.press('Enter'); await p.waitForTimeout(250); };

  // 1) 목록 이름 변경: 제목에 마우스를 올리면 밑줄, 클릭/F2 로 수정
  assert(await p.evaluate(() => document.body.classList.contains('inlist')), '시작은 목록 화면');
  await p.hover('#title');
  assert(/underline/.test(await p.evaluate(() => getComputedStyle(document.querySelector('#title')).textDecorationLine)), '제목 hover 밑줄');
  assert(/이름/.test(await p.getAttribute('#title', 'title')), '제목 툴팁');
  await p.mouse.move(5, 400);
  await p.keyboard.press('F2'); await p.waitForSelector('#title input');
  await p.keyboard.press('Control+a'); await p.keyboard.type('오늘 현장'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  assert(await listOf('오늘 현장'), 'F2 로 이름 변경 저장');
  await p.click('#title'); await p.waitForSelector('#title input'); await p.keyboard.press('Escape');
  assert.strictEqual(await p.textContent('#title'), '오늘 현장', 'Esc 는 취소');

  // 2) 텍스트 동기화
  await add('차단기 점검'); await add('사진 정리'); await add('견적서');
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('Space'); await p.waitForTimeout(300);   // 하나 완료
  await p.click('#sync'); await p.click('#shMore summary'); await p.click('#shTxtCopy');
  const txt = await p.inputValue('#shBox');
  assert(/^# 오늘 현장 · \d{4}-\d{2}-\d{2}\n/.test(txt) && /- \[ \] /.test(txt) && /- \[x\] /.test(txt), '텍스트 형식: ' + txt);
  const done0 = (await listOf('오늘 현장')).items.filter(x => x.d).map(x => x.t)[0];
  // 메모 앱에서 고친 글: 새 줄 추가 + 완료 표시 변경 + 한 줄 삭제(삭제는 반영 안 함)
  const edited = '# 오늘 현장 · 2026-12-11\n- [ ] 메모앱에서 추가한 줄\n- [x] 사진 정리\n- [ ] ' + done0 + '\n';
  await p.fill('#shBox', edited); await p.click('#shTxtImp'); await p.waitForTimeout(400);
  let L = await listOf('오늘 현장');
  assert(L.items.some(x => x.t === '메모앱에서 추가한 줄' && !x.d), '새 줄 추가');
  assert(L.items.find(x => x.t === '사진 정리').d, '메모 앱에서 완료 → 앱도 완료');
  assert(!L.items.find(x => x.t === done0).d, '메모 앱에서 완료 취소 → 앱도 취소');
  assert(L.items.some(x => x.t === '견적서' || x.t === '차단기 점검'), '지운 줄은 그대로 둠');
  // 헤더가 다른 새 목록
  await p.click('#sync'); await p.click('#shMore summary'); await p.fill('#shBox', '# 장보기 · 2026-12-11\n- [ ] 우유\n- [x] 계란\n'); await p.click('#shTxtImp'); await p.waitForTimeout(400);
  const G = await listOf('장보기'); assert(G && G.items.length === 2 && G.items[1].d, '새 목록 생성');
  // 되돌리기
  await p.click('#undo'); await p.waitForTimeout(300); assert(!(await listOf('장보기')), '텍스트 반영 되돌리기');
  await p.click('#sync'); await p.click('#shMore summary'); await p.fill('#shBox', '# 장보기 · 2026-12-11\n- [ ] 우유\n- [x] 계란\n'); await p.click('#shTxtImp'); await p.waitForTimeout(400);
  // 글을 조금 고친 줄은 새 항목이 아니라 같은 항목의 글만 고침 (앞 글자가 비슷하면 같은 일)
  await p.click('#sync'); await p.click('#shMore summary'); await p.fill('#shBox', '# 장보기 · 2026-12-11\n- [ ] 우유 두 개\n- [x] 계란\n'); await p.click('#shTxtImp'); await p.waitForTimeout(400);
  const G2 = await listOf('장보기'); assert(G2.items.length === 2 && G2.items.some(x => x.t === '우유 두 개') && !G2.items.some(x => x.t === '우유'), '비슷한 줄은 같은 항목으로 보고 글만 고침: ' + JSON.stringify(G2.items.map(x => x.t)));

  // 2b) 심플노트 날짜 구간 형식: 오늘 날짜 구간만 같은 날짜 목록에 반영 (✅ 줄 = 완료, 💡 줄에서 구간 끝)
  const key = await p.evaluate(() => { const d = new Date(), z = n => (n < 10 ? '0' : '') + n; return z(d.getFullYear() % 100) + z(d.getMonth() + 1) + z(d.getDate()); });
  const note = ['🎯 Timelog', '- [ ] 261001.목 어제 구간', '    - [ ] 어제 할 일', '- [ ] ' + key + '.금 연차1', '    - [ ] 19:00 미니랑 짬뽕먹기', '    - [x] 다이소 전구사기', '    - [ ] 경험치 로그 저장', '    ✅전기팀 교육자료 제작 중', '- [ ] 991231.토 내일 구간', '    - [ ] 내일 할 일', '', '💡Schedule', '- [ ] 270202.화 시험'].join('\n');
  await p.click('#sync'); await p.click('#shMore summary'); await p.fill('#shBox', note); await p.click('#shTxtImp'); await p.waitForTimeout(400);
  let D = (await data()).find(l => l.name.startsWith(key)); assert(D, '오늘 날짜 목록 생성: ' + (await data()).map(l => l.name));
  assert.strictEqual(D.name, key + '.금 연차1');
  assert.deepStrictEqual(D.items.map(x => (x.d ? '✓' : '') + x.t), ['19:00 미니랑 짬뽕먹기', '경험치 로그 저장', '✓다이소 전구사기', '✓전기팀 교육자료 제작 중'], '날짜 구간 항목/완료: ' + JSON.stringify(D.items));
  assert(!(await data()).some(l => /어제|내일/.test(l.items.map(x => x.t).join())), '다른 날짜 구간은 반영하지 않음');
  // 앱에서 고친 걸 메모로: 날짜 목록은 메모 형식으로 복사
  await p.click('#sync'); await p.click('#shMore summary');
  await p.evaluate(id => { const v = { kind: 'list', id }; localStorage.setItem('next-actions-view', JSON.stringify(v)); }, D.id); await p.reload(); await p.waitForSelector('.row');
  await p.click('#sync'); await p.click('#shMore summary'); await p.click('#shTxtCopy');
  const out = await p.inputValue('#shBox');
  assert(out.startsWith('- [ ] ' + key + '.금 연차1\n    - [ ] 19:00 미니랑 짬뽕먹기\n') && /    - \[x\] 다이소 전구사기/.test(out), '메모 형식 복사: ' + out);
  // 메모에서 완료 표시 바꾸고 다시 반영 (같은 목록에 합쳐짐, 중복 없음)
  await p.fill('#shBox', out.replace('- [ ] 19:00', '- [x] 19:00')); await p.click('#shTxtImp'); await p.waitForTimeout(400);
  D = (await data()).find(l => l.name.startsWith(key));
  assert.strictEqual((await data()).filter(l => l.name.startsWith(key)).length, 1, '같은 날짜 목록 하나'); assert(D.items.find(x => x.t === '19:00 미니랑 짬뽕먹기').d && D.items.length === 4, '완료 상태 반영');
  await p.keyboard.press('Escape');
  const curId = (await listOf('오늘 현장')).id;       // 이후 테스트는 '오늘 현장' 목록 화면에서 진행
  await p.evaluate(id => localStorage.setItem('next-actions-view', JSON.stringify({ kind: 'list', id })), curId); await p.reload(); await p.waitForSelector('.row');

  // 2c) 날짜별 목록 자동 만들기: 하루 한 번 "YYMMDD.요일" · 같은 id 라 중복 없음 · 끄면 안 만듦
  const nm = await p.evaluate(() => { const d = new Date(), z = n => (n < 10 ? '0' : '') + n; return z(d.getFullYear() % 100) + z(d.getMonth() + 1) + z(d.getDate()) + '.' + '일월화수목금토'[d.getDay()]; });
  const fctx = await br.newContext({ viewport: { width: 430, height: 800 } }); const fresh = await fctx.newPage();   // 저장소가 따로인 새 기기
  await fresh.goto(url); await fresh.waitForSelector('.row'); await fresh.waitForTimeout(500);
  const fl = () => fresh.evaluate(() => JSON.parse(localStorage.getItem('next-actions-v1')).lists.map(l => l.id + '|' + l.name));
  let ls = await fl(); assert.strictEqual(ls[0], 'd' + nm.slice(0, 6) + '|' + nm, '오늘 날짜 목록이 맨 위에 자동 생성: ' + ls);
  const names7 = (await fl()).filter(x => /\|\d{6}\./.test(x)).map(x => x.split('|')[1]);
  assert.strictEqual(names7.length, 7, '오늘부터 7일치 목록: ' + names7); assert.deepStrictEqual([...names7].sort(), names7, '날짜 오름차순으로 맨 위에 정렬');
  await fresh.reload(); await fresh.waitForSelector('.row'); await fresh.waitForTimeout(400);
  assert.strictEqual((await fl()).filter(x => x.includes(nm)).length, 1, '다시 열어도 중복 없음'); assert.strictEqual((await fl()).filter(x => /\|\d{6}\./.test(x)).length, 7, '다시 열어도 7개');
  // 날짜가 지난 지 2일 넘은 목록은 자동 정리 (이틀 전까지는 유지), 날짜 이름이 아닌 목록은 그대로
  await fresh.evaluate(() => { const z = n => (n < 10 ? '0' : '') + n, k = n => { const d = new Date(Date.now() - n * 864e5); return z(d.getFullYear() % 100) + z(d.getMonth() + 1) + z(d.getDate()); };
    const s = JSON.parse(localStorage.getItem('next-actions-v1')); s.lists.unshift({ id: 'o3', name: k(3) + '.월 사흘 전', items: [{ id: 'z1', t: '못 끝낸 일', d: false }] }, { id: 'o2', name: k(2) + '.화 이틀 전', items: [] }, { id: 'o9', name: '260101 날짜 아님', items: [] });
    localStorage.setItem('next-actions-v1', JSON.stringify(s)); localStorage.removeItem('next-actions-lastdate'); });
  await fresh.reload(); await fresh.waitForSelector('.row'); await fresh.waitForTimeout(500);
  const after = (await fl()).map(x => x.split('|')[1]);
  assert(!after.some(n => n.includes('사흘 전')), '3일 전 날짜 목록은 정리됨: ' + after); assert(after.some(n => n.includes('이틀 전')), '이틀 전 날짜 목록은 유지'); assert(after.includes('260101 날짜 아님'), '날짜 이름이 아니면 그대로');
  assert(/정리했어요/.test(await fresh.evaluate(() => document.querySelector('#toastTx').textContent)), '정리 안내(되돌리기 가능)');
  await fresh.click('#sync'); await fresh.click('#shAutoDate'); await fresh.waitForTimeout(200);
  assert(/꺼짐/.test(await fresh.textContent('#shAutoDate')), '자동 만들기 끄기'); await fresh.keyboard.press('Escape');
  await fresh.evaluate(() => { const s = JSON.parse(localStorage.getItem('next-actions-v1')); s.lists = s.lists.filter(l => !/^\d{6}\./.test(l.name)); localStorage.setItem('next-actions-v1', JSON.stringify(s)); localStorage.removeItem('next-actions-lastdate'); });
  await fresh.reload(); await fresh.waitForSelector('.row'); await fresh.waitForTimeout(500);
  assert.strictEqual((await fl()).filter(x => x.includes(nm)).length, 0, '꺼져 있으면 만들지 않음');
  await fctx.close();

  // 3) 알림: 고른 목록의 할 일이 알림으로 (SW 알림)
  const notifs = () => p.evaluate(() => Object.values(window.__notifs));
  await p.click('#sync');
  const opts = await p.$$eval('#shNotifList option', o => o.map(x => x.textContent));
  assert(opts.includes('오늘 현장') && opts.includes('사용법'), '목록 선택지: ' + opts);
  await p.selectOption('#shNotifList', { label: '오늘 현장' });
  await p.click('#shNotif'); await p.waitForFunction(() => document.querySelector('#shNotif').textContent === '알림 끄기', null, { timeout: 5000 });
  await p.waitForTimeout(500);
  let n = await notifs(); assert.strictEqual(n.length, 1, '알림 1개');
  assert(/오늘 현장/.test(n[0].t) && /메모앱에서 추가한 줄/.test(n[0].b) && !/사진 정리/.test(n[0].b), '알림에 고른 목록의 남은 할 일: ' + JSON.stringify(n));
  await p.selectOption('#shNotifList', { label: '사용법' }); await p.waitForTimeout(600);
  n = await notifs(); assert.strictEqual(n.length, 1, '같은 알림을 갱신'); assert(/사용법/.test(n[0].t) && /오른쪽으로 밀면 완료/.test(n[0].b), '다른 목록으로 교체: ' + JSON.stringify(n));
  await p.selectOption('#shNotifList', { label: '오늘 현장' }); await p.waitForTimeout(500);
  await p.click('#shClose2').catch(() => {}); await p.keyboard.press('Escape');
  await p.waitForSelector('.row'); await add('알림 갱신 확인'); await p.waitForTimeout(1500);
  n = await notifs(); assert(/알림 갱신 확인/.test(n[0].b), '항목을 더하면 알림도 갱신: ' + JSON.stringify(n));
  await p.click('#sync'); await p.click('#shNotif'); await p.waitForTimeout(500);
  assert.strictEqual((await notifs()).length, 0, '끄면 알림 사라짐');
  await p.keyboard.press('Escape');

  // 4) 작은 창(항상 위)
  assert(!(await p.$eval('#pip', e => e.hidden)), '작은 창 버튼(지원 브라우저)');
  await p.click('#pip'); await p.waitForSelector('#fakepip');
  const fr = p.frame({ url: 'about:blank' }) || p.frames()[1];
  await fr.waitForSelector('#l li');
  const before = await fr.$$eval('#l li', l => l.length);
  assert(before >= 3, '작은 창에 항목 표시: ' + before);
  const first = await fr.$eval('#l li button', b => b.textContent);
  await fr.click('#l li button'); await p.waitForTimeout(400);
  assert((await data()).flatMap(l => l.items).find(x => x.t === first).d, '작은 창에서 눌러 완료');
  await fr.fill('#i', '작은 창에서 추가'); await fr.press('#i', 'Enter'); await p.waitForTimeout(400);
  assert((await data()).flatMap(l => l.items).some(x => x.t === '작은 창에서 추가' && !x.d), '작은 창에서 추가');
  await fr.click('#l li button'); assert.notStrictEqual(await fr.evaluate(() => document.activeElement.id), 'i');
  await fr.click('#l li.hint'); assert.strictEqual(await fr.evaluate(() => document.activeElement.id), 'i', '작은 창 빈 곳을 누르면 입력칸으로');
  await p.keyboard.type('빈곳 눌러 추가'); await p.keyboard.press('Enter'); await p.waitForTimeout(400);
  assert((await data()).flatMap(l => l.items).some(x => x.t === '빈곳 눌러 추가' && !x.d), '빈 곳 눌러 새 행동 추가');
  await p.click('#pip');   // 이미 열려 있으면 포커스만 (창을 또 만들지 않음)
  assert.strictEqual(await p.$$eval('#fakepip', f => f.length), 1, '창 중복 없음');

  // 4b) 위젯 스크립트 복사: 연결된 상태의 시트 맨 위 버튼 → 클립보드에 연결 열쇠가 채워진 스크립트
  const code = 'na1.' + Buffer.from(JSON.stringify({ o: 'me', r: 'priv', t: 'TOKEN123', p: 'next-actions.json' })).toString('base64').replace(/=+$/, '');
  const w = await ctx.newPage(); await w.goto(url); await w.evaluate(() => localStorage.setItem('next-actions-gh', JSON.stringify({ o: 'me', r: 'priv', t: 'TOKEN123', p: 'next-actions.json' })));
  await w.reload(); await w.waitForSelector('.row'); await w.click('#sync');
  assert(await w.isVisible('#shWidget2'), '시트 맨 위에 위젯 스크립트 복사 버튼');
  await w.click('#shWidget2'); await w.waitForFunction(() => /복사했어요/.test(document.querySelector('#shErr2').textContent), null, { timeout: 5000 });
  const clip = await w.evaluate(() => navigator.clipboard.readText());
  assert(/const CONN = 'na1\./.test(clip) && !/const CONN = ''/.test(clip) && /Scriptable/.test(clip), '복사된 스크립트에 연결이 채워짐');
  assert(!/tempo-widget\.js|TOKEN123/.test(require('fs').readFileSync(path.join(__dirname, '..', 'widgets', 'tempo-widget.js'), 'utf8')), '저장소 파일에는 열쇠가 없음');
  await w.close();

  // 4c) "메모에서 지금 가져오기": GitHub Actions 실행 요청 → 끝나면 안내 · 권한이 없으면 안내하고 자동 실행은 멈춤
  const pc = await br.newContext({ viewport: { width: 430, height: 800 } }); let dispatched = 0, perm = true;
  await pc.route('https://api.github.com/**', r => { const u = r.request().url(), m = r.request().method(), hdr = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (m === 'OPTIONS') return r.fulfill({ status: 204, headers: hdr });
    if (/dispatches$/.test(u)) { dispatched++; return r.fulfill({ status: perm ? 204 : 403, headers: hdr, body: '' }); }
    if (/\/runs\?/.test(u)) return r.fulfill({ status: 200, headers: { ...hdr, 'content-type': 'application/json' }, body: JSON.stringify({ workflow_runs: [{ created_at: new Date().toISOString(), status: 'completed', conclusion: 'success' }] }) });
    return r.fulfill({ status: 404, headers: hdr, body: '{}' }); });
  const pp = await pc.newPage(); await pp.goto(url); await pp.evaluate(() => localStorage.setItem('next-actions-gh', JSON.stringify({ o: 'me', r: 'priv', t: 'TOKEN123', p: 'next-actions.json' })));
  await pp.reload(); await pp.waitForSelector('.row'); await pp.click('#sync'); await pp.click('#shPull');
  await pp.waitForFunction(() => /가져왔어요/.test(document.querySelector('#shErr2').textContent), null, { timeout: 20000 });
  assert(dispatched >= 1, '가져오기 버튼이 Actions 실행을 요청함');
  const d1 = dispatched; await pp.evaluate(() => window.__na.autoPull()); await pp.waitForTimeout(800); assert(dispatched > d1, '화면이 켜져 있는 동안 자동으로도 요청함(조용히)');
  await pp.waitForTimeout(6500);   // 앞선 실행이 끝나길 기다림
  perm = false; await pp.click('#shPull'); await pp.waitForFunction(() => /Actions/.test(document.querySelector('#shErr2').textContent), null, { timeout: 8000 });
  assert.strictEqual(await pp.evaluate(() => localStorage.getItem('next-actions-pullblock')), '1', '권한 없으면 자동 실행 멈춤');
  const b2 = dispatched; await pp.evaluate(() => window.dispatchEvent(new Event('focus'))); await pp.waitForTimeout(500); assert.strictEqual(dispatched, b2, '막힌 뒤에는 자동으로 요청하지 않음');
  await pc.close();

  // 5) 배경화면 파일 (아이폰 잠금·홈, PC 16:9, 맥 16:10)
  const dimJ = f => { const d = fs.readFileSync(path.join(__dirname, '..', 'wallpapers', f)); let i = 2; while (i < d.length) { if (d[i] !== 0xFF) { i++; continue; } const m = d[i + 1]; if (m >= 0xC0 && m <= 0xC3) return [d.readUInt16BE(i + 7), d.readUInt16BE(i + 5)]; i += 2 + d.readUInt16BE(i + 2); } };
  assert.deepStrictEqual(dimJ('tempo-iphone-lock.jpg'), [1290, 2796]); assert.deepStrictEqual(dimJ('tempo-iphone-home.jpg'), [1290, 2796]);
  assert.deepStrictEqual(dimJ('tempo-desktop-4k.jpg'), [3840, 2160]); assert.deepStrictEqual(dimJ('tempo-mac-16x10.jpg'), [3024, 1890]);
  for (const a of await p.$$eval('#shWall a', l => l.map(x => x.getAttribute('href')))) assert(fs.existsSync(path.join(__dirname, '..', a)), '링크 파일: ' + a);

  await br.close(); srv.close(); console.log('PASS tools');
})().catch(e => { console.error(e); process.exit(1); });
