// Simplenote 공개 링크(읽기 전용) → Tempo 날짜 목록 반영 (GitHub Actions 에서 몇 분마다 실행, 한 방향)
// 필요한 환경변수(전부 Actions 비밀값): SIMPLENOTE_URL, DATA_TOKEN  /  선택: DATA_REPO, DATA_PATH, STATE_PATH, DAYS_AHEAD, TODAY_KEY, GITHUB_API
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

// ---- 반영 규칙: 메모에서 "바뀐 것"만 Tempo 에 반영 (Tempo 에서 한 완료·삭제를 되돌리지 않음)
function applySection(doc, sec, prev) {
  let list = doc.lists.find(l => String(l.name).slice(0, 6) === sec.key), changed = 0;
  if (!list) { list = { id: 'd' + sec.key, name: sec.name, items: [] }; doc.lists.unshift(list); changed++; }
  else if (list.name !== sec.name) { list.name = sec.name; changed++; }
  const activeCount = () => list.items.filter(x => !x.d).length;
  const used = new Set(), usedPv = new Set();
  for (const q of sec.items) {
    const ex = pickTask(list.items, q.t, used), pv = prev ? pickTask(prev, q.t, usedPv) : null;
    if (ex) used.add(ex); if (pv) usedPv.add(pv);
    if (ex && ex.t !== q.t && pv && pv.t !== q.t) { ex.t = q.t; changed++; }          // 메모에서 글을 고쳤다 → 같은 항목의 글만 고침 (Tempo 에서 고친 글은 메모가 그대로면 유지)
    if (!ex) {
      if (pv) continue;                                  // 전에 본 항목인데 Tempo 에 없다 = Tempo 에서 지웠다 → 되살리지 않음
      const it = { id: crypto.randomBytes(5).toString('hex'), t: q.t, d: q.d };
      if (q.d) list.items.push(it); else list.items.splice(activeCount(), 0, it);
      changed++;
    } else if (!!ex.d !== q.d && (q.d || (pv && !!pv.d !== q.d))) {   // 메모에서 완료된 항목은 항상 Tempo 도 완료 / 완료 취소는 메모에서 바뀐 경우만
      const i = list.items.indexOf(ex); list.items.splice(i, 1); ex.d = q.d;
      if (ex.d) list.items.push(ex); else list.items.splice(activeCount(), 0, ex);
      changed++;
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
  const ahead = Math.max(0, Number(E.DAYS_AHEAD ?? 6)), base = E.TODAY_KEY || seoulKey(0), keys = [];     // 오늘부터 7일치
  for (let i = 0; i <= ahead; i++) keys.push(addDays(base, i));
  const targets = secs.filter(s => keys.includes(s.key));
  if (!targets.length) { console.log('오늘부터 7일 안의 날짜 구간이 메모에 없음'); return 0; }

  for (let attempt = 0; attempt < 4; attempt++) {
    const [d, st] = await Promise.all([getFile(repo, dpath, token), getFile(repo, spath, token)]);
    const doc = d.data && Array.isArray(d.data.lists) ? d.data : { rev: 0, lists: [] };
    const state = st.data && st.data.sections ? st.data : { sections: {} };
    let changed = 0;
    for (const sec of targets) changed += applySection(doc, sec, state.sections[sec.key]);
    const newState = { sections: Object.fromEntries(targets.map(s => [s.key, s.items])) };
    const stateChanged = JSON.stringify(newState) !== JSON.stringify(state);
    if (changed) {
      doc.rev = Math.max(Date.now(), (Number(doc.rev) || 0) + 1);
      const r = await putFile(repo, dpath, token, doc, d.sha, 'Simplenote 날짜 구간 반영');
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
module.exports = { noteLines, parseSections, applySection, dowOf, addDays };
if (require.main === module) main().then(c => process.exit(c), e => { console.error('실패:', e.message); process.exit(1); });
