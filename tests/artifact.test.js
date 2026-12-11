// 아티팩트 파생본: 변환 스크립트 결과가 claude.use('db'/'user') 모의 환경에서 동작하는지
const { execFileSync } = require('child_process');
const fs = require('fs'), path = require('path'), http = require('http'), assert = require('assert');
const { launch, ROOT, sleep } = require('./lib');
const out = path.join(ROOT, 'dist', 'artifact.html');
execFileSync('python3', [path.join(ROOT, 'tools', 'make-artifact.py'), out], { stdio: 'inherit' });
const html = fs.readFileSync(out, 'utf8');
assert(!/rel="manifest"|serviceWorker\.register|register\('sw\.js'\)/.test(html), '아티팩트에 manifest/SW 등록이 남음');

const MOCK = `(function(){
  var store={}, subs=[];
  function snap(){return {exists:store.todo!=null,data:function(){return JSON.parse(store.todo)},metadata:{hasPendingWrites:false,fromCache:false}}}
  window.__store=store;
  window.claude={use:function(n){
    if(n==='user') return Promise.resolve({id:function(){return Promise.resolve('u1')}});
    return Promise.resolve({collection:function(){return {doc:function(){return {
      set:function(o){store.todo=JSON.stringify(o);setTimeout(function(){subs.forEach(function(f){f(snap())})},0);return Promise.resolve()},
      onSnapshot:function(f,e){subs.push(f);setTimeout(function(){f(snap())},20);}
    }}}}});
  }};
})();`;

(async () => {
  const srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(html.replace('<script>', '<script>' + MOCK + '\n</script><script>')); })
    .listen(0, '127.0.0.1');
  await sleep(100);
  const br = await launch(); const p = await (await br.newContext({ viewport: { width: 430, height: 800 } })).newPage(); const errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  await p.goto('http://127.0.0.1:' + srv.address().port + '/'); await p.waitForSelector('.row');
  await p.waitForFunction(() => document.querySelector('#sync').dataset.k === 'synced', null, { timeout: 5000 });
  await p.keyboard.press('n'); await p.keyboard.type('아티팩트 항목'); await p.keyboard.press('Enter');
  await p.waitForFunction(() => window.__store.todo && window.__store.todo.includes('아티팩트 항목'), null, { timeout: 5000 });
  await p.click('#sync'); await sleep(200);
  const vis = await p.evaluate(() => ({ on: document.querySelector('#sheet').classList.contains('on'), off: getComputedStyle(document.querySelector('#shOff')).display, art: getComputedStyle(document.querySelector('#shArt')).display, onBlock: getComputedStyle(document.querySelector('#shOn')).display }));
  assert(vis.on && vis.art === 'flex' && (vis.off === 'none') && (vis.onBlock === 'none'), '아티팩트에서는 GitHub 연결 UI 없이 계정 동기화 안내만: ' + JSON.stringify(vis));
  assert.deepStrictEqual(errs, [], '페이지 오류');
  console.log('PASS artifact'); await br.close(); srv.close();
})().catch(e => { console.error('FAIL artifact:', e.message); process.exit(1); });
