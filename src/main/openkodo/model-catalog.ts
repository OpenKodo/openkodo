// The account's own model catalog, as the OpenKodo Magpie plugin reads it: `/v1/models` with the
// stored key decides which models the plan may use, the public catalog supplies names, windows and
// modalities. Chat-only rows reach OpenCode's provider config; media models would only fail there.

import { getMainHttpClient } from '../network/http-client'
import {
  catalogModelsFromRows,
  parseModelRows,
  type OpenKodoCatalogModel,
  type RawModel
} from './model-catalog-rows'

export { openKodoModelsFromPresets } from './model-catalog-rows'
export type { OpenKodoCatalogModel } from './model-catalog-rows'

export const OPENKODO_API_BASE = 'https://api.openkodo.dev/v1'
const PUBLIC_MODELS_URL = 'https://api.openkodo.dev/api/public/models'
const CATALOG_TTL_MS = 5 * 60_000
const FETCH_TIMEOUT_MS = 15_000

async function fetchModels(
  url: string,
  headers: Record<string, string>,
  signal: AbortSignal
): Promise<RawModel[]> {
  const response = await getMainHttpClient().fetch(url, { headers, signal })
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined)
    throw new Error(`OpenKodo model list failed (${response.status})`)
  }
  return parseModelRows(await response.json())
}

function requestSignal(signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(FETCH_TIMEOUT_MS)
  return signal && typeof AbortSignal.any === 'function'
    ? AbortSignal.any([signal, timeout])
    : (signal ?? timeout)
}

/** Account rows decide membership; the public catalog only enriches them. */
export async function fetchOpenKodoModelCatalog(
  key: string,
  options: { signal?: AbortSignal } = {}
): Promise<OpenKodoCatalogModel[]> {
  const signal = requestSignal(options.signal)
  const [accountResult, publicResult] = await Promise.allSettled([
    fetchModels(
      `${OPENKODO_API_BASE}/models`,
      { Authorization: `Bearer ${key}`, Accept: 'application/json' },
      signal
    ),
    fetchModels(PUBLIC_MODELS_URL, { Accept: 'application/json' }, signal)
  ])
  if (accountResult.status === 'rejected') {
    throw accountResult.reason instanceof Error
      ? accountResult.reason
      : new Error('OpenKodo model list was unavailable')
  }
  return catalogModelsFromRows(
    accountResult.value,
    publicResult.status === 'fulfilled' ? publicResult.value : []
  )
}

type CacheEntry = { key: string; at: number; models: OpenKodoCatalogModel[] }

let cache: CacheEntry | null = null
let inFlight: { key: string; promise: Promise<OpenKodoCatalogModel[]> } | null = null

/** Re-read after sign-in, sign-out or a plan change. */
export function invalidateOpenKodoModelCatalog(): void {
  cache = null
  inFlight = null
}

/** Cached per key so the sign-in flow and the provider refresh share one network read. */
export async function openKodoModelCatalog(
  key: string,
  options: { signal?: AbortSignal; fresh?: boolean } = {}
): Promise<OpenKodoCatalogModel[]> {
  if (!options.fresh && cache?.key === key && Date.now() - cache.at < CATALOG_TTL_MS) {
    return cache.models
  }
  if (inFlight?.key !== key) {
    const promise = fetchOpenKodoModelCatalog(key, options)
    inFlight = { key, promise }
    promise
      .then((models) => {
        cache = { key, at: Date.now(), models }
      })
      .catch(() => undefined)
      .finally(() => {
        if (inFlight?.promise === promise) {
          inFlight = null
        }
      })
  }
  return inFlight.promise
}
