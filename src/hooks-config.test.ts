import { describe, expect, test } from 'bun:test'
import {
    appendHookFeedback,
    buildHookPayload,
    claudeToolName,
    hookDecision,
    matcherMatches,
    parseHookOutput,
    readHookRules,
    selectHookRules,
} from './hooks-config.ts'

const SETTINGS = {
    hooks: {
        PreToolUse: [
            { matcher: 'Edit|Write', hooks: [{ type: 'command', command: 'scan.sh' }] },
            { hooks: [{ type: 'command', command: 'always.sh', timeout: 2 }] },
        ],
        PostToolUse: [{ matcher: 'Edit', hooks: [{ type: 'command', command: 'lint.sh' }] }],
        Stop: [{ hooks: [{ type: 'command', command: 'stop.sh' }] }],
        SubagentStop: [{ hooks: [{ type: 'command', command: 'ignored.sh' }] }],
    },
}

describe('Claude Code hook 설정 이식', () => {
    test('지원 이벤트만 읽고 timeout을 ms로 제한한다', () => {
        const rules = readHookRules(SETTINGS)
        expect(rules.map((rule) => rule.command)).toEqual(['scan.sh', 'always.sh', 'lint.sh', 'stop.sh', 'ignored.sh'])
        expect(rules[1]?.timeoutMs).toBe(2000)
        expect(readHookRules({ hooks: { PreToolUse: 'bad' } })).toEqual([])
        expect(readHookRules(undefined)).toEqual([])
    })

    test('matcher는 정규식 전체 일치이며 빈 matcher는 모두 허용한다', () => {
        expect(matcherMatches('Edit|Write', 'Edit')).toBe(true)
        expect(matcherMatches('Edit|Write', 'Read')).toBe(false)
        expect(matcherMatches('Edit', 'MultiEdit')).toBe(false)
        expect(matcherMatches(undefined, 'Bash')).toBe(true)
        expect(matcherMatches('(', 'Edit')).toBe(false)
    })

    test('OpenCode 도구 이름을 Claude 이름으로 매핑해 규칙을 고른다', () => {
        const rules = readHookRules(SETTINGS)
        expect(claudeToolName('edit')).toBe('Edit')
        expect(claudeToolName('shell')).toBe('Bash')
        expect(claudeToolName('custom')).toBe('custom')
        expect(selectHookRules(rules, 'PreToolUse', 'Edit').map((rule) => rule.command)).toEqual(['scan.sh', 'always.sh'])
        expect(selectHookRules(rules, 'PreToolUse', 'Read').map((rule) => rule.command)).toEqual(['always.sh'])
        expect(selectHookRules(rules, 'Stop', 'Read').map((rule) => rule.command)).toEqual(['stop.sh'])
    })

    test('기존 hook 스크립트가 읽는 payload 모양을 만든다', () => {
        const payload = buildHookPayload({
            event: 'PreToolUse',
            sessionID: 'ses_1',
            directory: '/repo',
            tool: 'edit',
            input: { filePath: 'a.ts', newString: 'x' },
            output: undefined,
            error: undefined,
        })
        expect(payload).toMatchObject({
            session_id: 'ses_1',
            cwd: '/repo',
            hook_event_name: 'PreToolUse',
            tool_name: 'Edit',
            tool_input: { filePath: 'a.ts', newString: 'x', file_path: 'a.ts', new_string: 'x' },
        })
    })

    test('JSON 출력의 permissionDecision과 additionalContext를 해석한다', () => {
        const deny = JSON.stringify({
            hookSpecificOutput: { permissionDecision: 'deny', permissionDecisionReason: 'secret found', additionalContext: 'extra' },
        })
        expect(parseHookOutput(deny)).toMatchObject({ block: true, reason: 'secret found', additionalContext: 'extra' })
        expect(hookDecision(0, deny, '', 'PreToolUse')).toMatchObject({ block: true, message: 'secret found', additionalContext: 'extra' })
        expect(parseHookOutput('not json')).toMatchObject({ block: false })
        expect(parseHookOutput(JSON.stringify({ decision: 'block', reason: 'keep going' }))).toMatchObject({ block: true, reason: 'keep going' })
        expect(hookDecision(0, JSON.stringify({ decision: 'block', reason: 'keep going' }), '', 'Stop')).toMatchObject({
            block: true,
            message: 'keep going',
        })
    })

    test('Stop hook은 stop_hook_active를 페이로드에 포함한다', () => {
        const active = buildHookPayload({
            event: 'Stop',
            sessionID: 'ses_1',
            directory: undefined,
            tool: undefined,
            input: undefined,
            output: undefined,
            error: undefined,
            stopHookActive: true,
        })
        expect(active.stop_hook_active).toBe(true)
        const inactive = buildHookPayload({
            event: 'Stop',
            sessionID: 'ses_1',
            directory: undefined,
            tool: undefined,
            input: undefined,
            output: undefined,
            error: undefined,
        })
        expect(inactive.stop_hook_active).toBe(false)
        const pre = buildHookPayload({
            event: 'PreToolUse',
            sessionID: 'ses_1',
            directory: undefined,
            tool: 'edit',
            input: {},
            output: undefined,
            error: undefined,
        })
        expect('stop_hook_active' in pre).toBe(false)
    })

    test('exit 2만 차단으로 판정하고 피드백을 결과에 덧붙인다', () => {
        expect(hookDecision(2, '', 'secret', 'PreToolUse')).toMatchObject({ block: true, message: 'secret' })
        expect(hookDecision(1, '', 'warn', 'PostToolUse').block).toBe(false)
        expect(appendHookFeedback('ok', 'fix it')).toBe('ok\n\n[hook] fix it')
        expect(appendHookFeedback([{ type: 'text', text: 'a' }], 'fix')).toEqual([
            { type: 'text', text: 'a' },
            { type: 'text', text: '[hook] fix' },
        ])
    })
})
