# PromptWakeup

AI CLI 예약 실행 앱 · Win/macOS · MIT

- Codex / Claude Code / Gemini CLI
- 예약: 작업 폴더·프롬프트·실행 시각 지정
- 실행: 내장 터미널·출력 저장·이력 삭제
- 닫기: 트레이 유지 / 종료
- CLI 설정: 이름 선택·경로 지정·재탐색

![PromptWakeup 소개](docs/captures/01-hook.png)
![PromptWakeup 사용 방법](docs/captures/02-how-to.png)
![PromptWakeup 작업 효율](docs/captures/03-efficiency.png)
![Windows 및 macOS 지원](docs/captures/04-windows-macos.png)

## Stack

- UI: React 19 · TS · Vite 6 · CSS · Zustand 5
- Desktop: Tauri 2 · Rust · Tokio
- Data: 로컬 JSON · Serde · Chrono
- Test: Vitest · Testing Library · Cargo test
- Quality/CI: ESLint · SonarJS · Prettier · rustfmt · Clippy · GitHub Actions

## 구조

- 화면 계층은 React 컴포넌트와 입력·조회 훅을 담당합니다.
- 서비스 계층은 Zustand의 작업 흐름과 Rust의 예약·실행·설정 로직을 담당합니다.
- 데이터 접근 계층은 Tauri IPC 어댑터와 Rust의 JSON 저장소·CLI 프로세스 어댑터를 담당합니다.

## Dev

Node LTS · Yarn 1.22 · Rust stable. Win: MSVC Build Tools + WebView2. macOS: Xcode CLI Tools.

```sh
npm i -g yarn@1.22.22
yarn install
yarn tauri dev
```

## Check

```sh
yarn format:check
yarn lint
yarn typecheck
yarn test
yarn test:windows
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D clippy::cognitive_complexity
cargo test --manifest-path src-tauri/Cargo.toml
```

## Build

```sh
yarn tauri build --no-bundle    # Win EXE
yarn tauri build --bundles app # macOS APP
```

수동 CI·배포·저장 경로: [배포](docs/distribution.md) · [검증](docs/verification.md)
