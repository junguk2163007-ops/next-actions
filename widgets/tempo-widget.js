// Tempo 위젯 (Scriptable 앱용) — 아이폰 잠금화면·홈 화면에 고른 목록의 남은 할 일을 보여줘요.
// 설치: Tempo 앱 → 동기화 시트 → "위젯 스크립트 복사" → Scriptable(무료)에서 새 스크립트에 붙여넣기 → 이름 "Tempo" → ▶ 한 번 실행.
// 위젯 설정: 위젯 편집 → Script = Tempo, Parameter = 보여줄 목록 이름(비우면 첫 목록).
// 아래 CONN 은 복사할 때 앱이 채워 줘요 (내 비공개 저장소를 읽는 열쇠 — 남에게 보여주지 마세요).
const CONN = '';
const PAGES = 'https://junguk2163007-ops.github.io/next-actions/';
const KEY = 'tempo-conn', CACHE = 'tempo-widget-cache.json';
const RAMP = [[236, 52, 76], [240, 86, 64], [236, 128, 48], [222, 158, 40]];

function colorAt(i, n) {          // 앱과 같은 라즈베리 → 코랄 → 주황 → 앰버
  const span = Math.max(n - 1, 7), t = Math.min(i / span, 1) * (RAMP.length - 1), k = Math.min(Math.floor(t), RAMP.length - 2), f = t - k;
  const c = [0, 1, 2].map(j => Math.round(RAMP[k][j] + (RAMP[k + 1][j] - RAMP[k][j]) * f));
  return new Color('#' + c.map(v => v.toString(16).padStart(2, '0')).join(''));
}
function findCode(txt) { const m = String(txt || '').match(/na1\.[A-Za-z0-9_\-]+/); return m ? m[0] : null; }
function fromCode(code) {
  let b = code.slice(4).replace(/-/g, '+').replace(/_/g, '/'); while (b.length % 4) b += '=';
  const c = JSON.parse(Data.fromBase64String(b).toRawString());
  return c && c.o && c.r && c.t ? { o: c.o, r: c.r, t: c.t, p: c.p || 'next-actions.json' } : null;
}
function getConn() {
  let code = findCode(CONN);
  if (!code && !config.runsInWidget) {          // 앱에서 직접 실행했을 때: 클립보드의 전용 주소를 한 번 저장
    const clip = findCode(Pasteboard.paste());
    if (clip) Keychain.set(KEY, clip);
  }
  if (!code && Keychain.contains(KEY)) code = Keychain.get(KEY);
  return code ? fromCode(code) : null;
}
async function load(conn) {
  const fm = FileManager.local(), cp = fm.joinPath(fm.documentsDirectory(), CACHE);
  try {
    const req = new Request('https://api.github.com/repos/' + conn.o + '/' + conn.r + '/contents/' + conn.p);
    req.headers = { Authorization: 'Bearer ' + conn.t, Accept: 'application/vnd.github.raw+json', 'User-Agent': 'Tempo-Widget' };
    const txt = await req.loadString();
    if (req.response.statusCode !== 200) throw new Error('GitHub ' + req.response.statusCode);
    const data = JSON.parse(txt);
    try { fm.writeString(cp, txt); } catch (e) {}
    return { data, stale: false };
  } catch (e) {
    try { if (fm.fileExists(cp)) return { data: JSON.parse(fm.readString(cp)), stale: true }; } catch (e2) {}
    throw e;
  }
}
function pick(data, name) {
  const lists = (data && data.lists) || [];
  const q = String(name || '').trim();
  return (q && (lists.find(l => l.name === q) || lists.find(l => l.name.includes(q)))) || lists[0] || null;
}

async function build() {
  const w = new ListWidget(), fam = config.widgetFamily || 'systemMedium';
  w.url = PAGES; w.refreshAfterDate = new Date(Date.now() + 10 * 60 * 1000);
  const lock = fam.startsWith('accessory');
  const msg = (t) => { const x = w.addText(t); x.font = Font.systemFont(lock ? 11 : 13); x.textColor = lock ? Color.white() : new Color('#c7c7cc'); return w; };
  if (!lock) w.backgroundColor = new Color('#000000');
  const conn = getConn();
  if (!conn) return msg('Tempo 앱에서 "위젯 스크립트 복사"로 다시 설치해줘');
  let res;
  try { res = await load(conn); } catch (e) { return msg('불러오지 못했어요 (' + (e.message || e) + ')'); }
  const l = pick(res.data, args.widgetParameter);
  if (!l) return msg('목록이 없어요');
  const act = l.items.filter(x => !x.d), n = act.length;
  if (fam === 'accessoryInline') { w.addText(n ? '▸ ' + act[0].t : l.name + ' · 모두 끝!'); return w; }
  if (fam === 'accessoryCircular') {
    const t = w.addText(String(n)); t.font = Font.boldSystemFont(26); t.centerAlignText();
    const s = w.addText(l.name); s.font = Font.systemFont(9); s.centerAlignText(); s.lineLimit = 1;
    return w;
  }
  if (lock) {            // accessoryRectangular
    w.addAccessoryWidgetBackground = true;
    const h = w.addText(l.name + (n ? ' · ' + n : '')); h.font = Font.boldSystemFont(12); h.lineLimit = 1;
    if (!n) { const d = w.addText('모두 끝냈어요 ✓'); d.font = Font.systemFont(12); return w; }
    act.slice(0, 3).forEach(x => { const t = w.addText('• ' + x.t); t.font = Font.systemFont(12); t.lineLimit = 1; });
    return w;
  }
  // 홈 화면 위젯
  const max = fam === 'systemSmall' ? 4 : fam === 'systemLarge' ? 11 : 5;
  const h = w.addText(l.name + (n ? '  ' + n : '')); h.font = Font.heavySystemFont(16); h.textColor = Color.white(); h.lineLimit = 1;
  w.addSpacer(6);
  if (!n) { const d = w.addText('모두 끝냈어요 ✓'); d.font = Font.systemFont(14); d.textColor = new Color('#c7c7cc'); }
  act.slice(0, max).forEach((x, i) => {
    const row = w.addStack(); row.centerAlignContent(); row.setPadding(2, 0, 2, 0);
    const dot = row.addText('●'); dot.font = Font.systemFont(9); dot.textColor = colorAt(i, n); row.addSpacer(7);
    const t = row.addText(x.t); t.font = Font.semiboldSystemFont(14); t.textColor = Color.white(); t.lineLimit = 1;
  });
  if (n > max) { w.addSpacer(2); const m = w.addText('+' + (n - max) + '개 더'); m.font = Font.systemFont(11); m.textColor = new Color('#8e8e93'); }
  if (res.stale) { w.addSpacer(); const s = w.addText('오프라인 · 마지막 내용'); s.font = Font.systemFont(10); s.textColor = new Color('#636366'); }
  return w;
}

const widget = await build();
if (config.runsInWidget) Script.setWidget(widget);
else if ((config.widgetFamily || '').startsWith('accessory')) await widget.presentSmall();
else await widget.presentMedium();
Script.complete();
