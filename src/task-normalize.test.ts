import { describe, expect, test } from 'bun:test'
import { TaskContractSchema } from './runtime-contract.ts'
import { normalizeTaskContract, partitionOwnedPermissions, partitionRunnableChecks } from './task-normalize.ts'

const DIRECTORY = '/work/project'
const MODEL = 'anthropic/claude-sonnet-5-5#xhigh'

const normalize = (input: Parameters<typeof normalizeTaskContract>[0]) => normalizeTaskContract(input, { directory: DIRECTORY, model: MODEL })

describe('위임 계약 정규화', () => {
    test('필수 3개 필드만으로 strict 계약을 만든다', () => {
        const normalized = normalize({ taskId: 'Explore Auth', agent: 'explore-pen', goal: '인증 흐름 위치 확인' })
        expect(normalized.errors).toEqual([])
        const contract = TaskContractSchema.parse(normalized.contract)
        expect(contract.taskId).toBe('explore-auth')
        expect(contract.acceptanceCriteria).toEqual(['인증 흐름 위치 확인'])
        expect(contract.readFiles).toEqual([])
        expect(normalized.warnings.join('\n')).toContain('taskId')
    })

    test('외부·디렉터리·glob readFiles를 오류 대신 references로 옮긴다', () => {
        const normalized = normalize({
            taskId: 'research',
            agent: 'research-pen',
            goal: '조사',
            readFiles: [
                '/Users/me/development/llm-rules/README.md',
                '~/.config/opencode/AGENTS.md',
                'docs/',
                'src/**/*.ts',
                '/work/project/src/a.ts',
                './src/b.ts',
            ],
        })
        expect(normalized.errors).toEqual([])
        const contract = TaskContractSchema.parse(normalized.contract)
        expect(contract.readFiles).toEqual(['src/a.ts', 'src/b.ts'])
        expect(contract.references).toEqual(['/Users/me/development/llm-rules/README.md', '~/.config/opencode/AGENTS.md', 'docs/', 'src/**/*.ts'])
        expect(normalized.warnings.join('\n')).toContain('references')
    })

    test('읽기 전용 역할의 ownedFiles는 읽기 입력으로 옮긴다', () => {
        const normalized = normalize({ taskId: 'review', agent: 'review-pen', goal: '검토', ownedFiles: ['src/a.ts'], readFiles: 'src/b.ts' })
        const contract = TaskContractSchema.parse(normalized.contract)
        expect(contract.ownedFiles).toEqual([])
        expect(contract.readFiles).toEqual(['src/b.ts', 'src/a.ts'])
        expect(normalized.warnings.join('\n')).toContain('읽기 전용 역할')
    })

    test('쓰기 역할은 디렉터리 소유를 허용하고 외부 소유는 이유와 함께 거부한다', () => {
        const owned = normalize({ taskId: 'impl', agent: 'sub-pen', goal: '구현', ownedFiles: ['src/feature/', 'src/a.ts'] })
        expect(TaskContractSchema.parse(owned.contract).ownedFiles).toEqual(['src/feature/', 'src/a.ts'])
        const outside = normalize({ taskId: 'impl', agent: 'sub-pen', goal: '구현', ownedFiles: ['/etc/hosts'] })
        expect(outside.errors.join('\n')).toContain('프로젝트 밖 경로')
    })

    test('doc-pen의 금지 문서는 읽기 입력으로 낮춘다', () => {
        const normalized = normalize({ taskId: 'docs', agent: 'doc-pen', goal: '문서', ownedFiles: ['docs/PROCESS.md', 'docs/opencode/a.md'] })
        const contract = TaskContractSchema.parse(normalized.contract)
        expect(contract.ownedFiles).toEqual(['docs/opencode/a.md'])
        expect(contract.readFiles).toEqual(['docs/PROCESS.md'])
    })

    test('비밀 파일은 명확한 오류로 거부한다', () => {
        const normalized = normalize({ taskId: 'secret', agent: 'explore-pen', goal: '조사', readFiles: ['.env.local'] })
        expect(normalized.errors.join('\n')).toContain('.env.local')
    })

    test('문자열 검증 명령을 인자 배열로 나눈다', () => {
        const normalized = normalize({ taskId: 'impl', agent: 'sub-pen', goal: '구현', checks: [{ command: 'bun test src/a.test.ts' }] })
        expect(TaskContractSchema.parse(normalized.contract).checks).toEqual([{ command: ['bun', 'test', 'src/a.test.ts'], expectation: 'exit 0' }])
    })

    test('역할이 실행할 수 없는 검증을 분리한다', () => {
        const permissions = [
            { action: 'shell', resource: '*', effect: 'deny' as const },
            { action: 'shell', resource: 'git status', effect: 'allow' as const },
        ]
        const { runnable, blocked } = partitionRunnableChecks([{ command: ['git', 'status'] }, { command: ['test', '-s', 'a'] }], permissions)
        expect(runnable).toEqual([{ command: ['git', 'status'] }])
        expect(blocked).toEqual([{ command: ['test', '-s', 'a'] }])
    })

    test('ownedFiles의 edit 거부·승인 요청을 미리 분류한다', () => {
        const permissions = [
            { action: 'edit', resource: '*', effect: 'ask' as const },
            { action: 'edit', resource: 'private/**', effect: 'deny' as const },
        ]
        expect(partitionOwnedPermissions(['src/a.ts', 'private/key.ts'], permissions)).toEqual({
            denied: ['private/key.ts'],
            asked: ['src/a.ts'],
        })
    })
})
