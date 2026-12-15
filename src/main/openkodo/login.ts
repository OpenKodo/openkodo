import { shell } from 'electron'
import { clearOpenKodoKey, hasOpenKodoKey, readOpenKodoKey, saveOpenKodoKey } from './credentials'
import {
  configureOpenCodeForOpenKodo,
  openCodeConfigPath,
  removeOpenKodoFromOpenCode
} from './opencode-config'
import { OPENKODO_CONNECT_URL } from './handoff-url'
import {
  ensureOpenKodoProviderExtensionReady,
  installOpenKodoProviderExtension,
  removeOpenKodoProviderExtension
} from './harness-provider-extension'
import {
  invalidateOpenKodoModelCatalog,
  openKodoModelCatalog,
  openKodoModelsFromPresets
} from './model-catalog'

const BASE = (process.env.OPENKODO_API ?? 'https://openkodo.ai').replace(/\/$/, '')

export type OpenKodoLoginState =
  | { status: 'idle' }
  | { status: 'pending'; userCode: string; verificationUri: string; expiresAt: number }
  | { status: 'browser'; verificationUri: string }
  | { status: 'connected'; email: string; plan: string; openCodePath: string }
  | { status: 'expired' | 'error'; message: string }

export type OpenKodoUsage = {
  email?: string
  plan?: string
  plan_code?: string
  cost_5h_micros: number
  cost_7d_micros: number
  credits_remaining_micros: number
  credits_per_5h_micros: number
  credits_per_week_micros: number
  credits_included_micros: number
  oldest_5h?: string | null
  oldest_7d?: string | null
}

let state: OpenKodoLoginState = { status: 'idle' }
let pollTimer: NodeJS.Timeout | null = null

function stopPolling(): void {
  if (pollTimer) {
    clearTimeout(pollTimer)
    pollTimer = null
  }
}

type SignInBody = {
  api_key?: string
  plan?: string
  models?: { code: string; name: string }[]
  user?: { email?: string }
}

// Both the device-code claim and the browser handoff end here: one key, one
// provider config, one connected state.
async function applySignIn(body: SignInBody): Promise<OpenKodoLoginState> {
  if (!body.api_key) {
    return { status: 'error', message: 'Sign-in did not return a key.' }
  }
  await saveOpenKodoKey(body.api_key)
  invalidateOpenKodoModelCatalog()
  // The plan's own list decides what OpenCode may select; the sign-in rows stand in when the
  // catalog cannot be read.
  const presets = openKodoModelsFromPresets(body.models ?? [])
  const models = await openKodoModelCatalog(body.api_key).catch(() => presets)
  const selectable = models.length > 0 ? models : presets
  await installOpenKodoProviderExtension(body.api_key, selectable)
  const configured = await configureOpenCodeForOpenKodo(body.api_key, selectable)
  return {
    status: 'connected',
    email: body.user?.email ?? '',
    plan: body.plan ?? '',
    openCodePath: configured.ok ? configured.path : ''
  }
}

