import { Plugin } from '@opencode/plugin'
import { z } from 'zod'
import { createClaudeHookBridge } from './hooks-bridge.ts'
import { readManifest } from './fs.ts'
import { manifestFile } from './paths.ts'
import { SessionIdSchema } from './runtime-contract.ts'
import { PEN_STATUS_METADATA_KEY, PenStatusInputSchema } from './opencode-plugin-status.ts'
import { PluginResultInputSchema, PluginTaskInputSchema, createTaskController } from './opencode-plugin-tasks.ts'

const statusStorageKey = (sessionId: string) => `pen-status:${sessionId}`
const MAX_STOP_CONTINUATIONS = 2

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
            interruptSession: (sessionID) => context.session.interrupt({ sessionID }),
            readModelAliases: async () => (await readManifest(manifestFile()))?.modelAliases ?? {},
            storage: context.storage,
        })
        const hooks = createClaudeHookBridge()
        const sessionDirectory = async (sessionID: string) => {
            const session = await context.session.get({ sessionID })
            return z
                .object({ location: z.object({ directory: z.string() }).passthrough().optional() })
                .passthrough()
                .parse(session).location?.directory
        }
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
                    const session = await context.session.get({ sessionID: sessionId })
                    await context.session.update({ sessionID: sessionId, metadata: { ...session.metadata, [PEN_STATUS_METADATA_KEY]: status } })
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
            if (event.tool === 'subagent') tasks.beforeNativeCall(event.sessionID, event.input)
            if (!(await hooks.hasRules('PreToolUse', event.tool))) return
            const outcome = await hooks.preTool({
                sessionID: event.sessionID,
                directory: await sessionDirectory(event.sessionID),
                tool: event.tool,
                input: event.input,
            })
            if (outcome.blocked) throw new Error(`[hook:${event.tool}] ${outcome.message.slice(0, 2_000)}`)
        })
        const afterRegistration = await context.tool.hook('execute.after', async (event) => {
            if (event.tool === 'subagent') {
                try {
                    await tasks.afterNativeCall(
                        event.sessionID,
                        event.input,
                        event.status === 'completed'
                            ? { status: 'completed', metadata: event.result.metadata }
                            : { status: 'error', message: describeError(event.error) },
                    )
                } catch {
                    return
                }
            }
            if (!(await hooks.hasRules('PostToolUse', event.tool))) return
            const outcome = await hooks.postTool({
                sessionID: event.sessionID,
                directory: await sessionDirectory(event.sessionID),
                tool: event.tool,
                input: event.input,
                output: event.status === 'completed' ? event.result : undefined,
                error: event.status === 'error' ? event.error : undefined,
            })
            if (event.status === 'completed' && outcome.feedback)
                event.result = { ...event.result, content: hooks.appendFeedback(event.result.content, outcome.feedback.slice(0, 2_000)) }
        })
        const stopSignatures = new Map<string, string>()
        const stopContinuations = new Map<string, number>()
        const idleRegistration = await context.session.hook('experimental.idle', async (event) => {
            try {
                await handleIdle(event.sessionID, event.background.length)
            } catch {
                return
            }
        })
        const handleIdle = async (sessionID: string, backgroundCount: number) => {
            if (backgroundCount > 0) return
            if (!(await hooks.hasRules('Stop'))) return
            const session = z
                .object({
                    agent: z.string().optional(),
                    parentID: z.string().optional(),
                    location: z.object({ directory: z.string() }).passthrough().optional(),
                })
                .passthrough()
                .parse(await context.session.get({ sessionID }))
            if (session.parentID !== undefined || (session.agent !== undefined && session.agent !== 'pen')) return
            const messages = z
                .array(z.object({ id: z.string(), type: z.string(), finish: z.string().optional() }).passthrough())
                .parse(await context.session.context({ sessionID }))
            const signature = messages.filter((message) => message.type === 'assistant').at(-1)?.id
            if (!signature || stopSignatures.get(sessionID) === signature) return
            stopSignatures.set(sessionID, signature)
            const continuations = stopContinuations.get(sessionID) ?? 0
            const outcome = await hooks.stop({ sessionID, directory: session.location?.directory, stopHookActive: continuations > 0 })
            if (!outcome.blocked) {
                stopContinuations.set(sessionID, 0)
                return
            }
            if (continuations >= MAX_STOP_CONTINUATIONS) return
            stopContinuations.set(sessionID, continuations + 1)
            await context.session.synthetic({
                sessionID,
                text: `[Stop hook ${continuations + 1}/${MAX_STOP_CONTINUATIONS}] ${outcome.message.slice(0, 2_000)}`,
                resume: true,
            })
        }
        return async () => {
            tasks.dispose()
            await Promise.all([
                idleRegistration.dispose(),
                afterRegistration.dispose(),
                beforeRegistration.dispose(),
                contextRegistration.dispose(),
                toolRegistration.dispose(),
            ])
        }
    },
})
