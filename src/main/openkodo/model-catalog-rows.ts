// Raw catalog rows from `/v1/models` and the public catalog, normalized into the one shape the
// provider config and the picker share.

import { z } from 'zod'

const DEFAULT_CONTEXT_WINDOW = 1_000_000
const DEFAULT_MAX_OUTPUT = 131_072

const modelSchema = z.looseObject({
  id: z.string().optional(),
  code: z.string().optional(),
  name: z.string().optional(),
  kind: z.string().optional(),
  context_length: z.number().optional(),
  context_window: z.number().optional(),
  max_completion_tokens: z.number().optional(),
  max_output_tokens: z.number().optional(),
  max_output: z.number().optional(),
  is_active: z.boolean().optional(),
  coming_soon: z.boolean().optional(),
  reasoning: z
    .union([
      z.boolean(),
      z.looseObject({ supported: z.boolean().optional(), efforts: z.array(z.string()).optional() })
    ])
    .nullish(),
  reasoning_efforts: z.array(z.string()).optional(),
  architecture: z
    .looseObject({
      input_modalities: z.array(z.string()).optional(),
      output_modalities: z.array(z.string()).optional()
    })
    .optional(),
  capabilities: z.union([z.array(z.string()), z.record(z.string(), z.boolean())]).optional(),
  supported_parameters: z.array(z.string()).optional(),
  offpeak_input_price_micros_per_mtok: z.number().optional(),
  input_price_micros_per_mtok: z.number().optional(),
  offpeak_output_price_micros_per_mtok: z.number().optional(),
  output_price_micros_per_mtok: z.number().optional(),
  offpeak_cached_input_price_micros_per_mtok: z.number().optional(),
  cached_input_price_micros_per_mtok: z.number().optional(),
  cache_write_price_micros_per_mtok: z.number().optional()
})
export type RawModel = z.infer<typeof modelSchema>

const listSchema = z.looseObject({
  data: z.array(z.unknown()).optional(),
  models: z.array(z.unknown()).optional()
})

export type OpenKodoModelCost = {
  /** USD per million input tokens, standard (off-peak) rate. */
  input: number
  output: number
  cacheRead: number
  cacheWrite?: number
}

export type OpenKodoCatalogModel = {
  id: string
  name: string
  contextWindowTokens: number
  maxOutputTokens: number
  reasoning: boolean
  reasoningEfforts: readonly string[]
  inputModalities: readonly string[]
  toolCall: boolean
  cost: OpenKodoModelCost | null
}

const rawModelId = (model: RawModel): string => (model.code ?? model.id ?? '').trim()

const hasCapability = (model: RawModel, name: string): boolean => {
  const capabilities = model.capabilities
  return Array.isArray(capabilities) ? capabilities.includes(name) : capabilities?.[name] === true
}

function uniqueStrings(values: readonly unknown[]): string[] {
  return [
    ...new Set(
      values.flatMap((value) => (typeof value === 'string' && value.trim() ? [value.trim()] : []))
    )
  ]
}

function effortsOf(model: RawModel): string[] {
  const declared =
    model.reasoning_efforts ??
    (typeof model.reasoning === 'object' && model.reasoning !== null
      ? model.reasoning.efforts
      : undefined) ??
    []
  return uniqueStrings(declared)
}

function inputModalitiesOf(model: RawModel): string[] {
  const declared = uniqueStrings(model.architecture?.input_modalities ?? [])
  if (
    (hasCapability(model, 'vision') || hasCapability(model, 'image')) &&
    !declared.includes('image')
  ) {
    declared.push('image')
  }
  if (declared.includes('image') && !declared.includes('text')) {
    declared.unshift('text')
  }
  return declared.length > 0 ? declared : ['text']
}

function toolCallOf(model: RawModel): boolean {
  const capabilities = model.capabilities
  if (Array.isArray(capabilities) && capabilities.length > 0) {
    return capabilities.some((capability) =>
      ['tools', 'tool_call', 'toolcall', 'function_calling', 'function-calling'].includes(
        capability
      )
    )
  }
  return true
}

