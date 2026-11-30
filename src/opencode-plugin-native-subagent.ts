import { z } from 'zod'
import { SessionIdSchema } from './runtime-contract.ts'
import type { TaskContract } from './runtime-contract.ts'

export const NativeSubagentInputSchema = z.object({
    description: z.string().min(1),
    prompt: z.string().min(1),
    agent: z.string().min(1),
    model: z.string().optional(),
    sessionID: SessionIdSchema.or(z.literal('')).optional(),
})

export const NativeSubagentMetadataSchema = z
    .object({
        sessionID: SessionIdSchema.optional(),
        sessionId: SessionIdSchema.optional(),
    })
    .passthrough()
    .refine((metadata) => metadata.sessionID !== undefined || metadata.sessionId !== undefined, 'native child session ID가 없습니다.')

export type NativeSubagentInput = z.infer<typeof NativeSubagentInputSchema>

export const createNativeSubagentInput = (task: TaskContract, prompt: string, childSessionId?: string): NativeSubagentInput => ({
    description: `pen ${task.taskId}`,
    prompt,
    agent: task.agent,
    model: task.model,
    ...(childSessionId ? { sessionID: SessionIdSchema.parse(childSessionId) } : {}),
})

export const nativeSubagentInputKey = (input: unknown) => {
    const actual = NativeSubagentInputSchema.parse(input)
    return JSON.stringify({
        description: actual.description,
        prompt: actual.prompt,
        agent: actual.agent,
        model: actual.model || undefined,
        sessionID: actual.sessionID || undefined,
    })
}

export const createNativeSubagentAttemptGuard = () => {
    const requiresRestage = new Set<string>()
    const consumedInputs = new Map<string, Set<string>>()
    return {
        stage: (parentSessionId: string) => requiresRestage.delete(parentSessionId),
        complete: (parentSessionId: string, input: unknown, outcome: 'success' | 'failure') => {
            const consumed = consumedInputs.get(parentSessionId) ?? new Set<string>()
            consumed.add(nativeSubagentInputKey(input))
            consumedInputs.set(parentSessionId, consumed)
            if (outcome === 'failure') requiresRestage.add(parentSessionId)
        },
        assertUnstagedCallAllowed: (parentSessionId: string, input: unknown) => {
            if (requiresRestage.has(parentSessionId))
                throw new Error('이 parent session의 이전 pen_subagent 실행이 실패했습니다. native 재시도 전에 pen_subagent를 다시 호출하세요.')
            if (consumedInputs.get(parentSessionId)?.has(nativeSubagentInputKey(input)))
                throw new Error('이미 사용한 pen_subagent 입력입니다. 이어서 지시하려면 sessionID와 새 prompt를, 새 작업이면 새 계약을 사용하세요.')
        },
    }
}

/** Returns the prepared input that matches a native subagent call, ignoring fields the host drops such as empty strings. */
export const findPreparedInput = <Item extends { expected: NativeSubagentInput }>(input: unknown, prepared: readonly Item[]) => {
    const parsed = NativeSubagentInputSchema.safeParse(input)
    if (!parsed.success) return undefined
    const key = nativeSubagentInputKey(parsed.data)
    return prepared.find((item) => nativeSubagentInputKey(item.expected) === key)
}

export const readNativeSubagentSessionId = (input: unknown) => {
    const metadata = NativeSubagentMetadataSchema.parse(input)
    return SessionIdSchema.parse(metadata.sessionID ?? metadata.sessionId)
}
