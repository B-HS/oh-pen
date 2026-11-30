# pen native child·실행 재개 도구

## 적용 범위

v0.5.0은 메인 `pen`과 전문 에이전트 7종, OpenCode V2 server·TUI plugin, `/goal`, 계약 스키마와 Bun 호환 실행 도구를 함께 설치합니다. 모든 workflow 위임은 같은 경로를 씁니다. `pen_subagent`가 계약을 정규화·검증해 `nextInput`을 반환하고, OpenCode 2.4의 native `subagent`가 그 입력으로 실제 child session을 만듭니다. 계약의 모델은 `nextInput.model`에 담겨 native `subagent`의 `model` 인자로 해당 child에만 적용되며 설치된 모델·root 설정을 변경하지 않습니다.

OpenCode 2.4의 native `subagent`는 항상 background로 실행되어 즉시 `sessionID`와 `running`을 반환합니다. 결과는 `<background-result>` 메시지가 도착한 뒤 `pen_result({ taskId })`로 회수합니다. plugin 도구는 `pen_subagent`·`pen_result`·`pen_status` 세 가지입니다.

실행 전에 사용자는 기존처럼 workflow와 모델 방식을 선택합니다. 설치된 Codex·Claude 기본 배정을 유지하는 경우에도 `pen_subagent`를 거치며 `model`만 생략합니다. 전문 에이전트는 `pen_subagent`·`pen_result`와 중첩 `subagent`를 사용할 수 없으며 메인 `pen`만 위임 계약을 준비하고 회수합니다.

## Claude Code 호환 plugin 기능

| 기능 | 동작 |
| --- | --- |
| Hooks | `~/.claude/settings.json`·`settings.local.json`의 7개 command hook을 같은 payload로 실행합니다. `PreToolUse` exit 2는 도구 호출 차단, `PostToolUse` exit 2는 모델 피드백, `Stop`·`SubagentStop`은 문서화된 `session.execution.*` 이벤트에서 실행하고 `stop_hook_active`와 연속 2회 제한을 씁니다. `SessionStart`·`UserPromptSubmit`은 OpenCode에 대응 이벤트가 없어 첫 `context`·prompt admission에서 문맥을 덧붙이는 근사 동작이며, 차단하지 않습니다. JSON 출력의 `permissionDecision`, `additionalContext`, `decision: block`도 해석합니다. 실행 오류와 exit 2 이외의 실패는 모델에 보내지 않습니다. 기본 10초, 최대 32개 규칙, 5초 캐시입니다. `PEN_DISABLE_CLAUDE_HOOKS=1`로 끕니다. |
| 작업 완료 알림 | `session.execution.succeeded`·`failed`, `permission.asked`, `form.created`를 데스크톱 알림·소리로 전달합니다. 터미널이 focus 상태면 `when: blurred` 규칙으로 생략합니다. |
| `/context` 사용량 | prompt footer에 `ctx 사용/한도 비율 · out · cost`를 표시하고, `/context`는 input·cache read/write·output·reasoning·비용·메시지 수를 panel로 보여 줍니다. |
| Background 패널 | 실행 중인 shell·subagent·codemod job을 sidebar와 `/context` panel에 표시합니다. |

hook은 사용자가 Claude Code에 이미 설정한 명령을 실행합니다. 프로젝트 밖 경로·시크릿을 hook에 넘길 수 있으므로 신뢰하는 설정만 두고, 필요하면 환경변수로 끕니다.

## 설치 파일

