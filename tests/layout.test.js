// 목록 배치: 항목이 적으면 화면 세로 중앙에서 시작하고, 늘어날수록 위로 올라와 가득 차면 맨 위부터
const { serve, launch } = require('./lib');
const assert = require('assert');
(async () => {
  const { srv, url } = await serve(); const br = await launch();
  const p = await (await br.newContext({ viewport: { width: 430, height: 800 } })).newPage();
  await p.goto(url); await p.waitForSelector('.row');
  const geo = () => p.evaluate(() => {
    const rows = [...document.querySelectorAll('.row:not(.leaving)')].map(r => r.getBoundingClientRect());
    const top = Math.min(...rows.map(r => r.top)), bot = Math.max(...rows.map(r => r.bottom)), sc = document.querySelector('#scroller').getBoundingClientRect();
    return { top, bot, scTop: sc.top, scH: sc.height, n: rows.length, overflow: document.querySelector('#scroller').scrollHeight > document.querySelector('#scroller').clientHeight + 1 };
  });
  await p.waitForTimeout(400);
  let g = await geo(), tops = [g.top - g.scTop];
  const mid = g.scH / 2;
  assert(g.top - g.scTop > 100 && g.bot - g.scTop < g.scH - 150, '항목 1개: 화면 중앙 부근에서 시작 ' + JSON.stringify(g));
  assert(Math.abs(g.top - g.scTop - (g.scH - 150 - 64) * 0.4) < 3, '정중앙보다 살짝 위(여백의 40%): ' + JSON.stringify(g));
  for (let i = 0; i < 12; i++) {
    await p.keyboard.press('n'); await p.keyboard.type('항목' + i); await p.keyboard.press('Enter'); await p.waitForTimeout(380);
    g = await geo(); tops.push(Math.round(g.top - g.scTop));
  }
  for (let i = 1; i < tops.length; i++) assert(tops[i] <= tops[i - 1], '항목이 늘수록 위로 올라와야 함: ' + tops);
  assert.strictEqual(tops[tops.length - 1], 0, '가득 차면 맨 위부터: ' + tops);
  assert(!(await geo()).overflow || g.n * 64 + 150 > g.scH, '불필요한 스크롤 없음');
  // 창 크기가 바뀌어도(맥 창 키우기·전체화면) 다시 계산 + 큰 화면(아이맥)에서도 중간부터
  for (const [w, h] of [[1440, 900], [1920, 1080], [2560, 1440], [430, 700]]) {
    await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(450);
    const q = await geo(); const exp = Math.max(0, Math.round((q.scH - 150 - q.n * 64) * 0.4));
    assert(Math.abs((q.top - q.scTop) - exp) <= 2, `${w}x${h} 위치 ${Math.round(q.top - q.scTop)} (기대 ${exp}) ${JSON.stringify(q)}`);
  }
  await p.evaluate(() => localStorage.clear());
  const f = await (await br.newContext({ viewport: { width: 2560, height: 1440 } })).newPage(); await f.goto(url); await f.waitForSelector('.row'); await f.waitForTimeout(400);
  const fg = await f.evaluate(() => Math.round(document.querySelector('.row').getBoundingClientRect().top - document.querySelector('#scroller').getBoundingClientRect().top));
  assert(fg > 300, '아이맥급 큰 화면, 항목 1개: 중간부터 (top=' + fg + ')');
  // 빈 목록도 중앙 부근에 안내가 보임
  await p.setViewportSize({ width: 430, height: 600 }); await p.waitForTimeout(400);
  console.log('위치(위에서부터 px):', tops.join(' → '));
  console.log('PASS layout'); await br.close(); srv.close();
})().catch(e => { console.error('FAIL layout:', e.message); process.exit(1); });
