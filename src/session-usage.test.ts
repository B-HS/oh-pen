import { describe, expect, test } from 'bun:test'
import { formatCost, formatTokens, formatUsage, summarizeUsage } from './session-usage.ts'

const assistant = (tokens: unknown, cost: number) => ({ type: 'assistant', tokens, cost })

describe('세션 사용량 집계', () => {
    test('assistant 사용량을 합산하고 마지막 메시지를 문맥 사용량으로 본다', () => {
        const usage = summarizeUsage(
            [
                { type: 'user' },
                assistant({ input: 100, output: 20, cache: { read: 30, write: 10 } }, 0.01),
                assistant({ input: 200, output: 50, reasoning: 5, cache: { read: 40, write: 10 } }, 0.02),
            ],
            1000,
        )
        expect(usage.tokens.input).toBe(300)
        expect(usage.tokens.output).toBe(70)
        expect(usage.contextUsed).toBe(250)
        expect(usage.contextPercent).toBe(25)
        expect(usage.cost).toBeCloseTo(0.03)
        expect(usage.messages).toBe(2)
    })

    test('한도를 넘은 사용량은 100으로 자르지 않는다', () => {
        const usage = summarizeUsage([assistant({ input: 1500, output: 0, cache: { read: 0, write: 0 } }, 0)], 1000)
        expect(usage.contextPercent).toBe(150)
    })

    test('토큰 정보가 없으면 0으로 두고 limit이 없으면 percent를 비운다', () => {
        const usage = summarizeUsage([assistant(undefined, 0)], undefined)
        expect(usage.contextUsed).toBe(0)
        expect(usage.contextPercent).toBeUndefined()
        expect(usage.contextLimit).toBeUndefined()
    })

    test('표시 형식이 단위를 줄인다', () => {
        expect(formatTokens(950)).toBe('950')
        expect(formatTokens(1200)).toBe('1.2k')
        expect(formatTokens(25000)).toBe('25k')
        expect(formatTokens(2_500_000)).toBe('2.5M')
        expect(formatCost(0.002)).toBe('$0.0020')
        expect(formatCost(1.234)).toBe('$1.23')
        expect(formatUsage(summarizeUsage([assistant({ input: 100, output: 10, cache: { read: 0, write: 0 } }, 0)], 200))).toBe(
            'ctx 100/200 50% · out 10 · $0.0000',
        )
        expect(formatUsage(undefined)).toBe('')
    })
})