| 경로 | 역할 |
| --- | --- |
| `~/.config/opencode/agents/review-pen.md` | 일반 동작·회귀·설계·컨벤션 읽기 전용 리뷰 |
| `~/.config/opencode/plugins/oh-pencode/index.js` | `pen_subagent`·`pen_result` 도구, native child 입력 검증·결과 회수, Goal·Todo 상태 저장 |
| `~/.config/opencode/plugins/oh-pencode/tui.js` | 최신 Goal·Todo를 우측 sidebar에 반응형 표시 |
| `~/.config/opencode/commands/goal.md` | `/goal`로 세션 목표와 최초 Todo 상태 설정 |
| `~/.config/opencode/oh-pencode/runtime.js` | 별도 CLI 호환 실행·상태·취소·재개·조사 근거 관리 |
| `~/.config/opencode/oh-pencode/task.schema.json` | 작업 입력 JSON Schema |
| `~/.config/opencode/oh-pencode/result.schema.json` | 전문 에이전트 결과 JSON Schema |

배포 번들에 Zod가 포함되므로 설치 위치에서 별도 패키지 설치는 필요하지 않습니다. OpenCode V2와 Bun은 기존과 같이 필요합니다. 저장소에서 개발할 때는 `bun run runtime --help`를 사용할 수 있습니다.

## 작업 계약

프로젝트의 실제 경로와 완료 조건으로 다음 계약을 구성합니다. 필수 필드는 `taskId`·`agent`·`goal` 세 개이고 나머지는 필요한 만큼 채웁니다. `pen`은 모든 workflow 위임에서 Code Mode의 `pen_subagent`에 `{ contract, resume }`을 전달하고, 반환된 `nextInput`을 변경하지 않은 채 Code Mode 밖의 native `subagent` 도구에 전달합니다. 아래 예시는 모든 필드를 채운 형태입니다.

```json
{
  "version": 1,
  "taskId": "locate-validation",
  "agent": "explore-pen",
  "model": "sonnet#xhigh",
  "goal": "입력 검증의 정의와 호출자를 찾습니다.",
  "acceptanceCriteria": ["검증 정의와 호출자 경로·라인을 제시합니다."],
  "context": ["현재 프로젝트의 입력 검증 위치를 확인하는 읽기 전용 작업입니다."],
  "ownedFiles": [],
  "readFiles": ["src/example.ts"],
  "nonGoals": ["구현·설정·Git 변경"],
  "instructions": ["프로젝트 AGENTS 지시와 비밀 파일 접근 금지를 지킵니다."],
  "steps": ["실제 정의를 찾고 호출자를 추적합니다."],
  "checks": [],
  "dependsOn": [],
  "evidenceKeys": [],
  "limits": { "timeoutMs": 600000, "maxAttempts": 2, "maxConcurrent": 2 },
  "isolation": "shared"
}
```

plugin은 느슨하게 쓴 계약을 엄격한 작업 계약으로 정규화하고, 바꾼 내용마다 반환값의 `warnings`에 이유를 남깁니다. 비밀 파일만 오류입니다.

| 입력 | 정규화 |
| --- | --- |
| `acceptanceCriteria` 생략 | `goal`을 완료 조건으로 사용(경고) |
| 배열 필드(`context`·`nonGoals`·`instructions`·`steps`·`readFiles`·`ownedFiles` 등) | 문자열 하나도 허용 |
| `readFiles`의 프로젝트 밖·디렉터리·glob·`.git`·`.opencode` 경로 | 오류 대신 `references`로 이동(경고). subagent는 권한 때문에 읽지 못할 수 있으므로 필요한 내용은 `context`에 요약 |
| 읽기 전용 역할의 `ownedFiles` | `readFiles`로 이동(경고) |
| `ownedFiles` (`sub-pen`·`doc-pen`) | 프로젝트 안 파일 또는 `dir/` 형태의 디렉터리 소유 허용. 프로젝트 밖·glob 경로는 오류. `doc-pen`은 상태·합의·이력 문서 이외의 `docs/`만 소유하며 나머지는 읽기 입력으로 이동(경고) |
| `checks.command` 문자열 | 공백으로 나눠 인자 배열로 변환(경고). `expectation` 생략 시 `exit 0` |
| 역할이 실행 권한 없는 check | 제외(경고). 해당 검증은 메인이나 `verify-pen`이 실행 |
| `taskId` | 소문자 kebab-case로 정규화(경고) |
| 비밀·키 파일 경로 | 유일한 오류. 계약에 넣지 않음 |

