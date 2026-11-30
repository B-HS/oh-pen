# Claude Code 호환 plugin 기능 검증 (2026-11-30)

## 자동 검사

- [x] `bun run typecheck`
- [x] `bun test` — hooks 설정·payload·bridge 실행(`src/hooks-config.test.ts`, `src/hooks-bridge.test.ts`), 사용량 집계(`src/session-usage.test.ts`), 계약·별칭·수명 주기 포함 103개
- [x] `bun run build:site` — server plugin과 TUI plugin 번들 생성
- [x] `oh-pencode verify` — 141 checks 통과

## 실서비스 확인

- [x] agent 파일에 `model:` 줄이 없는 상태에서 `pen_subagent`에 모델을 생략하면 manifest 별칭(`anthropic/sonnet#xhigh`)이 `claude-sonnet-5-5#xhigh`로 해석됨
- [x] Claude hook bridge 단위 실행 — `PreToolUse` exit 2 차단, `PostToolUse` 피드백, 설정 없음/비활성 시 무동작
- [ ] 실제 TUI에서 `/context`, sidebar Background, 알림의 화면 동작 — 이 세션은 TUI를 재시작하지 않아 미확인. 다음 새 세션에서 `/context`와 subagent 완료 알림을 확인한다.
- [ ] Claude hook이 실제 OpenCode 도구 호출에서 실행되는지 — 설정 파일을 수정하지 않으려고 실제 hook 마커 파일 검증은 생략했다. 위험: 사용자가 `cc-status`처럼 모든 도구 호출에 붙는 hook을 두면 호출마다 프로세스가 추가된다. 필요하면 `PEN_DISABLE_CLAUDE_HOOKS=1`.

## 리뷰 후속 (2026-12-01)

- [x] Stop hook `stop_hook_active`·2회 제한, hook 예외 격리, 초과 시 child 중단, exit 2만 피드백, 규칙 없을 때 조회 생략
- [x] hook이 실제 OpenCode 편집 호출에서 실행돼 `[hook]` 피드백이 모델에 도달한 것을 확인
- [x] 105 tests 통과, typecheck·build·전역 설치 verify 통과

## 확장 (2026-12-01)

- [x] 118 tests, typecheck, build, 전역 설치 verify
- [x] 예산 초과 시 child interrupt, worktree child session 생성, hook JSON deny·additionalContext, rate limit backoff 단위 검증
- [ ] 실제 worktree checkout에서 subagent가 파일을 수정하는 흐름과 subagent 트리·검증 패널의 TUI 화면은 미확인
- 위험: worktree가 실패하거나 native 호출이 시작되지 않으면 checkout과 빈 child session이 남는다. 경로는 `warnings`에 남기고 검토 후 수동 제거한다.

## 공식 문서 정합 (2026-12-01)

- [x] 120 tests, typecheck, build, 전역 설치 verify
- [x] worktree 이동 확인(`waitForSessionDirectory`), 429 status 재시도, 패널·keymap 이름 단위 검증
- [x] Stop/SubagentStop을 `session.execution.*` 이벤트로 전환 — `experimental.idle` 의존 제거
- [ ] `session.move`가 실제 worktree에서 즉시 반영되는지, synthetic `resume`으로 Stop이 이어지는지는 실서비스 미확인. 이동 확인이 실패하면 위임 준비가 중단된다.
- [ ] TUI `/context`와 패널·트리는 TUI 재시작 후 화면 확인 필요.

## 테스트 부채

- Stop hook이 `session.synthetic(resume: true)`로 턴을 이어 붙이는 흐름은 실제 서비스에서 미확인.
- TUI slot(`prompt.footer.status`, `session.panel`)은 타입검사와 번들 생성까지만 확인.
