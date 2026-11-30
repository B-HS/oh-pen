import { z } from 'zod'

const SessionNodeSchema = z
    .object({
        id: z.string(),
        parentID: z.string().optional(),
        title: z.string().optional(),
        agent: z.string().optional(),
        model: z.object({ providerID: z.string(), id: z.string(), variant: z.string().optional() }).nullish(),
        time: z.object({ created: z.number().optional() }).partial().optional(),
    })
    .passthrough()

export type SessionTreeNode = {
    id: string
    parentID: string | undefined
    title: string | undefined
    agent: string | undefined
    model: string | undefined
    createdAt: number | undefined
    depth: number
}

export const MAX_TREE_NODES = 12
export const MAX_TREE_DEPTH = 3

/** Builds the descendant tree of one session, newest last, capped for a narrow sidebar. */
export const buildSessionTree = (sessions: readonly unknown[], rootID: string) => {
    const nodes = sessions.flatMap((session) => {
        const parsed = SessionNodeSchema.safeParse(session)
        return parsed.success ? [parsed.data] : []
    })
    const children = new Map<string, typeof nodes>()
    for (const node of nodes) {
        if (!node.parentID) continue
        children.set(node.parentID, [...(children.get(node.parentID) ?? []), node])
    }
    const result: SessionTreeNode[] = []
    const walk = (parentID: string, depth: number) => {
        if (depth > MAX_TREE_DEPTH) return
        const next = (children.get(parentID) ?? []).toSorted((left, right) => (left.time?.created ?? 0) - (right.time?.created ?? 0))
        for (const node of next) {
            if (result.length >= MAX_TREE_NODES) return
            result.push({
                id: node.id,
                parentID: node.parentID,
                title: node.title,
                agent: node.agent,
                model: node.model ? `${node.model.providerID}/${node.model.id}${node.model.variant ? `#${node.model.variant}` : ''}` : undefined,
                createdAt: node.time?.created,
                depth,
            })
            walk(node.id, depth + 1)
        }
    }
    walk(rootID, 0)
    return result
}

export const formatElapsed = (createdAt: number | undefined, now = Date.now()) => {
    if (!createdAt) return ''
    const seconds = Math.max(0, Math.round((now - createdAt) / 1000))
    if (seconds < 60) return `${seconds}s`
    const minutes = Math.round(seconds / 60)
    return minutes < 60 ? `${minutes}m` : `${Math.round(minutes / 60)}h`
}
