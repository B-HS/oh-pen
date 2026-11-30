import { homedir } from 'node:os'
import { join } from 'node:path'
import {
    appendHookFeedback,
    buildHookPayload,
    claudeToolName,
    hookDecision,
    readHookRules,
    selectHookRules,
    type HookEvent,
    type HookRule,
} from './hooks-config.ts'
import { runHookCommand } from './hooks-runner.ts'

export type HookRunResult = { blocked: boolean; message: string; feedback: string; additionalContext?: string }

const CONFIG_CACHE_MS = 5_000
const EMPTY_RESULT: HookRunResult = { blocked: false, message: '', feedback: '' }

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

export type HookContext = {
    sessionID: string
    directory: string | undefined
    tool?: string
    input?: unknown
    output?: unknown
    error?: unknown
    stopHookActive?: boolean
    prompt?: string
    message?: string
}

/** Bridges Claude Code hook settings into OpenCode tool, prompt, event, and idle hooks. Disable with PEN_DISABLE_CLAUDE_HOOKS=1. */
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

    const matching = async (event: HookEvent, tool: string | undefined) =>
        selectHookRules(await rules(), event, tool === undefined ? undefined : claudeToolName(tool))

    const execute = async (event: HookEvent, context: HookContext): Promise<HookRunResult> => {
        const selected = await matching(event, context.tool)
        if (selected.length === 0) return EMPTY_RESULT
        const payload = buildHookPayload({
            event,
            sessionID: context.sessionID,
            directory: context.directory,
            tool: context.tool,
            input: context.input,
            output: context.output,
            error: context.error,
            stopHookActive: context.stopHookActive,
            prompt: context.prompt,
            message: context.message,
        })
        let result = EMPTY_RESULT
        const contexts: string[] = []
        for (const rule of selected) {
            let decision: ReturnType<typeof hookDecision>
            try {
                const outcome = await runHookCommand(rule, payload, context.directory)
                decision = hookDecision(outcome.exitCode, outcome.stdout, outcome.stderr, event)
            } catch {
                continue
            }
            if (decision.additionalContext) contexts.push(decision.additionalContext)
            if (!decision.block) continue
            result = {
                ...result,
                blocked: true,
                message: decision.message || `${rule.command} hook blocked`,
                feedback: decision.message,
            }
        }
        return contexts.length > 0 ? { ...result, additionalContext: contexts.join('\n') } : result
    }

    return {
        hasRules: async (event: HookEvent, tool?: string) => (await matching(event, tool)).length > 0,
        run: execute,
        preTool: (context: HookContext) => execute('PreToolUse', context),
        postTool: (context: HookContext) => execute('PostToolUse', context),
        sessionStart: (context: HookContext) => execute('SessionStart', context),
        promptSubmit: (context: HookContext) => execute('UserPromptSubmit', context),
        notification: (context: HookContext) => execute('Notification', context),
        stop: (context: HookContext) => execute('Stop', context),
        subagentStop: (context: HookContext) => execute('SubagentStop', context),
        appendFeedback: appendHookFeedback,
    }
}
