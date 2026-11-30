import { Plugin } from '@opencode/plugin'
import { readManifest } from './fs.ts'
import { manifestFile } from './paths.ts'
import { SessionIdSchema } from './runtime-contract.ts'
import { PenStatusInputSchema } from './opencode-plugin-status.ts'
import { PluginResultInputSchema, PluginTaskInputSchema, createTaskController } from './opencode-plugin-tasks.ts'

const statusStorageKey = (sessionId: string) => `pen-status:${sessionId}`

const NEXT_STEP_INSTRUCTION =
    'Leave Code Mode, then call the provider-exposed native subagent tool once with nextInput exactly as returned (it is not in the Code Mode catalog). The child runs in the background; continue non-overlapping work or end the turn. When its <background-result> arrives, call pen_result with this taskId to get the validated result.'

const describeError = (error: unknown) => {
    if (error instanceof Error) return error.message
    if (typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string') return error.message
    return 'native subagent 호출 실패'
}

export default Plugin.define({
    id: 'oh-pencode.child-session',
    setup: async (context) => {
        const tasks = createTaskController({
            getAgent: (agentID) => context.agent.get({ agentID }),
            getSession: (sessionID) => context.session.get({ sessionID }),
            getSessionMessages: (sessionID) => context.session.context({ sessionID }),
            listModels: () => context.model.list({ types: ['chat'] }),
            readModelAliases: async () => (await readManifest(manifestFile()))?.modelAliases ?? {},
            storage: context.storage,
        })
        const toolRegistration = await context.tool.transform((editor) => {
            editor.add({
                name: 'pen_subagent',
                description:
                    'Prepare a validated delegation contract for the next native subagent call. Only taskId, agent and goal are required; model accepts aliases such as opus or sonnet#xhigh, and path fields are normalized with warnings instead of rejected.',
                input: PluginTaskInputSchema,
                options: { codemode: true },
                execute: async (input, execution) => {
                    const { contract, expected, warnings } = await tasks.prepare(input, execution.sessionID)
                    await execution.progress({ status: `${contract.agent} 준비 완료 (${contract.model})` })
                    return {
                        content: JSON.stringify({
                            prepared: true,
                            taskId: contract.taskId,
                            agent: contract.agent,
                            model: contract.model,
                            warnings,
                            nextTool: 'subagent',
                            nextInput: expected,
                            instruction: NEXT_STEP_INSTRUCTION,
                        }),
                        metadata: { taskId: contract.taskId, agent: contract.agent, model: contract.model, warnings: warnings.length },
                    }
                },
            })
            editor.add({
                name: 'pen_result',
                description:
                    'Read and validate the final result of a pen_subagent task. Returns RUNNING until the child finishes, then DONE, PARTIAL, BLOCKED, INVALID or FAILED with the validated result or the reason.',
                input: PluginResultInputSchema,
                options: { codemode: true },
                execute: async (input, execution) => {
                    const result = await tasks.collect(input, execution.sessionID)
                    return { content: JSON.stringify(result), metadata: { taskId: result.taskId, status: result.status } }
                },
            })
            editor.add({
                name: 'pen_status',
                description: 'Replace the current pen session goal and complete Todo list for durable guidance and live sidebar display.',
                input: PenStatusInputSchema,
                execute: async (input, execution) => {
                    const status = PenStatusInputSchema.parse(input)
                    const sessionId = SessionIdSchema.parse(execution.sessionID)
                    await context.storage.set(statusStorageKey(sessionId), status)
                    await execution.progress({ status: 'Goal과 Todo 상태 갱신 완료' })
                    return {
                        content: JSON.stringify(status),
                        metadata: {
                            goal: status.goal,
                            completed: status.todos.filter((todo) => todo.status === 'completed').length,
                            total: status.todos.length,
                        },
                    }
                },
            })
        })
        const contextRegistration = await context.session.hook('context', async (event) => {
            const stored = await context.storage.get(statusStorageKey(event.sessionID))
            const status = PenStatusInputSchema.safeParse(stored)
            if (!status.success) return
            event.system.push({
                type: 'text',
                text: [
                    'Current pen session goal and Todo state. Keep this goal until the user changes it and update pen_status after each transition.',
                    JSON.stringify(status.data),
                ].join('\n'),
            })
        })
        const beforeRegistration = await context.tool.hook('execute.before', async (event) => {
            if (event.tool !== 'subagent') return
            tasks.beforeNativeCall(event.sessionID, event.input)
        })
        const afterRegistration = await context.tool.hook('execute.after', async (event) => {
            if (event.tool !== 'subagent') return
            await tasks.afterNativeCall(
                event.sessionID,
                event.input,
                event.status === 'completed'
                    ? { status: 'completed', metadata: event.result.metadata }
                    : { status: 'error', message: describeError(event.error) },
            )
        })
        return async () => {
            tasks.dispose()
            await Promise.all([afterRegistration.dispose(), beforeRegistration.dispose(), contextRegistration.dispose(), toolRegistration.dispose()])
        }
    },
})
