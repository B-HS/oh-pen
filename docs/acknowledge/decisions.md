# 사용자 결정 · 합의 (2026-09-20)

> 컨벤션 `ai-process.md` §9에 따라 사용자의 명시적 결정과 전제를 기록한다.
> 이후 세션에서 같은 결정을 다시 묻지 않기 위한 근거다.

---

## 1. 목표

사용자 원문:

> opencode 의 공식 홈페이지를 먼저 확인하고 primary agent를 만들어서 현재 존재하는 plan/build agent를 숨기고 단독으로 사용할거야
> 해당 primary agent의 이름은 pen
> claude code의 auto-mode 와 동일하게 작동할거야
> claude code workflow처럼 당연히 sub-agent를 부를수도있어야하고 각 sub-agent에대해서 모델도 정해서 기동하게할수있어야겠지
> sub-pen 이라고 만들고 얘는 pen에서 지시를받아서 프롬프트를 상세하게 주입받아야만 기동하는 에이전트야. 메인 pen에서 지시가 모호한경우 다시 메인 pen 에 물어서 완벽한 상태로 돌아가는 sub-pen
> 기타 research 용 research-pen, codebase 탐색용 explore-pen, 외부 문서를 더욱더 심층적이고 완벽하게 읽는 doc-pen

정정: 최초 "worktree" 는 오기이며 **workflow**를 의미한다.

## 2. 결정 사항

