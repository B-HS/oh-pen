# OpenCode V2.4 native subagent tool · plugin API · 모델 지정 계약

> 확인 일시: 2026-11-30 22:08 (KST, 이 문서 파일 mtime 기준. `date` 명령은 shell 권한 거부로 실행하지 못했다)
> 대상 버전: OpenCode 2.4.x (설치본 v2.4.3), `@opencode/plugin` 2.4.3
> 비교 기준: `@opencode/plugin` 2.0.15 (기존 `v2-agents.md`·`v2-install-surface.md` 는 v2.0.10~2.0.15 기준)
> 근거 우선순위: 공식 문서 → 공식 저장소 소스(태그 `v2.4.3`) → 설치된 `node_modules/@opencode/plugin` 타입·JS

---

## 1. 목적과 적용 범위

oh-pencode plugin(`src/opencode-plugin.ts`)이 의존하는 다음 계약이 OpenCode 2.4.x 에서 어떻게 달라졌는지 기록한다.

- native `subagent` tool 의 입력 필드, 실행 방식(foreground/background), 반환 metadata.
- `tool.hook` 의 `execute.before` / `execute.after` 호출 시점과 오류 처리.
- agent markdown `model` 과 `subagent` tool `model` 파라미터가 받는 값의 범위(별칭 지원 여부).
- `@opencode/plugin` 2.0.15 → 2.4.3 의 `tool.transform`, `session.hook`, `tool.hook`, `session.switchModel`, storage 변경.

이 문서는 코드를 바꾸지 않는다. 8장의 권장 변경은 메인이 결정할 입력이다.

## 2. 출처

| 약칭 | URL | 용도 |
| --- | --- | --- |
| DOC-TOOLS | <https://opencode.ai/v2/docs/tools/> (Subagent 절) | 공식 tool 설명 |
| DOC-AGENTS | <https://opencode.ai/v2/docs/agents/> (Modes, Options → Model) | agent mode·model 규칙 |
| DOC-MODELS | <https://opencode.ai/v2/docs/models/> (Aliases, References, Variants, Caveats) | model selector 형식·별칭 |
| DOC-SERVER | <https://opencode.ai/v2/docs/build/plugins/server> (Sessions, Hooks → Tools·Sessions, Storage) | plugin API |
| DOC-API | <https://opencode.ai/docs/api> (`experimental.session.wait`) | `session.wait` 의미 (웹 검색 발췌로 확인) |
| SRC-SUBAGENT | <https://raw.githubusercontent.com/anomalyco/opencode/v2.4.3/packages/core/src/tool/plugin/subagent.ts> | subagent tool 입력·실행·반환 |
| SRC-TOOL | <https://raw.githubusercontent.com/anomalyco/opencode/v2.4.3/packages/core/src/tool.ts> | hook 호출 순서 |
| SRC-RUNTIME | <https://raw.githubusercontent.com/anomalyco/opencode/v2.4.3/packages/core/src/tool/runtime.ts> | 입력 decode |
| SRC-JOB | <https://raw.githubusercontent.com/anomalyco/opencode/v2.4.3/packages/core/src/session/subagent-job.ts> | background job |
| SRC-DEPTH | <https://raw.githubusercontent.com/anomalyco/opencode/v2.4.3/packages/core/src/session/subagent-depth.ts> | 중첩 깊이 |
| SRC-MODEL | <https://raw.githubusercontent.com/anomalyco/opencode/v2.4.3/packages/schema/src/model.ts> (`Model.Ref.parse`) | selector 파서 |
| SRC-CFGMODEL | <https://raw.githubusercontent.com/anomalyco/opencode/v2.4.3/packages/schema/src/config/model.ts>, `.../config/agent.ts` | config `model` 스키마 |
| SRC-OLD | 같은 경로의 `v2.0.15`, `v2.2.0`, `v2.3.0` 태그 `subagent.ts` | 버전별 차이 |
| NPM | <https://registry.npmjs.org/@opencode%2fplugin/latest>, <https://registry.npmjs.org/-/package/@opencode%2fplugin/dist-tags> | 최신 버전 |
| PKG-OLD | <https://unpkg.com/@opencode/plugin@2.0.15/dist/promise/{tool,session,storage,plugin,adapter}.js·.d.ts> | 2.0.15 타입 |
| LOCAL | `node_modules/@opencode/plugin/dist/**` (설치본 2.4.3) | 2.4.3 타입·adapter |

