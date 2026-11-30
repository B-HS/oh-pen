import { describe, expect, test } from 'bun:test'
import {
    createNativeSubagentAttemptGuard,
    createNativeSubagentInput,
    findPreparedInput,
    nativeSubagentInputKey,
    readNativeSubagentSessionId,
} from './opencode-plugin-native-subagent.ts'
import { TaskContractSchema } from './runtime-contract.ts'

const contract = TaskContractSchema.parse({
    version: 1,
    taskId: 'plugin-native-task-test',
    agent: 'explore-pen',
    model: 'provider/vendor/model#high',
    goal: '조사',
    acceptanceCriteria: ['확인'],
})

describe('OpenCode 2.4 native subagent 경계', () => {
    test('준비된 계약을 model 이 포함된 native subagent 입력으로 변환한다', () => {
        expect(createNativeSubagentInput(contract, 'prompt')).toEqual({
            description: 'pen plugin-native-task-test',
            prompt: 'prompt',
            agent: 'explore-pen',
            model: 'provider/vendor/model#high',
        })
        expect(createNativeSubagentInput(contract, 'prompt', 'ses_child')).toMatchObject({ sessionID: 'ses_child' })
    })

    test('host가 지운 빈 문자열 필드와 알 수 없는 필드는 비교에서 무시한다', () => {
        const expected = createNativeSubagentInput(contract, 'prompt')
        expect(nativeSubagentInputKey({ ...expected, sessionID: '' })).toBe(nativeSubagentInputKey(expected))
        expect(findPreparedInput({ ...expected, background: true }, [{ expected }])).toEqual({ expected })
        expect(findPreparedInput({ ...expected, prompt: 'changed' }, [{ expected }])).toBeUndefined()
    })

    test('metadata 키에서 native child session ID를 읽는다', () => {
        expect(readNativeSubagentSessionId({ sessionID: 'ses_current', status: 'running' })).toBe('ses_current')
        expect(readNativeSubagentSessionId({ sessionId: 'ses_legacy' })).toBe('ses_legacy')
        expect(() => readNativeSubagentSessionId({})).toThrow('native child session ID')
    })

    test('실패한 준비 호출의 무준비 재시도와 성공 입력의 중복 사용을 차단한다', () => {
        const guard = createNativeSubagentAttemptGuard()
        const first = createNativeSubagentInput(contract, 'first')
        const second = createNativeSubagentInput(contract, 'second')
        guard.stage('ses_parent')
        guard.complete('ses_parent', first, 'failure')
        expect(() => guard.assertUnstagedCallAllowed('ses_parent', second)).toThrow('pen_subagent를 다시 호출')
        guard.stage('ses_parent')
        expect(() => guard.assertUnstagedCallAllowed('ses_parent', first)).toThrow('이미 사용한')
        expect(guard.assertUnstagedCallAllowed('ses_parent', second)).toBeUndefined()
    })
})
