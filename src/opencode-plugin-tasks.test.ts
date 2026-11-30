import { describe, expect, test } from 'bun:test'
import { join } from 'node:path'
import { parseAgentFile } from './agent-contract.ts'
import { createTaskController } from './opencode-plugin-tasks.ts'

const PARENT = 'ses_parent'
const CHILD = 'ses_child'
const STARTED_AT = 1_000

const agentData = async (agentID: string) => {
    const file = parseAgentFile(await Bun.file(join(import.meta.dir, '..', 'assets', 'agents', `${agentID}.md`)).text())
    return { data: { id: agentID, ...file, model: { providerID: 'anthropic', id: 'claude-sonnet-5-5', variant: 'xhigh' } } }
}

const assistant = (text: string, model = { providerID: 'anthropic', id: 'claude-opus-5-5', variant: 'high' }) => ({
    type: 'assistant',
    agent: 'explore-pen',
    model,
    time: { created: STARTED_AT + 10, completed: STARTED_AT + 20 },
    content: [{ type: 'text', text }],
    finish: 'stop',
})

const createHarness = (messages: unknown[] = [], clock = { now: STARTED_AT }) => {
    const store = new Map<string, unknown>()
    const interrupted: string[] = []
    const controller = createTaskController({
        getAgent: agentData,
        getSession: async (sessionID) =>
            sessionID === PARENT
                ? { id: PARENT, model: { providerID: 'anthropic', id: 'claude-opus-5-5' }, location: { directory: '/work/project' } }
                : { id: sessionID, parentID: PARENT },
        getSessionMessages: async () => messages,
        listModels: async () => ({
            data: [
                {
                    id: 'anthropic/claude-opus-5-5',
                    modelID: 'claude-opus-5-5',
                    providerID: 'anthropic',
                    variants: [{ id: 'high' }],
                    time: { released: 2 },
                },
                {
                    id: 'anthropic/claude-opus-5',
                    modelID: 'claude-opus-5',
                    providerID: 'anthropic',
                    variants: [{ id: 'high' }],
                    time: { released: 1 },
                },
            ],
        }),
        readModelAliases: async () => ({ 'explore-pen': 'opus#high' }),
        interruptSession: async (sessionID) => void interrupted.push(sessionID),
        storage: { get: async (key) => store.get(key), set: async (key, value) => void store.set(key, value) },
        now: () => clock.now,
    })
    return { controller, store, interrupted }
}

const INPUT = {
    contract: {
        taskId: 'find-auth',
        agent: 'explore-pen',
        model: 'opus#high',
        goal: '인증 흐름 위치 확인',
        readFiles: ['/Users/me/llm-rules/README.md', 'src/a.ts'],
        ownedFiles: ['src/a.ts'],
    },
}

