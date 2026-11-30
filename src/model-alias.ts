export type ModelCandidate = {
    providerID: string
    id: string
    variants?: readonly string[]
    status?: string
    released?: number
}

export type ModelAlias = { providerID: string | undefined; name: string; variant: string | undefined }

const SEGMENT_PATTERN = /^[A-Za-z0-9_.:-]+$/
const DATE_TOKEN_PATTERN = /^\d{8}$/
const NUMBER_TOKEN_PATTERN = /^\d+$/

export const parseModelAlias = (value: string): ModelAlias => {
    const parts = value.trim().split('#')
    const [reference = '', variant, ...rest] = parts
    const slash = reference.indexOf('/')
    const providerID = slash === -1 ? undefined : reference.slice(0, slash)
    const name = slash === -1 ? reference : reference.slice(slash + 1)
    const isValid =
        rest.length === 0 &&
        name.length > 0 &&
        name.split('/').every((segment) => SEGMENT_PATTERN.test(segment)) &&
        (providerID === undefined || SEGMENT_PATTERN.test(providerID)) &&
        (variant === undefined || SEGMENT_PATTERN.test(variant))
    if (!isValid)
        throw new Error(`모델 "${value}" 형식이 올바르지 않습니다. 예: opus, sonnet#xhigh, anthropic/opus#high, anthropic/claude-opus-5-5#high`)
    return { providerID, name, variant }
}

export const formatModelRef = (model: { providerID: string; id: string; variant?: string | undefined }) =>
    `${model.providerID}/${model.id}${model.variant ? `#${model.variant}` : ''}`

const tokensOf = (value: string) =>
    value
        .toLowerCase()
        .split(/[-_.:/]+/)
        .filter((token) => token.length > 0)

const containsSequence = (tokens: readonly string[], sequence: readonly string[]) =>
    tokens.some((_, start) => sequence.every((token, offset) => tokens[start + offset] === token))

const YEAR_TOKEN_PATTERN = /^(?:19|20)\d{2}$/
const DATE_PART_PATTERN = /^\d{2}$/

const splitDate = (tokens: readonly string[]) => {
    const dateIndexes = new Set<number>()
    tokens.forEach((token, index) => {
        if (DATE_TOKEN_PATTERN.test(token)) dateIndexes.add(index)
        const isSplitDate =
            YEAR_TOKEN_PATTERN.test(token) && DATE_PART_PATTERN.test(tokens[index + 1] ?? '') && DATE_PART_PATTERN.test(tokens[index + 2] ?? '')
        if (isSplitDate) [index, index + 1, index + 2].forEach((dateIndex) => dateIndexes.add(dateIndex))
    })
    return dateIndexes
}

const versionOf = (tokens: readonly string[]) => {
    const dateIndexes = splitDate(tokens)
    return tokens.filter((token, index) => NUMBER_TOKEN_PATTERN.test(token) && !dateIndexes.has(index)).map(Number)
}

const compareVersionsDescending = (left: readonly number[], right: readonly number[]) => {
    const length = Math.max(left.length, right.length)
    for (let index = 0; index < length; index += 1) {
        const difference = (right[index] ?? -1) - (left[index] ?? -1)
        if (difference !== 0) return difference
    }
    return 0
}

type Ranked = { candidate: ModelCandidate; extraTokens: number; version: number[]; isDated: boolean; isPreferred: boolean }

const rank = (candidate: ModelCandidate, aliasTokens: readonly string[], preferredProviderID: string | undefined): Ranked => {
    const tokens = tokensOf(candidate.id)
    return {
        candidate,
        extraTokens: tokens.filter((token) => !NUMBER_TOKEN_PATTERN.test(token) && !aliasTokens.includes(token)).length,
        version: versionOf(tokens),
        isDated: splitDate(tokens).size > 0,
        isPreferred: candidate.providerID === preferredProviderID,
    }
}

const compareRanked = (left: Ranked, right: Ranked) =>
    Number(right.isPreferred) - Number(left.isPreferred) ||
    left.extraTokens - right.extraTokens ||
    compareVersionsDescending(left.version, right.version) ||
    (right.candidate.released ?? 0) - (left.candidate.released ?? 0) ||
    Number(left.isDated) - Number(right.isDated) ||
    left.candidate.id.length - right.candidate.id.length

const assertVariant = (candidate: ModelCandidate, variant: string | undefined) => {
    if (variant === undefined || candidate.variants === undefined) return
    if (candidate.variants.includes(variant)) return
    const reference = `${candidate.providerID}/${candidate.id}`
    throw new Error(
        candidate.variants.length === 0
            ? `모델 "${reference}" 에는 variant가 없습니다. #${variant} 를 빼세요.`
            : `variant "${variant}" 는 "${reference}" 에 없습니다. 사용 가능: ${candidate.variants.join(', ')}`,
    )
}

/** Resolves a model alias such as `opus`, `sonnet#xhigh` or `anthropic/opus#high` to the newest matching connected model. */
export const resolveModelAlias = (
    value: string,
    candidates: readonly ModelCandidate[],
    options: { preferredProviderID?: string | undefined } = {},
) => {
    const alias = parseModelAlias(value)
    const inProvider = candidates.filter((candidate) => alias.providerID === undefined || candidate.providerID === alias.providerID)
    const exact = inProvider.filter((candidate) => candidate.id === alias.name)
    const aliasTokens = tokensOf(alias.name)
    const family = inProvider.filter((candidate) => containsSequence(tokensOf(candidate.id), aliasTokens))
    const matches = exact.length > 0 ? exact : family
    const active = matches.filter((candidate) => candidate.status !== 'deprecated')
    const pool = active.length > 0 ? active : matches
    const [best] = pool.map((candidate) => rank(candidate, aliasTokens, options.preferredProviderID)).toSorted(compareRanked)
    if (!best) {
        const scope = alias.providerID ? `provider "${alias.providerID}" 에서 ` : ''
        throw new Error(`${scope}"${value}" 에 맞는 연결된 chat 모델이 없습니다. models 도구나 \`opencode models\` 로 사용 가능한 모델을 확인하세요.`)
    }
    assertVariant(best.candidate, alias.variant)
    return formatModelRef({ providerID: best.candidate.providerID, id: best.candidate.id, variant: alias.variant })
}

export const parseModelListOutput = (output: string): ModelCandidate[] =>
    output
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => /^[A-Za-z0-9_.:-]+\/\S+$/.test(line))
        .map((line) => {
            const slash = line.indexOf('/')
            return { providerID: line.slice(0, slash), id: line.slice(slash + 1) }
        })
