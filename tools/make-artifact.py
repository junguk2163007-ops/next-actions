#!/usr/bin/env python3
"""index.html(Pages 버전)을 claude.ai 아티팩트용 단일 파일로 변환한다.

사용법:  python3 tools/make-artifact.py [출력경로]      (기본: dist/artifact.html)

변환 내용 (index.html 구조가 바뀌어 패턴을 못 찾으면 조용히 넘어가지 않고 실패한다):
  1. manifest / icon / apple-touch-icon / apple-touch-startup-image <link> 제거
  2. 서비스워커 등록 블록 제거
  3. 동기화 라벨(local)을 '이 기기에만 저장'으로
  4. openSheet(): claude.use 가 있으면 GitHub 연결 시트를 열지 않음
  5. 시작 블록: applyHash() 후 initRemote()만 호출 (loadGh/startGh 경로 제거)
아티팩트 게시는 claude.ai 채팅에서만 가능하다 → 이 출력물을 채팅에서 아티팩트로 갱신해 달라고 요청.
"""
import re, sys, pathlib

root = pathlib.Path(__file__).resolve().parent.parent
src = (root / 'index.html').read_text(encoding='utf-8')
out_path = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else root / 'dist' / 'artifact.html'


def sub_once(pattern, repl, text, label, flags=re.S):
    new, n = re.subn(pattern, repl, text, count=0, flags=flags)
    if n < 1:
        sys.exit(f'변환 실패: "{label}" 패턴을 index.html에서 찾지 못했어요 (구조가 바뀌었다면 이 스크립트도 고쳐야 해요)')
    return new


html = src
# 1. 링크 제거
html = sub_once(r'^<link rel="(?:manifest|icon|apple-touch-icon|apple-touch-startup-image)"[^\n]*\n', '', html, 'link 태그', re.M)
# 2. 서비스워커 등록 블록 제거
html = sub_once(r"if\('serviceWorker' in navigator&&window\.isSecureContext\)\{.*?\n\}\n", '', html, '서비스워커 등록')
# 3. 라벨
html = sub_once(r"local:'[^']*'", "local:'이 기기에만 저장'", html, 'SYNC.local')
# 4. 시트 열기 차단
html = sub_once(r"function openSheet\(\)\{\n\s*if\(artifactSync\) return;",
                "function openSheet(){\n  if(artifactSync||(typeof claude!=='undefined'&&claude&&claude.use)) return;", html, 'openSheet')
# 5. 시작 블록
html = sub_once(r"\(function\(\)\{\n\s*/\* 다른 기기에서 받은 링크.*?\n\}\)\(\);\n\}\)\(\);\n</script>",
                "(function(){\n  applyHash();\n  initRemote();\n})();\n})();\n</script>", html, '시작 블록')

# 검증
for bad in ('rel="manifest"', 'apple-touch', "register('sw.js')", 'loadGh();', 'startGh(saved)'):
    if bad in html:
        sys.exit(f'변환 검증 실패: 결과물에 "{bad}" 가 남아 있어요')
if 'initRemote();' not in html:
    sys.exit('변환 검증 실패: initRemote 호출이 없어요')

out_path.parent.mkdir(parents=True, exist_ok=True)
out_path.write_text(html, encoding='utf-8')
print(f'OK {out_path} ({len(src)} → {len(html)} bytes)')
