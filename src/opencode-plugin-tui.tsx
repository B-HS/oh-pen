import { Plugin, usePlugin } from '@opencode/plugin/tui'
import { For, Show } from 'solid-js'
import type { JSX } from 'solid-js'
import { readLatestPenStatus, readSessionPenStatus } from './opencode-plugin-status.ts'
import { buildSessionTree, formatElapsed } from './session-tree.ts'
import { formatCost, formatTokens, formatUsage, summarizeUsage } from './session-usage.ts'
import { readTaskOutcomes } from './task-outcomes.ts'

const STATUS_LABEL = {
    pending: 'PENDING',
    in_progress: 'ACTIVE',
    completed: 'DONE',
    cancelled: 'CANCELLED',
} as const

const NOTIFY_THROTTLE_MS = 3_000

const useUsage = (sessionID: () => string | undefined) => {
    const context = usePlugin()
    return () => {
        const id = sessionID()
        if (!id) return undefined
        const current = context.ui.model.current()
        const limit = current
            ? context.data.location.model
                  .list()
                  ?.find((model) => model.providerID === current.providerID && (model.modelID === current.modelID || model.id === current.modelID))
                  ?.limit.context
            : undefined
        return summarizeUsage(context.data.session.message.list(id), limit)
    }
}

const PenStatusPanel = (props: { sessionID: string }) => {
    const context = usePlugin()
    const status = () =>
        readSessionPenStatus(context.data.session.get(props.sessionID)?.metadata) ??
        readLatestPenStatus(context.data.session.message.list(props.sessionID))

    return (
        <Show when={status()}>
            <box flexDirection='column' marginTop={1}>
                <text fg={context.theme.text.muted}>GOAL</text>
                <text fg={context.theme.text.base}>{status()?.goal}</text>
                <text fg={context.theme.text.muted} marginTop={1}>
                    TODO
                </text>
                <For each={status()?.todos ?? []}>
                    {(todo) => (
                        <text fg={todo.status === 'in_progress' ? (context.theme.accent?.base ?? context.theme.text.base) : context.theme.text.muted}>
                            {STATUS_LABEL[todo.status]} {todo.content}
                        </text>
                    )}
                </For>
            </box>
        </Show>
    )
}

const jobLabel = (job: { kind: string; title?: string; description?: string; command?: string; agent?: string }) => {
    if (job.kind === 'shell') return `shell ${job.command ?? job.title ?? ''}`
    if (job.kind === 'subagent') return `${job.agent ?? 'subagent'} ${job.description ?? job.title ?? ''}`
    return `${job.kind} ${job.title ?? ''}`
}

const BackgroundPanel = (props: { sessionID: string }) => {
    const context = usePlugin()
    const jobs = () => {
        try {
            return context.data.job.list(props.sessionID).filter((job) => job.status === 'running')
        } catch {
            return []
        }
    }

    return (
        <Show when={jobs().length > 0}>
            <box flexDirection='column' marginTop={1}>
                <text fg={context.theme.text.muted}>BACKGROUND</text>
                <For each={jobs()}>
                    {(job) => (
                        <text fg={context.theme.text.base}>
                            {job.kind === 'subagent' ? 'RUNNING' : 'ACTIVE'} {jobLabel(job)}
                        </text>
                    )}
                </For>
            </box>
        </Show>
    )
}

const SubagentTree = (props: { sessionID: string }) => {
    const context = usePlugin()
    const nodes = () => buildSessionTree(context.data.session.list(), props.sessionID)
    const modelLabel = (model: string | undefined) => {
        if (!model) return ''
        const [provider, rest] = model.split('/')
        return rest === undefined ? provider : rest
    }
    return (
        <Show when={nodes().length > 0}>
            <box flexDirection='column' marginTop={1}>
                <text fg={context.theme.text.muted}>SUBAGENTS</text>
                <For each={nodes()}>
                    {(node) => (
                        <text
                            fg={
                                context.data.session.status(node.id) === 'running'
                                    ? (context.theme.accent?.base ?? context.theme.text.base)
                                    : context.theme.text.muted
                            }>
                            {'  '.repeat(node.depth + 1)}
                            {node.agent ?? 'agent'} · {modelLabel(node.model)} · {context.data.session.status(node.id)}
                            {node.createdAt ? ` · ${formatElapsed(node.createdAt)}` : ''}
                        </text>
                    )}
                </For>
            </box>
        </Show>
    )
}

const VerificationPanel = (props: { sessionID: string }) => {
    const context = usePlugin()
    const outcomes = () => readTaskOutcomes(context.data.session.message.list(props.sessionID))
    return (
        <Show when={outcomes().length > 0}>
            <box flexDirection='column' marginTop={1}>
                <text fg={context.theme.text.muted}>VERIFICATION</text>
                <For each={outcomes()}>
                    {(outcome) => (
                        <text
                            fg={
                                outcome.status === 'RUNNING'
                                    ? (context.theme.accent?.base ?? context.theme.text.base)
                                    : outcome.status === 'DONE'
                                      ? context.theme.text.muted
                                      : context.theme.text.base
                            }>
                            {outcome.status} {outcome.taskId}
                        </text>
                    )}
                </For>
            </box>
        </Show>
    )
}

const UsageFooter = (props: { sessionID: string | undefined }) => {
    const context = usePlugin()
    const usage = useUsage(() => props.sessionID)
    return (
        <Show when={usage() !== undefined && usage()!.messages > 0}>
            <text fg={context.theme.text.muted}>{formatUsage(usage()!)}</text>
        </Show>
    )
}