| # | 항목 | 결정 | 비고 |
| --- | --- | --- | --- |
| D1 | 설치 대상 | **전역 `~/.config/opencode/`만** | 프로젝트별 설치는 지원하지 않는다 |
| D2 | 스택 | **Bun + TypeScript** | 컨벤션 `common.md` 준수 |
| D3 | workflow | 이번 작업은 **사용하지 않음** (메인 직접 수행) | 세션마다 재질문 대상 |
| D4 | 모델 배정 시점 | ~~D13의 재질문 없음~~ → **D17로 대체** | 2026-09-21 사용자 교정 |
| D5 | auto-mode 의미 | **시작 선택 이후 권한·실행 자동화** | D14·D17 함께 적용 |
| D6 | sub-pen 노출 | **노출** (`@` mention 가능) | hidden 처리하지 않는다 |
| D7 | docs 위치 | `oh-pencode/docs/` | |
| D8 | 서브에이전트 세트 | pen, sub-pen, research-pen, explore-pen, doc-pen **+ verify-pen, security-pen** (총 7) | 확장 가능하게 |
| D9 | installer 실행 방식 | **GitHub Pages + curl** | `curl -fsSL .../install.sh \| bash` |
| D10 | 설치 방식 | **installer 제작** (oh-my-openagent 스타일) | 지금 바로 전역에 설치하지 않는다 |
| D11 | 이번 세션 (2026-09-20) | 전수조사·정합성 검사·README 재작성·install:local 수정·무결성 검증 구현 | `scripts/build-site.ts`의 `verifyIntegrity`, manifest sha256, dead export 제거 포함 |
| D12 | 공식 사이트 디자인 | **trip 저장소의 `docs/DESIGN.md`를 디자인 계약으로 채택** | 랜딩은 Surface B(공개 페이지), docs는 Surface A(제품 콘솔). §1-2가 금지한 무단 통일을 피하려 `body.surface-a`/`body.surface-b` 스코프로 분리하고 팔레트 tier만 공유한다 |
| D13 | 모델 배정 | **현재 GPT 역할 배정을 작업 시작 질문의 기본값으로 사용** | convention 비강제, OpenCode 연결 모델 직접 지정·inherit 허용 |
| D14 | 자율 실행 | **시작 선택 이후 변경 요청은 검증·commit·일반 push까지 무중단 수행** | 새 권한·시크릿·공개 계약 결정·파괴 작업만 추가 질문 |
| D15 | Git 권한 | **일반 add·commit·push 자동 허용, 모든 force push 금지** | subagent Git mutation 금지, pen만 통합 |
| D16 | doc-pen | **공식 사용법이 재사용 가치가 있으면 `docs/**`에 문서화** | 기존 분류 우선, 없으면 `docs/references/`, PROCESS·acknowledge·history 제외 |
| D17 | 작업 시작 질문 | **새 도구 작업마다 workflow와 subagent 모델 방식을 함께 질문** | 기본 GPT 배정·pen 상속·역할별 연결 모델 중 선택, 재개 경계에서 재질문 |
| D18 | 작업별 모델 적용 | ~~agent `.md` 수정 금지, `opencode run --agent --model` 호출별 지정~~ → **D19로 대체** | v2.0.10 당시 native child 모델 전환 경로를 찾지 못해 별도 CLI를 사용했던 결정 |
| D19 | native child 호출별 모델 | **V2 plugin이 child prompt admission에서 session model을 전환** | native `subagent`가 `parentID`를 만들고 UI에 표시됨. 설치 agent·root 설정은 변경하지 않음 |
| D20 | 모델 프로필 | ~~Codex는 Sol xhigh/Luna max, Claude는 Opus 5.5 high/Sonnet 5 xhigh~~ → **D24로 대체** | 버전 고정 표기였던 결정 |
| D21 | Goal·Todo UI | **`/goal` + `pen_status` + TUI `sidebar.content`** | 세션 목표를 저장하고 최신 전체 Todo를 우측 sidebar에 표시 |
| D22 | Claude Code 설정 | **global CLAUDE.md·commands를 V2 경로에 symlink하고 project AGENTS 탐색 비활성화** | V2에는 Claude fallback이 없으므로 공식 경로와 환경 변수를 사용 |
| D23 | OpenCode 2.4 위임 경로 (2026-11-30) | **native `subagent`의 `model` 인자 + background 실행 + `pen_result` 회수** | 2.3부터 subagent가 background 전용이고 `model` 인자를 받음. D19의 prompt admission 전환을 대체 |
| D24 | 모델 표기 (2026-11-30) | **프로필·프롬프트·agent 파일에 버전을 쓰지 않음. 역할별 별칭은 manifest `modelAliases` 지침으로 두고 plugin이 위임마다 최신 모델로 해석. root `model`만 OpenCode 제약으로 설치 시 해석** | llm-rules 결정 3(룰에는 이름만)과 사용자 지시. Claude는 pen·sub·research·security·review에 Opus high, explore·doc·verify에 Sonnet xhigh |
| D25 | 위임 계약 입력 (2026-11-30) | **필수는 taskId·agent·goal, 나머지는 정규화하고 경고로 알림** | 외부·디렉터리 readFiles, 읽기 전용 ownedFiles, 누락 배열 때문에 반복 거부되던 문제 해소. 비밀 경로와 쓰기 역할의 외부 소유만 오류 |
| D26 | llm-rules 위임 규칙과 관계 (2026-11-30) | **D17 시작 질문 유지, workflow A 선택을 사용자의 위임 요청으로 간주** | llm-rules 코어는 요청 시에만 위임하지만 프로젝트 합의가 우선한다 |
| D27 | Claude Code hook 이식 (2026-11-30) | **`~/.claude/settings.json`의 PreToolUse·PostToolUse·Stop을 같은 payload로 실행** | 기존 시크릿 스캔·lint 피드백·Stop 가드를 그대로 재사용. exit 2만 차단/계속, 나머지는 경고. `PEN_DISABLE_CLAUDE_HOOKS=1`로 해제 |
| D33 | 웹 디자인 기준 (2026-12-01) | **Impeccable craft floor를 1회 적용: kicker·metric strip 제거, Schibsted Grotesk 셀프호스트, 모션·대비·모바일 정리** | 스킬 파일은 저장소에 상주시키지 않고 폰트 라이선스만 포함 |
| D32 | v0.5 문서·웹 (2026-12-01) | **package 0.5.0, README·랜딩에 예산·worktree·hook·sidebar·/context 반영, OpenCode 2.4 계약 문서를 사이트에 노출** | 현재 구현과 문서가 같은 상태를 설명하도록 동기화 |
| D31 | 공식 문서 정합 수정 (2026-12-01) | **Stop을 `session.execution.*` 이벤트로 전환, UserPromptSubmit 비차단, worktree 이동 확인, 429 status 재시도, panel·keymap 이름 정리** | 공식 문서에 없는 `experimental.idle`·prompt rejection 의존을 제거 |
| D30 | 위임 예산·격리·hook 확장 (2026-12-01) | **`maxTokens`·`maxCost` 초과 시 child 중단, `isolation: worktree`, hook 7종과 JSON 출력, rate limit backoff** | OpenCode 2.4 `session.create(location)`·`worktree.create`·`retry` hook으로 구현 |
| D29 | 리뷰 후속 수정 (2026-12-01) | **Stop hook 반복 제한·`stop_hook_active`, hook 예외 격리, 초과 시 child 중단, exit 2만 피드백** | adapter가 after/session hook 예외를 defect로 올리는 것을 확인하고 차단 |
| D28 | Claude TUI 기능 이식 (2026-11-30) | **완료 알림, `/context` 사용량, Background 작업 패널 추가** | focus 중에는 알림 생략, sidebar·panel과 prompt footer는 TUI slot으로 구현 |

