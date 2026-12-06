# 다음 행동

Clear 스타일의 제스처 투두 웹앱. 지금 할 "다음 행동" 하나를 적고 관리한다.

- 배포: GitHub Pages (main 브랜치 / 루트) — `https://<계정>.github.io/next-actions/`
- 앱처럼 실행: 아이폰은 Safari → 공유 → 홈 화면에 추가, 맥은 Safari → 파일 → Dock에 추가. 오프라인에서도 열린다(서비스 워커).
- 맥에서도 아이폰 폭(430px) 한 열로 보인다. 효과음은 외부 음원 없이 Web Audio로 직접 합성(기본 켜짐).
- 데이터: 기본은 기기별 localStorage 저장.

## 실시간 동기화 (선택)

앱 오른쪽 위 "동기화 켜기"를 누르면 내 **비공개** GitHub 저장소의 JSON 파일(`next-actions.json`)에 저장하고,
다른 기기는 3초 간격으로 변경을 확인해 반영한다(변경이 없으면 304라 요청 한도를 쓰지 않는다).

1. 비공개 저장소를 하나 만든다 (예: `next-actions-data`). 공개 저장소는 앱이 거부한다.
2. GitHub → Settings → Developer settings → Fine-grained tokens → 그 저장소만 선택, **Contents: Read and write**.
3. 앱의 "동기화 켜기"에 토큰을 붙여넣는다. (토큰만 붙여넣으면 기본 저장소 `junguk2163007-ops/claude-private`를 쓰고, 다른 저장소는 `주인/저장소 토큰`으로 입력)
4. 다른 기기: 첫 기기에서 "연결 코드 복사" → 다른 기기 앱에 붙여넣기.

동시에 편집하면 새로 추가한 목록·항목은 합치고, 그 외 같은 항목은 마지막 저장이 이긴다.
토큰은 각 기기의 localStorage에만 저장된다.
