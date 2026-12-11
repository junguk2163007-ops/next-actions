// Tempo 브랜드 이미지 생성: 앱 아이콘 4종 + 아이폰 실행 화면(스플래시) 6종
// 사용:  NODE_PATH=<playwright 경로> node tools/make-brand.js     (결과: icons/*.png, wallpapers/*.jpg)
// 로고 마크 = 앱의 색 그라데이션 행으로 만든 "T". 윗줄 라즈베리, 줄기 코랄 → 주황 → 앰버.
const path = require('path');
const { chromium } = require('playwright');
const OUT = path.join(__dirname, '..', 'icons');
const WALL = path.join(__dirname, '..', 'wallpapers');
const RAMP = ['#EC344C', '#F05640', '#EC8030', '#DE9E28'];

// 512x512 좌표계의 마크 (가로 96..416, 세로 104..408)
function mark() {
  const bar = (x, y, w, c, id) => `<rect x="${x}" y="${y}" width="${w}" height="64" rx="20" fill="${c}"/>
    <rect x="${x}" y="${y}" width="${w}" height="64" rx="20" fill="url(#sheen)"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="100%" height="100%">
    <defs><linearGradient id="sheen" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".1"/></linearGradient></defs>
    ${bar(96, 104, 320, RAMP[0])}
    ${bar(200, 184, 112, RAMP[1])}
    ${bar(200, 264, 112, RAMP[2])}
    ${bar(200, 344, 112, RAMP[3])}
  </svg>`;
}
const glow = (cx, cy, r) => `radial-gradient(circle at ${cx}% ${cy}%, rgba(240,86,64,.22), rgba(240,86,64,0) ${r}%)`;

// 아이콘: 꽉 찬 정사각형 (iOS/안드로이드가 알아서 모서리를 깎음). scale = 마크 크기 비율
function iconHtml(size, scale) {
  const m = size * scale, off = (size - m) / 2;
  return `<body style="margin:0;width:${size}px;height:${size}px;background:${glow(50, 38, 70)},linear-gradient(180deg,#141416,#050506);overflow:hidden">
    <div style="position:absolute;left:${off}px;top:${off}px;width:${m}px;height:${m}px">${mark()}</div></body>`;
}
// 실행 화면: 검은 바탕 + 중앙 마크 + 워드마크 (마크 SVG 안의 실제 도형은 세로 0.203~0.797 구간 → 그 기준으로 간격 계산)
function splashHtml(w, h) {
  const m = Math.round(w * 0.3), fs = Math.round(w * 0.105), gap = Math.round(m * 0.2);
  const visH = m * 0.594 + gap + fs * 0.72;                 // 보이는 덩어리 전체 높이(마크 + 간격 + 대문자 높이)
  const start = h * 0.46 - visH / 2;                         // 화면 중앙보다 아주 살짝 위
  const top = Math.round(start - m * 0.203), textTop = Math.round(start + m * 0.594 + gap - fs * 0.14);
  return `<body style="margin:0;width:${w}px;height:${h}px;background:${glow(50, 46, 48)},#000;overflow:hidden;font-family:'Inter Display','Inter',sans-serif">
    <div style="position:absolute;left:${(w - m) / 2}px;top:${top}px;width:${m}px;height:${m}px">${mark()}</div>
    <div style="position:absolute;left:0;right:0;top:${textTop}px;line-height:1;text-align:center;color:#fff;font-weight:800;font-size:${fs}px;letter-spacing:-.025em">Tempo</div>
  </body>`;
}

// 배경화면: cy = 마크 덩어리의 세로 중심(화면 높이 비율), ms = 마크 크기(짧은 변 비율), tag = 문구 표시
function wallHtml(w, h, { cy, ms, tag, gy }) {
  const short = Math.min(w, h), m = Math.round(short * ms), fs = Math.round(m * 0.36), gap = Math.round(m * 0.18), tfs = Math.round(fs * 0.3);
  const visH = m * 0.594 + gap + fs * 0.72 + (tag ? gap * 0.9 + tfs : 0);
  const start = h * cy - visH / 2;
  const top = Math.round(start - m * 0.203), textTop = Math.round(start + m * 0.594 + gap - fs * 0.14), tagTop = Math.round(start + m * 0.594 + gap + fs * 0.72 + gap * 0.9);
  return `<body style="margin:0;width:${w}px;height:${h}px;background:${glow(50, gy, 55)},radial-gradient(ellipse at 50% 100%,rgba(222,158,40,.07),rgba(0,0,0,0) 60%),#000;overflow:hidden;font-family:'Inter Display','Inter',sans-serif">
    <div style="position:absolute;left:${(w - m) / 2}px;top:${top}px;width:${m}px;height:${m}px">${mark()}</div>
    <div style="position:absolute;left:0;right:0;top:${textTop}px;line-height:1;text-align:center;color:#fff;font-weight:800;font-size:${fs}px;letter-spacing:-.03em">Tempo</div>
    ${tag ? `<div style="position:absolute;left:0;right:0;top:${tagTop}px;line-height:1;text-align:center;color:#8e8e93;font-weight:500;font-size:${tfs}px;letter-spacing:.02em">하나씩, 멈추지 않고.</div>` : ''}
  </body>`;
}

(async () => {
  const br = await chromium.launch();
  const shot = async (name, w, h, html) => {
    const p = await br.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    await p.setContent('<!doctype html><html><head><meta charset="utf-8"></head>' + html + '</html>');
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: path.join(OUT, name) });
    await p.close(); console.log('✓', name, w + 'x' + h);
  };
  await shot('apple-touch-icon.png', 180, 180, iconHtml(180, 0.84));
  await shot('icon-192.png', 192, 192, iconHtml(192, 0.84));
  await shot('icon-512.png', 512, 512, iconHtml(512, 0.84));
  await shot('maskable-512.png', 512, 512, iconHtml(512, 0.66));        // 가장자리가 잘려도 안전하도록 마크를 더 작게
  for (const [w, h] of [[1170, 2532], [1179, 2556], [1206, 2622], [1284, 2778], [1290, 2796], [1320, 2868]])
    await shot(`splash-${w / 3}x${h / 3}.png`, w, h, splashHtml(w, h));
  // 배경화면 (jpg): 아이폰 잠금화면은 시계·위젯이 위쪽을 쓰므로 로고를 아래쪽에 둔다
  const wall = async (name, w, h, o) => {
    const p = await br.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    await p.setContent('<!doctype html><html><head><meta charset="utf-8"></head>' + wallHtml(w, h, o) + '</html>');
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: path.join(WALL, name), type: 'jpeg', quality: 95 });
    await p.close(); console.log('✓ wallpapers/' + name, w + 'x' + h);
  };
  require('fs').mkdirSync(WALL, { recursive: true });
  await wall('tempo-iphone-lock.jpg', 1290, 2796, { cy: 0.74, ms: 0.3, tag: true, gy: 74 });
  await wall('tempo-iphone-home.jpg', 1290, 2796, { cy: 0.86, ms: 0.16, tag: false, gy: 60 });
  await wall('tempo-desktop-4k.jpg', 3840, 2160, { cy: 0.47, ms: 0.2, tag: true, gy: 47 });
  await wall('tempo-mac-16x10.jpg', 3024, 1890, { cy: 0.47, ms: 0.2, tag: true, gy: 47 });
  await br.close();
})();