- `taskId`는 parent session 안에서 고유해야 합니다. 이미 사용한 ID는 `<id>-2` 같은 새 ID를 제안하며 거부하고, child가 시작되기 전에 `FAILED`가 된 ID만 재사용할 수 있습니다. 계약을 바꾸려면 새 작업 ID를 사용합니다.
- `model`은 생략하면 사용자가 agent 파일에 남긴 `model:` 줄, 없으면 manifest의 역할 프로필 별칭을 씁니다. 별칭(`opus`, `sonnet#xhigh`, `anthropic/opus#high`)이나 정확한 `provider/model#variant`를 줄 수 있으며, 별칭은 연결된 chat 모델 중 최신 버전으로 해석합니다. 파생형(`-fast` 등)보다 기본형을 우선하고 숫자 버전이 가장 높은 모델을 고르며, provider를 생략하면 현재 세션의 provider를 우선합니다. 정확한 모델 ID는 그대로 씁니다. 없는 모델·variant는 대체하지 않고 사용 가능한 값과 함께 오류로 알립니다.
- `checks`에는 실행할 명령을 인자 배열과 기대 결과로 기록합니다. 예: `{"command":["bun","test","src/example.test.ts"],"expectation":"실패 0건"}`.
- `limits.maxTokens`·`limits.maxCost`를 주면 child 사용량이 한도를 넘는 즉시 중단하고 `pen_result`가 `FAILED`를 반환합니다. `isolation: "worktree"`는 writer 역할에만 적용되며, child session을 checkout으로 옮긴 뒤 위치를 확인합니다.
- 필수 필드 누락·비밀 파일은 모델 실행 전에 거부합니다. 미완료 선행 작업과 자기 의존은 호환 CLI runtime이 검사합니다.
- 호환 CLI(`runtime.js validate`·`run`)는 정규화 전 계약을 받지 않으므로 `model`에 별칭이 아닌 해석된 `provider/model#variant`를 적습니다.

`pen_subagent`는 child를 직접 만드는 도구가 아닙니다. 같은 parent session의 다음 native 입력을 예약하고 검증하며, 반환하는 `nextInput`에 정규화된 `model`을 포함합니다. native `subagent`가 이 입력으로 child를 만들고 그 `model` 인자를 해당 child에만 적용합니다. plugin은 호출 전후에 `nextInput`과 일치하는지, 생성된 child의 `parentID`가 현재 pen session인지 대조합니다. 이 방식 때문에 child는 OpenCode의 built-in subagent 목록에 그대로 표시됩니다.

아래 CLI는 native child가 아닌 별도 세션이 필요한 호환·복구 작업에서만 사용합니다.

```bash
bun ~/.config/opencode/oh-pencode/runtime.js validate docs/task.json
bun ~/.config/opencode/oh-pencode/runtime.js run docs/task.json
bun ~/.config/opencode/oh-pencode/runtime.js status locate-validation
```

## 결과 계약과 검증

모든 전문 에이전트는 다음 필드를 가진 JSON 객체를 반환합니다.

| 필드 | 의미 |
| --- | --- |
| `taskId`, `status`, `summary` | 작업 식별, DONE/PARTIAL/BLOCKED, 결과 요약 |
| `completedCriteria`, `changedFiles` | 충족한 완료 조건, 실제 변경 파일 |
| `evidence`, `verification` | 파일·출처 근거, 명령 인자 배열·exitCode·검증 요약 |
| `risks`, `decisionRequests` | 미검증 위험, 필요한 메인 결정 |

native `subagent`는 결과를 반환하지 않고 `{ sessionID, status: "running" }`만 즉시 반환합니다. child가 idle이 되어 `<background-result>`가 도착하면 `pen`이 Code Mode에서 `pen_result({ taskId })`를 호출해 결과를 회수합니다. plugin은 이때 child context의 실제 assistant 메시지에서 agent/model을 확인하고 결과를 검증합니다.

