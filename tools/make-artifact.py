#!/usr/bin/env python3
"""index.html(Pages 버전)을 claude.ai 아티팩트용 단일 파일로 변환한다.

사용법:  python3 tools/make-artifact.py [출력경로]      (기본: dist/artifact.html)

변환 내용 (index.html 구조가 바뀌어 패턴을 못 찾으면 조용히 넘어가지 않고 실패한다):
  1. manifest / icon / apple-touch-icon / apple-touch-startup-image <link> 제거
  2. 서비스워커 등록 블록 제거
  3. 동기화 라벨(local)을 '이 기기에만 저장'으로
  4. (openSheet 의 아티팩트 분기는 index.html 에 이미 있으므로 변환 없이 존재만 검증)
  5. 시작 블록: applyHash() 후 initRemote()만 호출 (loadGh/startGh 경로 제거)
  6. <title> 뒤에 claude:search 메타 추가 (아티팩트 게시 규칙)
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
# 3b. 배경화면 내려받기 링크는 상대 경로라 아티팩트에선 깨짐 → 제거 (Pages 버전에서 받으면 됨)
html = sub_once(r'\s*<h3>배경화면 받기[^\n]*</h3>\s*<div id="shWall">.*?</div>', '', html, '배경화면 링크')
# 3c. 위젯 스크립트는 같은 사이트의 파일을 읽으므로 아티팩트에선 제거 (Pages 버전에서 복사)
html = sub_once(r'<!--W-->.*?<!--/W-->', '', html, '위젯 블록')
# 3d. 날짜 목록 자동 만들기 토글은 Pages 버전 전용
html = sub_once(r'<!--D-->.*?<!--/D-->', '', html, '날짜 목록 블록')
# 3e. 메모 가져오기 버튼은 Pages 버전 전용 (GitHub Actions 실행)
html = sub_once(r'<!--P-->.*?<!--/P-->', '', html, '가져오기 버튼 블록')
# 4. (openSheet 의 아티팩트 분기는 index.html 안에 claude.use 감지로 이미 들어 있음 → 변환 불필요, 검증만)
if "claude.use" not in html or 'shArt' not in html:
    sys.exit('변환 실패: openSheet 의 아티팩트 분기(claude.use / shArt)가 index.html 에 없어요')
# 5. 시작 블록
html = sub_once(r"\(function\(\)\{\n\s*/\* 다른 기기에서 받은 링크.*?\n\}\)\(\);\n\}\)\(\);\n</script>",
                "(function(){\n  applyHash();\n  initRemote();\n})();\n})();\n</script>", html, '시작 블록')

# 6. 아티팩트 규칙: <title> 바로 뒤에 claude:search 메타 (페이지가 무엇인지 2~4문장)
SEARCH = ('Tempo는 지금 할 다음 행동을 한 줄씩 적는 한국어 투두 앱이다. 검은 바탕에 라즈베리에서 앰버로 이어지는 그라데이션 행이 쌓이고, '
          '오른쪽으로 밀면 완료, 왼쪽으로 밀면 삭제, 위로 당기면 새 항목이 생기며 길게 눌러 순서를 바꾼다. Clear 앱 스타일의 제스처 할 일 목록, 체크리스트, to-do list.')
html = sub_once(r'(<title>[^<]*</title>)', lambda m: m.group(1) + '\n<meta name="claude:search" content="' + SEARCH + '">', html, 'title')

# 검증
for bad in ('wallpapers/', 'id="shWidget"',  'rel="manifest"', 'apple-touch', "register('sw.js')", 'loadGh();', 'startGh(saved)'):
    if bad in html:
        sys.exit(f'변환 검증 실패: 결과물에 "{bad}" 가 남아 있어요')
if 'initRemote();' not in html:
    sys.exit('변환 검증 실패: initRemote 호출이 없어요')

out_path.parent.mkdir(parents=True, exist_ok=True)
out_path.write_text(html, encoding='utf-8')
print(f'OK {out_path} ({len(src)} → {len(html)} bytes)')