## 3. 전제 (실측으로 확인)

| 전제 | 확인 방법 |
| --- | --- |
| OpenCode v2.0.10 | `opencode --version` |
| `hidden: true`로 build/plan 숨김 | `opencode debug agents` |
| markdown만으로 build/plan 숨김 가능 | 실측 |
| `default_agent` 동작 | 실측 |
| subagent tool에 model 파라미터 없음 | `ctx.tool.list()` 스키마 확인 |
| 런타임 모델 변경은 `.md` 편집으로 가능 | `session.hook("model.request")` 로그 |
| `opencode run --agent --model` 호출별 모델 적용 | v2.0.10 `research-pen` 호출 및 session export에서 `gpt-5.6-terra#medium`, `parentID` 없음 |
| plugin `agent.transform`은 실행 모델 미반영 | 실측 (부정 결과) |
| plugin child `prompt` hook의 `session.switchModel` 호출별 적용 | v2.0.15에서 설치 Luna low인 `explore-pen` child가 지정한 DeepSeek max로 실행되고 parentID가 유지됨 |
| `XDG_CONFIG_HOME` 무시 | 실측 |
| top-level `permissions`는 전 agent에 append | 실측 |

## 4. 컨벤션 적용

- `~/.claude/convention/` 의 문서를 기준으로 한다 (`~/AGENTS.md`가 참조).
- `docs/PROCESS.md`를 세션 간 상태 기준으로 삼는다.
- 커밋은 Conventional Commits, AI 트레일러 금지, 선별 스테이징.
- git 저장소: GitHub 원격 `https://github.com/B-HS/oh-pen.git`, `main` 단일 브랜치. Pages 배포는 `https://b-hs.github.io/oh-pen`.

## 5. 미해결 → 해소 완료

초기 미해결 항목 U1~U4는 모두 해소됐다.

| # | 항목 | 초기 선택지 | 해소 결과 |
| --- | --- | --- | --- |
| U1 | git 저장소 초기화 | `git init` 여부, 원격·Pages 설정 | 해소: GitHub 원격 `https://github.com/B-HS/oh-pen.git`, `main` 단일 브랜치, Pages 배포 |
| U2 | GitHub Pages 경로 | `<user>.github.io/oh-pencode` | 해소: `https://b-hs.github.io/oh-pen` |
| U3 | 인터뷰 UI 라이브러리 | `@clack/prompts` vs 자체 `readline` | 해소: `@clack/prompts` 채택 (src/interview.ts) |
| U4 | pen 허용 목록에 `*-pen` glob 사용 여부 | 확장 편의 vs 명시 통제 | 해소: **명시 목록** (사용자 결정, architecture.md §6) |
