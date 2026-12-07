// 테스트 공용: 정적 서버 + GitHub Contents API 모의 서버(요청 수/바이트 계측 포함)
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png' };

function serve(file) {
  return new Promise(res => {
    const srv = http.createServer((req, rsp) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = file || '/index.html';
      const f = path.join(ROOT, p);
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rsp.writeHead(404); return rsp.end(); }
      rsp.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-cache' });
      rsp.end(fs.readFileSync(f));
    }).listen(0, '127.0.0.1', () => res({ srv, url: 'http://127.0.0.1:' + srv.address().port + '/' }));
  });
}

// GitHub Contents API 모의: private 저장소 1개, 파일 1개. ETag/304, sha 충돌(409) 지원.
function mockGithub(opts = {}) {
  const st = { content: null, sha: null, n: 0, stats: { get200: 0, get304: 0, put: 0, other: 0, bytesDown: 0, bytesUp: 0 }, log: [] };
  const hdr = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'ETag' };
  const sha = s => crypto.createHash('sha1').update(s).digest('hex');
  async function handle(route) {
    const req = route.request(), url = new URL(req.url()), m = req.method();
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: hdr });
    const json = (status, o, extra) => {
      const b = JSON.stringify(o);
      if (status === 200) st.stats.bytesDown += Buffer.byteLength(b);
      return route.fulfill({ status, headers: { ...hdr, 'content-type': 'application/json', ...(extra || {}) }, body: b });
    };
    if (/^\/repos\/[^/]+\/[^/]+$/.test(url.pathname)) { st.stats.other++; return json(200, { private: opts.public ? false : true, permissions: { push: true } }); }
    if (!/\/contents\//.test(url.pathname)) return route.fulfill({ status: 404, headers: hdr, body: '{}' });
    if (m === 'GET') {
      if (st.content == null) { st.stats.other++; return json(404, { message: 'Not Found' }); }
      const etag = '"' + st.sha + '"';
      if (req.headers()['if-none-match'] === etag) { st.stats.get304++; return route.fulfill({ status: 304, headers: { ...hdr, etag } }); }
      st.stats.get200++;
      return json(200, { sha: st.sha, content: Buffer.from(st.content).toString('base64'), encoding: 'base64' }, { etag });
    }
    if (m === 'PUT') {
      const body = JSON.parse(req.postData());
      st.stats.put++; st.stats.bytesUp += Buffer.byteLength(req.postData());
      if (st.content != null && body.sha !== st.sha) return json(409, { message: 'sha mismatch' });
      if (st.content == null && body.sha) return json(422, { message: 'invalid' });
      st.content = Buffer.from(body.content, 'base64').toString();
      st.sha = sha(st.content + (++st.n));
      return json(200, { content: { sha: st.sha } });
    }
    return route.fulfill({ status: 405, headers: hdr, body: '{}' });
  }
  return { st, handle, doc: () => (st.content ? JSON.parse(st.content) : null) };
}

const TOKEN = 'github_pat_TESTTESTTESTTESTTESTTESTTESTTEST';
const sleep = ms => new Promise(r => setTimeout(r, ms));
function launch() {
  const { chromium } = require('playwright');
  return chromium.launch();
}
module.exports = { serve, mockGithub, TOKEN, sleep, launch, ROOT };
