import { homedir } from 'node:os'
import { join } from 'node:path'
import { appendHookFeedback, buildHookPayload, claudeToolName, hookDecision, readHookRules, selectHookRules, type HookRule } from './hooks-config.ts'
import { runHookCommand } from './hooks-runner.ts'

export type HookRunResult = { blocked: boolean; message: string; feedback: string }

const CONFIG_CACHE_MS = 5_000

export const claudeSettingsFiles = () => [join(homedir(), '.claude', 'settings.json'), join(homedir(), '.claude', 'settings.local.json')]

const readSettings = async (files: readonly string[]) => {
    const entries: unknown[] = []
    for (const file of files) {
        try {
            entries.push(await Bun.file(file).json())
        } catch {
            continue
        }
    }
    return entries
}

/** Bridges Claude Code hook settings into OpenCode tool and idle hooks. Disable with PEN_DISABLE_CLAUDE_HOOKS=1. */
export const createClaudeHookBridge = (options: { files?: readonly string[]; enabled?: boolean } = {}) => {
    const files = options.files ?? claudeSettingsFiles()
    const enabled = options.enabled ?? process.env.PEN_DISABLE_CLAUDE_HOOKS !== '1'
    let cache: { at: number; rules: HookRule[] } | undefined

    const rules = async () => {
        if (!enabled) return []
        if (cache && Date.now() - cache.at < CONFIG_CACHE_MS) return cache.rules
        const settings = await readSettings(files)
        const merged = settings.flatMap((entry) => readHookRules(entry))
        cache = { at: Date.now(), rules: merged }
        return merged
    }

    const execute = async (
        event: 'PreToolUse' | 'PostToolUse' | 'Stop',
        context: { sessionID: string; directory: string | undefined; tool?: string; input?: unknown; output?: unknown; error?: unknown },
    ): Promise<HookRunResult> => {
        const selected = selectHookRules(await rules(), event, context.tool === undefined ? undefined : claudeToolName(context.tool))
        if (selected.length === 0) return { blocked: false, message: '', feedback: '' }
        const payload = buildHookPayload({
            event,
            sessionID: context.sessionID,
            directory: context.directory,
            tool: context.tool,
            input: context.input,
            output: context.output,
            error: context.error,
        })
        let result: HookRunResult = { blocked: false, message: '', feedback: '' }
        for (const rule of selected) {
            const outcome = await runHookCommand(rule, payload, context.directory)
            const decision = hookDecision(outcome.exitCode, outcome.stderr || outcome.stdout)
            if (!decision.message) continue
            if (decision.block) result = { blocked: true, message: decision.message, feedback: result.feedback || decision.message }
            else result = { ...result, feedback: [result.feedback, decision.message].filter(Boolean).join('\n') }
        }
        return result
    }

    return {
        preTool: (context: { sessionID: string; directory: string | undefined; tool: string; input: unknown }) =>
            execute('PreToolUse', { ...context, tool: context.tool }),
        postTool: (context: { sessionID: string; directory: string | undefined; tool: string; input: unknown; output: unknown; error?: unknown }) =>
            execute('PostToolUse', { ...context, tool: context.tool }),
        stop: (context: { sessionID: string; directory: string | undefined }) => execute('Stop', context),
        appendFeedback: appendHookFeedback,
    }
}
