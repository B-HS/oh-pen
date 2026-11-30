import { z } from 'zod'

const HookCommandSchema = z
    .object({ type: z.literal('command'), command: z.string().min(1), timeout: z.number().positive().optional() })
    .passthrough()
const HookMatcherSchema = z.object({ matcher: z.string().optional(), hooks: z.array(HookCommandSchema).default([]) }).passthrough()
const SettingsSchema = z.object({ hooks: z.record(z.string(), z.array(HookMatcherSchema)).optional() }).passthrough()

export const HOOK_EVENTS = ['PreToolUse', 'PostToolUse', 'Stop'] as const
export type HookEvent = (typeof HOOK_EVENTS)[number]

export type HookRule = { event: HookEvent; matcher: string | undefined; command: string; timeoutMs: number }

export const HOOK_TIMEOUT_MS = 10_000
export const MAX_HOOK_RULES = 32

const TOOL_NAMES: Record<string, string> = {
    read: 'Read',
    edit: 'Edit',
    write: 'Write',
    glob: 'Glob',
    grep: 'Grep',
    shell: 'Bash',
    webfetch: 'WebFetch',
    subagent: 'Task',
    todowrite: 'TodoWrite',
}

export const claudeToolName = (tool: string) => TOOL_NAMES[tool] ?? tool

/** Claude Code matchers are regular expressions matched against the tool name. An empty matcher means every tool. */
export const matcherMatches = (matcher: string | undefined, toolName: string) => {
    if (matcher === undefined || matcher.trim().length === 0) return true
    try {
        return new RegExp(`^(?:${matcher})$`).test(toolName)
    } catch {
        return false
    }
}

export const readHookRules = (settings: unknown): HookRule[] => {
    const parsed = SettingsSchema.safeParse(settings)
    if (!parsed.success || !parsed.data.hooks) return []
    const rules: HookRule[] = []
    for (const event of HOOK_EVENTS) {
        for (const group of parsed.data.hooks[event] ?? []) {
            for (const hook of group.hooks) {
                rules.push({
                    event,
                    matcher: group.matcher,
                    command: hook.command,
                    timeoutMs: hook.timeout ? Math.min(hook.timeout * 1000, HOOK_TIMEOUT_MS) : HOOK_TIMEOUT_MS,
                })
            }
        }
    }
    return rules.slice(0, MAX_HOOK_RULES)
}

export const selectHookRules = (rules: readonly HookRule[], event: HookEvent, toolName: string | undefined) =>
    rules.filter((rule) => rule.event === event && (toolName === undefined || matcherMatches(rule.matcher, toolName)))

export type HookPayloadInput = {
    event: HookEvent
    sessionID: string
    directory: string | undefined
    tool: string | undefined
    input: unknown
    output: unknown
    error: unknown
    stopHookActive?: boolean
}

/** Adds the snake_case aliases Claude Code hooks read, without dropping the original OpenCode fields. */
export const normalizeToolInput = (input: unknown) => {
    const raw = typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
    const file = raw.filePath ?? raw.path ?? raw.file_path
    return {
        ...raw,
        ...(typeof file === 'string' ? { file_path: file, filePath: file } : {}),
        ...(typeof raw.newString === 'string' ? { new_string: raw.newString } : {}),
        ...(typeof raw.oldString === 'string' ? { old_string: raw.oldString } : {}),
    }
}

/** Mirrors the Claude Code hook payload so existing hook scripts keep working. */
export const buildHookPayload = (payload: HookPayloadInput) => {
    const toolName = payload.tool ? claudeToolName(payload.tool) : undefined
    const toolInput = payload.tool ? normalizeToolInput(payload.input) : undefined
    return {
        session_id: payload.sessionID,
        cwd: payload.directory ?? process.cwd(),
        hook_event_name: payload.event,
        ...(toolName ? { tool_name: toolName } : {}),
        ...(toolInput ? { tool_input: toolInput } : {}),
        ...(payload.output === undefined ? {} : { tool_response: payload.output }),
        ...(payload.error === undefined ? {} : { error: payload.error }),
        ...(payload.event === 'Stop' ? { stop_hook_active: payload.stopHookActive ?? false } : {}),
    }
}

/** Claude Code blocks on exit code 2 and shows stderr to the model; any other non-zero code is a non-blocking error. */
export const hookDecision = (exitCode: number, stderr: string) => ({
    block: exitCode === 2,
    message: stderr.trim(),
})

export const appendHookFeedback = (content: string | ReadonlyArray<unknown> | undefined, message: string) => {
    const addition = `\n\n[hook] ${message}`
    if (typeof content === 'string') return `${content}${addition}`
    if (Array.isArray(content)) return [...content, { type: 'text', text: addition.trim() }]
    return addition.trim()
}
