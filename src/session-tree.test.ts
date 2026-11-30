import { describe, expect, test } from 'bun:test'
import { buildSessionTree, formatElapsed } from './session-tree.ts'

const session = (id: string, parentID?: string, created = 0, agent = 'sub-pen') => ({
    id,
    ...(parentID ? { parentID } : {}),
    title: id,
    agent,
    model: { providerID: 'anthropic', id: 'claude-sonnet-5-5', variant: 'xhigh' },
    time: { created },
})

describe('subagent 트리', () => {
    test('root의 자손만 깊이 순서로 모은다', () => {
        const tree = buildSessionTree(
            [session('root'), session('a', 'root', 1), session('b', 'root', 2), session('a1', 'a', 3), session('other')],
            'root',
        )
        expect(tree.map((node) => `${node.depth}:${node.id}`)).toEqual(['0:a', '1:a1', '0:b'])
        expect(tree[0]?.model).toBe('anthropic/claude-sonnet-5-5#xhigh')
    })

    test('깊이와 개수 상한을 지킨다', () => {
        const deep = [session('root')]
        let parent = 'root'
        for (let index = 0; index < 6; index += 1) {
            const id = `n${index}`
            deep.push(session(id, parent, index))
            parent = id
        }
        expect(buildSessionTree(deep, 'root').map((node) => node.id)).toEqual(['n0', 'n1', 'n2', 'n3'])
    })

    test('경과 시간을 짧게 표시한다', () => {
        expect(formatElapsed(undefined)).toBe('')
        expect(formatElapsed(1_000, 31_000)).toBe('30s')
        expect(formatElapsed(1_000, 121_000)).toBe('2m')
        expect(formatElapsed(1_000, 3_601_000)).toBe('1h')
    })
})
