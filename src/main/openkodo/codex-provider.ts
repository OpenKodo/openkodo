// Codex has no extension API for providers: the catalog rows and the per-thread provider config
// are supplied through its app-server, with the account key passed as the provider's env key.

import { createHash } from 'node:crypto'
import type { AgentSessionModelOption } from '../../shared/agent-session/options/model-catalog/agent-session-model-option'
import { readOpenKodoKey } from './credentials'
import { openKodoModelCatalog, OPENKODO_API_BASE } from './model-catalog'
import type { OpenKodoCatalogModel } from './model-catalog-rows'

export const OPENKODO_CODEX_PROVIDER_ID = 'openkodo'
export const OPENKODO_CODEX_ENV_KEY = 'OPENKODO_API_KEY'
const PREFIX = `${OPENKODO_CODEX_PROVIDER_ID}/`

export function isOpenKodoCodexModelId(model: string | null | undefined): boolean {
  return typeof model === 'string' && model.startsWith(PREFIX) && model.length > PREFIX.length
}

/** OpenAI-compatible model ids cannot carry a provider prefix into Codex. */
export function openKodoCodexBackendModel(model: string): string {
  return model.startsWith(PREFIX) ? model.slice(PREFIX.length) : model
}

export function openKodoCodexThreadConfig(): Record<string, string> {
  return {
    model_provider: OPENKODO_CODEX_PROVIDER_ID,
    [`model_providers.${OPENKODO_CODEX_PROVIDER_ID}.name`]: 'OpenKodo',
    [`model_providers.${OPENKODO_CODEX_PROVIDER_ID}.base_url`]: OPENKODO_API_BASE,
    [`model_providers.${OPENKODO_CODEX_PROVIDER_ID}.env_key`]: OPENKODO_CODEX_ENV_KEY,
    [`model_providers.${OPENKODO_CODEX_PROVIDER_ID}.wire_api`]: 'responses'
  }
}

export function openKodoCodexModelOptions(
  models: readonly OpenKodoCatalogModel[]
): AgentSessionModelOption[] {
  return models
    .filter((model) => model.toolCall)
    .map((model) => ({
      id: `${PREFIX}${model.id}`,
      label: model.name,
      isDefault: false,
      efforts: model.reasoningEfforts.map((effort) => ({
        value: effort,
        label: effort.charAt(0).toUpperCase() + effort.slice(1)
      }))
    }))
}

/**
 * The key stamp lets a signed-in account re-probe a cached Codex listing; failures keep the
 * conversation usable with Codex's own models.
 */
export async function openKodoCodexCatalog(): Promise<{
  models: AgentSessionModelOption[]
  fingerprint: string
}> {
  const key = await readOpenKodoKey().catch(() => null)
  if (!key) {
    return { models: [], fingerprint: '' }
  }
  const fingerprint = createHash('sha256').update(key).digest('hex').slice(0, 16)
  const models = await openKodoModelCatalog(key).catch(() => [])
  return { models: openKodoCodexModelOptions(models), fingerprint }
}