## 3. 결론 요약

| 질문 | 결론 (v2.4.3) | 근거 |
| --- | --- | --- |
| `subagent` 입력 필드 | `agent`, `description`, `prompt`, `model?`, `sessionID?`. **`background` 는 없다.** | SRC-SUBAGENT `Input` |
| 실행 방식 | **항상 background.** 호출 즉시 `sessionID` 와 `status: "running"` 을 반환한다. | DOC-TOOLS, SRC-SUBAGENT `description`·`backgroundResult` |
| `execute.after` 시점 | tool 의 `execute` 가 반환한 직후다. child 는 시작만 된 상태(`running`)이며 **완료 전**이다. | SRC-TOOL `executeTool`, SRC-SUBAGENT |
| 반환 metadata 키 | `metadata: { sessionID, status: "running" }`. 키는 `sessionID` 하나다. | SRC-SUBAGENT |
| 모델 별칭 | `latest`·family 명 별칭은 **지원하지 않는다.** `provider/model` 또는 `provider/model#variant` 와 expanded 객체만 받는다. | SRC-CFGMODEL, SRC-MODEL, SRC-SUBAGENT `resolveModelRef` |
| `@opencode/plugin` 최신 | `latest` = `2.4.3`. 설치본과 같다. | NPM, LOCAL |
| plugin API 변경 | 2.0.15 → 2.4.3 에서 사용 중인 API 이름·호출 형태는 유지된다. 7장 표의 "동작 변화"(`execute.before` reject 처리, peer 의존성)와 신규 hook 에 주의한다. | PKG-OLD, LOCAL |

현재 plugin 의 가정(foreground, `execute.after` 에서 child 결과 즉시 읽기, `background:true` 거부)은 **foreground 가 기본이던 v2.2.x 이하에만 맞는다.** v2.3.0 이상에서는 맞지 않는다(8장).

## 4. native `subagent` tool 계약 (v2.4.3)

### 4.1 입력 필드

SRC-SUBAGENT 의 `Input` 스키마다.

| 필드 | 타입 | 필수 | 의미 |
| --- | --- | --- | --- |
| `agent` | string | 예 | 실행할 agent ID. `subagent`·`all` mode 만 가능하다. 없으면 `Unknown agent: <id>`, `primary` 면 `Agent <id> cannot run as a subagent` 로 실패한다. |
| `description` | string | 예 | 3~5단어 라벨. child session 의 `title` 이 된다. |
| `prompt` | string | 예 | child 에 줄 작업. 새 child 는 앞에 `You are a subagent spawned by another session.` 한 줄이 붙고, `sessionID` 로 이어가는 후속 호출은 그대로 전달된다. |
| `model` | string | 아니오 | `providerID/modelID` 또는 `providerID/modelID#variant`. 필드 설명은 "사용자가 명시적으로 요청하지 않으면 설정하지 말라"고 모델에게 지시한다. 값은 사용 가능한 **chat model** 이어야 한다. |
| `sessionID` | Session.ID | 아니오 | 기존 child 에 후속 입력을 보낸다(실행 중이든 끝났든). 생략하면 새 child 를 만든다. 현재 session 의 child 가 아니면 `Session <id> is not a child of the current session` 으로 실패한다. |

- `background` 는 v2.4.3 `Input` 에 없다. 모델에 노출되는 JSON Schema 는 `Schema.toJsonSchemaDocument(schema, { onExcessProperty: "error" })` 로 만들어지므로(SRC-RUNTIME `toJsonSchema`) 모델은 `background` 를 보지 못한다.
- 실행 시 decode 는 `Schema.decodeUnknownEffect(codec)(value, { errors: "all" })` 이며 excess property 옵션을 지정하지 않는다(SRC-RUNTIME `validateInput`). 모델이 `background` 를 억지로 보냈을 때 무시되는지 거부되는지는 Effect 기본값에 달렸고 이번 조사에서 확인하지 못했다.
- core 의 `execute.before` hook 이 `model: ""`, `sessionID: ""` 빈 문자열을 삭제한다(SRC-SUBAGENT 끝부분). 이 hook 이 plugin hook 보다 먼저 실행되는지는 확인하지 못했다.

