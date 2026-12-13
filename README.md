# PromptWakeup

AI에게 맡길 일을 원하는 시간에 실행하는 Windows와 macOS용 앱입니다. [MIT 라이선스](LICENSE)

- Codex, Claude, Gemini 등 데스크톱 앱과 CLI 에이전트로 작업을 예약하세요.
- 실행 기록에서 보낸 요청과 실행 상태를 확인하세요. CLI 결과는 파일로 열 수 있습니다.
- **창만 닫기**를 선택하면 예약한 시간에 작업을 실행합니다.

**사용 가이드**에서 연결부터 예약까지 순서대로 따라 할 수 있습니다. **원터치 설정**은 선택한 CLI를 설치·연결하고 새 예약의 기본 AI 에이전트로 지정합니다. 앱에서 CLI를 설치할 때는 Node.js LTS가 필요합니다.

**설정**에서 데스크톱 앱의 공식 설치 페이지를 열거나 이미 설치된 앱을 연결할 수 있습니다. 예약 전에 CLI의 인증 상태를 확인하고 데스크톱 앱에는 미리 로그인해 두세요.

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
- 데이터 접근 계층은 Tauri IPC 어댑터와 Rust의 JSON 저장소·에이전트 실행 어댑터를 담당합니다.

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
