import { isAbsolute, relative, resolve } from 'node:path'
import { z } from 'zod'
import { SPECIALIST_IDS, resolvePermission } from './agent-contract.ts'
import type { PermissionSchema } from './agent-contract.ts'
import { RUNTIME_LIMITS, isDocPenWritable, isSensitivePath, isWriterAgent } from './runtime-contract.ts'

const TextListInputSchema = z.union([z.string(), z.array(z.string())])
const CheckInputSchema = z.object({
    command: z
        .union([z.string(), z.array(z.string())])
        .describe('Argument array such as ["bun","test","src/a.test.ts"]. A string is split on spaces.'),
    expectation: z.string().optional(),
})

export const TaskContractInputSchema = z.object({
    version: z.literal(1).optional(),
    taskId: z.string().min(1).describe('Lowercase kebab-case ID. Other characters are converted.'),
    agent: z.enum(SPECIALIST_IDS),
    model: z
        .string()
        .optional()
        .describe(
            'Optional. Alias such as "opus", "sonnet#xhigh", "anthropic/opus#high", or an exact "provider/model#variant". Omit to use the installed agent model.',
        ),
    goal: z.string().min(1),
    acceptanceCriteria: TextListInputSchema.optional().describe('Defaults to the goal.'),
    context: TextListInputSchema.optional(),
    ownedFiles: TextListInputSchema.optional().describe(
        'Writable paths for sub-pen and doc-pen. A trailing "/" owns a directory. Ignored for read-only roles.',
    ),
    readFiles: TextListInputSchema.optional().describe(
        'Any paths. Project files stay in readFiles; external, directory or glob paths move to references.',
    ),
    nonGoals: TextListInputSchema.optional(),
    instructions: TextListInputSchema.optional(),
    steps: TextListInputSchema.optional(),
    checks: z.array(CheckInputSchema).optional(),
    isolation: z.enum(['shared', 'worktree']).optional().describe('worktree requires a writer role and isolates the child in its own checkout.'),
    dependsOn: TextListInputSchema.optional(),
    evidenceKeys: TextListInputSchema.optional(),
    limits: z
        .object({
            timeoutMs: z.number().int().positive().max(RUNTIME_LIMITS.maxTimeoutMs).optional(),
            maxAttempts: z.number().int().positive().max(RUNTIME_LIMITS.maxAttempts).optional(),
            maxConcurrent: z.number().int().positive().max(RUNTIME_LIMITS.maxConcurrent).optional(),
            maxOutputBytes: z.number().int().positive().max(RUNTIME_LIMITS.maxOutputBytes).optional(),
            maxCost: z.number().nonnegative().optional(),
            maxTokens: z.number().int().nonnegative().optional(),
        })
        .optional(),
})

export type TaskContractInput = z.infer<typeof TaskContractInputSchema>
type Permission = z.infer<typeof PermissionSchema>

const toList = (value: string | readonly string[] | undefined) => [
    ...new Set((typeof value === 'string' ? [value] : (value ?? [])).map((item) => item.trim()).filter((item) => item.length > 0)),
]

export const normalizeTaskId = (value: string) =>
    value
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/-{2,}/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 80)

type PathKind = { kind: 'project'; path: string; isDirectory: boolean } | { kind: 'reference'; path: string; reason: string }

const classifyPath = (raw: string, directory: string | undefined): PathKind => {
    const trimmed = raw.trim().replace(/^\.\/+/, '')
    const isDirectory = trimmed.endsWith('/')
    if (/[*?[\]{}]/.test(trimmed)) return { kind: 'reference', path: trimmed, reason: 'glob 패턴' }
    if (trimmed.startsWith('~')) return { kind: 'reference', path: trimmed, reason: '프로젝트 밖 경로' }
    const absolute = isAbsolute(trimmed) ? trimmed : undefined
    const inside = absolute && directory ? relative(resolve(directory), resolve(absolute)) : trimmed
    if (absolute && (!directory || inside.startsWith('..') || isAbsolute(inside)))
        return { kind: 'reference', path: trimmed, reason: '프로젝트 밖 경로' }
    const segments = inside.split('/').filter((segment) => segment.length > 0 && segment !== '.')
    if (segments.length === 0) return { kind: 'reference', path: trimmed, reason: '프로젝트 루트' }
    if (segments.includes('..')) return { kind: 'reference', path: trimmed, reason: '상위 경로' }
    if (segments[0] === '.git' || segments[0] === '.opencode') return { kind: 'reference', path: trimmed, reason: '도구 상태 경로' }
    return { kind: 'project', path: `${segments.join('/')}${isDirectory ? '/' : ''}`, isDirectory }
}

export type NormalizedTask = {
    contract: Record<string, unknown>
    warnings: string[]
    errors: string[]
}

