// 잠금화면/홈 위젯 스크립트(Scriptable) 검증: Scriptable 의 API 를 모의해서 위젯에 들어가는 글을 확인
const fs = require('fs'), path = require('path'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'widgets', 'tempo-widget.js'), 'utf8');
const enc = o => 'na1.' + Buffer.from(JSON.stringify(o)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const DATA = { rev: 5, lists: [
  { id: 'a', name: '지금', items: [{ id: '1', t: '공구 점검', d: false }, { id: '2', t: '견적서 보내기', d: false }, { id: '3', t: '차단기 자재', d: false }, { id: '4', t: '사진 정리', d: false }, { id: '5', t: '끝낸 일', d: true }] },
  { id: 'b', name: '다음', items: [{ id: '6', t: '다음 주 점검', d: false }] },
  { id: 'c', name: '비움', items: [{ id: '7', t: '완료됨', d: true }] }] };
async function run({ conn = enc({ o: 'me', r: 'priv', t: 'TOKEN123', p: 'next-actions.json' }), fam = 'accessoryRectangular', param = null, status = 200, body = JSON.stringify(DATA), inWidget = true, clip = null, store = {}, files = {} }) {
  const texts = [], calls = [];
  class Color { constructor(h) { this.h = h; } static white() { return new Color('#fff'); } }
  const Font = new Proxy({}, { get: (_, k) => (n) => ({ k, n }) });
  const mkText = (t) => { const o = { text: t, centerAlignText() {} }; texts.push(o); return o; };
  const stack = () => ({ addText: mkText, addSpacer() {}, centerAlignContent() {}, setPadding() {} });
  class ListWidget { addText(t) { return mkText(t); } addSpacer() {} addStack() { return stack(); } presentSmall() { calls.push('small'); } presentMedium() { calls.push('medium'); } }
  class Request { constructor(u) { this.url = u; calls.push(u); } async loadString() { this.response = { statusCode: status }; if (status === 'throw') throw new Error('net'); return body; } }
  const fm = { joinPath: (a, b) => a + '/' + b, documentsDirectory: () => '/d', writeString: (p, t) => { files[p] = t; }, fileExists: p => p in files, readString: p => files[p] };
  const g = { Color, Font, ListWidget, Request, FileManager: { local: () => fm },
    Keychain: { contains: k => k in store, get: k => store[k], set: (k, v) => { store[k] = v; } },
    Pasteboard: { paste: () => clip }, Data: { fromBase64String: b => ({ toRawString: () => Buffer.from(b, 'base64').toString('utf8') }) },
    config: { runsInWidget: inWidget, widgetFamily: fam }, args: { widgetParameter: param }, Script: { setWidget: w => calls.push('set'), complete() {} } };
  const code = src.replace("const CONN = '';", "const CONN = '" + conn + "';");
  const AF = Object.getPrototypeOf(async function () {}).constructor;
  await new AF(...Object.keys(g), code)(...Object.values(g));
  return { texts: texts.map(t => t.text), calls, store, files };
}
(async () => {
  let r = await run({});
  assert(r.calls[0].includes('/repos/me/priv/contents/next-actions.json') && r.calls.includes('set'), '요청 주소: ' + r.calls[0]);
  assert.deepStrictEqual(r.texts, ['지금 · 4', '• 공구 점검', '• 견적서 보내기', '• 차단기 자재'], '잠금화면 직사각형: ' + r.texts);
  r = await run({ param: '다음' }); assert.deepStrictEqual(r.texts, ['다음 · 1', '• 다음 주 점검'], '위젯 파라미터로 목록 선택');
  r = await run({ param: '없는이름' }); assert(r.texts[0].startsWith('지금'), '없는 이름이면 첫 목록');
  r = await run({ param: '비움' }); assert(r.texts.includes('모두 끝냈어요 ✓'), '다 끝낸 목록');
  r = await run({ fam: 'accessoryInline' }); assert.deepStrictEqual(r.texts, ['▸ 공구 점검']);
  r = await run({ fam: 'accessoryCircular' }); assert.deepStrictEqual(r.texts, ['4', '지금']);
  r = await run({ fam: 'systemMedium' }); assert(r.texts[0] === '지금  4' && r.texts.filter(t => t === '●').length === 4 && r.texts.includes('견적서 보내기') && !r.texts.includes('끝낸 일'), '홈 위젯: ' + r.texts);
  r = await run({ fam: 'systemSmall', body: JSON.stringify({ lists: [{ name: 'L', items: Array.from({ length: 9 }, (_, i) => ({ t: 'x' + i, d: false })) }] }) });
  assert(r.texts.includes('+5개 더'), '작은 위젯 4개 + 나머지 표시: ' + r.texts);
  // 오류·오프라인
  r = await run({ status: 401 }); assert(/불러오지 못했어요 \(GitHub 401\)/.test(r.texts[0]), '401 안내: ' + r.texts);
  const files = {}; await run({ files }); r = await run({ status: 'throw', files, fam: 'systemMedium' });
  assert(r.texts.includes('공구 점검') && r.texts.includes('오프라인 · 마지막 내용'), '오프라인이면 마지막 내용: ' + r.texts);
  r = await run({ conn: '' }); assert(/위젯 스크립트 복사/.test(r.texts[0]), '연결 없음 안내');
  // 앱에서 직접 실행 + 클립보드 전용 주소 → Keychain 저장
  const code = enc({ o: 'me', r: 'priv', t: 'TOKEN123' });
  r = await run({ conn: '', inWidget: false, clip: 'https://x.github.io/next-actions/#sync=' + code }); assert.strictEqual(r.store['tempo-conn'], code, '클립보드 연결 저장'); assert(r.calls.includes('medium') || r.calls.includes('small'));
  r = await run({ conn: '', store: { 'tempo-conn': code } }); assert(r.texts[0].startsWith('지금'), '저장된 연결로 위젯 동작');
  console.log('PASS widget');
})().catch(e => { console.error(e); process.exit(1); });
