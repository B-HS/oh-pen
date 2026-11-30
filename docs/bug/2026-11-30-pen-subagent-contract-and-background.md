# pen_subagent 계약 거부와 background 결과 오류

## 증상

1. `pen_subagent` 호출이 반복 거부됐다.
   - `contract.readFiles[n]: 프로젝트 내부의 비밀이 아닌 명시적 파일 경로만 허용합니다.` (다른 저장소·`~/.config` 경로, 디렉터리)
   - `contract: 읽기 전용 역할은 소유 파일을 가질 수 없습니다.` (research·explore 역할에 `ownedFiles`)
   - `contract.readFiles: Invalid input: expected array, received undefined` (필드 생략)
2. 계약이 통과해도 native `subagent` 호출이 `정상적으로 끝난 assistant 결과가 없습니다.`로 실패했다. child는 계속 실행되어 나중에 `<background-result>`로 결과를 보냈다.

## 원인

1. strict zod 스키마가 모든 배열 필드를 필수로 요구하고, 경로·역할 불일치를 정규화 없이 오류로 처리했다. 오류 메시지는 고칠 방법을 알려 주지 않았다.
2. OpenCode 2.3부터 native `subagent`는 항상 background로 실행되어 즉시 `{ sessionID, status: "running" }`을 반환한다. plugin은 v2.0.15의 foreground 동작을 가정해 `execute.after`에서 child 결과를 바로 읽고 실패 시 throw했다. `background: true` 입력 거부와 prompt hook의 `switchModel`도 2.4 입력 스키마(`model` 인자 존재, `background` 없음)와 맞지 않았다.

## 해결

- `src/task-normalize.ts`: 필수는 `taskId`·`agent`·`goal`. 외부·디렉터리·glob `readFiles`는 `references`로, 읽기 전용 역할의 `ownedFiles`는 읽기 입력으로 옮기고 경고를 반환한다. 실행 권한 없는 `checks`는 빼고 경고한다. 비밀 경로와 쓰기 역할의 외부 소유만 오류로 남긴다.
- `src/opencode-plugin-tasks.ts`: `nextInput`에 해석된 `model`을 넣고, `execute.after`는 child ID만 기록한다(throw 없음). 결과는 `pen_result`가 child 완료 후 검증한다. 같은 parent에서 여러 작업을 미리 준비할 수 있다.
- `src/model-alias.ts`: `opus`·`sonnet#xhigh` 같은 별칭을 연결된 최신 모델로 해석한다.

## 재발 방지

`src/task-normalize.test.ts`와 `src/opencode-plugin-tasks.test.ts`가 위 세 입력과 background 수명 주기(RUNNING → DONE/INVALID/FAILED)를 고정한다.
