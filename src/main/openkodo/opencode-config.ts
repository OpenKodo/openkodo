import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { applyEdits, modify, parse, type ParseError } from 'jsonc-parser'
import { OPENKODO_API_BASE, type OpenKodoCatalogModel } from './model-catalog'

const PREFERRED_DEFAULT = 'deepseek-v4-pro-0813'
const PROVIDER_ID = 'openkodo'
const FORMATTING = { formattingOptions: { insertSpaces: true, tabSize: 2 } }

export function openCodeConfigPath(): string {
  const base = process.env.XDG_CONFIG_HOME || join(homedir(), '.config')
  return join(base, 'opencode', 'opencode.json')
}

/** One provider model entry in OpenCode's config shape. */
function openCodeModelConfig(model: OpenKodoCatalogModel): Record<string, unknown> {
  return {
    name: model.name,
    limit: { context: model.contextWindowTokens, output: model.maxOutputTokens },
    reasoning: model.reasoning,
    attachment: model.inputModalities.includes('image'),
    tool_call: model.toolCall,
    ...(model.cost
      ? {
          cost: {
            input: model.cost.input,
            output: model.cost.output,
            cache: {
              read: model.cost.cacheRead,
              ...(model.cost.cacheWrite === undefined ? {} : { write: model.cost.cacheWrite })
            }
          }
        }
      : {}),
    // OpenCode turns each variant into a reasoning level; `none` is a real off switch.
    ...(model.reasoningEfforts.length > 0
      ? {
          variants: Object.fromEntries(
            model.reasoningEfforts.map((effort) => [effort, { reasoningEffort: effort }])
          )
        }
      : {})
  }
}

/** The OpenCode plugin-equivalent provider record for the signed-in account. */
function openKodoOpenCodeProvider(
  apiKey: string,
  models: readonly OpenKodoCatalogModel[]
): Record<string, unknown> {
  return {
    npm: '@ai-sdk/openai-compatible',
    name: 'OpenKodo',
    options: { baseURL: OPENKODO_API_BASE, apiKey },
    models: Object.fromEntries(models.map((model) => [model.id, openCodeModelConfig(model)]))
  }
}

function preferredDefault(models: readonly OpenKodoCatalogModel[]): string | null {
  return models.find((model) => model.id === PREFERRED_DEFAULT)?.id ?? models[0]?.id ?? null
}

/**
 * Picks the root model OpenCode runs: a bare id this provider lists becomes `openkodo/<id>`, and
 * an unset model gets the preferred one. Another provider's choice stays untouched.
 */
function rootModel(current: unknown, models: readonly OpenKodoCatalogModel[]): string | null {
  if (typeof current === 'string' && current.startsWith(`${PROVIDER_ID}/`)) {
    return null
  }
  if (typeof current === 'string' && models.some((model) => model.id === current)) {
    return `${PROVIDER_ID}/${current}`
  }
  if (current === undefined || current === null || current === '') {
    const fallback = preferredDefault(models)
    return fallback ? `${PROVIDER_ID}/${fallback}` : null
  }
  return null
}

// Writes the provider into the user's OpenCode config, preserving comments and
// every other key. Refuses to touch a file it cannot parse rather than risking
// a customer's editor configuration.
export async function configureOpenCodeForOpenKodo(
  apiKey: string,
  models: readonly OpenKodoCatalogModel[]
): Promise<{ ok: boolean; path: string; error?: string }> {
  const path = openCodeConfigPath()
  await mkdir(dirname(path), { recursive: true })
  let text = '{}'
  try {
    text = await readFile(path, 'utf8')
  } catch (error) {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: Node fs errors carry code
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      return { ok: false, path, error: 'Could not read the existing OpenCode config.' }
    }
  }
  const errors: ParseError[] = []
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: jsonc-parser returns a JSON value for a single root object
  const parsed = parse(text, errors, { allowTrailingComma: true }) as
    | Record<string, unknown>
    | undefined
  if (errors.length > 0) {
    return { ok: false, path, error: 'The existing OpenCode config is not valid JSON.' }
  }
  let next = applyEdits(
    text,
    modify(text, ['provider', PROVIDER_ID], openKodoOpenCodeProvider(apiKey, models), FORMATTING)
  )
  const model = rootModel(parsed?.model, models)
  if (model) {
    next = applyEdits(next, modify(next, ['model'], model, FORMATTING))
  }
  await writeFile(path, next)
  return { ok: true, path }
}

/** The provider's listed model ids, so sign-out also drops a bare model it named. */
function listedModelIds(provider: unknown): Set<string> {
  return new Set(Object.keys(recordOf(recordOf(provider).models)))
}

function recordOf(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : {}
}

export async function removeOpenKodoFromOpenCode(): Promise<void> {
  const path = openCodeConfigPath()
  let text: string
  try {
    text = await readFile(path, 'utf8')
  } catch {
    return
  }
  const errors: ParseError[] = []
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: jsonc-parser returns a JSON value for a single root object
  const parsed = parse(text, errors, { allowTrailingComma: true }) as
    | Record<string, unknown>
    | undefined
  if (errors.length > 0) {
    return
  }
  const listed = listedModelIds(recordOf(parsed?.provider)[PROVIDER_ID])
  let next = applyEdits(text, modify(text, ['provider', PROVIDER_ID], undefined, {}))
  const model = parsed?.model
  if (typeof model === 'string' && (model.startsWith(`${PROVIDER_ID}/`) || listed.has(model))) {
    next = applyEdits(next, modify(next, ['model'], undefined, {}))
  }
  await writeFile(path, next)
}
