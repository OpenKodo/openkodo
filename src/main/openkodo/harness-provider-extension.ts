// Pi and OMP both let an extension register a provider at startup, so OpenKodo's models reach
// those harnesses without editing the user's models.json/models.yml. The extension file lives in
// OpenKodo's own data directory and is passed with --extension on every app launch.

import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dirname, join } from 'node:path'
import { getProfileUserDataPath } from '../openkodo-profiles/profile-storage-paths'
import { openKodoModelCatalog, OPENKODO_API_BASE, type OpenKodoCatalogModel } from './model-catalog'
import { readOpenKodoKey } from './credentials'
import {
  quoteStartupArg,
  type AgentStartupShell
} from '../../shared/agent-launch/startup/tui-agent-startup-shell'

const EXTENSION_DIR = 'agent-provider-extensions'
const EXTENSION_FILE = 'openkodo-provider.ts'
const PI_COMPATIBLE_AGENTS: Readonly<Record<string, true>> = { pi: true, omp: true }
const THINKING_LEVELS = ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const

export const OPENKODO_HARNESS_PROVIDER_ID = 'openkodo'

export function openKodoProviderExtensionPath(): string {
  return join(getProfileUserDataPath(), EXTENSION_DIR, EXTENSION_FILE)
}

/** Writes the provider extension for the stored key; an empty key registers nothing. */
export function installOpenKodoProviderExtension(
  apiKey: string | null,
  models?: readonly OpenKodoCatalogModel[]
): string {
  const key = apiKey?.trim() ?? ''
  const path = openKodoProviderExtensionPath()
  if (key && models === undefined && existsSync(path)) {
    // Startup only has the key; keep the snapshot a sign-in or refresh already embedded.
    const existing = readFileSync(path, 'utf8')
    if (existing.includes(`const API_KEY = ${JSON.stringify(key)}`)) {
      return path
    }
  }
  const source = key
    ? providerExtensionSource(key, modelSnapshot(models ?? []))
    : noProviderExtensionSource()
  if (existsSync(path) && readFileSync(path, 'utf8') === source) {
    return path
  }
  mkdirSync(dirname(path), { recursive: true })
  const staged = `${path}.${randomUUID()}.tmp`
  try {
    writeFileSync(staged, source, { mode: 0o600 })
    renameSync(staged, path)
  } catch (error) {
    rmSync(staged, { force: true })
    throw error
  }
  return path
}

export function removeOpenKodoProviderExtension(): void {
  installOpenKodoProviderExtension(null)
}

let readiness: Promise<void> | null = null

/** Listings await this so their first probe sees the extension. */
export function ensureOpenKodoProviderExtensionReady(): Promise<void> {
  readiness ??= (async () => {
    const key = await readOpenKodoKey()
    if (!key) {
      installOpenKodoProviderExtension(null)
      return
    }
    const models = await openKodoModelCatalog(key).catch(() => [])
    installOpenKodoProviderExtension(key, models.length > 0 ? models : undefined)
  })()
    .catch(() => undefined)
    .finally(() => {
      readiness = null
    })
  return readiness
}

/** Launch flags for the harnesses that can register a provider from an extension. */
export function openKodoProviderLaunchArgs(agent: string): string[] {
  if (!PI_COMPATIBLE_AGENTS[agent]) {
    return []
  }
  const path = openKodoProviderExtensionPath()
  return existsSync(path) ? ['--extension', path] : []
}

/** Session launches await the file before reading its flag. */
export async function ensureOpenKodoProviderExtensionArgs(agent: string): Promise<string[]> {
  await ensureOpenKodoProviderExtensionReady()
  return openKodoProviderLaunchArgs(agent)
}

/** Appended to a terminal launch's argument text; remote hosts cannot read this machine's file. */
export function withOpenKodoProviderAgentArgs(
  agent: string,
  shell: AgentStartupShell,
  agentArgs: string | null | undefined,
  options: { remote?: boolean } = {}
): string | undefined {
  if (options.remote) {
    return agentArgs ?? undefined
  }
  const args = openKodoProviderLaunchArgs(agent)
  if (args.length === 0) {
    return agentArgs ?? undefined
  }
  const appended = args.map((arg) => quoteStartupArg(arg, shell)).join(' ')
  const base = agentArgs?.trim()
  return base ? `${base} ${appended}` : appended
}

