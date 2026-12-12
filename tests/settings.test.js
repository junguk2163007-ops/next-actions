// 설정 화면 (Clear 처럼 색 막대 한 줄 = 설정 하나): 테마 · 소리 · 진동 · 날짜 목록 · 동기화 열기 · 사용법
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
  assert.deepStrictEqual(ids, ['theme', 'sound', 'haptic', 'date', 'sync', 'help'], '설정 줄: ' + ids);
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

  // 진동 · 날짜별 목록 자동
  assert.strictEqual(await val('haptic'), '켜짐'); await p.click('.crow[data-id="haptic"]'); assert.strictEqual(await val('haptic'), '꺼짐'); assert.strictEqual(await ls('next-actions-haptic'), '0');
  await p.click('.crow[data-id="haptic"]'); assert.strictEqual(await ls('next-actions-haptic'), '1');
  assert.strictEqual(await val('date'), '켜짐'); await p.click('.crow[data-id="date"]'); assert.strictEqual(await val('date'), '꺼짐'); assert.strictEqual(await ls('next-actions-autodate'), '0');
  await p.click('.crow[data-id="date"]'); assert.strictEqual(await val('date'), '켜짐');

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
  await br.close(); srv.close(); console.log('PASS settings');
})().catch(e => { console.error(e); process.exit(1); });
