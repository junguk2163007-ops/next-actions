// Simplenote 공개 링크(읽기 전용) → 최근 일주일치 날짜 구간의 '안 끝낸 할 일'을 Tempo 의 한 목록에 반영 (GitHub Actions 에서 몇 분마다 실행, 한 방향)
// 날짜별 목록은 만들지 않는다. 필요한 환경변수(전부 Actions 비밀값): SIMPLENOTE_URL, DATA_TOKEN  /  선택: DATA_REPO, DATA_PATH, STATE_PATH, DAYS_BACK, DEST_LIST, TODAY_KEY, GITHUB_API
// 이 저장소는 공개라서 로그에 메모 내용·주소·토큰을 절대 출력하지 않는다 (개수만 출력).
const crypto = require('crypto');
const E = process.env;
const API = E.GITHUB_API || 'https://api.github.com';
const DATE_RE = /^(\d{6})\.[월화수목금토일]/;
const p2 = n => (n < 10 ? '0' : '') + n;

// ---- 메모 페이지(HTML) → 줄 목록 ("- [ ] 항목" / "- [x] 항목" / 일반 줄)
function decode(s) {
  return s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&amp;/g, '&');
}
function noteLines(html) {
  const i = html.indexOf('note-detail-markdown');
  if (i < 0) throw new Error('메모 본문을 찾지 못했어요');
  let body = html.slice(html.indexOf('>', i) + 1);
  const end = body.search(/<\/div>/i); if (end >= 0) body = body.slice(0, end);
  return body.split(/<br\s*\/?>/i).map(seg => decode(seg
    .replace(/<span class="task-list-item-checked"><\/span>/g, '- [x] ').replace(/<span class="task-list-item-unchecked"><\/span>/g, '- [ ] ')
    .replace(/<[^>]+>/g, '')));
}
// ---- 날짜 구간 (앱의 parseSections 와 같은 규칙)
function parseSections(lines) {
  const secs = []; let cur = null;
  for (const line of lines) {
    const t = line.trim(); if (!t) continue;
    const c = t.match(/^(?:[-*+]\s*)?\[( |x|X)\]\s*(.*)$/);
    let body = c ? c[2].trim() : t.replace(/^[-*•+]\s+/, '');
    const h = body.match(DATE_RE);
    if (h) { cur = { key: h[1], name: body.slice(0, 200), items: [] }; secs.push(cur); continue; }
    if (/^[\u{1F4A1}\u{1F3AF}]/u.test(t)) { cur = null; continue; }
    if (!cur) continue;
    let done = c ? c[1] !== ' ' : false;
    if (/^✅/.test(body)) { done = true; body = body.replace(/^✅\s*/, ''); }
    if (body) cur.items.push({ t: body.slice(0, 200), d: done });
  }
  return secs;
}
function seoulKey(offsetDays) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() + offsetDays * 86400000)).split('-');
  return parts[0].slice(2) + parts[1] + parts[2];
}
function addDays(key, n) { const d = new Date(Date.UTC(2000 + +key.slice(0, 2), +key.slice(2, 4) - 1, +key.slice(4, 6) + n)); return p2(d.getUTCFullYear() % 100) + p2(d.getUTCMonth() + 1) + p2(d.getUTCDate()); }
const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
function dowOf(key) { return DAYS[new Date(Date.UTC(2000 + +key.slice(0, 2), +key.slice(2, 4) - 1, +key.slice(4, 6))).getUTCDay()]; }

// ---- 같은 할 일 판단: 메모에서 글을 조금 고쳐도(앞 글자가 비슷하면) 새 항목으로 만들지 않고 같은 항목으로 본다
//      맨 앞 시각("19:00 ")과 공백은 무시하고, 정확히 같거나 · 정규화한 글이 같거나 · 앞 3글자 이상이 같고 짧은 쪽의 절반 이상이 같거나 짧은 쪽이 통째로 앞부분이면 같은 것
function normTask(s) { return String(s).replace(/^\d{1,2}:\d{2}\s*/, '').replace(/\s+/g, '').toLowerCase(); }
function taskScore(a, b) {
  if (a === b) return 1e6;
  const x = normTask(a), y = normTask(b); if (!x || !y) return 0; if (x === y) return 5e5;
  const m = Math.min(x.length, y.length); let i = 0; while (i < m && x[i] === y[i]) i++;
  return (i >= 3 && i >= Math.ceil(m / 2)) || (i === m && m >= 2) ? i : 0;   // 짧은 글이 통째로 앞부분이면(2글자 이상) 같은 것
}
function pickTask(items, t, used) {
  let best = null, bs = 0;
  for (const x of items) { if (used.has(x)) continue; const sc = taskScore(x.t, t); if (sc > bs) { bs = sc; best = x; } }
  return best;
}

