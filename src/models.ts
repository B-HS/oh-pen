import { sha256 } from "./fs.ts"
import { AGENT_IDS, ModelRefSchema } from "./agent-contract.ts"
import { parseModelAlias, parseModelListOutput, resolveModelAlias, type ModelCandidate } from "./model-alias.ts"

const MODEL_LIST_TIMEOUT_MS = 30_000

const CODEX_MAIN = "openai/sol#xhigh"
const CODEX_WORKER = "openai/luna#max"
const CLAUDE_DEEP = "anthropic/opus#high"
const CLAUDE_FAST = "anthropic/sonnet#xhigh"

/** Installer profiles use version-free aliases. The installer resolves them to the newest connected model at install time. */
export const modelProfiles = {
  codex: {
    pen: CODEX_MAIN,
    "sub-pen": CODEX_WORKER,
    "research-pen": CODEX_WORKER,
    "explore-pen": CODEX_WORKER,
    "doc-pen": CODEX_WORKER,
    "verify-pen": CODEX_WORKER,
    "security-pen": CODEX_WORKER,
    "review-pen": CODEX_WORKER,
  },
  claude: {
    pen: CLAUDE_DEEP,
    "sub-pen": CLAUDE_DEEP,
    "research-pen": CLAUDE_DEEP,
    "explore-pen": CLAUDE_FAST,
    "doc-pen": CLAUDE_FAST,
    "verify-pen": CLAUDE_FAST,
    "security-pen": CLAUDE_DEEP,
    "review-pen": CLAUDE_DEEP,
  },
} as const satisfies Record<'codex' | 'claude', Record<(typeof AGENT_IDS)[number], string>>

export const conventionModels = modelProfiles.codex

export type AgentModels = Record<string, string>

export type ModelMode = keyof typeof modelProfiles | "inherit" | "custom"

export const isValidModelAlias = (value: string) => {
  try {
    parseModelAlias(value)
    return true
  } catch {
    return false
  }
}

export const resolveAgentModels = (models: AgentModels, candidates: readonly ModelCandidate[]): AgentModels =>
  Object.fromEntries(Object.entries(models).map(([agent, model]) => [agent, resolveModelAlias(model, candidates)]))

export const listConnectedModels = async (): Promise<ModelCandidate[]> => {
  const child = Bun.spawn(["opencode", "models"], { stdout: "pipe", stderr: "pipe" })
  const timer = setTimeout(() => child.kill(), MODEL_LIST_TIMEOUT_MS)
  const [output, exitCode] = await Promise.all([new Response(child.stdout).text(), child.exited])
  clearTimeout(timer)
  const candidates = parseModelListOutput(output)
  if (exitCode !== 0 || candidates.length === 0)
    throw new Error("`opencode models` 로 연결된 모델 목록을 가져오지 못했습니다. OpenCode 로그인·provider 연결을 확인하거나 provider/model 전체 ID 를 직접 지정하세요.")
  return candidates
}

export const parseModelRef = (value: string) => {
  const valid = ModelRefSchema.parse(value)
  const slash = valid.indexOf("/")
  const remainder = valid.slice(slash + 1)
  const hash = remainder.indexOf("#")
  const id = hash === -1 ? remainder : remainder.slice(0, hash)
  const variant = hash === -1 ? undefined : remainder.slice(hash + 1)
  return { providerID: valid.slice(0, slash), id, variant }
}

const frontmatterRange = (markdown: string) => {
  const lines = markdown.split("\n")
  if (lines[0]?.trim() !== "---") return undefined
  const closeIndex = lines.indexOf("---", 1)
  if (closeIndex === -1) return undefined
  return { lines, closeIndex }
}

export const readModelLine = (markdown: string) => {
  const range = frontmatterRange(markdown)
  if (!range) return undefined
  const line = range.lines.slice(1, range.closeIndex).find((entry) => entry.startsWith("model:"))
  const value = line?.slice("model:".length).trim()
  return value && value.length > 0 ? value : undefined
}

export const writeModelLine = (markdown: string, model: string | undefined) => {
  const range = frontmatterRange(markdown)
  if (!range) return markdown

  const { lines, closeIndex } = range
  const head = lines.slice(1, closeIndex)
  const body = lines.slice(closeIndex)
  const withoutModel = head.filter((line) => !line.startsWith("model:"))

  if (!model) return ["---", ...withoutModel, ...body].join("\n")

  const trimmed = withoutModel.filter((line, index) => !(index === withoutModel.length - 1 && line.trim() === ""))
  return ["---", ...trimmed, `model: ${model}`, ...body].join("\n")
}

export const hasOnlyModelOverride = (markdown: string, originSha256: string) =>
  sha256(writeModelLine(markdown, undefined)) === originSha256