const ContextPanel = (props: { sessionID: string }) => {
    const context = usePlugin()
    const usage = useUsage(() => props.sessionID)
    const summary = () => {
        const value = usage()
        if (!value) return undefined
        const limit = value.contextLimit
        const percent = value.contextPercent
        return {
            ...value,
            limitText: limit === undefined ? '' : ` / ${formatTokens(limit)} (${percent === undefined ? '?' : percent.toFixed(0)}%)`,
        }
    }
    const jobs = () => {
        try {
            return context.data.job.list(props.sessionID)
        } catch {
            return []
        }
    }
    const current = () => context.ui.model.current()

    return (
        <box flexDirection='column' paddingLeft={1} paddingRight={1}>
            <text fg={context.theme.text.base}>Context usage</text>
            <text fg={context.theme.text.muted}>
                {current() ? `${current()!.providerID}/${current()!.modelID}${current()!.variant ? `#${current()!.variant}` : ''}` : 'model unknown'}
            </text>
            <Show when={summary()}>
                <box flexDirection='column' marginTop={1}>
                    <text fg={context.theme.text.base}>
                        context {formatTokens(summary()!.contextUsed)}
                        {summary()!.limitText}
                    </text>
                    <text fg={context.theme.text.muted}>
                        input {formatTokens(summary()!.tokens.input)} · cache read {formatTokens(summary()!.tokens.cacheRead)} · cache write{' '}
                        {formatTokens(summary()!.tokens.cacheWrite)}
                    </text>
                    <text fg={context.theme.text.muted}>
                        output {formatTokens(summary()!.tokens.output)} · reasoning {formatTokens(summary()!.tokens.reasoning)}
                    </text>
                    <text fg={context.theme.text.muted}>
                        cost {formatCost(summary()!.cost)} · assistant messages {summary()!.messages}
                    </text>
                </box>
            </Show>
            <Show when={jobs().length > 0}>
                <box flexDirection='column' marginTop={1}>
                    <text fg={context.theme.text.muted}>BACKGROUND</text>
                    <For each={jobs()}>
                        {(job) => (
                            <text fg={context.theme.text.base}>
                                [{job.status}] {jobLabel(job)}
                            </text>
                        )}
                    </For>
                </box>
            </Show>
        </box>
    )
}

const registerNotifications = (context: ReturnType<typeof usePlugin>) => {
    const last = new Map<string, number>()
    const notify = (sessionID: string, title: string, message: string, sound: 'done' | 'subagent_done' | 'permission' | 'error') => {
        const now = Date.now()
        if (now - (last.get(sessionID) ?? 0) < NOTIFY_THROTTLE_MS) return
        last.set(sessionID, now)
        void context.attention.notify({
            title,
            message,
            notification: { when: 'blurred' },
            sound: { name: sound, when: 'blurred' },
        })
    }
    const sessionOf = (sessionID: string) => context.data.session.get(sessionID)
    const disposals = [
        context.data.on('session.execution.succeeded', (event) => {
            const session = sessionOf(event.data.sessionID)
            if (!session) return
            if (session.parentID) notify(event.data.sessionID, session.title ?? 'Subagent', 'subagent 작업을 마쳤습니다', 'subagent_done')
            else notify(event.data.sessionID, session.title ?? 'pen', '작업을 마쳤습니다', 'done')
        }),
        context.data.on('session.execution.failed', (event) => {
            const session = sessionOf(event.data.sessionID)
            notify(event.data.sessionID, session?.title ?? 'pen', event.data.error?.message ?? '실행이 실패했습니다', 'error')
        }),
        context.data.on('permission.asked', (event) => {
            notify(event.data.sessionID, '권한 요청', `${event.data.action} ${event.data.resources.join(', ')}`, 'permission')
        }),
        context.data.on('form.created', (event) => {
            notify(event.data.form.sessionID, '입력 필요', event.data.form.title ?? 'form 응답을 기다립니다', 'permission')
        }),
    ]
    return disposals
}

export default Plugin.define({
    id: 'oh-pencode.status-tui',
    setup: (context) => {
        const disposals: Array<() => void> = [
            context.ui.slot({
                append: 'sidebar.content',
                render: ({ sessionID }) => (
                    <box flexDirection='column'>
                        <PenStatusPanel sessionID={sessionID} />
                        <VerificationPanel sessionID={sessionID} />
                        <SubagentTree sessionID={sessionID} />
                        <BackgroundPanel sessionID={sessionID} />
                    </box>
                ),
            }),
            context.ui.slot({
                append: 'prompt.footer.status',
                render: ({ sessionID }) => <UsageFooter sessionID={sessionID} />,
            }),
            context.ui.slot({
                append: 'session.panel',
                render: (input) => (
                    <Show when={input.name === 'oh-pencode.context'}>
                        <ContextPanel sessionID={input.sessionID} />
                    </Show>
                ),
            }),
            ...registerNotifications(context),
        ]
        context.keymap.layer(() => ({
            mode: 'global',
            commands: [
                {
                    id: 'oh-pencode.context',
                    title: 'Context usage',
                    group: 'pen',
                    slash: { name: 'context' },
                    palette: true,
                    run: () => {
                        context.ui.panel.open('oh-pencode.context')
                    },
                },
            ],
        }))
        return () => {
            for (const dispose of disposals) dispose()
        }
    },
})
