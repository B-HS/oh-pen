# OpenCode 2.4 위임 계약·모델 별칭 검증 (2026-11-30)

## 자동 검사

- [x] `bun run typecheck` 통과 (`@opencode/plugin` 2.4.3 타입 기준)
- [x] `bun test` 통과 — 정규화(`src/task-normalize.test.ts`), 별칭(`src/model-alias.test.ts`), 작업 수명 주기(`src/opencode-plugin-tasks.test.ts`), native 입력 비교(`src/opencode-plugin-native-subagent.test.ts`)
- [x] `bun run build:site` 로 server·TUI plugin 번들 생성

## 재현 케이스

| 이전 오류 | 현재 동작 |
| --- | --- |
| 외부 저장소·`~/.config` 경로 `readFiles` 거부 | `references` 로 이동하고 경고 |
| 읽기 전용 역할 `ownedFiles` 거부 | 읽기 입력으로 이동하고 경고 |
| `readFiles` 생략 시 `expected array` | 빈 배열 기본값 |
| native `subagent` 후 `정상적으로 끝난 assistant 결과가 없습니다.` | `execute.after` 는 child ID만 기록, `pen_result` 가 완료 후 검증 |

## 테스트 부채

- [x] 실서비스 end-to-end: 전역 설치 후 plugin 재로드, 이전에 거부되던 입력(외부·디렉터리 readFiles, 읽기 전용 ownedFiles, 문자열 check, 대문자 taskId)과 `model: "sonnet"` 으로 `smoke-oc24-alias` 준비 → native `subagent` background 실행 → `pen_result` DONE, 실행 모델 `anthropic/claude-sonnet-5-5` 일치.
- [x] `oh-pencode verify` 통과(141 ok). 설치 직후 첫 실행은 서비스가 agent 설정을 다시 읽기 전이라 모델 불일치로 실패했고 재실행에서 통과했다.
- 미확인: background child 를 중간에 중단하는 방법(2.4 TUI 동작)과 `INVALID` 후 같은 sessionID 수정 지시의 실서비스 흐름.
- `@opencode/plugin` 2.4.3 의 peer `@opentui/core >=0.8.0` 과 devDependency 0.5.10 불일치. TUI plugin은 런타임에 OpenCode 내장 모듈을 쓰고 타입검사는 통과한다. TUI 수정 작업 때 0.8 계열로 올린다.
