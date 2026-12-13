# PromptWakeup

AI에게 맡길 일을 원하는 시간에 실행하는 Windows와 macOS용 앱입니다. [MIT 라이선스](LICENSE)

- Codex CLI, Claude Code, Gemini CLI로 작업을 예약하세요.
- 실행 기록에서 요청 내용과 상태를 확인하고 전체 결과를 파일로 열 수 있습니다.
- **창만 닫기**를 선택하면 예약한 시간에 작업을 실행합니다.

**사용 가이드**의 화면 예시를 따라 CLI 연결, 예약 작성, 결과 확인을 해 볼 수 있습니다. **설정 → 원터치 설정**은 선택한 CLI를 설치·연결하고 새 예약의 기본 AI 에이전트로 지정합니다. 앱에서 CLI를 설치할 때는 Node.js LTS가 필요합니다. 앱이 설치한 CLI의 경로는 사용자 PATH에 등록되며 새 터미널에서 명령을 실행할 수 있습니다. 예약하기 전에 설정에서 CLI의 로그인 상태를 확인하세요.

![PromptWakeup 소개](docs/captures/01-hook.png)
![PromptWakeup 사용 방법](docs/captures/02-how-to.png)
![PromptWakeup 작업 효율](docs/captures/03-efficiency.png)
![Windows 및 macOS 지원](docs/captures/04-windows-macos.png)

## 에이전트 스킬과 MCP

**설정 → CLI 에이전트 → 스킬·MCP**에서 에이전트별로 파일을 여러 개 선택하고 저장할 수 있습니다. 기존 예약도 다음 실행부터 저장된 목록을 사용합니다. 스킬은 실행할 때 원본 Markdown 파일을 읽어 해당 에이전트의 요청에 첨부합니다. MCP는 작업을 실행하는 단계에 적용합니다.

| 에이전트               | MCP 설정 파일                                                                                                                                                                                |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Codex CLI 0.134.0 이상 | `[mcp_servers]`가 포함된 TOML 또는 `mcpServers`가 포함된 JSON. 실행 시 임시 프로필을 사용합니다. [Codex 프로필 문서](https://learn.chatgpt.com/docs/config-file/config-advanced#profiles)    |
| Claude Code            | `mcpServers`가 포함된 JSON. [Claude CLI 옵션](https://code.claude.com/docs/en/cli-reference)                                                                                                 |
| Gemini CLI             | `mcpServers`가 포함된 JSON. 기존 사용자 설정을 바탕으로 실행용 설정을 만듭니다. [Gemini CLI 설정 문서](https://geminicli.com/docs/reference/configuration/#environment-variables)            |
| 직접 연결한 CLI        | `mcpServers`가 포함된 JSON. 해당 CLI의 설정 파일 옵션과 `{mcp_config}`를 실행 인수에 각각 한 줄로 입력하세요. 스크립트에서는 `PROMPT_WAKEUP_MCP_CONFIG` 환경 변수로 경로를 읽을 수 있습니다. |

스킬과 MCP 설정 파일은 UTF-8로 저장하세요. 스킬 파일과 MCP 설정 파일은 에이전트당 각각 합계 1 MB까지 등록할 수 있으며, 두 목록의 파일 경로 합계는 32 KiB까지 저장할 수 있습니다.

여러 MCP 파일에 같은 서버 이름이 있으면 저장할 때 해당 이름과 파일을 표시합니다. 파일을 수정하면 다음 실행에 반영됩니다. 직접 연결한 CLI의 실행 인수를 변경한 경우 대기 중인 예약도 다시 저장해야 새 인수가 적용됩니다.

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