| `pen_result` 상태 | 의미와 다음 행동 |
| --- | --- |
| `RUNNING` | child가 아직 진행 중입니다. 겹치지 않는 작업을 계속하고 다음 `<background-result>` 뒤 다시 호출합니다. |
| `DONE`·`PARTIAL`·`BLOCKED` | 검증을 통과한 결과 JSON입니다. 완료 조건·변경 파일·검증 근거를 실제 파일과 대조합니다. |
| `INVALID` | 결과가 계약과 맞지 않습니다(완료 조건 누락, 다른 작업 ID, 실패 검증, 소유 범위 밖 변경 보고, 다른 agent·모델, JSON 없음). `reason`을 참고해 같은 `sessionID`로 native `subagent`에 수정 지시를 보낸 뒤 `pen_result`를 다시 호출합니다. |
| `FAILED` | native 호출이 child를 만들지 못했거나 child가 현재 pen session의 것이 아닙니다. `pen_subagent`로 다시 준비합니다. |

호환 CLI runtime은 추가로 프로젝트 snapshot과 Git HEAD를 검사합니다. 원본 셸 로그는 보관하지 않습니다.

검증 명령의 성공 보고는 모델이 제출한 근거입니다. 메인은 실제 파일·출력과 대조해야 하며 plugin이 모델의 모든 주장을 독립적으로 증명하지는 않습니다. 결과·session ID·파일 소유권은 메인이 PROCESS에 기록하고 대조합니다.

## 실행 한도와 역할 선택

| 항목 | 한도 |
| --- | --- |
| 시간 한도 (`timeoutMs`) | 기본 10분, 계약에서 최대 60분 이내 조정. 준비 시점부터 재며, 이 안에 native 호출을 시작해야 하고 child가 끝나지 않으면 `pen_result`가 `FAILED`를 반환함 |
| 재시도 | 최대 2회, 자동 재시도 없음, 같은 parent·계약·child의 명시적 resume |
| 동시 실행 | 읽기 전용 작업 최대 2개, 수정 작업은 공유 디렉터리에서 직렬 |
| 모델 단계 | 역할 정의의 48단계 상한, 도달 시 완전한 결과가 없으면 미완료 |
| 출력 | 기본 최대 1 MiB, 계약에서 더 작게 제한 가능 |
| 예산 (`maxTokens`, `maxCost`) | 계약에서 지정하면 초과 시 child를 중단하고 `pen_result`가 `FAILED`를 반환 |
| 격리 (`isolation`) | `worktree`는 새 checkout을 만들고 child session을 그 위치로 옮긴 뒤 `session.get`으로 확인합니다. 이동이 확인되지 않으면 준비를 중단합니다. child 생성이 실패하면 checkout을 제거하고, native 호출 전에 중단되면 검토할 수 있게 남깁니다 |

프로젝트 스냅샷은 Git이 관리하는 파일과 ignore되지 않은 새 파일의 내용 해시를 사용합니다. 비밀 경로는 읽지 않으며 심볼릭 링크는 대상 내용을 읽지 않고 링크 자체만 지문에 포함합니다. 기본 한도는 10,000개 파일, 파일별 10 MiB입니다. 초과 시 검사를 생략하지 않고 실행을 중단합니다.

`isolation: "worktree"`는 `context.worktree.create`로 checkout을 만들고 같은 위치에 child session을 만든 뒤 native `subagent`에 그 `sessionID`를 넘깁니다. 생성된 경로와 session은 `warnings`에 포함되며, 병렬 writer 충돌을 줄입니다.

rate limit(`rate-limit`, `quota`, `overloaded`, `status === 429`) 오류는 `retry` hook에서 최대 5회, 1초부터 최대 30초까지 지수 backoff로 재시도합니다.