### 4.2 실행 방식

DOC-TOOLS: "Subagents always run in the background. The call returns immediately with a `sessionID`, and the parent receives a `<subagent>` message when the child goes idle, and again after each later round of work." DOC-AGENTS 도 같은 내용이다.

SRC-SUBAGENT 의 `execute` 흐름이다.

1. 부모 session 조회 → 깊이 제한 검사(`experimental.subagent_depth`, 기본 1, SRC-DEPTH).
2. `agents.resolve(agent)` → `permission.assert({ action: "subagent", resources: [agent.id] })`.
3. `sessionID` 가 있으면 기존 child 조회, 없으면 `sessions.create({ parentID, title: description, agent, model })`.
4. `sessions.prompt({ sessionID: child.id, text, resume?: false })`. 이미 실행 중인 child 가 아니면 `resume: false` 로 깨우지 않고 넣는다.
5. `subagents.start(recovery)` → `Job.start({ ..., background: true, run: execution.resume(childId) })` (SRC-JOB).
6. `backgroundResult(child.id)` 반환.

foreground 대기 코드(`jobs.block`)는 v2.4.3 에 없다. 소스 설명문은 `<background-result kind="subagent">` 메시지를 말하고 DOC-TOOLS 본문은 `<subagent>` 라고 적는다. 공식 문서가 소스보다 한 단계 늦다.

### 4.3 반환 형태

```ts
Output = { sessionID: SessionSchema.ID, status: "running", output: string }
```

- `result.output` = 위 객체. `output` 문자열은 `The subagent is working in the background (sessionID: <id>). You will receive a <background-result kind="subagent"> message ...` 로 시작하는 안내문이다.
- `result.content` = 같은 안내문의 text content.
- `result.metadata` = `{ sessionID: <child id>, status: "running" }`.
- child 최종 응답은 이 반환에 **포함되지 않는다.** 부모는 child 가 idle 이 될 때마다 `<background-result kind="subagent">` 메시지를 받는다.

### 4.4 모델 결정 우선순위

새 child 생성 시 `model = override ?? agent.model ?? parent.model` (SRC-SUBAGENT).

- `override` = 입력 `model` 을 `resolveModelRef` 로 검증한 값.
- `sessionID` 로 기존 child 를 이어갈 때: `override` 가 있으면 `switchModel`, 없고 agent 가 바뀌면 `agent.model` 로 전환, 둘 다 아니면 child 의 기존 모델을 유지한다.

`resolveModelRef` 검사 순서:

1. `Model.Ref.parse` 실패 → `Invalid model "<x>". Use "providerID/modelID" or "providerID/modelID#variant".`
2. `models.available()` 에서 `providerID` 와 `id` 가 **정확히 같은** chat model 탐색. 없으면 `is not available`, image·video·decision 모델이면 "subagents need a chat model".
3. `variant` 가 있으면 `model.variants` 에 있어야 한다. 없으면 사용 가능한 variant 목록과 함께 실패한다.

### 4.5 버전별 차이

| 버전 | 입력 | 실행 | 완료 반환 |
| --- | --- | --- | --- |
| v2.0.15 | `agent, description, prompt, model?, sessionID?, background?` | foreground 기본, `background:true` 면 즉시 반환 | foreground 완료 시 `status: "completed"` + `<subagent sessionID=… state="completed">…</subagent>` |
| v2.2.0 | 동일 (+ 빈 문자열 `model`·`sessionID` 제거 hook) | foreground 기본 | 동일 |
| v2.3.0 | `background` 삭제 | 항상 background | `status: "running"` 만 존재 |
| v2.4.3 | v2.3.0 과 같음 (`SubagentDepth` 모듈화, `video` 모델 거부 추가) | 항상 background | `status: "running"` 만 존재 |

