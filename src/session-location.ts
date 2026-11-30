export type SessionLocation = { location: { directory: string } }

export const waitForSessionDirectory = async (options: {
    get: () => Promise<SessionLocation>
    directory: string
    timeoutMs?: number
    intervalMs?: number
    now?: () => number
    sleep?: (ms: number) => Promise<void>
}) => {
    const timeoutMs = options.timeoutMs ?? 3_000
    const intervalMs = options.intervalMs ?? 50
    const now = options.now ?? Date.now
    const sleep = options.sleep ?? ((ms: number) => Bun.sleep(ms))
    const deadline = now() + timeoutMs
    for (;;) {
        const current = await options.get()
        if (current.location.directory === options.directory) return true
        if (now() >= deadline) return false
        await sleep(intervalMs)
    }
}