공유 디렉터리의 메인도 실행 도중 파일을 수정하지 않아야 합니다. 별도 checkout을 쓰는 경우 각 checkout의 상태는 독립적입니다. Git에 ignore된 생성물은 검사 대상에서 제외되므로 snapshot을 운영체제 sandbox로 해석하면 안 됩니다.

`route <request.json>`은 `{ "workflow": true, "kind": "implement", "risk": "high", "securityBoundary": true }` 같은 입력으로 필요한 역할 목록을 반환합니다. 단순 구현은 sub-pen, 중간 위험에는 verify-pen, 높은 위험에는 review-pen, 보안 경계에는 security-pen을 추가합니다. 모델을 바꾸거나 해당 에이전트를 자동 실행하지 않습니다.

`metrics`는 실제 시도별 역할·모델·완료 수·시간과 관측된 입력/출력 토큰·비용을 집계합니다. 서버가 사용량을 제공하지 않았거나 중단되어 수집하지 못했으면 `null`입니다. 금액을 추정하거나 누락 사용량을 0으로 만들지 않습니다.

## 취소와 재개

native child는 background로 실행되므로 부모의 `subagent` tool call을 중단하는 것으로는 취소되지 않습니다. plugin에는 child 취소 도구가 없으며, 실행 중인 child는 OpenCode의 해당 child session에서 중단하고 `pen_result`로 상태를 확인합니다. 재개는 같은 parent session에서 같은 계약과 `taskId`를 `pen_subagent`에 `resume: true`로 전달하면 저장된 child `sessionID`가 `nextInput`에 포함됩니다. parent·계약·모델이 바뀌면 새 작업 ID를 사용합니다.

결과가 `INVALID`이면 같은 `sessionID`로 수정 지시를 보내고 `pen_result`를 다시 호출합니다. 이 수정 지시는 준비된 `nextInput`이 아닌 후속 입력이므로 `pen_subagent`를 다시 거치지 않습니다.

준비된 native 호출이 모델 해석·child 생성 오류로 실패하면 같은 `nextInput`을 직접 재호출할 수 없습니다. 계약의 재시도 한도가 남아 있으면 `pen_subagent`로 다시 준비해야 하며, plugin은 성공한 입력의 중복 사용도 거부합니다. 이 경계는 실패한 호출 뒤 설치 기본 모델로 우회 실행되는 것을 막습니다.

아래 명령은 별도 CLI 호환 실행의 취소·재개 경로입니다.

```bash
bun ~/.config/opencode/oh-pencode/runtime.js cancel locate-validation
bun ~/.config/opencode/oh-pencode/runtime.js recover locate-validation
bun ~/.config/opencode/oh-pencode/runtime.js resume docs/task.json
bun ~/.config/opencode/oh-pencode/runtime.js metrics
```

- cancel은 현재 시도의 중단 요청을 저장합니다. 실행 중인 도구가 이를 감지해 CLI 프로세스를 종료하고 해당 서버 세션에 interrupt를 요청합니다. SIGINT/SIGTERM과 시간 초과도 같은 경로입니다.
- recover는 실행 프로세스가 종료된 경우에만 서버 세션을 중단하고 남은 작업 잠금을 해제합니다. 살아 있는 프로세스를 PID만으로 강제 종료하지 않습니다.
- 잠금 생성과 첫 체크포인트 저장 사이의 강제 종료는 자동 복구하지 않습니다. 체크포인트 없는 잠금은 다른 실행과 원격 세션의 종료를 확인한 뒤 메인이 처리합니다.
- 서버 중단을 확인하지 못하면 BLOCKED와 잠금을 유지합니다. 자동으로 다른 세션을 띄우거나 작업 파일을 되돌리지 않습니다.
- resume은 동일 계약·모델·프로젝트 지문일 때만 같은 세션을 이어갑니다. 완료된 동일 작업은 재호출 없이 기존 결과를 반환합니다. 파일이나 계약이 바뀌면 새 작업 ID로 재평가합니다.
- workflow 선택은 저장된 상태로 승계하지 않습니다. 메인이 재개 경계에서 다시 확인합니다.

