import { z } from 'zod'

export const TASK_OUTCOME_STATUSES = ['DONE', 'PARTIAL', 'BLOCKED', 'INVALID', 'FAILED', 'RUNNING'] as const
export type TaskOutcomeStatus = (typeof TASK_OUTCOME_STATUSES)[number]

export type TaskOutcome = { taskId: string; status: TaskOutcomeStatus; at: number }

const ToolPartSchema = z.object({
    type: z.literal('tool'),
    name: z.string(),
    state: z
        .object({
            status: z.string(),
            metadata: z.record(z.string(), z.unknown()).optional(),
            content: z.unknown().optional(),
        })
        .passthrough(),
    time: z.object({ created: z.number().optional() }).partial().optional(),
})

const MessageSchema = z
    .object({ type: z.string(), content: z.array(z.unknown()).optional(), time: z.object({ created: z.number() }).partial().optional() })
    .passthrough()

const parseStatus = (value: unknown) => TASK_OUTCOME_STATUSES.find((status) => status === value)

const asRecord = (value: unknown) => {
    const parsed = z.record(z.string(), z.unknown()).safeParse(value)
    return parsed.success ? parsed.data : undefined
}

const readContentJson = (content: unknown) => {
    if (typeof content === 'string') {
        try {
            return asRecord(JSON.parse(content))
        } catch {
            return undefined
        }
    }
    if (!Array.isArray(content)) return undefined
    const text = content
        .flatMap((part) => (typeof part === 'object' && part !== null && 'text' in part && typeof part.text === 'string' ? [part.text] : []))
        .join('\n')
        .trim()
    if (!text.startsWith('{')) return undefined
    try {
        return asRecord(JSON.parse(text))
    } catch {
        return undefined
    }
}

/** Collects the latest pen_result outcome per task from assistant message tool parts. */
export const readTaskOutcomes = (messages: readonly unknown[]) => {
    const latest = new Map<string, TaskOutcome>()
    for (const message of messages) {
        const parsedMessage = MessageSchema.safeParse(message)
        if (!parsedMessage.success) continue
        for (const part of parsedMessage.data.content ?? []) {
            const parsed = ToolPartSchema.safeParse(part)
            if (!parsed.success || parsed.data.name !== 'pen_result') continue
            const metadata = parsed.data.state.metadata ?? {}
            const content = readContentJson(parsed.data.state.content)
            const taskId = typeof metadata.taskId === 'string' ? metadata.taskId : typeof content?.taskId === 'string' ? content.taskId : undefined
            const status = parseStatus(metadata.status) ?? parseStatus(content?.status)
            if (!taskId || !status) continue
            latest.set(taskId, {
                taskId,
                status,
                at: parsedMessage.data.time?.created ?? parsed.data.time?.created ?? 0,
            })
        }
    }
    return [...latest.values()].toSorted((left, right) => right.at - left.at)
}