- v2.0.15·v2.2.0 에서 foreground 가 길어지면 `result.type === "backgrounded"` 로 background 전환될 수 있다(SRC-OLD). 따라서 foreground 에서도 `execute.after` 가 항상 완료 후라고 보장되지는 않았다.
- 정확히 어느 릴리스에서 `background` 가 사라졌는지는 v2.2.0 과 v2.3.0 사이로만 좁혔고 중간 태그는 확인하지 않았다.
- v2.0.15 소스에 이미 `model` 파라미터가 있다. 기존 `v2-agents.md` §6 의 "subagent tool 자체에는 model 파라미터가 없다"는 공식 소스와 맞지 않는다(8장 6번 참고).

### 4.6 기타 제약

- 권한: `subagent` action, resource = agent ID. `save: [agent.id]`.
- 깊이: `experimental.subagent_depth` 기본 1. 초과하면 `Subagent depth limit reached (N). Increase "experimental.subagent_depth" ...`.
- tool 은 `options: { codemode: false }` 로 등록된다. Code Mode `execute` 카탈로그에 없고 provider 에 직접 노출된다.
- tool 설명 뒤에 `Available subagents:` 목록이 `context`·`compaction`·`generate` hook 으로 덧붙는다. 대상은 `mode !== "primary"`, `hidden` 아님, `subagent` 권한이 `deny` 가 아닌 agent 이다.

## 5. `tool.hook` 호출 시점과 오류 처리

SRC-TOOL 의 호출 순서다.

```text
모델 tool call
  → beforeExecute  = hooks "execute.before" (event.tool, event.input 수정 가능; 입력 decode 이전의 원본 입력)
  → execute()      = 입력 decode → tool.execute → 출력 encode
  → hooks "execute.after"  (completed: result 수정 가능 / error: error)
  → 최종 반환 (afterEvent.result 를 사용)
```

`subagent` 에 대해서는 다음과 같이 해석된다.

| 단계 | 시점 | 확인 가능한 것 |
| --- | --- | --- |
| `execute.before` | child 생성 전 | 모델이 보낸 원본 `input`. `event.input` 을 바꾸면 decode 입력이 바뀐다(예: `model` 주입). |
| tool `execute` 내부 | child 생성·prompt 입장·job 시작 | child `prompt` hook 이 있다면 이 구간에서 호출된다(아래 주의). |
| `execute.after` | **`execute` 반환 직후, child 실행 중** | `result.metadata.sessionID`, `status: "running"`. child assistant 메시지는 아직 없거나 진행 중이다. |

- `execute.after` 는 child 완료를 기다리지 않는다. child 완료 시점은 별도 신호(7장 "완료 감지")로 받아야 한다.
- DOC-SERVER Tools: `execute.before` 로 입력을 검사·교체하고 `execute.after` 로 결과·실패를 검사한다. 사용 예는 `event.status === "completed"` 에서 `event.result` 를 바꿀 수 있음을 보인다.
- child `prompt` hook: DOC-SERVER 는 "Commands that submit through `session.prompt` run the hook" 이라고 쓴다. subagent tool 은 core `Session.prompt` 를 호출하지만, v2.4.3 에서 그 경로가 plugin `prompt` hook 을 실제로 트리거하는지는 소스에서 확인하지 못했다(`session/session.ts` 미확인). 현재 plugin 의 child prompt hook + `switchModel` 은 v2.0.15 실측만 있다.

### Promise plugin 에서의 throw 처리 (LOCAL `dist/promise/adapter.js`)

| hook | 2.0.15 adapter | 2.4.3 adapter |
| --- | --- | --- |
| `execute.before` | `Effect.promise` — 콜백 reject 는 defect | `Effect.tryPromise` — reject 는 `Tool.Error` 로 변환되어 **그 호출만 실패**한다. 콜백이 바꾼 `tool`·`input` 을 호출에 되돌려 쓴다. |
| `execute.after` | `Effect.promise` | `Effect.promise` — **reject 는 여전히 defect**(tool 오류가 아니다). 바꾼 `result`·`error` 는 되돌려 쓴다. |