function costOf(model: RawModel): OpenKodoModelCost | null {
  // Public rows store 0 when a model has no standard rate. When standard is not defined, fall back to offpeak
  const micros = (standard: number | undefined, offpeak: number | undefined): number =>
    (standard || offpeak || 0) / 1_000_000
  const input = micros(model.input_price_micros_per_mtok, model.offpeak_input_price_micros_per_mtok)
  const output = micros(
    model.output_price_micros_per_mtok,
    model.offpeak_output_price_micros_per_mtok
  )
  if (input === 0 && output === 0) {
    return null
  }
  const cacheWriteMicros = model.cache_write_price_micros_per_mtok
  return {
    input,
    output,
    cacheRead: micros(
      model.cached_input_price_micros_per_mtok,
      model.offpeak_cached_input_price_micros_per_mtok
    ),
    ...(cacheWriteMicros === undefined || cacheWriteMicros === 0
      ? {}
      : { cacheWrite: cacheWriteMicros / 1_000_000 })
  }
}

/** Chat rows only: the account list also carries image and video models that no chat harness runs. */
function usableModel(model: RawModel): boolean {
  if (model.is_active === false || model.coming_soon === true) {
    return false
  }
  if (model.kind !== undefined && model.kind !== 'chat') {
    return false
  }
  // The public catalog names the kind; the account descriptor exposes tool support instead.
  return model.kind !== undefined || (model.supported_parameters?.includes('tools') ?? true)
}

function catalogModel(model: RawModel): OpenKodoCatalogModel | null {
  const id = rawModelId(model)
  if (!id || !usableModel(model)) {
    return null
  }
  const efforts = effortsOf(model)
  return {
    id,
    name: model.name?.trim() || id,
    contextWindowTokens: model.context_length ?? model.context_window ?? DEFAULT_CONTEXT_WINDOW,
    maxOutputTokens:
      model.max_completion_tokens ??
      model.max_output_tokens ??
      model.max_output ??
      DEFAULT_MAX_OUTPUT,
    reasoning:
      efforts.length > 0 ||
      model.reasoning === true ||
      (typeof model.reasoning === 'object' && model.reasoning?.supported === true) ||
      hasCapability(model, 'reasoning'),
    reasoningEfforts: efforts,
    inputModalities: inputModalitiesOf(model),
    toolCall: toolCallOf(model),
    cost: costOf(model)
  }
}

// Descriptor fields win over the public catalog, except blank values, which must not erase a
// catalog value.
function mergedModel(descriptor: RawModel, catalog: RawModel | undefined): RawModel {
  return {
    ...catalog,
    ...Object.fromEntries(
      Object.entries(descriptor).filter(
        ([, value]) =>
          value !== null && value !== undefined && !(typeof value === 'string' && !value.trim())
      )
    )
  }
}

export function parseModelRows(body: unknown): RawModel[] {
  const parsed = listSchema.safeParse(body)
  if (!parsed.success) {
    return []
  }
  const rows = parsed.data.data ?? parsed.data.models ?? []
  return rows.flatMap((row) => {
    const model = modelSchema.safeParse(row)
    return model.success ? [model.data] : []
  })
}

/** Account rows decide membership; the public catalog only enriches them. */
export function catalogModelsFromRows(
  descriptors: readonly RawModel[],
  catalog: readonly RawModel[]
): OpenKodoCatalogModel[] {
  const catalogById = new Map(catalog.map((model) => [rawModelId(model), model] as const))
  const models: OpenKodoCatalogModel[] = []
  const seen = new Set<string>()
  for (const descriptor of descriptors) {
    const id = rawModelId(descriptor)
    if (!id || seen.has(id)) {
      continue
    }
    const row = catalogModel(mergedModel(descriptor, catalogById.get(id)))
    if (row) {
      seen.add(id)
      models.push(row)
    }
  }
  return models
}

/** The sign-in response's minimal rows, for when the live catalog cannot be read. */
export function openKodoModelsFromPresets(
  presets: readonly { code: string; name: string }[]
): OpenKodoCatalogModel[] {
  return presets.map((preset) => ({
    id: preset.code,
    name: preset.name,
    contextWindowTokens: DEFAULT_CONTEXT_WINDOW,
    maxOutputTokens: DEFAULT_MAX_OUTPUT,
    reasoning: false,
    reasoningEfforts: [],
    inputModalities: ['text'],
    toolCall: true,
    cost: null
  }))
}