async function exchange(deviceCode: string): Promise<OpenKodoLoginState> {
  const res = await fetch(`${BASE}/api/desktop/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ device_code: deviceCode })
  })
  if (res.status === 202) {
    return { status: 'pending', userCode: '', verificationUri: '', expiresAt: 0 }
  }
  if (res.status === 410) {
    return { status: 'expired', message: 'The code expired. Start again.' }
  }
  if (!res.ok) {
    return { status: 'error', message: 'Could not complete sign-in.' }
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the exchange endpoint is ours; missing fields are handled below
  const body = (await res.json()) as SignInBody
  return applySignIn(body)
}

// Redeem the one-time code that the website handed back through
// openkodo://connect. Called from the deep-link router.
export async function completeOpenKodoHandoff(code: string): Promise<OpenKodoLoginState> {
  stopPolling()
  try {
    const res = await fetch(`${BASE}/api/desktop/handoff/exchange`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code })
    })
    if (!res.ok) {
      state = { status: 'error', message: 'That sign-in link expired. Try again from the console.' }
      return state
    }
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: our own endpoint
    const body = (await res.json()) as SignInBody
    state = await applySignIn(body)
    return state
  } catch {
    state = { status: 'error', message: 'Could not complete sign-in.' }
    return state
  }
}

// App → browser → app. The browser mints the same one-time code and redirects
// back; nothing has to be typed.
export async function startOpenKodoBrowserLogin(): Promise<OpenKodoLoginState> {
  stopPolling()
  const uri = `${BASE}/activate?redirect=${encodeURIComponent(OPENKODO_CONNECT_URL)}`
  state = { status: 'browser', verificationUri: uri }
  void shell.openExternal(uri)
  return state
}

export async function startOpenKodoLogin(): Promise<OpenKodoLoginState> {
  stopPolling()
  const res = await fetch(`${BASE}/api/desktop/device`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ platform: process.platform })
  })
  if (!res.ok) {
    state = { status: 'error', message: 'Could not start sign-in. Try again.' }
    return state
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: device-code response from our own API
  const device = (await res.json()) as {
    device_code: string
    user_code: string
    verification_uri: string
    expires_in: number
  }
  state = {
    status: 'pending',
    userCode: device.user_code,
    verificationUri: device.verification_uri,
    expiresAt: Date.now() + device.expires_in * 1000
  }
  void shell.openExternal(device.verification_uri)

  const deadline = Date.now() + device.expires_in * 1000
  const poll = async (): Promise<void> => {
    if (state.status !== 'pending') {
      return
    }
    if (Date.now() > deadline) {
      state = { status: 'expired', message: 'The code expired. Start again.' }
      return
    }
    try {
      const next = await exchange(device.device_code)
      if (next.status === 'pending') {
        pollTimer = setTimeout(() => void poll(), 2500)
        return
      }
      state = next
    } catch {
      pollTimer = setTimeout(() => void poll(), 3000)
    }
  }
  pollTimer = setTimeout(() => void poll(), 2500)
  return state
}

export function getOpenKodoLoginState(): OpenKodoLoginState {
  return state
}

export async function getOpenKodoStatus(): Promise<{
  connected: boolean
  login: OpenKodoLoginState
}> {
  const connected = await hasOpenKodoKey()
  if (connected) {
    ensureOpenKodoProviderExtension()
  }
  return { connected, login: state }
}

/** A key stored by an earlier run still needs its provider extension present for this launch. */
export function ensureOpenKodoProviderExtension(): void {
  void ensureOpenKodoProviderExtensionReady()
}

export async function logoutOpenKodo(): Promise<void> {
  stopPolling()
  state = { status: 'idle' }
  invalidateOpenKodoModelCatalog()
  await removeOpenKodoFromOpenCode()
  await removeOpenKodoProviderExtension()
  await clearOpenKodoKey()
}

/**
 * Re-reads the plan's catalog and rewrites the OpenCode provider, e.g. after a plan change.
 * A failed read keeps the last written provider rather than emptying the model list.
 */
export async function refreshOpenKodoProviderConfig(): Promise<{
  ok: boolean
  path: string
  models: number
  error?: string
}> {
  const key = await readOpenKodoKey()
  const path = openCodeConfigPath()
  if (!key) {
    return { ok: false, path, models: 0, error: 'Not signed in.' }
  }
  invalidateOpenKodoModelCatalog()
  const models = await openKodoModelCatalog(key, { fresh: true }).catch(() => [])
  if (models.length === 0) {
    return { ok: false, path, models: 0, error: 'The model list is unavailable right now.' }
  }
  await installOpenKodoProviderExtension(key, models)
  const configured = await configureOpenCodeForOpenKodo(key, models)
  return { ...configured, models: models.length }
}

export async function getOpenKodoUsage(): Promise<OpenKodoUsage | null> {
  const key = await readOpenKodoKey()
  if (!key) {
    return null
  }
  const res = await fetch(`${BASE}/api/plugin/usage`, {
    headers: { Authorization: `Bearer ${key}` }
  })
  if (!res.ok) {
    return null
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: usage payload is produced by our API
  return (await res.json()) as OpenKodoUsage
}
