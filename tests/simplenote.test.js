// Simplenote 공개 링크 → Tempo 반영 스크립트: 모의 메모 서버 + 모의 GitHub 로 실제 실행 (반영 규칙·충돌·로그에 내용 없음)
const http = require('http'), { spawnSync, spawn } = require('child_process'), path = require('path'), assert = require('assert');
const SCRIPT = path.join(__dirname, '..', 'tools', 'simplenote-pull.js');
const { parseSections, noteLines } = require(SCRIPT);
const KEY = '261211', TOM = '261212';
let noteHtml = '';
const span = (c, t, ind = '') => `${ind}<span class="task-list-item-${c ? 'checked' : 'unchecked'}"></span> ${t}<br>\n`;
const mkNote = ({ today, tomorrow = '', extra = '' }) => `<html><body><div class="note note-detail-markdown">🎯 Timelog<br>\n` + span(0, '261001.목 어제 구간') + span(0, '어제 할 일', '    ') + span(0, KEY + '.금 연차1') + today + span(0, TOM + '.토 당직') + tomorrow + extra + `<br>\n💡Schedule<br>\n` + span(0, '270202.화 시험') + `</div><div>Published with Simplenote</div></body></html>`;
const files = {};   // path -> {sha, content}
let shaN = 1, putConflict = 0; const puts = [];
const srv = http.createServer((q, r) => {
  let b = ''; q.on('data', c => b += c); q.on('end', () => {
    if (q.url === '/note') { r.writeHead(200, { 'content-type': 'text/html' }); return r.end(noteHtml); }
    const m = q.url.match(/\/contents\/(.+)$/); if (!m) { r.writeHead(404); return r.end('{}'); }
    const f = files[m[1]];
    if (q.method === 'GET') { if (!f) { r.writeHead(404); return r.end('{}'); } r.writeHead(200); return r.end(JSON.stringify({ sha: f.sha, content: Buffer.from(f.content).toString('base64') })); }
    const j = JSON.parse(b); puts.push(m[1]);
    if (putConflict > 0 && m[1] === 'next-actions.json') { putConflict--; files[m[1]].sha = 's' + shaN++; r.writeHead(409); return r.end('{}'); }
    if (f && j.sha !== f.sha) { r.writeHead(409); return r.end('{}'); }
    files[m[1]] = { sha: 's' + shaN++, content: Buffer.from(j.content, 'base64').toString('utf8') }; r.writeHead(200); r.end(JSON.stringify({ content: {} }));
  });
});
const run = (env = {}) => new Promise(res => { const c = spawn('node', [SCRIPT], { env: { ...process.env, SIMPLENOTE_URL: base + '/note', DATA_TOKEN: 'FAKE_TOKEN_VALUE', GITHUB_API: base, TODAY_KEY: KEY, ...env } }); let o = ''; c.stdout.on('data', d => o += d); c.stderr.on('data', d => o += d); c.on('close', code => res({ code, out: o })); });
const doc = () => JSON.parse(files['next-actions.json'].content);
let base;
(async () => {
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); base = 'http://127.0.0.1:' + srv.address().port;
  // 파서
  const secs = parseSections(noteLines(mkNote({ today: span(0, '19:00 짬뽕', '    ') + span(1, '전구', '    ') + '    ✅교육자료<br>\n' })));
  assert.deepStrictEqual(secs.map(s => s.key), ['261001', KEY, TOM, '270202'], '구간 나누기: ' + secs.map(s => s.key));
  assert.deepStrictEqual(secs[2].items, [], '💡 줄에서 구간이 끝나 내일 구간에 일정 줄이 섞이지 않음');
  assert.deepStrictEqual(secs[1].items, [{ t: '19:00 짬뽕', d: false }, { t: '전구', d: true }, { t: '교육자료', d: true }]);
  // 설정 없으면 아무것도 안 함
  let r = await run({ SIMPLENOTE_URL: '', DATA_TOKEN: '' }); assert.strictEqual(r.code, 0); assert(/건너뜀/.test(r.out)); assert.strictEqual(puts.length, 0);

  // 1) 첫 실행: 오늘 구간 + 내일 구간을 Tempo 데이터에 만든다
  noteHtml = mkNote({ today: span(0, '19:00 짬뽕', '    ') + span(1, '전구', '    ') + '    ✅교육자료<br>\n', tomorrow: span(0, '내일 일', '    ') });
  files['next-actions.json'] = { sha: 's0', content: JSON.stringify({ rev: 5, lists: [{ id: 'x1', name: '지금', items: [{ id: 'i1', t: '기존 항목', d: false }] }] }) };
  r = await run(); assert.strictEqual(r.code, 0, r.out);
  let d = doc(); const L = d.lists.find(l => l.name.startsWith(KEY)), T = d.lists.find(l => l.name.startsWith(TOM));
  assert(L && L.name === KEY + '.금 연차1' && L.id === 'd' + KEY, '오늘 목록: ' + JSON.stringify(d.lists.map(l => l.name)));
  assert.deepStrictEqual(L.items.map(x => (x.d ? '✓' : '') + x.t), ['19:00 짬뽕', '✓전구', '✓교육자료']);
  assert(T && T.items[0].t === '내일 일', '내일 구간'); assert(d.rev > 5 && d.lists.find(l => l.name === '지금').items.length === 1, '다른 목록은 그대로');
  // 로그에는 내용·토큰·주소가 없다 (공개 저장소 로그 보호)
  assert(!/짬뽕|전구|교육자료|FAKE_TOKEN|127\.0\.0\.1|내일 일/.test(r.out), '로그에 내용이 없어야 함: ' + r.out);

  // 1b) 오늘부터 7일(오늘+6일) 안의 구간만: 261217(+6일)은 반영, 261218(+7일)·지난 날짜(261001)는 반영 안 함
  noteHtml = mkNote({ today: span(0, '19:00 짬뽕', '    ') + span(1, '전구', '    ') + '    ✅교육자료<br>\n', tomorrow: span(0, '내일 일', '    '), extra: span(0, '261217.목 먼 날', '') + span(0, '여섯째 날 일', '    ') + span(0, '261218.금 너무 먼 날', '') + span(0, '일곱째 날 일', '    ') });
  r = await run(); d = doc();
  assert(d.lists.some(l => l.name.startsWith('261217') && l.items[0].t === '여섯째 날 일'), '오늘+6일 구간 반영: ' + d.lists.map(l => l.name));
  assert(!d.lists.some(l => l.name.startsWith('261218') || l.name.startsWith('261001')), '7일 밖·지난 날짜는 반영 안 함');
  // 2) 바뀐 게 없으면 쓰지 않는다
  puts.length = 0; r = await run(); assert.strictEqual(r.code, 0); assert.strictEqual(puts.length, 0, '변경 없으면 PUT 없음: ' + puts);

  // 3) Tempo 에서 한 변경은 되돌리지 않는다 (완료 처리 / 삭제)
  d = doc(); const L2 = d.lists.find(l => l.name.startsWith(KEY));
  L2.items.find(x => x.t === '19:00 짬뽕').d = true;                                   // Tempo 에서 완료
  L2.items.splice(L2.items.findIndex(x => x.t === '전구'), 1);                            // Tempo 에서 삭제
  files['next-actions.json'] = { sha: 's' + shaN++, content: JSON.stringify(d) };
  puts.length = 0; r = await run(); d = doc(); const L3 = d.lists.find(l => l.name.startsWith(KEY));
  assert(L3.items.find(x => x.t === '19:00 짬뽕').d, 'Tempo 에서 한 완료는 유지'); assert(!L3.items.some(x => x.t === '전구'), 'Tempo 에서 지운 항목은 되살리지 않음'); assert.strictEqual(puts.length, 0);

  // 3b) 메모에서 완료된 항목은 Tempo 에서 미완료여도 완료로 맞춘다
  d = doc(); d.lists.find(l => l.name.startsWith(KEY)).items.find(x => x.t === '교육자료').d = false;
  files['next-actions.json'] = { sha: 's' + shaN++, content: JSON.stringify(d) };
  await run(); d = doc(); assert(d.lists.find(l => l.name.startsWith(KEY)).items.find(x => x.t === '교육자료').d, '메모에서 완료한 건 Tempo 도 완료');

  // 4) 메모에서 바뀐 것은 반영: 새 줄 추가 + 완료 표시 변경(이전에 메모에서 미완료였던 항목이 완료로)
  noteHtml = mkNote({ today: span(1, '19:00 짬뽕', '    ') + span(1, '전구', '    ') + '    ✅교육자료<br>\n' + span(0, '새로 적은 일', '    '), tomorrow: span(0, '내일 일', '    ') });
  r = await run(); d = doc(); const L4 = d.lists.find(l => l.name.startsWith(KEY));
  assert(L4.items.some(x => x.t === '새로 적은 일' && !x.d), '메모에 새로 적은 줄이 추가됨'); assert(!L4.items.some(x => x.t === '전구'), '지운 항목은 그대로 없음');
  assert.strictEqual(L4.items.filter(x => x.t === '19:00 짬뽕').length, 1, '중복 없음');
  // 메모에서 완료 취소 → Tempo 도 미완료 (메모에서 바뀐 경우)
  noteHtml = mkNote({ today: span(0, '19:00 짬뽕', '    ') + span(1, '전구', '    ') + '    ✅교육자료<br>\n' + span(0, '새로 적은 일', '    '), tomorrow: span(0, '내일 일', '    ') });
  await run(); d = doc(); assert(!d.lists.find(l => l.name.startsWith(KEY)).items.find(x => x.t === '19:00 짬뽕').d, '메모에서 완료를 취소하면 반영');

  // 4b) 메모에서 글을 조금 고쳐도 새 항목을 만들지 않고 같은 항목의 글만 고침 (앞 글자가 비슷하면 같은 일 · 시각 수정도 같은 일)
  d = doc(); const nBefore = d.lists.find(l => l.name.startsWith(KEY)).items.length;
  noteHtml = mkNote({ today: span(0, '20:00 짬뽕', '    ') + span(1, '전구', '    ') + '    ✅교육자료<br>\n' + span(0, '새로 적은 일 수정함', '    '), tomorrow: span(0, '내일 일', '    ') });
  await run(); d = doc(); const L5 = d.lists.find(l => l.name.startsWith(KEY));
  assert.strictEqual(L5.items.length, nBefore, '고친 줄이 새 항목으로 늘어나지 않음: ' + L5.items.map(x => x.t));
  assert(L5.items.some(x => x.t === '20:00 짬뽕') && !L5.items.some(x => x.t === '19:00 짬뽕'), '시각만 고친 줄은 같은 항목의 글만 바뀜');
  assert(L5.items.some(x => x.t === '새로 적은 일 수정함') && !L5.items.some(x => x.t === '새로 적은 일'), '뒤를 덧붙여 고친 줄도 같은 항목');
  // Tempo 에서 고친 글은 메모가 그대로면 유지하고, 새 항목도 만들지 않음
  d = doc(); d.lists.find(l => l.name.startsWith(KEY)).items.find(x => x.t === '교육자료').t = '교육자료 초안';
  files['next-actions.json'] = { sha: 's' + shaN++, content: JSON.stringify(d) };
  await run(); d = doc(); const L6 = d.lists.find(l => l.name.startsWith(KEY));
  assert(L6.items.some(x => x.t === '교육자료 초안') && !L6.items.some(x => x.t === '교육자료') && L6.items.length === nBefore, 'Tempo 에서 고친 글 유지 · 중복 없음');
  // 앞이 전혀 다르면 다른 일 (새 항목)
  noteHtml = mkNote({ today: span(0, '20:00 짬뽕', '    ') + span(1, '전구', '    ') + '    ✅교육자료<br>\n' + span(0, '새로 적은 일 수정함', '    ') + span(0, '완전히 다른 할 일', '    '), tomorrow: span(0, '내일 일', '    ') });
  await run(); d = doc(); assert.strictEqual(d.lists.find(l => l.name.startsWith(KEY)).items.length, nBefore + 1, '다른 글은 새 항목');

  // 5) 앱이 같은 순간에 저장해 충돌(409)해도 다시 읽고 재시도
  noteHtml = mkNote({ today: span(0, '충돌 테스트 줄', '    ') + span(0, '19:00 짬뽕', '    '), tomorrow: '' }); putConflict = 2;
  r = await run(); assert.strictEqual(r.code, 0, r.out); assert(doc().lists.find(l => l.name.startsWith(KEY)).items.some(x => x.t === '충돌 테스트 줄'), '충돌 후 재시도로 반영');
  // 6) 날짜 구간이 없으면 조용히 끝
  noteHtml = mkNote({ today: '' }).replace(KEY + '.금', '000000.금'); puts.length = 0; r = await run({ DAYS_AHEAD: '0' }); assert.strictEqual(r.code, 0); assert.strictEqual(puts.length, 0);
  // 7) 메모 페이지 오류는 실패로 알림
  noteHtml = '<html>없음</html>'; r = await run(); assert.notStrictEqual(r.code, 0);
  srv.close(); console.log('PASS simplenote');
})().catch(e => { console.error('FAIL simplenote:', e.message); process.exit(1); });
