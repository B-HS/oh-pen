import { describe, expect, test } from 'bun:test'
import { waitForSessionDirectory } from './session-location.ts'

describe('세션 위치 이동 확인', () => {
    test('이동이 반영되면 true를 반환한다', async () => {
        const directories = ['/main', '/main', '/worktree']
        let index = 0
        const result = await waitForSessionDirectory({
            get: async () => ({ location: { directory: directories[Math.min(index++, directories.length - 1)] ?? '/main' } }),
            directory: '/worktree',
            sleep: async () => undefined,
        })
        expect(result).toBe(true)
    })

    test('시간 안에 이동하지 않으면 false를 반환한다', async () => {
        let time = 0
        const result = await waitForSessionDirectory({
            get: async () => ({ location: { directory: '/main' } }),
            directory: '/worktree',
            timeoutMs: 100,
            intervalMs: 25,
            now: () => time,
            sleep: async (ms) => {
                time += ms
            },
        })
        expect(result).toBe(false)
    })
})
