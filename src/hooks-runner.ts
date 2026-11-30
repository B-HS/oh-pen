import { HOOK_TIMEOUT_MS, type HookRule } from './hooks-config.ts'

export type HookOutcome = { exitCode: number; stdout: string; stderr: string }

/** Runs one Claude Code hook command with the JSON payload on stdin and a hard timeout. */
export const runHookCommand = async (rule: HookRule, payload: unknown, directory: string | undefined): Promise<HookOutcome> => {
    const child = Bun.spawn(['bash', '-lc', rule.command], {
        cwd: directory,
        stdin: 'pipe',
        stdout: 'pipe',
        stderr: 'pipe',
        env: { ...process.env, CLAUDE_PROJECT_DIR: directory ?? process.cwd(), PEN_HOOK_EVENT: rule.event },
    })
    child.stdin.write(JSON.stringify(payload))
    await child.stdin.end()
    const timer = setTimeout(() => child.kill(), rule.timeoutMs || HOOK_TIMEOUT_MS)
    try {
        const [stdout, stderr, exitCode] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited])
        return { exitCode, stdout, stderr }
    } finally {
        clearTimeout(timer)
    }
}