adapter 주석: "Only execute.before may reject a call; a rejection fails that call alone". Effect plugin 타입도 `ToolFailures["execute.after"] = never` 다. 따라서 `execute.after` 에서 검증 실패를 `throw` 해도 `Tool.Error` 로 변환되지 않고 defect 가 된다. 모델에게 정상 tool 오류로 전달된다는 보장이 없으므로 이 경로에 의존하지 않는다.

## 6. 모델 지정 계약과 별칭

### 6.1 지원 형식

DOC-MODELS References: selector 는 `provider/model` 에 선택적 `#variant`. provider 는 첫 `/` 까지, model 은 추가 `/` 허용, `#` 는 variant 구분자, 대소문자 구분. "Use catalog IDs rather than provider display names."

- agent markdown·JSONC `model`, root `model`, command `model` 은 문자열 또는 `{ providerID, model, variant? }` 를 받는다(DOC-MODELS, DOC-AGENTS).
- SRC-CFGMODEL: 문자열은 정규식 `^[^/#]+\/[^#]+(?:#[^#]+)?$` 를 통과해야 한다. 그 밖의 형태는 스키마 단계에서 거부된다.
- SRC-MODEL `Model.Ref.parse`: `/` 가 없거나(`providerEnd <= 0`), model 이 비어 있거나, `#` 가 중복이면 throw.
- subagent tool `model` 도 같은 파서를 쓰고 4.4 의 정확 일치 검사를 한다.

### 6.2 `latest`·family 명 별칭

**지원하지 않는다.** 근거는 다음과 같다.

- 어떤 입력 경로에도 `latest`·family 해석 코드가 없다. `Model.Info.family` 는 메타데이터일 뿐 selector 로 쓰이지 않는다(SRC-MODEL).
- subagent `resolveModelRef` 는 `providerID` 와 `id` 문자열 정확 일치만 본다.
- DOC-MODELS 에 `latest`·family selector 설명이 없다.

별칭이 필요하면 다음 두 방법만 공식적이다.

1. **catalog 별칭**(DOC-MODELS Aliases): provider 설정에서 `providers.<id>.models.<alias>.modelID = "<실제 API 모델 ID>"`. 이후 `<id>/<alias>` 가 선택 가능한 ref 가 되고 provider 에는 `modelID` 가 전송된다. 알 수 없는 모델의 `capabilities`·`limit` 은 fallback 가정(200k context, 32k output 등)이 적용된다.
2. **plugin `experimental.model.resolve` hook**(DOC-SERVER "Model resolve", LOCAL `SessionModelResolve`): 요청마다 `event.model` 을 **같은 provider 의 다른 모델**로 바꾼다. session 의 저장 모델은 유지되고 요청·assistant 메시지가 새 모델을 쓴다. 다른 provider 는 unavailable 로 실패한다. 이름·형태가 바뀔 수 있는 experimental 기능이다.

variant 이름은 모델 catalog 메타데이터에서 오며 모든 모델에 `low`·`high`·`max` 가 있지 않다. 알 수 없는 variant 는 model-resolution 오류다(DOC-MODELS Variants).

### 6.3 우선순위·상속

- subagent: 입력 `model` > agent `model` > 부모 session 모델(4.4).
- primary agent 의 `model` 은 session 모델을 바꾸지 않는다(DOC-AGENTS). root `model` 은 variant 를 보존하지 않는다(DOC-MODELS Caveats).

## 7. `@opencode/plugin` 2.0.15 → 2.4.3

NPM: `latest` = 2.4.3, `beta` = 0.0.0-beta-19507, `dev` = 0.0.0-dev-1376. 설치본(`node_modules/@opencode/plugin/package.json`)·`bun.lock`·현재 `package.json` devDependency 모두 2.4.3 이다. 작업 시작 시점의 `package.json` 은 2.0.15 였고 작업 중 working tree 가 2.4.3 으로 바뀌었다(`git status` 에서 `package.json`·`bun.lock` 이 modified).

