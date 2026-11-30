import { describe, expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createClaudeHookBridge } from './hooks-bridge.ts'

const withSettings = async (settings: unknown, run: (file: string) => Promise<void>) => {
    const directory = await mkdtemp(join(tmpdir(), 'pen-hooks-'))
    const file = join(directory, 'settings.json')
    await Bun.write(file, JSON.stringify(settings))
    try {
        await run(file)
    } finally {
        await rm(directory, { recursive: true, force: true })
    }
}

describe('Claude hook bridge', () => {
    test('PreToolUse exit 2는 도구 호출을 차단하고 stderr를 전달한다', async () => {
        await withSettings(
            {
                hooks: {
                    PreToolUse: [{ matcher: 'Edit', hooks: [{ type: 'command', command: 'cat >/dev/null; echo "secret detected" >&2; exit 2' }] }],
                },
            },
            async (file) => {
                const bridge = createClaudeHookBridge({ files: [file] })
                const blocked = await bridge.preTool({ sessionID: 'ses_1', directory: undefined, tool: 'edit', input: {} })
                expect(blocked.blocked).toBe(true)
                expect(blocked.message).toContain('secret detected')
                const allowed = await bridge.preTool({ sessionID: 'ses_1', directory: undefined, tool: 'read', input: {} })
                expect(allowed.blocked).toBe(false)
            },
        )
    })

    test('exit 2가 아닌 실패는 모델에 보내지 않고 Stop hook은 stop_hook_active를 전달한다', async () => {
        await withSettings(
            {
                hooks: {
                    PostToolUse: [{ hooks: [{ type: 'command', command: 'echo "format failed"; exit 1' }] }],
                    Stop: [{ hooks: [{ type: 'command', command: 'echo "keep going" >&2; exit 2' }] }],
                },
            },
            async (file) => {
                const bridge = createClaudeHookBridge({ files: [file] })
                const post = await bridge.postTool({ sessionID: 'ses_1', directory: undefined, tool: 'edit', input: {}, output: { ok: true } })
                expect(post).toEqual({ blocked: false, message: '', feedback: '' })
                const stop = await bridge.stop({ sessionID: 'ses_1', directory: undefined, stopHookActive: true })
                expect(stop).toMatchObject({ blocked: true, message: 'keep going' })
            },
        )
    })

    test('설정이 없거나 비활성화면 아무 hook도 실행하지 않는다', async () => {
        const bridge = createClaudeHookBridge({ files: ['/nonexistent/settings.json'] })
        expect(await bridge.preTool({ sessionID: 'ses_1', directory: undefined, tool: 'edit', input: {} })).toEqual({
            blocked: false,
            message: '',
            feedback: '',
        })
        const disabled = createClaudeHookBridge({ files: ['/nonexistent/settings.json'], enabled: false })
        expect(await disabled.stop({ sessionID: 'ses_1', directory: undefined })).toEqual({ blocked: false, message: '', feedback: '' })
    })
})
