// 설정 화면 (Clear 처럼 색 막대 한 줄 = 설정 하나): 테마 · 소리 · 진동 · 동기화 열기 · 사용법
const { serve, launch } = require('./lib');
const assert = require('assert');
(async () => {
  const { srv, url } = await serve(); const br = await launch();
  const ctx = await br.newContext({ viewport: { width: 375, height: 760 } });
  const p = await ctx.newPage(); p.on('pageerror', e => { throw e; });
  await p.goto(url); await p.waitForSelector('.row');
  const bg = sel => p.evaluate(s => getComputedStyle(document.querySelector(s)).backgroundColor, sel);
  const val = id => p.textContent(`.crow[data-id="${id}"] .v`);
  const ls = k => p.evaluate(k => localStorage.getItem(k), k);

  // 좁은 화면(375px)에서도 헤더가 겹치거나 넘치지 않음
  const geo = await p.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(); const t = r('#title'), b = r('#cfgBtn'), s = r('#snd'); return { titleRight: t.right, rightLeft: r('#right').left, btnRight: b.right, w: innerWidth, sndLeft: s.left }; });
  assert(geo.btnRight <= geo.w + 0.5, '설정 버튼이 화면 안에 있음: ' + JSON.stringify(geo));

  // 열기 · 구성
  await p.click('#cfgBtn'); await p.waitForSelector('#cfg.on');
  const ids = await p.$$eval('.crow', l => l.map(x => x.dataset.id));
  assert.deepStrictEqual(ids, ['theme', 'sound', 'haptic', 'sync', 'help'], '설정 줄: ' + ids);
  assert.strictEqual(await bg('.crow[data-id="theme"]'), 'rgb(236, 52, 76)', '첫 줄은 테마 첫 색(불꽃)');
  const rowH = await p.$eval('.crow', e => e.getBoundingClientRect().height); assert(rowH >= 56, '줄 높이 ' + rowH);
  await p.keyboard.press('n'); assert((await p.$$('#cfg.on')).length === 1 && !(await p.$('#list input')), '설정이 열려 있는 동안 단축키로 항목이 생기지 않음');

  // 테마: 눌러서 바로 바뀜(설정 막대·목록 막대 모두) · 새로고침해도 유지 · 한 바퀴 돌아 처음으로
  assert.strictEqual(await val('theme'), '불꽃');
  await p.click('.crow[data-id="theme"]');
  assert.strictEqual(await val('theme'), '바다'); assert.strictEqual(await bg('.crow[data-id="theme"]'), 'rgb(88, 86, 214)', '설정 막대도 즉시 새 색');
  assert.strictEqual(await bg('.row .fg'), 'rgb(88, 86, 214)', '뒤의 목록 막대 색도 바뀜');
  assert.strictEqual(await ls('next-actions-theme'), '1');
  await p.reload(); await p.waitForSelector('.row'); assert.strictEqual(await bg('.row .fg'), 'rgb(88, 86, 214)', '다시 열어도 테마 유지');
  await p.click('#cfgBtn'); await p.waitForSelector('#cfg.on'); assert.strictEqual(await val('theme'), '바다');
  for (const n of ['숲', '노을', '흑백', '불꽃']) { await p.click('.crow[data-id="theme"]'); assert.strictEqual(await val('theme'), n); }
  assert.strictEqual(await bg('.row .fg'), 'rgb(236, 52, 76)');

  // 소리: 켜짐 → 무음 스위치 따름 → 꺼짐 → 켜짐
  assert.strictEqual(await val('sound'), '켜짐');
  await p.click('.crow[data-id="sound"]'); assert.strictEqual(await val('sound'), '무음 스위치 따름'); assert.strictEqual(await ls('next-actions-sound2'), 'follow');
  await p.click('.crow[data-id="sound"]'); assert.strictEqual(await val('sound'), '꺼짐'); assert.strictEqual(await p.getAttribute('#snd', 'aria-pressed'), 'false', '위 소리 버튼과 같은 상태');
  await p.click('.crow[data-id="sound"]'); assert.strictEqual(await val('sound'), '켜짐');

  // 진동
  assert.strictEqual(await val('haptic'), '켜짐'); await p.click('.crow[data-id="haptic"]'); assert.strictEqual(await val('haptic'), '꺼짐'); assert.strictEqual(await ls('next-actions-haptic'), '0');
  await p.click('.crow[data-id="haptic"]'); assert.strictEqual(await ls('next-actions-haptic'), '1');

  // 사용법 펼치기 · 키보드(↑↓ 이동, Esc 닫기)
  await p.click('.crow[data-id="help"]'); assert(/밀면 삭제/.test(await p.textContent('#cfgNote')), '사용법이 펼쳐짐');
  await p.click('.crow[data-id="help"]'); assert.strictEqual(await p.textContent('#cfgNote'), '');
  await p.focus('.crow[data-id="theme"]'); await p.keyboard.press('ArrowDown'); assert.strictEqual(await p.evaluate(() => document.activeElement.dataset.id), 'sound');
  await p.keyboard.press('Escape'); assert.strictEqual(await p.$('#cfg.on'), null, 'Esc 로 닫힘');

  // 동기화 줄 → 설정을 닫고 동기화 창이 열림 · 뒤로 버튼으로도 닫힘
  await p.click('#cfgBtn'); await p.waitForSelector('#cfg.on'); await p.click('.crow[data-id="sync"]');
  await p.waitForSelector('#sheet.on'); assert.strictEqual(await p.$('#cfg.on'), null);
  await p.keyboard.press('Escape');
  await p.click('#cfgBtn'); await p.click('#cfgBack'); assert.strictEqual(await p.$('#cfg.on'), null);
  // 완료 기록: 동기화가 연결된 기기에서만 보임 · 보관 파일(모의)을 날짜별로 · 뒤로가기는 설정으로
  const gctx = await br.newContext({ viewport: { width: 390, height: 800 } });
  const now = new Date(), mon = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
  const recs = { month: mon, records: [{ id: 'a1', day: '261214', list: '지금', t: '다이소 전구사기' }, { id: 'a2', day: '261214', list: '장보기', t: '우유' }, { id: 'a3', day: '261213', list: '지금', t: '경험치 로그 저장' }] };
  await gctx.route('https://api.github.com/**', r => { const u = r.request().url(), hdr = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: hdr });
    if (u.includes('/archive/' + mon + '.json')) return r.fulfill({ status: 200, headers: { ...hdr, 'content-type': 'application/json' }, body: JSON.stringify({ sha: 'x', content: Buffer.from(JSON.stringify(recs)).toString('base64') }) });
    return r.fulfill({ status: 404, headers: hdr, body: '{}' }); });
  const gp = await gctx.newPage(); await gp.goto(url); await gp.evaluate(() => localStorage.setItem('next-actions-gh', JSON.stringify({ o: 'me', r: 'priv', t: 'TOKEN123', p: 'next-actions.json' })));
  await gp.reload(); await gp.waitForSelector('.row'); await gp.click('#cfgBtn');
  assert((await gp.$$eval('.crow', l => l.map(x => x.dataset.id))).includes('archive'), '연결된 기기에는 완료 기록 줄이 있음');
  await gp.click('.crow[data-id="archive"]'); await gp.waitForSelector('.arow');
  assert.strictEqual(await gp.textContent('#cfgT'), '완료 기록');
  const heads = await gp.$$eval('.aday', l => l.map(x => x.textContent)); assert.deepStrictEqual(heads, ['12월 14일 (월) · 2개', '12월 13일 (일) · 1개'], '날짜별 묶음 · 최근이 위: ' + heads);
  assert.deepStrictEqual(await gp.$$eval('.arow .at', l => l.map(x => x.textContent)), ['다이소 전구사기', '우유', '경험치 로그 저장'], '한글 내용이 깨지지 않음');
  await gp.keyboard.press('Escape'); assert.strictEqual(await gp.textContent('#cfgT'), '설정', 'Esc 는 설정으로 돌아감'); assert(await gp.$('.crow'), '설정 줄이 다시 보임');
  await gp.click('.crow[data-id="archive"]'); await gp.click('#cfgBack'); assert.strictEqual(await gp.textContent('#cfgT'), '설정', '뒤로 버튼도 설정으로'); await gp.click('#cfgBack'); assert.strictEqual(await gp.$('#cfg.on'), null, '한 번 더 누르면 닫힘');
  await gctx.close();
  await br.close(); srv.close(); console.log('PASS settings');
})().catch(e => { console.error(e); process.exit(1); });