현재 plugin 이 쓰는 API 에 대한 비교다(PKG-OLD ↔ LOCAL).

| 영역 | 2.0.15 | 2.4.3 | 영향 |
| --- | --- | --- | --- |
| `Plugin.define({ id, setup })` | 동일 | 동일 | 없음 |
| `tool.transform` / `ToolEditor` | `list/get/namespace/add/update/remove` | 같은 메서드. `add` 에 `CMInput`·`CMOutput` 제네릭 추가, `Info.freeform?` 추가 | 없음 |
| `Tool.Options` | `codemode?: true` 또는 `codemode: boolean` (+ `pinned?`) 의 합집합 타입 | `codemode?: boolean \| { pinned?, description?, input?, output? }`. 최상위 `pinned` 는 **deprecated**("Removed in the next minor", `codemode.pinned` 로 대체) | `options: { codemode: true }` 는 유효. `pinned` 를 쓰지 않으므로 영향 없음 |
| tool `input` 스키마 | Effect Schema·Standard Schema(zod 포함)·JSON Schema | 동일. core `runtime.ts` 는 `~standard.jsonSchema` 가 있으면 그것을, 없으면 core 자체 `zod/v4/core` 의 `$ZodType` `instanceof` 로 변환한다. 2.4.3 plugin 패키지는 자체 `zod` 의존성을 제거했다 | `PluginTaskInputSchema`(zod ^4.6.5) 가 어느 변환 경로를 타는지, `z.strictObject` 가 `additionalProperties: false` 로 변환되는지는 이번에 실측하지 않았다. 타입검사·테스트로 확인이 필요하다 |
| `ToolContext` | `sessionID, agent, messageID, id, progress, signal` | + `codemode?`, `automation?`, `tool.call`; `signal` 을 읽으면 사용자 stop 시 cooperative 중단 | 없음 |
| `tool.hook` 이벤트 | `execute.before/after` | 이름 동일. 두 이벤트에 `info?: Info`, `codemode: boolean` 추가. `ToolHooks` 타입이 export 됨 | 없음 |
| `tool.hook` 오류 | 5장 표 | `execute.before` reject → `Tool.Error` | 동작 변화 (5장) |
| `session.hook("prompt")` | `SessionPrompt { sessionID, messageID, prompt, metadata?, delivery }` | 동일 | 없음 |
| `session.hook("context")` | `SessionContext` | 동일 + `messages[].metadata`(읽기 전용) | 없음 |
| `session.hook("compaction")` 결과 | `providerState?` | `native?` 로 이름 변경 | 현재 plugin 은 미사용 |
| 신규 session hook | — | `fork`, `experimental.model.resolve`, `experimental.idle` | 6.2, 아래 "완료 감지" |
| `session.switchModel` | `{ sessionID, model: Model.Ref }` | 동일(`SessionEndpoints["session.switchModel"]`, DOC-SERVER 예제 동일) | 없음 |
| `SessionDomain` 메서드 | `create/get/switchAgent/switchModel/prompt/generate/command/synthetic/interrupt/update/move/wait/context` | + `list`, `remove`, `compact`, `instructions.entry.*`. `wait` 는 `ExperimentalSessionApi` 타입 | 없음 |
| `storage` | `get/set/remove/scan({ prefix, after?, limit? })`, 값은 `Schema.Json` | **동일**(`StorageEntry`·`StorageScanOptions`·`StorageScanResult` 가 파일 단위로 같다) | 없음 |
| `Context` 추가 | — | `credential`, `experimental.{generate,artifact,automation}`; `generate.text` 는 deprecated | 없음 |
| package 의존성 | `effect 4.0.0-rc.112`, `zod`, `@standard-schema/spec` 포함, peer `@opentui/core >=0.5.10` | `effect 4.1.0`, zod·standard-schema 제거, peer **`@opentui/core >=0.8.0`**, `@opentui/solid >=0.8.0` | 프로젝트는 `@opentui/*` 0.5.10 고정 → peer 불일치 위험 |