// ---- 반영 규칙 (날짜별 목록 없이 한 목록에): 최근 일주일 구간에서 "안 끝낸 할 일"만 가져온다
//  - 메모에 이미 끝낸 줄(체크·✅)만 있는 일은 새로 만들지 않는다. Tempo 에 같은 일이 있으면 완료로 맞춘다
//  - 전에 본 줄이 Tempo 에 없으면(= Tempo 에서 지웠다) 되살리지 않는다. 메모에서 완료를 취소해도 Tempo 의 완료는 건드리지 않는다
function findDest(doc, name) {
  let l = (name && doc.lists.find(x => x.name === name)) || doc.lists.find(x => x.name === '지금') || doc.lists.find(x => !DATE_RE.test(x.name));
  if (!l) { l = { id: 'main' + crypto.randomBytes(3).toString('hex'), name: name || '지금', items: [] }; doc.lists.unshift(l); }
  return l;
}
function applyWindow(doc, secs, prevAll, destName) {
  const list = findDest(doc, destName); let changed = 0;
  const activeCount = () => list.items.filter(x => !x.d).length;
  for (const sec of secs) {                                   // 오래된 날부터 (새 항목이 날짜 순으로 쌓임)
    const used = new Set();
    for (const q of sec.items) {
      const ex = pickTask(list.items, q.t, used), pv = pickTask(prevAll, q.t, new Set());
      if (ex) used.add(ex);
      if (ex && ex.t !== q.t && pv && pv.t !== q.t) { ex.t = q.t; changed++; }          // 메모에서 글을 고쳤다 → 같은 항목의 글만 고침 (Tempo 에서 고친 글은 메모가 그대로면 유지)
      if (!ex) {
        if (q.d || pv) continue;                              // 끝난 줄은 가져오지 않음 · 전에 본 줄은 Tempo 에서 지운 것 → 되살리지 않음
        const it = { id: crypto.randomBytes(5).toString('hex'), t: q.t, d: false }; list.items.splice(activeCount(), 0, it); used.add(it); changed++;   // 방금 만든 항목은 같은 구간의 다음 줄과 합쳐지지 않게 연결됨 표시
      } else if (q.d && !ex.d) {                              // 메모에서 끝낸 일은 Tempo 도 완료
        list.items.splice(list.items.indexOf(ex), 1); ex.d = true; list.items.push(ex); changed++;
      }
    }
  }
  return changed;
}

// ---- GitHub Contents API
async function gh(method, path, token, body) {
  const r = await fetch(API + path, { method, headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'User-Agent': 'tempo-simplenote-pull', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch (e) {}
  return { status: r.status, json: j };
}
async function getFile(repo, path, token) {
  const r = await gh('GET', `/repos/${repo}/contents/${path}`, token);
  if (r.status === 404) return { sha: null, data: null };
  if (r.status !== 200) throw new Error('GitHub 읽기 실패 ' + r.status);
  return { sha: r.json.sha, data: JSON.parse(Buffer.from(r.json.content, 'base64').toString('utf8')) };
}
async function putFile(repo, path, token, data, sha, msg) {
  const body = { message: msg, content: Buffer.from(JSON.stringify(data)).toString('base64') }; if (sha) body.sha = sha;
  return gh('PUT', `/repos/${repo}/contents/${path}`, token, body);
}

async function main() {
  const url = E.SIMPLENOTE_URL, token = E.DATA_TOKEN;
  if (!url || !token) { console.log('설정이 아직 없어서 건너뜀 (SIMPLENOTE_URL, DATA_TOKEN 비밀값 필요)'); return 0; }
  const repo = E.DATA_REPO || 'junguk2163007-ops/claude-private', dpath = E.DATA_PATH || 'next-actions.json', spath = E.STATE_PATH || 'simplenote-state.json';
  const res = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0 tempo-simplenote-pull' } });
  if (!res.ok) throw new Error('메모 페이지를 못 읽었어요 ' + res.status);
  const secs = parseSections(noteLines(await res.text()));
  const back = Math.max(0, Number(E.DAYS_BACK ?? 6)), base = E.TODAY_KEY || seoulKey(0), keys = [];     // 오늘 포함 최근 7일
  for (let i = back; i >= 0; i--) keys.push(addDays(base, -i));
  const targets = secs.filter(s => keys.includes(s.key)).sort((a, b) => (a.key < b.key ? -1 : 1));
  if (!targets.length) { console.log('최근 일주일 안의 날짜 구간이 메모에 없음'); return 0; }

  for (let attempt = 0; attempt < 4; attempt++) {
    const [d, st] = await Promise.all([getFile(repo, dpath, token), getFile(repo, spath, token)]);
    const doc = d.data && Array.isArray(d.data.lists) ? d.data : { rev: 0, lists: [] };
    const state = st.data && st.data.v === 2 && st.data.sections ? st.data : { v: 2, sections: {} };     // 예전(날짜 목록 시절) 상태는 버리고 새로 시작
    const prevAll = [].concat(...Object.values(state.sections));
    const changed = applyWindow(doc, targets, prevAll, E.DEST_LIST);
    const newState = { v: 2, sections: Object.fromEntries(targets.map(s => [s.key, s.items])) };
    const stateChanged = JSON.stringify(newState) !== JSON.stringify(state);
    if (changed) {
      doc.rev = Math.max(Date.now(), (Number(doc.rev) || 0) + 1);
      const r = await putFile(repo, dpath, token, doc, d.sha, 'Simplenote 최근 일주일 할 일 반영');
      if (r.status === 409 || r.status === 422) continue;          // 앱이 같은 순간에 저장함 → 다시 읽고 재시도
      if (r.status !== 200 && r.status !== 201) throw new Error('GitHub 쓰기 실패 ' + r.status);
    }
    if (stateChanged) {
      const r = await putFile(repo, spath, token, newState, st.sha, '상태 갱신');
      if (r.status === 409 || r.status === 422) continue;
      if (r.status !== 200 && r.status !== 201) throw new Error('상태 저장 실패 ' + r.status);
    }
    console.log(`반영 완료: 구간 ${targets.length}개 · 변경 ${changed}건`);
    return 0;
  }
  throw new Error('저장 충돌이 계속돼서 이번엔 건너뜀');
}
module.exports = { noteLines, parseSections, applyWindow, pickTask, dowOf, addDays, getFile, putFile };
if (require.main === module) main().then(c => process.exit(c), e => { console.error('실패:', e.message); process.exit(1); });
