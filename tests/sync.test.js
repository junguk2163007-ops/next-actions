// 동기화: 두 기기(브라우저 컨텍스트)가 모의 GitHub API를 통해 서로 반영되는지 + 요청 수/바이트 계측
const { serve, mockGithub, TOKEN, launch, sleep } = require('./lib');
const assert = require('assert');
const IDLE_MS = Number(process.env.IDLE_MS || 15000);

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
  let step = '';
  async function until(fn, ms = 15000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Date.now() - t0; await sleep(40); } throw new Error('시간 초과 @' + step + ' | A=' + JSON.stringify(await texts(A)) + ' | B=' + JSON.stringify(await texts(B)) + ' | 서버=' + JSON.stringify(gh.doc() && gh.doc().lists.flatMap(l => l.items.map(x => x.t)))); }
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
    const label = '지연측정' + i; step = label;
    await add(src, label); const t0 = Date.now();
    await until(async () => (await texts(dst)).includes(label), 20000); lat.push(Date.now() - t0);
  }
  console.log('전파 지연(ms):', lat.join(', '), '· 평균', Math.round(lat.reduce((a, b) => a + b) / lat.length));

  // 동시 편집: 양쪽에서 거의 동시에 새 항목 → 둘 다 남아야 함
  step = '동시편집'; await Promise.all([add(A, '동시A'), add(B, '동시B')]);
  await until(async () => { const a = await texts(A), b = await texts(B); return ['동시A', '동시B'].every(x => a.includes(x) && b.includes(x)); }, 25000);

  // 요청량 계측: 활동 직후(1초 간격) / 2분 경과(2.5초) / 10분 경과(6초) 세 단계, 기기 2대 합산 → 1대 기준으로 환산
  const RESP304 = 1315;   // 실제 GitHub 304 응답 헤더 크기(curl 실측, HTTP/1.1 비압축). HTTP/2 헤더 압축 시 더 작아짐
  const phases = [['활동 직후', 0], ['2분 경과', 130000], ['10분 경과', 600000]];
  const rep = [];
  for (const [name, age] of phases) {
    if (age) for (const p of [A, B]) await p.evaluate(ms => window.__na.age(ms), age);
    await sleep(2500);                                   // 새 간격으로 자리 잡을 시간
    const s0 = JSON.parse(JSON.stringify(gh.st.stats)), h0 = reqHeaderBytes.length; await sleep(IDLE_MS);
    const s1 = gh.st.stats, n = (s1.get304 - s0.get304) + (s1.get200 - s0.get200), hb = reqHeaderBytes.slice(h0);
    const perMin = n / 2 * 60 / (IDLE_MS / 1000), reqB = hb.reduce((a, b) => a + b, 0) / Math.max(1, hb.length);
    const mbHour = perMin * 60 * (reqB + RESP304) / 1e6;
    rep.push({ name, perMin, mbHour });
    console.log(`${name.padEnd(6)} 기기 1대: 분당 ${perMin.toFixed(0)}회 · 요청 헤더 ${reqB.toFixed(0)}B + 응답 ${RESP304}B → 최대 ${mbHour.toFixed(2)} MB/시간 (화면 켜져 있을 때만)`);
  }
  assert(rep[0].perMin > rep[1].perMin && rep[1].perMin > rep[2].perMin, '폴링이 점점 느려져야 함');
  console.log('누적 통계:', JSON.stringify(gh.st.stats));
  assert.deepStrictEqual(errs, [], '페이지 오류');
  const final = gh.doc(); assert(final.lists.filter(l => l.name === '지금').reduce((n, l) => n + l.items.length, 0) >= 7, '최종 문서에 항목 보존: ' + JSON.stringify(final.lists.map(l => [l.name, l.items.length])));
  assert.strictEqual(final.lists.filter(l => /^\d{6}\.[일월화수목금토]$/.test(l.name)).length, 7, '두 기기가 각자 만든 7일치 날짜 목록이 겹치지 않고 7개로 합쳐짐: ' + final.lists.map(l => l.name));
  console.log('PASS sync'); await br.close(); srv.close();
})().catch(e => { console.error('FAIL sync:', e.message); process.exit(1); });
