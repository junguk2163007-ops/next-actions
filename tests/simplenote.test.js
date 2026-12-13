// Simplenote 공개 링크 → Tempo 반영 스크립트: 모의 메모 서버 + 모의 GitHub 로 실제 실행 (반영 규칙·충돌·로그에 내용 없음)
const http = require('http'), { spawnSync, spawn } = require('child_process'), path = require('path'), assert = require('assert');
const SCRIPT = path.join(__dirname, '..', 'tools', 'simplenote-pull.js');
const { parseSections, noteLines } = require(SCRIPT);
const KEY = '261211';   // 오늘 (TODAY_KEY) · 최근 일주일 = 261205 ~ 261211
let noteHtml = '';
const span = (c, t, ind = '') => `${ind}<span class="task-list-item-${c ? 'checked' : 'unchecked'}"></span> ${t}<br>\n`;
const sec = (key, title, items = '') => span(0, key + '.' + title) + items;
const mkNote = secs => `<html><body><div class="note note-detail-markdown">🎯 Timelog<br>\n${secs}<br>\n💡Schedule<br>\n` + span(0, '261001.목 시험 일정') + `</div></body></html>`;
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
  const IND = '    ';
  const note1 = () => mkNote(
    sec('261204', '금 너무 오래전', span(0, '일주일 밖 일', IND)) +
    sec('261207', '월 당직', span(0, '차단기 점검 일지', IND) + span(1, '끝낸 일 A', IND)) +
    sec('261210', '목 비번', span(0, '다이소 전구사기', IND) + '    ✅끝낸 일 B<br>\n' + span(0, '엄마에게 전화', IND)) +
    sec('261211', '금 연차1', span(0, '19:00 미니랑 짬뽕먹기', IND) + span(0, '다이소 전구사기', IND) + span(1, '경험치 로그 저장', IND)) +
    sec('261212', '토 당직', span(0, '내일 일', IND)));
  // 파서
  const secs = parseSections(noteLines(note1()));
  assert.deepStrictEqual(secs.map(s => s.key), ['261204', '261207', '261210', '261211', '261212', '261001'], '구간 나누기: ' + secs.map(s => s.key));
  assert.deepStrictEqual(secs[2].items, [{ t: '다이소 전구사기', d: false }, { t: '끝낸 일 B', d: true }, { t: '엄마에게 전화', d: false }]);
  assert.deepStrictEqual(secs[5].items, [], '💡 줄에서 구간이 끝나 일정 줄이 섞이지 않음');
  // 설정 없으면 아무것도 안 함
  let r = await run({ SIMPLENOTE_URL: '', DATA_TOKEN: '' }); assert.strictEqual(r.code, 0); assert(/건너뜀/.test(r.out)); assert.strictEqual(puts.length, 0);

  // 1) 첫 실행: 최근 일주일 구간의 안 끝낸 할 일만 '지금' 목록에, 오래된 날부터. 날짜 목록은 만들지 않는다
  noteHtml = note1();
  files['next-actions.json'] = { sha: 's0', content: JSON.stringify({ rev: 5, lists: [{ id: 'x0', name: '장보기', items: [] }, { id: 'x1', name: '지금', items: [{ id: 'i1', t: '기존 항목', d: false }, { id: 'i2', t: '이미 끝냄', d: true }] }] }) };
  r = await run(); assert.strictEqual(r.code, 0, r.out);
  let d = doc(); const N = () => d.lists.find(l => l.name === '지금').items.map(x => (x.d ? '✓' : '') + x.t);
  assert.deepStrictEqual(N(), ['기존 항목', '차단기 점검 일지', '다이소 전구사기', '엄마에게 전화', '19:00 미니랑 짬뽕먹기', '✓이미 끝냄'], '안 끝낸 일만 · 날짜순 · 중복(다이소 전구사기) 한 번 · 완료 아래로: ' + N());
  assert(!d.lists.some(l => /^\d{6}\./.test(l.name)) && d.lists.length === 2, '날짜 목록을 만들지 않음 · 다른 목록 그대로: ' + d.lists.map(l => l.name));
  assert(d.rev > 5, 'rev 증가');
  assert(!/차단기|전구|짬뽕|엄마|FAKE_TOKEN|127\.0\.0\.1/.test(r.out), '로그에 내용이 없어야 함: ' + r.out);

  // 1b) 같은 구간 안의 비슷한 두 줄은 서로 합쳐지지 않고 각각 항목이 된다 (앞 글자가 비슷해도)
  noteHtml = mkNote(sec('261211', '금 연차1', span(0, '이틀 전 못 끝낸 일', IND) + span(1, '이틀 전 끝낸 일', IND) + span(0, '19:00 미니랑 짬뽕먹기', IND)));
  await run(); d = doc(); assert(N().includes('이틀 전 못 끝낸 일') && !N().some(t => /끝낸 일$/.test(t) && !/못/.test(t)), '새로 만든 항목이 다음 줄에 덮어써지지 않음: ' + N());
  d = doc(); d.lists.find(l => l.name === '지금').items = d.lists.find(l => l.name === '지금').items.filter(x => !/이틀/.test(x.t));
  files['next-actions.json'] = { sha: 's' + shaN++, content: JSON.stringify(d) }; noteHtml = note1(); await run();   // 되돌려 놓고 계속

  // 2) 바뀐 게 없으면 쓰지 않는다
  puts.length = 0; r = await run(); assert.strictEqual(r.code, 0); assert.strictEqual(puts.length, 0, '변경 없으면 PUT 없음: ' + puts);

  // 3) Tempo 에서 한 변경은 되돌리지 않는다 (완료 처리 / 삭제 / 이름)
  d = doc(); const L = d.lists.find(l => l.name === '지금');
  L.items.find(x => x.t === '엄마에게 전화').d = true;                                   // Tempo 에서 완료
  L.items.splice(L.items.findIndex(x => x.t === '차단기 점검 일지'), 1);                    // Tempo 에서 삭제
  files['next-actions.json'] = { sha: 's' + shaN++, content: JSON.stringify(d) };
  puts.length = 0; r = await run(); d = doc();
  assert(d.lists.find(l => l.name === '지금').items.find(x => x.t === '엄마에게 전화').d, 'Tempo 에서 한 완료는 유지'); assert(!N().some(t => /차단기/.test(t)), 'Tempo 에서 지운 항목은 되살리지 않음'); assert.strictEqual(puts.length, 0);

  // 4) 메모에서 바뀐 것: 새 줄 추가 · 안 끝낸 줄이 완료로 · 글을 조금 고쳐도 같은 항목 · 완전히 다른 글은 새 항목
  noteHtml = mkNote(
    sec('261210', '목 비번', span(0, '다이소 전구사기', IND) + span(1, '엄마에게 전화', IND)) +
    sec('261211', '금 연차1', span(1, '19:00 미니랑 짬뽕먹기', IND) + span(0, '새로 적은 일', IND) + span(0, '완전히 다른 할 일', IND)));
  d = doc(); const nBefore = d.lists.find(l => l.name === '지금').items.length;
  r = await run(); d = doc();
  assert(d.lists.find(l => l.name === '지금').items.find(x => x.t === '19:00 미니랑 짬뽕먹기').d, '메모에서 끝낸 일은 Tempo 도 완료');
  assert(N().includes('새로 적은 일') && N().includes('완전히 다른 할 일'), '새 줄 추가: ' + N()); assert.strictEqual(d.lists.find(l => l.name === '지금').items.length, nBefore + 2);
  noteHtml = mkNote(sec('261211', '금 연차1', span(1, '20:00 미니랑 짬뽕먹기', IND) + span(0, '새로 적은 일 수정함', IND) + span(0, '다이소 전구 사기', IND) + span(0, '완전히 다른 할 일', IND)));
  await run(); d = doc();
  assert.strictEqual(d.lists.find(l => l.name === '지금').items.length, nBefore + 2, '고친 줄이 새 항목으로 늘어나지 않음: ' + N());
  assert(N().includes('✓20:00 미니랑 짬뽕먹기') && N().includes('새로 적은 일 수정함') && N().includes('다이소 전구 사기'), '글만 고쳐짐: ' + N());
  // Tempo 에서 고친 글은 메모가 그대로면 유지하고, 새 항목도 만들지 않음
  d = doc(); d.lists.find(l => l.name === '지금').items.find(x => x.t === '완전히 다른 할 일').t = '완전히 다른 할 일 (내가 고침)';
  files['next-actions.json'] = { sha: 's' + shaN++, content: JSON.stringify(d) };
  await run(); d = doc(); assert(N().includes('완전히 다른 할 일 (내가 고침)') && d.lists.find(l => l.name === '지금').items.length === nBefore + 2, 'Tempo 에서 고친 글 유지 · 중복 없음: ' + N());

  // 5) 앱이 같은 순간에 저장해 충돌(409)해도 다시 읽고 재시도
  noteHtml = mkNote(sec('261211', '금 연차1', span(0, '충돌 테스트 줄', IND))); putConflict = 2;
  r = await run(); assert.strictEqual(r.code, 0, r.out); d = doc(); assert(N().includes('충돌 테스트 줄'), '충돌 후 재시도로 반영');
  // 6) 일주일 안에 날짜 구간이 없으면 조용히 끝
  noteHtml = mkNote(sec('250101', '수 옛날', span(0, '옛날 일', IND))); puts.length = 0; r = await run(); assert.strictEqual(r.code, 0); assert.strictEqual(puts.length, 0);
  // 7) '지금' 목록이 없으면 날짜 아닌 첫 목록에, 목록이 하나도 없으면 '지금' 을 만든다 · DEST_LIST 로 지정 가능
  noteHtml = mkNote(sec('261211', '금 연차1', span(0, '목록 확인 일', IND)));
  files['next-actions.json'] = { sha: 's' + shaN++, content: JSON.stringify({ rev: 9, lists: [{ id: 'd261211', name: '261211.금 예전 날짜 목록', items: [] }, { id: 'q', name: '업무', items: [] }, { id: 'w', name: '개인', items: [] }] }) };
  await run({ DEST_LIST: '개인' }); d = doc(); assert(d.lists.find(l => l.name === '개인').items.some(x => x.t === '목록 확인 일'), 'DEST_LIST 로 지정한 목록에 들어감');
  files['next-actions.json'] = { sha: 's' + shaN++, content: JSON.stringify({ rev: 9, lists: [{ id: 'd261211', name: '261211.금 예전 날짜 목록', items: [] }, { id: 'q', name: '업무', items: [] }] }) };
  files['simplenote-state.json'] = { sha: 's' + shaN++, content: JSON.stringify({ v: 2, sections: {} }) };
  await run(); d = doc(); assert(d.lists.find(l => l.name === '업무').items.some(x => x.t === '목록 확인 일') && d.lists.find(l => l.name.startsWith('261211')).items.length === 0, "'지금' 이 없으면 날짜 아닌 첫 목록 · 옛 날짜 목록은 건드리지 않음");
  files['next-actions.json'] = { sha: 's' + shaN++, content: JSON.stringify({ rev: 9, lists: [] }) };
  files['simplenote-state.json'] = { sha: 's' + shaN++, content: JSON.stringify({ v: 2, sections: {} }) };
  await run(); d = doc(); assert(d.lists.length === 1 && d.lists[0].name === '지금' && d.lists[0].items[0].t === '목록 확인 일', "목록이 없으면 '지금' 을 만듦");
  // 8) 날짜 목록 시절의 예전 상태 파일은 버리고 새로 시작 (그때 본 줄도 이번에 가져옴)
  files['next-actions.json'] = { sha: 's' + shaN++, content: JSON.stringify({ rev: 9, lists: [{ id: 'x1', name: '지금', items: [] }] }) };
  files['simplenote-state.json'] = { sha: 's' + shaN++, content: JSON.stringify({ sections: { 261211: [{ t: '목록 확인 일', d: false }] } }) };
  await run(); d = doc(); assert(d.lists[0].items.some(x => x.t === '목록 확인 일'), '예전 상태는 무시하고 가져옴');
  // 9) 메모 페이지 오류는 실패로 알림
  noteHtml = '<html>없음</html>'; r = await run(); assert.notStrictEqual(r.code, 0);
  srv.close(); console.log('PASS simplenote');
})().catch(e => { console.error('FAIL simplenote:', e.message); process.exit(1); });
