# Next Actions

**One thing at a time.** A Clear-style, gesture-driven to-do app that fits in a single page, runs offline, and optionally syncs across devices through your own private GitHub repository.

[**Live demo**](https://junguk2163007-ops.github.io/next-actions/) · MIT licensed · No framework, no build step, no account

## What it is

Most to-do apps ask you to admire a list. This one asks you to get rid of it. You write down the next action, act on it, and swipe it away — the way Clear does it, rebuilt from scratch in vanilla JavaScript.

The interface is deliberately narrow (a single 430 px column, even on a desktop monitor), so it feels the same in Safari on a Mac and on an iPhone. Everything you add is stored on the device; syncing is opt-in and uses storage you already own.

## Features

- **Gesture-first interaction** — no checkboxes, no menus.
  - Swipe right to complete, swipe left to delete
  - Pull down to create a new list or a new item
  - Long-press and drag to reorder
  - Built-in undo for accidental deletions and keyboard shortcuts on desktop
- **Offline by default** — a service worker precaches the app shell and serves it cache-first, so the app still opens and works with no network. Only same-origin app files are cached; sync requests pass straight through.
- **Synthesized sound feedback** — every effect is generated at runtime with the Web Audio API. No audio files are downloaded, and sound can be muted in the app.
- **Local-first storage** — lists persist per device in `localStorage`.
- **Optional real-time sync, on your own infrastructure** — the app writes its state to a JSON file in a **private** GitHub repository you choose. It polls every 3 seconds using `ETag` / `If-None-Match`, so an unchanged file comes back as `304 Not Modified` and costs no API quota. Public repositories are rejected by the app.
- **No third-party services** — no analytics, no backend, no sign-in. A sync token, if you use one, is kept only in that device's `localStorage`.

## Install it as an app

- **iPhone (Safari):** Share → **Add to Home Screen**
- **Mac (Safari):** File → **Add to Dock**

Both launch it full-screen, without browser chrome.

## How sync works (optional)

1. Create a private repository for the data (for example `next-actions-data`).
2. GitHub → **Settings → Developer settings → Fine-grained tokens** → grant access to that repository only, with **Contents: Read and write**.
3. Open **Sync** in the app and paste the token. A default repository is baked into the app; to use another one, enter `owner/repo token`.
4. On a second device, use **Copy connection code** on the first device and paste the code into the app.

When two devices edit at once, newly added lists and items are merged; for the rest, the last save wins. Tokens are stored only in each device's `localStorage`.

## Stack and layout

Plain HTML, CSS, and modern JavaScript (ES2020+), served as static files from GitHub Pages (`main` branch, repository root).

| File | Role |
| --- | --- |
| `index.html` | The whole app — UI, gesture handling, storage, sound synthesis, and sync client |
| `sw.js` | Service worker: precaches the shell, cache-first with background refresh |
| `manifest.webmanifest` | PWA metadata, icons, standalone display |
| `icons/` | App icons and iOS launch images |
| `.nojekyll` | Tells GitHub Pages to serve files as-is |

## 한국어 안내

다음 행동은 Clear 스타일의 제스처 투두 웹앱입니다. 지금 할 "다음 행동" 하나를 적고 관리합니다.

- 배포: GitHub Pages (main 브랜치 / 루트) — `https://<계정>.github.io/next-actions/`
- 앱처럼 실행: 아이폰은 Safari → 공유 → 홈 화면에 추가, 맥은 Safari → 파일 → Dock에 추가. 오프라인에서도 열린다(서비스 워커).
- 맥에서도 아이폰 폭(430px) 한 열로 보인다. 효과음은 외부 음원 없이 Web Audio로 직접 합성(기본 켜짐).
- 데이터: 기본은 기기별 localStorage 저장.

### 실시간 동기화 (선택)

앱 오른쪽 위 "동기화 켜기"를 누르면 내 **비공개** GitHub 저장소의 JSON 파일(`next-actions.json`)에 저장하고,
다른 기기는 3초 간격으로 변경을 확인해 반영한다(변경이 없으면 304라 요청 한도를 쓰지 않는다).

1. 비공개 저장소를 하나 만든다 (예: `next-actions-data`). 공개 저장소는 앱이 거부한다.
2. GitHub → Settings → Developer settings → Fine-grained tokens → 그 저장소만 선택, **Contents: Read and write**.
3. 앱의 "동기화 켜기"에 토큰을 붙여넣는다. (토큰만 붙여넣으면 기본 저장소 `junguk2163007-ops/claude-private`를 쓰고, 다른 저장소는 `주인/저장소 토큰`으로 입력)
4. 다른 기기: 첫 기기에서 "연결 코드 복사" → 다른 기기 앱에 붙여넣기.

동시에 편집하면 새로 추가한 목록·항목은 합치고, 그 외 같은 항목은 마지막 저장이 이긴다.
토큰은 각 기기의 localStorage에만 저장된다.

## License

[MIT](LICENSE) © 2026 junguk2163007-ops