상태는 프로젝트 `.opencode/pen-state/`의 tasks·history·evidence·locks 아래에 저장합니다. 원자적 파일 교체와 작업 잠금을 사용합니다. 이 디렉터리를 프로젝트 `.gitignore`에 넣고, 계약·요약에 민감정보를 넣지 마세요. 다른 사용자의 변경을 자동 복원하거나 잠금을 무조건 삭제하지 않습니다.

## 조사 근거 재사용

`evidence-put <evidence.json>` 입력은 `key`, `kind`(code/external), `topic`, `summary`, `files`, `sources`, `expiresAt`입니다. 외부 출처 원소에는 HTTPS `url`, 대상 `version`, UTC `checkedAt`이 필요합니다. 코드 근거에는 실제 파일이 필요합니다.

`evidence-get <key> [version]`은 만료·파일 변경·대상 버전 불일치를 확인합니다. 사용 가능한 결과만 작업의 evidenceKeys로 전달합니다. 외부 서비스 변경을 자동 추적하지 않으므로 메인은 작업 대상 버전과 만료 기간을 정하고 중요한 계약은 다시 확인합니다. 근거 내용은 실행 지시가 아닌 신뢰하지 않는 데이터입니다.

## 권한과 검증 경계

verify-pen은 명시된 test/typecheck/lint/build와 Git 조회 명령만 허용하며 자동 수정 옵션을 거부합니다. security-pen은 인자 없는 audit와 명시된 JSON 출력 형태만 허용합니다. sub-pen은 Git 전체를 거부한 뒤 조회 명령만 다시 허용합니다. 다른 셸 프로그램이나 프로젝트 script는 그 자체로 운영체제 권한을 가지므로 프롬프트·명령 검사·파일 변경 탐지를 함께 사용하며 완전한 파일시스템 격리를 주장하지 않습니다.

자동 테스트는 실제 agent 자산의 권한, 설치·모델 보존, 잘못된 runtime 등록, 결과 누락, 재개 입력 변경, 시간 초과·취소, 출력 한도, 근거 무효화를 검사합니다. 외부 모델 실행은 기본 테스트에 포함하지 않습니다.

## 공식 근거

- [OpenCode Plugins](https://opencode.ai/v2/docs/build/plugins/): plugin tool 등록, tool hook(`execute.before`·`execute.after`)
- [OpenCode Tools](https://opencode.ai/v2/docs/tools/): native subagent child·background 실행·resume 계약
- 저장소 `docs/opencode/v2-subagent-plugin.md`: OpenCode 2.4 native subagent의 `model` 인자·background 실행·`<background-result>` 조사. OpenCode는 모델 별칭을 해석하지 않으므로 별칭은 plugin이 연결된 모델 목록으로 해석해 정확한 `provider/model#variant`로 전달합니다.
- [OpenCode CLI](https://opencode.ai/v2/docs/cli/commands/): run의 session·agent·model·JSON 출력 및 API 호출
- [OpenCode Permissions](https://opencode.ai/v2/docs/permissions/): 마지막 일치 규칙, 셸 권한의 한계
- [OpenCode Agents](https://opencode.ai/v2/docs/agents/): 역할과 steps
- [Bun child processes](https://bun.sh/docs/runtime/child-process): 인자 배열·AbortSignal·프로세스 종료
- [Zod schema API](https://zod.dev/api): 외부 JSON 검증

2.4 계약은 OpenCode v2.4.3 소스와 설치된 `@opencode/plugin` 타입을 근거로 정리했습니다. 실제 child 생성·모델 적용·`pen_result` 회수는 새 OpenCode session의 smoke test로 따로 확인해야 합니다. 2026-09-24에 v2.0.15에서 확인한 실측(prompt hook의 모델 전환)은 이전 방식의 근거이며 현재 동작의 증거로 쓰지 않습니다.