### 완료 감지에 쓸 수 있는 공식 수단 (2.4.3)

`execute.after` 가 완료 신호가 아니므로 다음을 쓴다.

| 수단 | 의미 | 출처 |
| --- | --- | --- |
| `ctx.session.wait({ sessionID })` | "Wait until the session's agent stops running in this server process. Returns at once when idle." 후속 run 까지 포함해 idle 이 될 때까지 기다린다. timeout 인자 없음. experimental | DOC-API(검색 발췌), GitHub issue #33605 의 maintainer 답변 |
| `ctx.session.context({ sessionID })` | child 메시지 조회. `readSessionResult` 가 이미 사용한다 | DOC-SERVER Sessions |
| `ctx.session.hook("experimental.idle", …)` | 세션이 "model work 를 끝내고 대기 입력이 없어 idle 이 되기 직전" 호출. 중단·실패·수동 compaction 뒤에는 호출되지 않는다. `background` 에 `kind: "subagent"` 항목(`childSessionID`)이 있다. experimental | LOCAL `SessionIdle` 타입 주석 |
| `ctx.event.subscribe({ types })` | public event stream. `session.execution.*` 등을 구독 | DOC-SERVER Events, DOC-API 설명 |

`session.wait` 는 "특정 메시지"가 아니라 session 전체 drain 을 기다린다. 이미 다른 작업으로 바쁜 child 면 그 작업이 끝나야 반환한다.

## 8. 현재 프로젝트 적용 시 불일치와 권장 변경 (코드 수정 아님)

현재 코드(`src/opencode-plugin.ts`, `src/opencode-plugin-native-subagent.ts`)와 v2.4.3 계약의 차이다.

| # | 현재 코드 | v2.4.3 | 결과 |
| --- | --- | --- | --- |
| 1 | `NativeSubagentInputSchema` 가 `z.strictObject({ description, prompt, agent, sessionID?, background? })` | 입력에 `model?` 가 있고 `background` 는 없다 | 모델이 `model` 을 넘기면 strict 검증이 실패한다. `background` 필드는 항상 무의미하다 |
| 2 | `validateNativeSubagentInput` 이 `background === true` 를 거부 | background 가 유일한 모드 | 거부 분기가 도달 불가이거나 문구가 오해를 부른다 |
| 3 | `execute.after` 에서 `readSessionResult(session.context(child))` 로 child 결과를 즉시 읽는다 | `execute.after` 시점에 child 는 `running` | `정상적으로 끝난 assistant 결과가 없습니다.` 로 실패하고 `attemptGuard` 가 failure 로 잠긴다 |
| 4 | 위 검증 실패 시 `execute.after` 에서 `throw` | `execute.after` reject 는 `Tool.Error` 가 아닌 defect | 모델에게 정상 tool 오류로 전달된다는 보장이 없다 |
| 5 | child `prompt` hook 에서 `switchModel` 로 계약 모델 적용 | `model` 파라미터가 `sessions.create({ model })` 에 직접 반영된다 | 별도 `switchModel` 이 필요 없다. 다만 `model` 은 모델이 임의로 넣지 않도록 설명문이 금지하므로 plugin 이 주입해야 한다 |
| 6 | `readNativeSubagentSessionId` 가 `sessionID` 와 `sessionId` 둘 다 허용 | 소스는 `sessionID` 만 반환 | `sessionId` 분기는 불필요하다 |
| 7 | `pen_subagent` 의 `nextInput` 은 `{ description, prompt, agent, sessionID? }` | 위와 호환(`model` 은 선택) | 그대로 호출 가능하다 |

권장 방향(메인 결정 필요):