describe('pen_subagent 작업 수명 주기', () => {
    test('이전에 거부되던 계약을 경고와 함께 준비하고 별칭 모델을 해석한다', async () => {
        const { controller } = createHarness()
        const prepared = await controller.prepare(INPUT, PARENT)
        expect(prepared.contract.model).toBe('anthropic/claude-opus-5-5#high')
        expect(prepared.contract.readFiles).toEqual(['src/a.ts'])
        expect(prepared.contract.references).toEqual(['/Users/me/llm-rules/README.md'])
        expect(prepared.expected.model).toBe('anthropic/claude-opus-5-5#high')
        expect(prepared.warnings.length).toBeGreaterThan(0)
        controller.dispose()
    })

    test('모델을 생략하면 설치 프로필의 역할 별칭을 실행 시점 최신 모델로 해석한다', async () => {
        const { controller } = createHarness()
        const prepared = await controller.prepare({ contract: { taskId: 'x', agent: 'explore-pen', goal: '조사' } }, PARENT)
        expect(prepared.contract.model).toBe('anthropic/claude-opus-5-5#high')
        const fallback = await controller.prepare({ contract: { taskId: 'y', agent: 'review-pen', goal: '검토' } }, PARENT)
        expect(fallback.contract.model).toBe('anthropic/claude-sonnet-5-5#xhigh')
        controller.dispose()
    })

    test('background 실행 직후에는 RUNNING, 완료 후에는 검증된 결과를 돌려준다', async () => {
        const messages: unknown[] = []
        const { controller } = createHarness(messages)
        const { expected } = await controller.prepare(INPUT, PARENT)
        controller.beforeNativeCall(PARENT, expected)
        await controller.afterNativeCall(PARENT, expected, { status: 'completed', metadata: { sessionID: CHILD, status: 'running' } })
        expect(await controller.collect({ taskId: 'find-auth' }, PARENT)).toMatchObject({ status: 'RUNNING', childSessionId: CHILD })
        const result = {
            taskId: 'find-auth',
            status: 'DONE',
            summary: '확인',
            completedCriteria: ['인증 흐름 위치 확인'],
            changedFiles: [],
            evidence: ['src/a.ts:1'],
            verification: [],
            risks: [],
            decisionRequests: [],
        }
        messages.push(assistant(`\`\`\`json\n${JSON.stringify(result)}\n\`\`\``))
        expect(await controller.collect({ taskId: 'find-auth' }, PARENT)).toMatchObject({ status: 'DONE', result })
    })

    test('잘못된 결과는 예외 대신 INVALID와 수정 안내를 돌려준다', async () => {
        const { controller } = createHarness([assistant('완료했습니다')])
        const { expected } = await controller.prepare(INPUT, PARENT)
        await controller.afterNativeCall(PARENT, expected, { status: 'completed', metadata: { sessionID: CHILD } })
        const collected = await controller.collect({ taskId: 'find-auth' }, PARENT)
        expect(collected.status).toBe('INVALID')
        expect(collected.reason).toContain('pen_result')
    })

    test('nextInput과 다른 native 호출은 거부하고 다른 child 후속 지시는 허용한다', async () => {
        const { controller } = createHarness()
        const { expected } = await controller.prepare(INPUT, PARENT)
        expect(() => controller.beforeNativeCall(PARENT, { ...expected, prompt: 'changed' })).toThrow('nextInput')
        expect(
            controller.beforeNativeCall(PARENT, { description: 'follow', prompt: 'fix', agent: 'sub-pen', sessionID: 'ses_other' }),
        ).toBeUndefined()
        controller.dispose()
    })

    test('같은 taskId 재사용과 재개 조건을 안내한다', async () => {
        const { controller } = createHarness()
        const { expected } = await controller.prepare(INPUT, PARENT)
        await controller.afterNativeCall(PARENT, expected, { status: 'completed', metadata: { sessionID: CHILD } })
        await expect(controller.prepare(INPUT, PARENT)).rejects.toThrow('find-auth-2')
        const resumed = await controller.prepare({ ...INPUT, resume: true }, PARENT)
        expect(resumed.expected.sessionID).toBe(CHILD)
        controller.dispose()
    })

    test('실패한 native 호출의 taskId는 새로 준비할 수 있다', async () => {
        const { controller } = createHarness()
        const { expected } = await controller.prepare(INPUT, PARENT)
        await controller.afterNativeCall(PARENT, expected, { status: 'error', message: 'Model unavailable' })
        expect(await controller.collect({ taskId: 'find-auth' }, PARENT)).toMatchObject({ status: 'FAILED', reason: 'Model unavailable' })
        expect((await controller.prepare(INPUT, PARENT)).contract.taskId).toBe('find-auth')
        controller.dispose()
    })

    test('입력 오류는 필드 경로와 함께 한 번에 보고한다', async () => {
        const { controller } = createHarness()
        await expect(controller.prepare({ contract: { taskId: 'x', agent: 'unknown-pen' } }, PARENT)).rejects.toThrow('input.contract.agent')
    })

    test('prepare 이후 즉시 끝난 child 결과도 회수한다', async () => {
        const clock = { now: STARTED_AT }
        const messages: unknown[] = []
        const { controller } = createHarness(messages, clock)
        const { expected } = await controller.prepare(INPUT, PARENT)
        clock.now = STARTED_AT + 50
        messages.push(
            assistant(
                JSON.stringify({
                    taskId: 'find-auth',
                    status: 'BLOCKED',
                    summary: 's',
                    completedCriteria: [],
                    changedFiles: [],
                    evidence: [],
                    verification: [],
                    risks: [],
                    decisionRequests: ['x'],
                }),
            ),
        )
        await controller.afterNativeCall(PARENT, expected, { status: 'completed', metadata: { sessionID: CHILD } })
        expect((await controller.collect({ taskId: 'find-auth' }, PARENT)).status).toBe('BLOCKED')
    })

    test('끝나지 않는 child는 계약 시간 한도 뒤 중단되고 FAILED가 된다', async () => {
        const clock = { now: STARTED_AT }
        const { controller, interrupted } = createHarness([], clock)
        const { expected, contract } = await controller.prepare(INPUT, PARENT)
        await controller.afterNativeCall(PARENT, expected, { status: 'completed', metadata: { sessionID: CHILD } })
        expect((await controller.collect({ taskId: 'find-auth' }, PARENT)).status).toBe('RUNNING')
        clock.now = STARTED_AT + contract.limits.timeoutMs + 1
        expect(await controller.collect({ taskId: 'find-auth' }, PARENT)).toMatchObject({ status: 'FAILED', childSessionId: CHILD })
        expect(interrupted).toEqual([CHILD])
    })

    test('다른 작업이 실패해도 기존 child 후속 지시는 막지 않는다', async () => {
        const { controller } = createHarness()
        const { expected } = await controller.prepare(INPUT, PARENT)
        await controller.afterNativeCall(PARENT, expected, { status: 'error', message: 'boom' })
        expect(
            controller.beforeNativeCall(PARENT, { description: 'fix', prompt: 'fix', agent: 'explore-pen', sessionID: 'ses_other' }),
        ).toBeUndefined()
        expect(() => controller.beforeNativeCall(PARENT, { description: 'new', prompt: 'new', agent: 'explore-pen' })).toThrow('pen_subagent')
    })
})
