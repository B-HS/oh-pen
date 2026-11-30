import { describe, expect, test } from 'bun:test'
import { parseModelListOutput, resolveModelAlias } from './model-alias.ts'

const VARIANTS = ['low', 'medium', 'high', 'xhigh', 'max']
const CANDIDATES = [
    { providerID: 'anthropic', id: 'claude-opus-5-5', variants: VARIANTS, released: 30 },
    { providerID: 'anthropic', id: 'claude-opus-5-5-fast', variants: VARIANTS, released: 30 },
    { providerID: 'anthropic', id: 'claude-opus-5', variants: VARIANTS, released: 20 },
    { providerID: 'anthropic', id: 'claude-opus-4-8', variants: VARIANTS, released: 10 },
    { providerID: 'anthropic', id: 'claude-sonnet-5-5', variants: VARIANTS, released: 29 },
    { providerID: 'anthropic', id: 'claude-sonnet-5', variants: VARIANTS, released: 19 },
    { providerID: 'anthropic', id: 'claude-haiku-4-5', variants: ['high'], released: 5 },
    { providerID: 'anthropic', id: 'claude-haiku-4-5-20251001', variants: ['high'], released: 5 },
    { providerID: 'openai', id: 'gpt-6-luna', variants: VARIANTS, released: 25 },
    { providerID: 'openai', id: 'gpt-6-1-sol', variants: VARIANTS, released: 28 },
    { providerID: 'openai', id: 'gpt-6-sol', variants: VARIANTS, released: 24 },
    { providerID: 'opencode', id: 'claude-opus-5-5', variants: VARIANTS, released: 30 },
]

describe('모델 별칭 해석', () => {
    test('패밀리 별칭을 가장 최신 기본 모델로 해석한다', () => {
        expect(resolveModelAlias('anthropic/opus#high', CANDIDATES)).toBe('anthropic/claude-opus-5-5#high')
        expect(resolveModelAlias('anthropic/sonnet#xhigh', CANDIDATES)).toBe('anthropic/claude-sonnet-5-5#xhigh')
        expect(resolveModelAlias('openai/sol#xhigh', CANDIDATES)).toBe('openai/gpt-6-1-sol#xhigh')
        expect(resolveModelAlias('luna', CANDIDATES)).toBe('openai/gpt-6-luna')
    })

    test('버전 일부와 날짜 스냅샷을 구분한다', () => {
        expect(resolveModelAlias('anthropic/opus-4', CANDIDATES)).toBe('anthropic/claude-opus-4-8')
        expect(resolveModelAlias('haiku', CANDIDATES)).toBe('anthropic/claude-haiku-4-5')
    })

    test('YYYY-MM-DD 스냅샷을 버전으로 오인하지 않는다', () => {
        const dated = [...CANDIDATES, { providerID: 'openai', id: 'gpt-6-sol-2026-05-01', variants: VARIANTS, released: 24 }]
        expect(resolveModelAlias('openai/sol', dated)).toBe('openai/gpt-6-1-sol')
    })

    test('provider가 없으면 현재 세션 provider를 우선한다', () => {
        expect(resolveModelAlias('opus', CANDIDATES, { preferredProviderID: 'opencode' })).toBe('opencode/claude-opus-5-5')
        expect(resolveModelAlias('opus#max', CANDIDATES, { preferredProviderID: 'anthropic' })).toBe('anthropic/claude-opus-5-5#max')
    })

    test('정확한 ID는 그대로 유지한다', () => {
        expect(resolveModelAlias('anthropic/claude-opus-5-5-fast#low', CANDIDATES)).toBe('anthropic/claude-opus-5-5-fast#low')
        expect(resolveModelAlias('anthropic/claude-opus-5', CANDIDATES)).toBe('anthropic/claude-opus-5')
    })

    test('없는 모델과 variant는 사용 가능한 값을 안내한다', () => {
        expect(() => resolveModelAlias('anthropic/gemini', CANDIDATES)).toThrow('연결된 chat 모델이 없습니다')
        expect(() => resolveModelAlias('haiku#max', CANDIDATES)).toThrow('사용 가능: high')
        expect(() => resolveModelAlias('a#b#c', CANDIDATES)).toThrow('형식이 올바르지 않습니다')
    })

    test('opencode models 출력에서 후보를 읽는다', () => {
        expect(parseModelListOutput('anthropic/claude-opus-5-5\nopenrouter/vendor/model\n\nnoise line\n')).toEqual([
            { providerID: 'anthropic', id: 'claude-opus-5-5' },
            { providerID: 'openrouter', id: 'vendor/model' },
        ])
    })
})