1. **모델 주입**: `execute.before` 에서 `event.input = { ...event.input, model: item.contract.model }` 로 계약 모델을 넣는다. 2.4.3 adapter 는 콜백이 바꾼 `event.input` 을 되돌려 쓴다(5장). `NativeSubagentInputSchema` 는 `model` 허용·`background` 제거(또는 무시)로 바꾼다. 모델은 `models.available()` 의 chat model 이어야 하고 variant 도 catalog 에 있어야 한다. 대안은 `pen_subagent` 의 `nextInput` 에 `model` 을 포함하는 것이나, 부모 모델이 tool 설명의 "NEVER set this unless the user explicitly asks" 지시와 충돌해 생략할 위험이 있어 plugin 주입이 더 안전하다.
2. **완료 검증 분리**: `execute.after` 는 `sessionID`·`status: "running"` 확인과 pending 갱신만 한다. child 결과 검증은 `ctx.session.wait({ sessionID })` → `ctx.session.context` 로 별도 단계에서 수행한다. 그 단계를 부모 모델이 호출할 수 있는 tool(예: `pen_subagent` 의 결과 수집 모드)로 노출할지는 설계 결정이다.
3. **`execute.after` 에서 throw 하지 않는다.** 실패 상태는 `storage`(`native-task:<id>:failure`)에 기록하고 결과 수집 단계에서 오류로 반환한다.
4. **버전 가드**: 설치본이 v2.2.x 이하이면 foreground 경로(`execute.after` 가 완료 후)가 유효하다. 2.3 이상에서는 background 전용 경로만 유효하다. 둘을 모두 지원하려면 `result.metadata.status` 가 `"completed"` 인지 `"running"` 인지로 분기할 수 있다.
5. **peer 의존성**: `@opencode/plugin` 2.4.3 의 peer `@opentui/core >=0.8.0` 와 프로젝트의 `0.5.10` 고정이 맞지 않는다. TUI plugin(`tui.js`)을 번들할 때 확인이 필요하다.
6. **문서 정정**: `docs/opencode/v2-agents.md` §6 "subagent tool 자체에는 model 파라미터가 없다", §2·§8 의 "foreground/background" 서술은 2.4.x 와 맞지 않는다. 이 파일은 이번 위임의 `ownedFiles` 가 아니므로 수정하지 않았다.

## 9. 문서에 없거나 확인하지 못한 항목

- **설치된 CLI 직접 실측 불가**: 이 위임 세션의 shell 권한이 `opencode --version`, `opencode debug *`, `npm view`, `grep -r` 를 거부했다. 설치본이 v2.4.3 이라는 사실은 위임 계약의 진술이며, 소스는 태그 `v2.4.3` 를 사용했다. 바이너리와 태그 소스의 일치는 가정이다.
- 모델이 `subagent` 호출에 보낸 `background: true` 가 v2.4.3 에서 무시되는지 거부되는지(Effect decode 의 excess property 기본값). 소스에 `onExcessProperty` 지정이 없다는 사실까지만 확인했다.
- `Job.start(... background: true ...)` 가 child run 을 tool 반환 전에 fork 하는지 동기 실행하는지 `job.ts` 를 읽지 않았다. tool 설명과 DOC-TOOLS 의 "returns immediately" 서술에 의존한다.
- `@opencode/plugin` 2.1.x~2.3.x 중간 버전의 타입 차이는 비교하지 않았다. 2.0.15 와 2.4.3 두 시점만 비교했다.
- core `execute.before` 정규화 hook 과 plugin `execute.before` hook 의 실행 순서.
- v2.4.3 에서 subagent child 의 `Session.prompt` 가 plugin `session.hook("prompt")` 를 호출하는지(`session/session.ts` 미확인). v2.0.15 실측만 있다.
- `background` 가 사라진 정확한 릴리스(v2.2.0 초과 v2.3.0 이하).
- `session.wait` 와 `experimental.idle` 은 experimental 이다. child 가 background job 으로 도는 동안 `wait` 가 항상 child 의 마지막 idle 에서 반환되는지는 런타임에서 확인하지 못했다. 공식 설명과 issue 답변에 의존한다.
- agent `model` 이 catalog 에 없는 값일 때의 런타임 오류 형태(문서는 variant 오류만 명시).
- 공식 문서(DOC-TOOLS)는 `model` 입력과 `<background-result>` 메시지를 아직 설명하지 않는다. 문서·소스가 충돌하면 이 문서는 소스(v2.4.3)를 따랐다.
