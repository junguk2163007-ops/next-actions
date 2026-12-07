// 동기화: 두 기기(브라우저 컨텍스트)가 모의 GitHub API를 통해 서로 반영되는지 + 요청 수/바이트 계측
const { serve, mockGithub, TOKEN, launch, sleep } = require('./lib');
const assert = require('assert');
const IDLE_MS = Number(process.env.IDLE_MS || 20000);

(async () => {
  const { srv, url } = await serve(); const br = await launch(); const gh = mockGithub();
  const reqHeaderBytes = []; const errs = [];
  async function device() {
    const ctx = await br.newContext({ viewport: { width: 430, height: 800 } });
    await ctx.route('https://api.github.com/**', gh.handle);
    const p = await ctx.newPage();
    p.on('pageerror', e => errs.push(String(e)));
    p.on('request', r => { if (r.url().startsWith('https://api.github.com') && r.method() !== 'OPTIONS')
      reqHeaderBytes.push(Object.entries(r.headers()).reduce((n, [k, v]) => n + k.length + v.length + 4, 0)); });
    await p.goto(url); await p.waitForSelector('.row');
    return p;
  }
  // 화면 대신 저장된 데이터로 비교 (동기화로 문서가 바뀌면 홈 화면으로 이동할 수 있음)
  const texts = p => p.evaluate(() => { const d = JSON.parse(localStorage.getItem('next-actions-v1')); return d.lists.flatMap(l => l.items.map(x => x.t)); });
  async function connect(p) {
    await p.click('#sync'); await p.fill('#shIn', TOKEN); await p.click('#shGo');
    await p.waitForFunction(() => document.querySelector('#sync').dataset.k === 'synced', null, { timeout: 8000 });
  }
  async function until(fn, ms = 15000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Date.now() - t0; await sleep(40); } throw new Error('시간 초과'); }
  const add = async (p, s) => {
    if (!(await p.evaluate(() => document.body.classList.contains('inlist')))) { await p.click('.row'); await p.waitForTimeout(350); }
    await p.keyboard.press('n'); await p.keyboard.type(s); await p.keyboard.press('Enter'); };

  const A = await device(); await connect(A);
  await add(A, '기기A에서 추가');
  await until(() => gh.doc() && JSON.stringify(gh.doc()).includes('기기A에서 추가'));
  const B = await device(); await connect(B);
  assert((await texts(B)).includes('기기A에서 추가'), 'B가 A의 항목을 받아야 함');

  // 전파 지연 측정 (A→B, B→A) 여러 번
  const lat = [];
  for (let i = 0; i < 4; i++) {
    const [src, dst] = i % 2 ? [B, A] : [A, B];
    const label = '지연측정' + i;
    await add(src, label); const t0 = Date.now();
    await until(async () => (await texts(dst)).includes(label), 20000); lat.push(Date.now() - t0);
  }
  console.log('전파 지연(ms):', lat.join(', '), '· 평균', Math.round(lat.reduce((a, b) => a + b) / lat.length));

  // 동시 편집: 양쪽에서 거의 동시에 새 항목 → 둘 다 남아야 함
  await Promise.all([add(A, '동시A'), add(B, '동시B')]);
  await until(async () => { const a = await texts(A), b = await texts(B); return ['동시A', '동시B'].every(x => a.includes(x) && b.includes(x)); }, 25000);

  // 유휴 요청량 계측
  await sleep(3000);
  const s0 = JSON.parse(JSON.stringify(gh.st.stats)), h0 = reqHeaderBytes.length; await sleep(IDLE_MS);
  const s1 = gh.st.stats, n304 = s1.get304 - s0.get304, n200 = s1.get200 - s0.get200;
  const sec = IDLE_MS / 1000;
  console.log(`유휴 ${sec}초(기기 2대): GET 304 ${n304}회, GET 200 ${n200}회, 요청당 헤더 평균 ${Math.round(reqHeaderBytes.slice(h0).reduce((a, b) => a + b, 0) / Math.max(1, reqHeaderBytes.length - h0))}B`);
  console.log(`기기 1대 기준 분당 요청: ${(n304 + n200) / 2 * 60 / sec | 0}회`);
  console.log('누적 통계:', JSON.stringify(s1));
  assert.deepStrictEqual(errs, [], '페이지 오류');
  const final = gh.doc(); assert(final.lists[0].items.length >= 7, '최종 문서에 항목 보존');
  console.log('PASS sync'); await br.close(); srv.close();
})().catch(e => { console.error('FAIL sync:', e.message); process.exit(1); });
