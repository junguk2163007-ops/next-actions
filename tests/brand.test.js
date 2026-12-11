// 브랜딩 점검: 이름이 Tempo 로 통일, 아이콘·스플래시 파일이 실제로 있고 크기가 맞는지, 서비스워커 캐시 목록이 유효한지
const fs = require('fs'), path = require('path'), assert = require('assert');
const R = p => path.join(__dirname, '..', p);
const dim = f => { const d = fs.readFileSync(R(f)); return [d.readUInt32BE(16), d.readUInt32BE(20)]; };
const html = fs.readFileSync(R('index.html'), 'utf8'), man = JSON.parse(fs.readFileSync(R('manifest.webmanifest'), 'utf8')), sw = fs.readFileSync(R('sw.js'), 'utf8');
assert(/<title>Tempo<\/title>/.test(html), '문서 제목');
assert(/apple-mobile-web-app-title" content="Tempo"/.test(html), '홈 화면 이름');
assert.strictEqual(man.name, 'Tempo'); assert.strictEqual(man.short_name, 'Tempo');
for (const i of man.icons) { const [w, h] = dim(i.src); assert.strictEqual(i.sizes, w + 'x' + h, i.src + ' 크기'); }
assert.deepStrictEqual(dim('icons/apple-touch-icon.png'), [180, 180]);
const links = [...html.matchAll(/<link rel="apple-touch-startup-image" media="\(device-width:(\d+)px\) and \(device-height:(\d+)px\)[^"]*" href="([^"]+)"/g)];
assert.strictEqual(links.length, 6, '스플래시 링크 6개');
for (const [, w, h, href] of links) assert.deepStrictEqual(dim(href), [w * 3, h * 3], href + ' = 기기 크기 ×3');
for (const f of [...sw.matchAll(/'((?:icons\/)?[\w.\-]+\.(?:png|webmanifest|html))'/g)].map(m => m[1])) assert(fs.existsSync(R(f)), 'SW 캐시 대상 없음: ' + f);
assert(!/Next Actions|다음 행동<\/title>/.test(html), '옛 이름 잔재');
console.log('PASS brand');