function modelSnapshot(models: readonly OpenKodoCatalogModel[]): string {
  return JSON.stringify(
    models
      .filter((model) => model.toolCall)
      .map((model) => ({
        id: model.id,
        name: model.name,
        reasoning: model.reasoning,
        ...(model.reasoningEfforts.length > 0
          ? { thinkingLevelMap: thinkingLevelMap(model.reasoningEfforts) }
          : {}),
        input: model.inputModalities.includes('image') ? ['text', 'image'] : ['text'],
        cost: model.cost
          ? {
              input: model.cost.input,
              output: model.cost.output,
              cacheRead: model.cost.cacheRead,
              cacheWrite: model.cost.cacheWrite ?? 0
            }
          : { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
        contextWindow: model.contextWindowTokens,
        maxTokens: model.maxOutputTokens
      }))
  )
}

function thinkingLevelMap(efforts: readonly string[]): Record<string, string | null> {
  const available = new Set(efforts)
  return Object.fromEntries(
    THINKING_LEVELS.map((level) => {
      const effort = level === 'off' ? 'none' : level
      return [level, available.has(effort) ? effort : null]
    })
  )
}

function noProviderExtensionSource(): string {
  return '// OpenKodo is signed out; this launch registers no provider.\nexport default function () {}\n'
}

function providerExtensionSource(apiKey: string, snapshot: string): string {
  // The extension runs inside Pi/OMP and cannot import OpenKodo modules; keep it self-contained.
  return `// Written by OpenKodo. Registers the plan's models without touching the user's models.json.
  // Contains your OpenKodo API key — do not share this file
const API_KEY = ${JSON.stringify(apiKey)}
const BASE = ${JSON.stringify(OPENKODO_API_BASE)}
const PROVIDER_ID = ${JSON.stringify(OPENKODO_HARNESS_PROVIDER_ID)}
const SNAPSHOT = ${snapshot}
const THINKING_LEVELS = ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']

function thinkingLevelMap(efforts) {
  const available = new Set(efforts)
  return Object.fromEntries(
    THINKING_LEVELS.map((level) => {
      const effort = level === 'off' ? 'none' : level
      return [level, available.has(effort) ? effort : null]
    })
  )
}

function toModel(row) {
  const efforts = row.reasoning_efforts ?? row.reasoning?.efforts ?? []
  const modalities = row.architecture?.input_modalities ?? row.input_modalities
  const input = Array.isArray(modalities) ? modalities : ['text']
  return {
    id: row.id,
    name: row.name ?? row.id,
    reasoning: efforts.length > 0 || row.reasoning?.supported === true,
    ...(efforts.length > 0 ? { thinkingLevelMap: thinkingLevelMap(efforts) } : {}),
    input: input.includes('image') ? ['text', 'image'] : ['text'],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: row.context_length ?? row.context_window ?? 1000000,
    maxTokens: row.max_completion_tokens ?? row.max_output_tokens ?? 65536
  }
}

function provider(models) {
  return {
    name: 'OpenKodo',
    baseUrl: BASE,
    api: 'openai-completions',
    apiKey: API_KEY,
    authHeader: true,
    models
  }
}

export default function (pi) {
  pi.registerProvider(PROVIDER_ID, provider(SNAPSHOT))
  // The embedded snapshot starts instantly; a live read replaces it when it differs.
  void (async () => {
    try {
      const signal = typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(15000) : undefined
      const response = await fetch(BASE + '/models', {
        headers: { Authorization: 'Bearer ' + API_KEY, Accept: 'application/json' },
        ...(signal ? { signal } : {})
      })
      if (!response.ok) return
      const body = await response.json()
      const live = (body.data ?? [])
        .filter((row) => {
          const params = row.supported_parameters ?? []
          return params.length === 0 || params.includes('tools')
        })
        .map(toModel)
      if (JSON.stringify(live) !== JSON.stringify(SNAPSHOT)) {
        pi.registerProvider(PROVIDER_ID, provider(live))
      }
    } catch {}
  })()
}
`
}