/** Converts a loosely written delegation contract into the strict TaskContract shape and explains every adjustment. */
export const normalizeTaskContract = (input: TaskContractInput, options: { directory?: string | undefined; model: string }): NormalizedTask => {
    const warnings: string[] = []
    const errors: string[] = []
    const taskId = normalizeTaskId(input.taskId)
    if (taskId.length === 0) errors.push(`taskId "${input.taskId}" 에서 사용할 수 있는 문자가 없습니다. 예: explore-auth-flow`)
    if (taskId.length > 0 && taskId !== input.taskId) warnings.push(`taskId를 "${taskId}" 로 정규화했습니다.`)

    const sensitive = [...toList(input.readFiles), ...toList(input.ownedFiles)].filter((path) => isSensitivePath(path.replace(/\/$/, '')))
    if (sensitive.length > 0) errors.push(`비밀·키 파일은 계약에 넣을 수 없습니다: ${sensitive.join(', ')}`)

    const readFiles: string[] = []
    const references: string[] = []
    for (const raw of toList(input.readFiles).filter((path) => !sensitive.includes(path))) {
        const path = classifyPath(raw, options.directory)
        if (path.kind === 'project' && !path.isDirectory) readFiles.push(path.path)
        else references.push(path.path)
    }
    if (references.length > 0)
        warnings.push(
            `readFiles 중 ${references.length}개(외부·디렉터리·glob 경로)를 references로 옮겼습니다. subagent는 external_directory 권한 때문에 프로젝트 밖 파일을 읽지 못할 수 있으니 필요한 내용은 context에 요약하세요.`,
        )

    const ownedFiles: string[] = []
    const ownedInput = toList(input.ownedFiles).filter((path) => !sensitive.includes(path))
    if (!isWriterAgent(input.agent) && ownedInput.length > 0) {
        warnings.push(`${input.agent} 는 읽기 전용 역할이라 ownedFiles ${ownedInput.length}개를 읽기 입력으로 옮겼습니다.`)
        for (const raw of ownedInput) {
            const path = classifyPath(raw, options.directory)
            if (path.kind === 'project' && !path.isDirectory) readFiles.push(path.path)
            else references.push(path.path)
        }
    }
    if (isWriterAgent(input.agent)) {
        for (const raw of ownedInput) {
            const path = classifyPath(raw, options.directory)
            if (path.kind === 'reference') {
                errors.push(`ownedFiles "${raw}" 는 ${path.reason}라 소유할 수 없습니다. 프로젝트 내부 파일 경로나 \`dir/\` 형태를 쓰세요.`)
                continue
            }
            if (input.agent === 'doc-pen' && !isDocPenWritable(path.path)) {
                warnings.push(
                    `doc-pen 은 "${path.path}" 를 수정할 수 없어 읽기 입력으로 옮겼습니다. docs/PROCESS.md·acknowledge·history 이외의 docs/ 만 소유합니다.`,
                )
                if (!path.isDirectory) readFiles.push(path.path)
                continue
            }
            ownedFiles.push(path.path)
        }
    }

    const checks = (input.checks ?? []).flatMap((check) => {
        const command = typeof check.command === 'string' ? check.command.trim().split(/\s+/) : check.command.map((part) => part.trim())
        const filtered = command.filter((part) => part.length > 0)
        if (filtered.length === 0) return []
        if (typeof check.command === 'string') warnings.push(`검증 명령 "${check.command}" 를 인자 배열로 나눴습니다.`)
        return [{ command: filtered, expectation: check.expectation?.trim() || 'exit 0' }]
    })

    const idList = (value: string | readonly string[] | undefined) =>
        toList(value)
            .map(normalizeTaskId)
            .filter((id) => id.length > 0 && id !== taskId)
    const wantsWorktree = input.isolation === 'worktree'
    if (wantsWorktree && !isWriterAgent(input.agent)) warnings.push(`${input.agent} 는 읽기 전용 역할이라 worktree 격리를 shared 로 낮췄습니다.`)
    const acceptanceCriteria = toList(input.acceptanceCriteria)
    if (acceptanceCriteria.length === 0) warnings.push('acceptanceCriteria가 없어 goal을 완료 조건으로 사용합니다.')

    return {
        warnings,
        errors,
        contract: {
            version: 1,
            taskId,
            agent: input.agent,
            model: options.model,
            goal: input.goal.trim(),
            acceptanceCriteria: acceptanceCriteria.length > 0 ? acceptanceCriteria : [input.goal.trim()],
            context: toList(input.context),
            ownedFiles: [...new Set(ownedFiles)],
            readFiles: [...new Set(readFiles)],
            references: [...new Set(references)],
            nonGoals: toList(input.nonGoals),
            instructions: toList(input.instructions),
            steps: toList(input.steps),
            checks,
            dependsOn: idList(input.dependsOn),
            evidenceKeys: idList(input.evidenceKeys),
            isolation: wantsWorktree && isWriterAgent(input.agent) ? 'worktree' : 'shared',
            limits: input.limits ?? {},
        },
    }
}

export const partitionOwnedPermissions = (ownedFiles: readonly string[], permissions: readonly Permission[]) => ({
    denied: ownedFiles.filter((path) => resolvePermission([...permissions], 'edit', path) === 'deny'),
    asked: ownedFiles.filter((path) => resolvePermission([...permissions], 'edit', path) === 'ask'),
})

/** Removes checks the delegated role is not permitted to run, so a role is never asked to prove what it cannot execute. */
export const partitionRunnableChecks = <Check extends { command: readonly string[] }>(
    checks: readonly Check[],
    permissions: readonly Permission[],
) => {
    const runnable = checks.filter((check) => resolvePermission([...permissions], 'shell', check.command.join(' ')) !== 'deny')
    const blocked = checks.filter((check) => !runnable.includes(check))
    return { runnable, blocked }
}
