const RATE_LIMIT_PATTERN = /rate.?limit|quota|too many requests|429|overloaded|capacity/i

export const MAX_RETRY_ATTEMPTS = 5
export const MAX_RETRY_DELAY_MS = 30_000

export const retryDelayMs = (attempt: number) => Math.min(1_000 * 2 ** Math.max(0, attempt - 1), MAX_RETRY_DELAY_MS)

export const isRateLimitError = (error: { type?: string | undefined; message?: string | undefined; status?: number | undefined }) =>
    error.status === 429 || RATE_LIMIT_PATTERN.test(`${error.type ?? ''} ${error.message ?? ''}`)

export const shouldRetryRateLimit = (
    error: { type?: string | undefined; message?: string | undefined; status?: number | undefined },
    attempt: number,
) => attempt <= MAX_RETRY_ATTEMPTS && isRateLimitError(error)
