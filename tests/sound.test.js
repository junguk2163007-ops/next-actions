// 효과음 렌더 분석: 각 소리를 OfflineAudioContext 로 렌더링해 음량·주파수 분포를 수치로 확인한다.
// 아이폰 스피커 응답(저음 약함, 1~4kHz 강함)을 근사한 필터를 걸어 "체감 음량"을 계산한다.
const { serve, launch } = require('./lib');
const assert = require('assert');
const SR = 44100, LEN = SR * 1.5;
const KINDS = [['done', 3], ['done', 0], ['done', 9], ['undone', 3], ['add'], ['del'], ['clear'], ['tick'], ['tick2'],
  ['tap'], ['pick'], ['step', 4], ['open'], ['back'], ['undo', 2]];

function fft(re, im) {                       // 제자리 radix-2 FFT
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) { let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const u = i + k, v = u + len / 2, xr = re[v] * cr - im[v] * ci, xi = re[v] * ci + im[v] * cr;
        re[v] = re[u] - xr; im[v] = im[u] - xi; re[u] += xr; im[u] += xi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      } }
  }
}
// 아이폰 본체 스피커의 대략적 응답(dB): 400Hz 이하 급감, 1~4kHz 평탄, 8kHz 이상 감소
function phoneGainDb(f) {
  const hp = -10 * Math.log10(1 + Math.pow(450 / Math.max(f, 1), 6));   // 하이패스 ~450Hz 36dB/oct
  const lp = -10 * Math.log10(1 + Math.pow(f / 9000, 4));
  return hp + lp;
}
function analyze(x) {
  let peak = 0; for (const v of x) peak = Math.max(peak, Math.abs(v));
  const N = 1 << 17, re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < Math.min(x.length, N); i++) re[i] = x[i];
  fft(re, im);
  let eAll = 0, eLow = 0, eMid = 0;
  const wre = new Float64Array(N), wim = new Float64Array(N);
  for (let k = 0; k < N; k++) {
    const kk = k <= N / 2 ? k : N - k, f = Math.max(kk, 1) * SR / N, e = re[k] * re[k] + im[k] * im[k];
    if (k > 0 && k < N / 2) { eAll += e; if (f < 600) eLow += e; if (f >= 800 && f <= 4000) eMid += e; }
    const g = Math.pow(10, phoneGainDb(f) / 20);
    wre[k] = re[k] * g; wim[k] = -im[k] * g;               // 켤레 → FFT → 켤레 = 역변환(×1/N)
  }
  fft(wre, wim);
  const y = new Float64Array(x.length); for (let i = 0; i < x.length; i++) y[i] = wre[i] / N;
  const W = Math.round(0.05 * SR); let maxMs = 0, maxRaw = 0, acc = 0, accR = 0;     // 가장 큰 50ms 구간 RMS (순간 음량)
  for (let i = 0; i < y.length; i++) {
    acc += y[i] * y[i]; accR += x[i] * x[i];
    if (i >= W) { acc -= y[i - W] * y[i - W]; accR -= x[i - W] * x[i - W]; }
    if (i >= W - 1) { maxMs = Math.max(maxMs, acc / W); maxRaw = Math.max(maxRaw, accR / W); }
  }
  const db = v => 20 * Math.log10(Math.max(v, 1e-9));
  return { peak: db(peak), rms: db(Math.sqrt(maxRaw)), phone: db(Math.sqrt(maxMs)), low: eLow / eAll, mid: eMid / eAll };
}

(async () => {
  const { srv, url } = await serve(); const br = await launch(); const rows = [];
  for (const [kind, pos] of KINDS) {
    const p = await (await br.newContext()).newPage();
    await p.addInitScript(({ SR, LEN }) => {
      window.AudioContext = class extends OfflineAudioContext {
        constructor() { super(1, LEN, SR); window.__ac = this; }
        get state() { return 'running'; } resume() { return Promise.resolve(); }
      };
    }, { SR, LEN });
    await p.goto(url); await p.waitForSelector('.row');
    await p.evaluate(([k, ps]) => { window.__na.sfx(k, ps); }, [kind, pos]);
    const data = await p.evaluate(async () => { const b = await window.__ac.startRendering(); return Array.from(b.getChannelData(0)); });
    rows.push({ name: kind + (pos != null ? '@' + pos : ''), ...analyze(Float32Array.from(data)) });
    await p.context().close();
  }
  const f = (v, d = 1) => v.toFixed(d).padStart(6);
  console.log('소리        peak(dBFS) 순간RMS 폰스피커 순간RMS  <600Hz  800~4k');
  rows.forEach(r => console.log(r.name.padEnd(11), f(r.peak), f(r.rms), f(r.phone, 1) + '    ', f(r.low * 100, 0) + '%', f(r.mid * 100, 0) + '%'));
  const worst = rows.reduce((a, r) => Math.min(a, r.phone), 0);
  // 기준: 클리핑 없음, 모든 소리가 폰 스피커 기준 충분히 큼, 저음(<600Hz) 에너지 비중 낮음
  const MIN_PHONE = Number(process.env.MIN_PHONE_DB || -16);
  rows.forEach(r => { assert(r.peak <= -1, r.name + ' 클리핑 위험 peak ' + r.peak.toFixed(1)); });
  if (process.env.SOUND_STRICT !== '0') {
    rows.forEach(r => assert(r.phone >= MIN_PHONE, `${r.name} 폰 스피커 RMS ${r.phone.toFixed(1)}dB < ${MIN_PHONE}`));
    rows.forEach(r => assert(r.low <= 0.35, `${r.name} 600Hz 이하 에너지 ${(r.low * 100).toFixed(0)}% (아이폰 스피커에서 안 들림)`));
  }
  // 무음 스위치 모드: 기본 loud(playback) → follow(ambient) → off → loud
  const q = await (await br.newContext()).newPage();
  await q.addInitScript(() => { Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' }, configurable: true }); });
  await q.goto(url); await q.waitForSelector('.row');
  const mode = () => q.evaluate(() => [document.querySelector('#snd').dataset.mode, navigator.audioSession.type, document.querySelector('#toastTx').textContent, document.querySelector('#toast').classList.contains('note')]);
  assert.strictEqual((await mode())[0], 'loud', '기본 모드는 loud');
  await q.click('#snd'); let m = await mode(); assert.deepStrictEqual([m[0], m[1], m[3]], ['follow', 'ambient', true], 'follow 모드: ' + m);
  await q.click('#snd'); m = await mode(); assert.strictEqual(m[0], 'off');
  await q.click('#snd'); m = await mode(); assert.deepStrictEqual([m[0], m[1]], ['loud', 'playback'], 'loud 모드: ' + m);
  await q.reload(); await q.waitForSelector('.row'); assert.strictEqual((await mode())[0], 'loud', '설정 유지');
  console.log('무음 스위치 모드 전환 OK');
  console.log('PASS sound (최저 폰 스피커 RMS ' + worst.toFixed(1) + ' dB)'); await br.close(); srv.close();
})().catch(e => { console.error('FAIL sound:', e.message); process.exit(1); });
