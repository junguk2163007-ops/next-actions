// 완료한 할 일을 날마다 정리: 한국 시간 새벽 4시가 지난 뒤 첫 실행에서, 모든 목록의 완료 항목을
// ① 비공개 데이터 저장소의 archive/YYYY-MM.json 에 먼저 보관하고 ② 그 다음 Tempo 에서 지운다.
// 하루에 한 번만 (archive-state.json 에 날짜 기록). 이 저장소는 공개라서 로그에는 개수만 출력한다.
// 환경변수: DATA_TOKEN(필수) / DATA_REPO, DATA_PATH, ARCHIVE_STATE_PATH, ARCHIVE_DIR, NOW_ISO(테스트), ARCHIVE=off(끄기), GITHUB_API
const { getFile, putFile } = require('./simplenote-pull.js');
const E = process.env;
const DAY_START_HOUR = 4;                    // 야간 근무를 감안해 하루의 경계를 새벽 4시로
const dayKey = d => new Date(d.getTime() + (9 - DAY_START_HOUR) * 3600e3).toISOString().slice(2, 10).replace(/-/g, '');   // 한국 시간 기준 YYMMDD
const monthOf = key => '20' + key.slice(0, 2) + '-' + key.slice(2, 4);

async function main() {
  const token = E.DATA_TOKEN;
  if (!token) { console.log('설정이 아직 없어서 건너뜀 (DATA_TOKEN 비밀값 필요)'); return 0; }
  if (E.ARCHIVE === 'off') { console.log('완료 항목 정리가 꺼져 있어요 (ARCHIVE=off)'); return 0; }
  const repo = E.DATA_REPO || 'junguk2163007-ops/claude-private', dpath = E.DATA_PATH || 'next-actions.json';
  const spath = E.ARCHIVE_STATE_PATH || 'archive-state.json', adir = (E.ARCHIVE_DIR || 'archive').replace(/\/$/, '');
  const now = E.NOW_ISO ? new Date(E.NOW_ISO) : new Date();
  const today = dayKey(now), closed = dayKey(new Date(now.getTime() - 864e5));      // closed = 방금 끝난 하루 (기록에 이 날짜를 붙임)
  const apath = `${adir}/${monthOf(closed)}.json`;

  for (let attempt = 0; attempt < 4; attempt++) {
    const st = await getFile(repo, spath, token);
    if (st.data && st.data.last >= today) { console.log('오늘 정리는 이미 했어요'); return 0; }
    const d = await getFile(repo, dpath, token);
    const doc = d.data && Array.isArray(d.data.lists) ? d.data : null;
    if (!doc) { console.log('데이터 파일이 아직 없어요'); return 0; }
    const done = [];
    for (const l of doc.lists) for (const x of l.items || []) if (x && x.d) done.push({ id: x.id, day: closed, list: String(l.name || ''), t: String(x.t || '') });
    let archived = 0;
    if (done.length) {
      const a = await getFile(repo, apath, token);
      const arc = a.data && Array.isArray(a.data.records) ? a.data : { month: monthOf(closed), records: [] };
      const have = new Set(arc.records.map(r => r.id + '|' + r.day));
      for (const r of done) if (!have.has(r.id + '|' + r.day)) { arc.records.push(r); archived++; }
      if (archived) {                                                                  // ① 보관이 먼저 · 실패하면 지우지 않는다
        const r = await putFile(repo, apath, token, arc, a.sha, '완료한 일 보관');
        if (r.status === 409 || r.status === 422) continue;
        if (r.status !== 200 && r.status !== 201) throw new Error('보관 저장 실패 ' + r.status);
      }
      const ids = new Set(done.map(r => r.id));                                         // ② 그 다음 Tempo 에서 지움
      for (const l of doc.lists) l.items = (l.items || []).filter(x => !(x && x.d && ids.has(x.id)));
      doc.rev = Math.max(Date.now(), (Number(doc.rev) || 0) + 1);
      const r = await putFile(repo, dpath, token, doc, d.sha, '완료한 일 정리');
      if (r.status === 409 || r.status === 422) continue;                               // 앱이 같은 순간에 저장함 → 다시 읽고 재시도 (보관은 중복 없이 건너뜀)
      if (r.status !== 200 && r.status !== 201) throw new Error('GitHub 쓰기 실패 ' + r.status);
    }
    const r = await putFile(repo, spath, token, { last: today }, st.sha, '정리 날짜 기록');
    if (r.status === 409 || r.status === 422) continue;
    if (r.status !== 200 && r.status !== 201) throw new Error('상태 저장 실패 ' + r.status);
    console.log(`정리 완료: 완료한 일 ${done.length}개 보관·삭제`);
    return 0;
  }
  throw new Error('저장 충돌이 계속돼서 이번엔 건너뜀');
}
module.exports = { dayKey, monthOf };
if (require.main === module) main().then(c => process.exit(c), e => { console.error('실패:', e.message); process.exit(1); });
