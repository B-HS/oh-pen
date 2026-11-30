export type UsageTokens = {
    input: number
    output: number
    reasoning: number
    cacheRead: number
    cacheWrite: number
}

export type SessionUsage = {
    tokens: UsageTokens
    totalTokens: number
    contextUsed: number
    contextLimit: number | undefined
    contextPercent: number | undefined
    cost: number
    messages: number
}

const emptyTokens = (): UsageTokens => ({ input: 0, output: 0, reasoning: 0, cacheRead: 0, cacheWrite: 0 })

const toNumber = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : 0)

const readTokens = (value: unknown): UsageTokens | undefined => {
    if (typeof value !== 'object' || value === null) return undefined
    const record = value as Record<string, unknown>
    const cache = typeof record.cache === 'object' && record.cache !== null ? (record.cache as Record<string, unknown>) : {}
    return {
        input: toNumber(record.input),
        output: toNumber(record.output),
        reasoning: toNumber(record.reasoning),
        cacheRead: toNumber(cache.read),
        cacheWrite: toNumber(cache.write),
    }
}

/** Sums assistant usage and reports the context window load of the latest assistant message. */
export const summarizeUsage = (messages: readonly unknown[], contextLimit?: number): SessionUsage => {
    const tokens = emptyTokens()
    let cost = 0
    let assistantMessages = 0
    let latest: UsageTokens | undefined
    for (const message of messages) {
        if (typeof message !== 'object' || message === null) continue
        const record = message as Record<string, unknown>
        if (record.type !== 'assistant') continue
        assistantMessages += 1
        cost += toNumber(record.cost)
        const usage = readTokens(record.tokens)
        if (!usage) continue
        latest = usage
        tokens.input += usage.input
        tokens.output += usage.output
        tokens.reasoning += usage.reasoning
        tokens.cacheRead += usage.cacheRead
        tokens.cacheWrite += usage.cacheWrite
    }
    const contextUsed = latest ? latest.input + latest.cacheRead + latest.cacheWrite : 0
    const contextPercent = contextLimit && contextLimit > 0 ? (contextUsed / contextLimit) * 100 : undefined
    return {
        tokens,
        totalTokens: tokens.input + tokens.output + tokens.cacheRead + tokens.cacheWrite,
        contextUsed,
        contextLimit,
        contextPercent,
        cost,
        messages: assistantMessages,
    }
}

export const formatTokens = (value: number) => {
    if (value < 1_000) return String(Math.round(value))
    if (value < 1_000_000) return `${(value / 1_000).toFixed(value < 10_000 ? 1 : 0)}k`
    return `${(value / 1_000_000).toFixed(1)}M`
}

export const formatCost = (value: number) => (value < 0.01 ? `$${value.toFixed(4)}` : `$${value.toFixed(2)}`)

export const formatUsage = (usage: SessionUsage | undefined) => {
    if (!usage) return ''
    const percent = usage.contextPercent === undefined ? '?' : `${usage.contextPercent.toFixed(0)}%`
    const limit = usage.contextLimit === undefined ? '' : `/${formatTokens(usage.contextLimit)}`
    return `ctx ${formatTokens(usage.contextUsed)}${limit} ${percent} · out ${formatTokens(usage.tokens.output)} · ${formatCost(usage.cost)}`
}
