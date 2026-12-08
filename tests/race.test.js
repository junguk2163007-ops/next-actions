// 회귀 테스트: 두 기기가 같은 순간에 각자 항목을 추가해도 양쪽·서버 모두 둘 다 남아야 한다
// (과거 버그: 같은 밀리초에 저장하면 rev가 같아 병합을 건너뛰고 한쪽이 덮어써짐)
const { serve, mockGithub, TOKEN, launch, sleep } = require('./lib');
(async () => {
  const { srv, url } = await serve(); const br = await launch(); const gh = mockGithub();
  const log = [];
  async function device(name) {
    const ctx = await br.newContext({ viewport: { width: 430, height: 800 } });
    await ctx.route('https://api.github.com/**', async route => {
      const r = route.request();
      if (/\/contents\//.test(r.url()) && r.method() !== 'OPTIONS') {
        const t = Date.now() % 100000; let extra = '';
        if (r.method() === 'PUT') { const b = JSON.parse(r.postData()); const d = JSON.parse(Buffer.from(b.content, 'base64').toString()); extra = ` sha=${(b.sha || '').slice(0, 6)} rev=${d.rev % 100000} items=${d.lists.flatMap(l => l.items.map(x => x.t)).filter(x => /동시/.test(x)).join('+')}`; }
        log.push(`${t} ${name} ${r.method()}${extra} (서버sha=${(gh.st.sha || '').slice(0, 6)})`);
      }
      return gh.handle(route);
    });
    const p = await ctx.newPage(); await p.goto(url); await p.waitForSelector('.row'); return p;
  }
  const add = async (p, s) => {
    if (!(await p.evaluate(() => document.body.classList.contains('inlist')))) { await p.click('.row'); await p.waitForTimeout(350); }
    await p.keyboard.press('n'); await p.keyboard.type(s); await p.keyboard.press('Enter');
  };
  const items = p => p.evaluate(() => JSON.parse(localStorage.getItem('next-actions-v1')).lists.flatMap(l => l.items.map(x => x.t)).filter(x => /동시/.test(x)));
  const A = await device('A'); const B = await device('B');
  for (const p of [A, B]) { await p.click('#sync'); await p.fill('#shIn', TOKEN); await p.click('#shGo'); await p.waitForFunction(() => document.querySelector('#sync').dataset.k === 'synced'); }
  let bad = 0;
  for (let round = 0; round < 8; round++) {
    log.length = 0;
    const la = '동시A' + round, lb = '동시B' + round;
    await Promise.all([add(A, la), add(B, lb)]);
    await sleep(4500);
    const a = await items(A), b = await items(B), s = gh.doc().lists.flatMap(l => l.items.map(x => x.t)).filter(x => /동시/.test(x));
    const ok = [la, lb].every(x => a.includes(x) && b.includes(x) && s.includes(x));
    if (!ok) { bad++; console.log(`--- 라운드 ${round} 실패\nA:${a}\nB:${b}\n서버:${s}\n` + log.join('\n')); }
  }
  console.log(bad ? 'FAIL race: 실패 라운드 ' + bad + '/8' : 'PASS race (8회 동시 편집)');
  await br.close(); srv.close(); process.exit(bad ? 1 : 0);
})();
