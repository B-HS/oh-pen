import { describe, expect, test } from 'bun:test'
import { readTaskOutcomes } from './task-outcomes.ts'

const toolPart = (taskId: string, status: string, content?: unknown) => ({
    type: 'assistant',
    content: [
        {
            type: 'tool',
            name: 'pen_result',
            state: { status: 'completed', metadata: { taskId, status }, ...(content === undefined ? {} : { content }) },
        },
    ],
})

describe('검증 상태 수집', () => {
    test('pen_result metadata에서 최신 작업 상태를 읽는다', () => {
        const outcomes = readTaskOutcomes([toolPart('a', 'RUNNING'), toolPart('b', 'DONE'), toolPart('a', 'DONE')])
        expect(outcomes.map((outcome) => `${outcome.taskId}:${outcome.status}`)).toEqual(['a:DONE', 'b:DONE'])
    })

    test('metadata가 없으면 content의 JSON을 사용한다', () => {
        const part = {
            type: 'assistant',
            content: [
                {
                    type: 'tool',
                    name: 'pen_result',
                    state: { status: 'completed', content: [{ type: 'text', text: JSON.stringify({ taskId: 'c', status: 'BLOCKED' }) }] },
                },
            ],
        }
        expect(readTaskOutcomes([part])).toEqual([{ taskId: 'c', status: 'BLOCKED', at: 0 }])
    })

    test('다른 도구와 깨진 content는 무시한다', () => {
        expect(readTaskOutcomes([{ type: 'assistant', content: [{ type: 'tool', name: 'pen_status', state: { status: 'completed' } }] }])).toEqual([])
        expect(readTaskOutcomes([toolPart('d', 'UNKNOWN')])).toEqual([])
    })
})
