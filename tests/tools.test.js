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

  // 2b) 심플노트 날짜 구간 형식: 최근 일주일 구간의 "안 끝낸 일"만 지금 보는 목록에 (날짜 목록은 만들지 않음)
  const dk = n => p.evaluate(n => { const d = new Date(Date.now() + n * 864e5), z = x => (x < 10 ? '0' : '') + x; return z(d.getFullYear() % 100) + z(d.getMonth() + 1) + z(d.getDate()); }, n);
  const key = await dk(0), k2 = await dk(-2), k8 = await dk(-8);
  const note = ['🎯 Timelog', '- [ ] ' + k8 + '.월 오래전 구간', '    - [ ] 너무 오래된 일', '- [ ] ' + k2 + '.화 이틀 전', '    - [ ] 이틀 전 못 끝낸 일', '    - [x] 이틀 전 끝낸 일', '- [ ] ' + key + '.금 연차1', '    - [ ] 19:00 미니랑 짬뽕먹기', '    - [x] 다이소 전구사기', '    ✅전기팀 교육자료 제작 중', '- [ ] 991231.토 먼 날', '    - [ ] 먼 날 일', '', '💡Schedule', '- [ ] 270202.화 시험'].join('\n');
  const cur = async () => (await listOf('오늘 현장')).items;
  const n0 = (await cur()).length;
  await p.click('#sync'); await p.click('#shMore summary'); await p.fill('#shBox', note); await p.click('#shTxtImp'); await p.waitForTimeout(400);
  let C = await cur(), tx = C.map(x => x.t);
  assert(tx.includes('이틀 전 못 끝낸 일') && tx.includes('19:00 미니랑 짬뽕먹기'), '안 끝낸 일이 현재 목록에 들어옴: ' + tx);
  assert(tx.indexOf('이틀 전 못 끝낸 일') < tx.indexOf('19:00 미니랑 짬뽕먹기'), '오래된 날부터 차례로');
  assert(!tx.some(t => /너무 오래된|이틀 전 끝낸|다이소|교육자료|먼 날/.test(t)), '일주일 밖·미래·끝낸 줄은 넣지 않음: ' + tx);
  assert.strictEqual(C.length, n0 + 2, '딱 2개 추가'); assert(!(await data()).some(l => /^\d{6}\./.test(l.name)), '날짜별 목록은 만들지 않음');
  assert(C.slice(0, C.filter(x => !x.d).length).some(x => x.t === '19:00 미니랑 짬뽕먹기'), '안 끝낸 쪽에 놓임');
  // 같은 메모를 다시 반영해도 중복 없음 · 메모에서 끝낸 일은 완료로
  await p.click('#sync'); await p.click('#shMore summary'); await p.fill('#shBox', note.replace('- [ ] 19:00', '- [x] 19:00')); await p.click('#shTxtImp'); await p.waitForTimeout(400);
  C = await cur(); assert.strictEqual(C.length, n0 + 2, '다시 반영해도 중복 없음'); assert(C.find(x => x.t === '19:00 미니랑 짬뽕먹기').d, '메모에서 끝낸 일은 완료로');
  const curId = (await listOf('오늘 현장')).id;       // 이후 테스트는 '오늘 현장' 목록 화면에서 진행
  await p.evaluate(id => localStorage.setItem('next-actions-view', JSON.stringify({ kind: 'list', id })), curId); await p.reload(); await p.waitForSelector('.row');

  // 2c) 날짜별 목록은 더 이상 자동으로 만들지 않음 (새 기기에도, 설정 화면·동기화 창에도 관련 버튼 없음)
  const fctx = await br.newContext({ viewport: { width: 430, height: 800 } }); const fresh = await fctx.newPage();   // 저장소가 따로인 새 기기
  await fresh.goto(url); await fresh.waitForSelector('.row'); await fresh.waitForTimeout(800);
  const fl = await fresh.evaluate(() => JSON.parse(localStorage.getItem('next-actions-v1')).lists.map(l => l.name));
  assert(!fl.some(n => /^\d{6}\./.test(n)), '새 기기에 날짜 목록이 자동 생성되지 않음: ' + fl); assert.strictEqual(await fresh.$('#shAutoDate'), null, '날짜 목록 토글 없음');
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
  const act0 = (await listOf('오늘 현장')).items.filter(x => !x.d).map(x => x.t);
  const lines = b => b.split('\n').map(x => x.replace(/^• /, ''));
  assert(/오늘 현장 · 남은 \d+개/.test(n[0].t) && act0.length > 2, '제목에 남은 개수: ' + n[0].t);
  assert.strictEqual(lines(n[0].b).length, 2, '알림에는 2개만(전체를 띄우지 않음): ' + n[0].b); assert(lines(n[0].b).every(t => act0.some(a => a.startsWith(t.replace(/…$/, '')))), '고른 목록의 남은 할 일 중에서: ' + n[0].b + ' / ' + act0);
  assert(!(await (async () => { const x = (await listOf('오늘 현장')).items.filter(y => y.d).map(y => y.t); return lines(n[0].b).some(t => x.includes(t)); })()), '끝낸 일은 안 나옴');
  const seen = new Set(); for (let i = 0; i < 20 && seen.size < 2; i++) { await p.evaluate(() => window.__na.reshuffle()); await p.waitForTimeout(80); seen.add((await notifs())[0].b); }
  assert(seen.size >= 2, '다시 뽑으면 다른 2개가 나옴(무작위)');
  await p.selectOption('#shNotifList', { label: '사용법' }); await p.waitForTimeout(600);
  n = await notifs(); assert.strictEqual(n.length, 1, '같은 알림을 갱신'); assert(/사용법/.test(n[0].t) && lines(n[0].b).length <= 2, '다른 목록으로 교체: ' + JSON.stringify(n));
  await p.selectOption('#shNotifList', { label: '오늘 현장' }); await p.waitForTimeout(500);
  await p.click('#shClose2').catch(() => {}); await p.keyboard.press('Escape');
  await p.waitForSelector('.row'); await add('알림 갱신 확인'); await p.waitForTimeout(1500);
  n = await notifs(); assert(new RegExp('남은 ' + (act0.length + 1) + '개').test(n[0].t), '항목을 더하면 알림 제목의 개수도 갱신: ' + JSON.stringify(n));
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
