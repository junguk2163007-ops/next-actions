// 완료한 일 정리·보관 스크립트: 모의 GitHub 로 실제 실행 (하루 1번 · 보관이 먼저 · 중복 없음 · 새벽 4시 경계 · 로그에 내용 없음)
const http = require('http'), { spawn } = require('child_process'), path = require('path'), assert = require('assert');
const SCRIPT = path.join(__dirname, '..', 'tools', 'archive-done.js');
const { dayKey, monthOf } = require(SCRIPT);
const files = {}; let shaN = 1, docConflict = 0, archiveFail = false; const puts = [];
const srv = http.createServer((q, r) => {
  let b = ''; q.on('data', c => b += c); q.on('end', () => {
    const m = q.url.match(/\/contents\/(.+)$/); if (!m) { r.writeHead(404); return r.end('{}'); }
    const f = files[m[1]];
    if (q.method === 'GET') { if (!f) { r.writeHead(404); return r.end('{}'); } r.writeHead(200); return r.end(JSON.stringify({ sha: f.sha, content: Buffer.from(f.content).toString('base64') })); }
    const j = JSON.parse(b); puts.push(m[1]);
    if (archiveFail && /^archive\//.test(m[1])) { r.writeHead(500); return r.end('{}'); }
    if (docConflict > 0 && m[1] === 'next-actions.json') { docConflict--; files[m[1]].sha = 's' + shaN++; r.writeHead(409); return r.end('{}'); }
    if (f && j.sha !== f.sha) { r.writeHead(409); return r.end('{}'); }
    files[m[1]] = { sha: 's' + shaN++, content: Buffer.from(j.content, 'base64').toString('utf8') }; r.writeHead(200); r.end(JSON.stringify({ content: {} }));
  });
});
let base;
const run = (env = {}) => new Promise(res => { const c = spawn('node', [SCRIPT], { env: { ...process.env, DATA_TOKEN: 'FAKE_TOKEN_VALUE', GITHUB_API: base, ...env } }); let o = ''; c.stdout.on('data', d => o += d); c.stderr.on('data', d => o += d); c.on('close', code => res({ code, out: o })); });
const doc = () => JSON.parse(files['next-actions.json'].content), arc = m => JSON.parse(files['archive/' + m + '.json'].content), st = () => JSON.parse(files['archive-state.json'].content);
const setDoc = lists => { files['next-actions.json'] = { sha: 's' + shaN++, content: JSON.stringify({ rev: 5, lists }) }; };
const lists0 = () => [
  { id: 'a', name: '지금', items: [{ id: 'i1', t: '안 끝낸 일', d: false }, { id: 'i2', t: '끝낸 일 하나', d: true }, { id: 'i3', t: '끝낸 일 둘', d: true }] },
  { id: 'b', name: '장보기', items: [{ id: 'i4', t: '우유', d: true }, { id: 'i5', t: '계란', d: false }] },
  { id: 'c', name: '비어 있음', items: [] }];
(async () => {
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); base = 'http://127.0.0.1:' + srv.address().port;
  // 날짜 경계: 한국 시간 새벽 4시 (UTC 19:00) — 03:59 는 아직 어제, 04:00 부터 오늘
  assert.strictEqual(dayKey(new Date('2026-12-14T18:59:00Z')), '261214', '새벽 3:59 는 어제로 침'); assert.strictEqual(dayKey(new Date('2026-12-14T19:00:00Z')), '261215', '새벽 4:00 부터 오늘');
  assert.strictEqual(monthOf('261231'), '2026-12');
  // 설정 없으면 건너뜀 · ARCHIVE=off 면 안 함
  let r = await run({ DATA_TOKEN: '', NOW_ISO: '2026-12-14T20:00:00Z' }); assert.strictEqual(r.code, 0); assert(/건너뜀/.test(r.out)); assert.strictEqual(puts.length, 0);
  setDoc(lists0()); r = await run({ ARCHIVE: 'off', NOW_ISO: '2026-12-14T20:00:00Z' }); assert.strictEqual(r.code, 0); assert.strictEqual(puts.length, 0, '꺼져 있으면 아무것도 안 함');

  // 1) 첫 실행(12/15 05:00 KST): 완료 항목을 보관하고 지운다 · 안 끝낸 일·빈 목록은 그대로 · 날짜는 방금 끝난 하루(12/14)
  r = await run({ NOW_ISO: '2026-12-14T20:00:00Z' }); assert.strictEqual(r.code, 0, r.out);
  let d = doc(); assert.deepStrictEqual(d.lists.map(l => l.name + ':' + l.items.map(x => x.t).join(',')), ['지금:안 끝낸 일', '장보기:계란', '비어 있음:'], '완료 항목만 지워짐: ' + JSON.stringify(d.lists));
  assert(d.rev > 5, 'rev 증가');
  let a = arc('2026-12'); assert.strictEqual(a.month, '2026-12'); assert.deepStrictEqual(a.records.map(x => [x.day, x.list, x.t]), [['261214', '지금', '끝낸 일 하나'], ['261214', '지금', '끝낸 일 둘'], ['261214', '장보기', '우유']], '보관 기록: ' + JSON.stringify(a.records));
  assert.strictEqual(st().last, '261215', '정리한 날짜 기록');
  assert(!/끝낸|우유|FAKE_TOKEN|127\.0\.0\.1/.test(r.out) && /3개/.test(r.out), '로그에는 개수만: ' + r.out);

  // 2) 같은 날 다시 실행하면 아무것도 쓰지 않는다 (그 사이 완료한 일은 내일 정리)
  d = doc(); d.lists[0].items[0].d = true; setDoc(d.lists); puts.length = 0;
  r = await run({ NOW_ISO: '2026-12-15T05:00:00Z' }); assert.strictEqual(r.code, 0); assert.strictEqual(puts.length, 0, '하루 한 번: ' + puts); assert(doc().lists[0].items.length === 1, '오늘 완료한 건 아직 그대로');
  // 새벽 4시 전(12/15 03:30 KST)은 아직 어제 날짜라 이미 정리한 날 → 건너뜀
  puts.length = 0; r = await run({ NOW_ISO: '2026-12-14T18:30:00Z' }); assert.strictEqual(puts.length, 0, '4시 전에는 정리하지 않음');

  // 3) 다음 날(12/16 05:00 KST): 같은 달 파일에 이어서 보관 · 새 달이 되면 새 파일
  r = await run({ NOW_ISO: '2026-12-15T20:00:00Z' }); assert.strictEqual(r.code, 0, r.out);
  a = arc('2026-12'); assert.strictEqual(a.records.length, 4); assert.deepStrictEqual(a.records[3].day, '261215'); assert(doc().lists[0].items.length === 0);
  setDoc([{ id: 'a', name: '지금', items: [{ id: 'n1', t: '연말 일', d: true }] }]);
  r = await run({ NOW_ISO: '2026-12-31T20:00:00Z' }); assert.strictEqual(r.code, 0, r.out);                    // 1/1 05:00 KST → 끝난 하루는 12/31
  assert.strictEqual(arc('2026-12').records.at(-1).t, '연말 일', '12/31 의 일은 12월 파일'); assert.strictEqual(st().last, '270101');
  setDoc([{ id: 'a', name: '지금', items: [{ id: 'n2', t: '새해 일', d: true }] }]);
  r = await run({ NOW_ISO: '2027-01-01T20:00:00Z' }); assert.strictEqual(arc('2027-01').records[0].t, '새해 일', '새 달은 새 파일');

  // 4) 앱이 같은 순간에 저장해 충돌(409)해도 재시도 · 보관이 중복되지 않음
  setDoc([{ id: 'a', name: '지금', items: [{ id: 'k1', t: '충돌 일', d: true }, { id: 'k2', t: '남는 일', d: false }] }]); docConflict = 2;
  r = await run({ NOW_ISO: '2027-01-02T20:00:00Z' }); assert.strictEqual(r.code, 0, r.out);
  assert.strictEqual(arc('2027-01').records.filter(x => x.t === '충돌 일').length, 1, '재시도해도 한 번만 보관'); assert.deepStrictEqual(doc().lists[0].items.map(x => x.t), ['남는 일']);

  // 5) 보관 저장이 실패하면 지우지 않는다 (데이터 보호)
  setDoc([{ id: 'a', name: '지금', items: [{ id: 'z1', t: '못 지움', d: true }] }]); archiveFail = true;
  r = await run({ NOW_ISO: '2027-01-03T20:00:00Z' }); assert.notStrictEqual(r.code, 0, '보관 실패는 실패로 알림'); assert.strictEqual(doc().lists[0].items.length, 1, '보관에 실패하면 Tempo 에서 지우지 않음'); archiveFail = false;
  // 6) 완료한 게 없는 날은 날짜만 기록
  setDoc([{ id: 'a', name: '지금', items: [{ id: 'y1', t: '할 일', d: false }] }]); puts.length = 0;
  r = await run({ NOW_ISO: '2027-01-04T20:00:00Z' }); assert.deepStrictEqual(puts, ['archive-state.json'], '상태만 기록: ' + puts); assert(/0개/.test(r.out));
  srv.close(); console.log('PASS archive');
})().catch(e => { console.error('FAIL archive:', e.message); process.exit(1); });
