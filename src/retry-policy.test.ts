import { describe, expect, test } from 'bun:test'
import { isRateLimitError, retryDelayMs, shouldRetryRateLimit } from './retry-policy.ts'

describe('rate limit 재시도 정책', () => {
    test('rate limit·quota 오류를 식별한다', () => {
        expect(isRateLimitError({ type: 'rate-limit' })).toBe(true)
        expect(isRateLimitError({ message: '429 Too Many Requests' })).toBe(true)
        expect(isRateLimitError({ message: 'provider overloaded' })).toBe(true)
        expect(isRateLimitError({ type: 'provider.error', message: 'unavailable', status: 429 })).toBe(true)
        expect(isRateLimitError({ message: 'invalid api key' })).toBe(false)
    })

    test('시도가 늘수록 지수 backoff하고 상한을 넘지 않는다', () => {
        expect(retryDelayMs(1)).toBe(1_000)
        expect(retryDelayMs(3)).toBe(4_000)
        expect(retryDelayMs(10)).toBe(30_000)
    })

    test('최대 시도 횟수를 넘으면 재시도하지 않는다', () => {
        expect(shouldRetryRateLimit({ type: 'rate-limit' }, 1)).toBe(true)
        expect(shouldRetryRateLimit({ type: 'rate-limit' }, 5)).toBe(true)
        expect(shouldRetryRateLimit({ type: 'rate-limit' }, 6)).toBe(false)
        expect(shouldRetryRateLimit({ message: 'invalid api key' }, 1)).toBe(false)
    })
})
