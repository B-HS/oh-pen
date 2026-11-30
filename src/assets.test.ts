import { afterAll, describe, expect, test } from 'bun:test'
import { httpAssets } from './assets.ts'

const server = Bun.serve({
    port: 0,
    fetch(request) {
        const path = new URL(request.url).pathname
        if (path === '/assets/agents/pen.md') return new Response('pen')
        if (path === '/root.md') return new Response('root')
        return new Response('missing', { status: 404 })
    },
})

afterAll(() => server.stop(true))

describe('HTTP 에셋 소스', () => {
    test('배포 레이아웃의 /assets 경로를 먼저 읽는다', async () => {
        expect(await httpAssets(server.url.origin, ['agents/pen.md']).read('agents/pen.md')).toBe('pen')
    })

    test('assets 접두사가 없는 서버는 루트 경로로 폴백한다', async () => {
        expect(await httpAssets(server.url.origin, ['root.md']).read('root.md')).toBe('root')
    })

    test('둘 다 없으면 경로와 HTTP 상태를 알린다', async () => {
        await expect(httpAssets(server.url.origin, ['missing.md']).read('missing.md')).rejects.toThrow('HTTP 404')
    })
})
