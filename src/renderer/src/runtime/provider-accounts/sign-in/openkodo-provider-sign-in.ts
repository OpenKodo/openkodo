import { useEffect, useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { isPairedWebClientWindow } from '@/app-shell/chrome/desktop-window-chrome'
import type { OpenKodoLoginState, OpenKodoUsage } from '../../../../../preload/api-types'

/**
 * The OpenKodo *provider* account (an API key written into OpenCode), not the cloud profile.
 * The host owns the sign-in flow; this store mirrors it for the sidebar and the Settings pane.
 */
export type OpenKodoProviderAccount = {
  connected: boolean
  login: OpenKodoLoginState
  usage: OpenKodoUsage | null
  /** A sign-in this client started and is still following. */
  signingIn: boolean
}

export type OpenKodoProviderSignInMode = 'browser' | 'code'

const SIGNED_OUT: OpenKodoProviderAccount = {
  connected: false,
  login: { status: 'idle' },
  usage: null,
  signingIn: false
}
const POLL_INTERVAL_MS = 2000
// Why bounded: the host never reports a stalled flow, so stop following a browser a person abandoned.
const SIGN_IN_TIMEOUT_MS = 15 * 60_000

let account = SIGNED_OUT
let loaded = false
let pollToken = 0
const listeners = new Set<() => void>()

function publish(patch: Partial<OpenKodoProviderAccount>): void {
  account = { ...account, ...patch }
  for (const listener of listeners) {
    listener()
  }
}

function delay(ms: number): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>()
  setTimeout(resolve, ms)
  return promise
}

function signInFailed(error?: string): void {
  toast.error(translate('auto.components.settings.OpenKodo.failed', 'Sign-in failed.'), {
    description: error
  })
}

/** Reads the host's current account state; screens call it once on mount. */
export async function refreshOpenKodoProviderAccount(): Promise<void> {
  if (isPairedWebClientWindow()) {
    loaded = true
    return
  }
  try {
    const status = await window.api.openkodo.status()
    loaded = true
    publish({
      connected: status.connected,
      login: status.login,
      usage: status.connected ? await readUsage() : null
    })
  } catch {
    loaded = true
  }
}

// Usage is decoration: a signed-in account still works when the quota call fails.
async function readUsage(): Promise<OpenKodoUsage | null> {
  try {
    return await window.api.openkodo.usage()
  } catch {
    return null
  }
}

/** Re-reads the plan's model list, rewrites the OpenCode provider, then refreshes usage. */
export async function refreshOpenKodoProvider(): Promise<void> {
  try {
    await window.api.openkodo.refreshProvider()
  } catch {
    // Keep the last written provider; the status below still reports the account.
  }
  await refreshOpenKodoProviderAccount()
}

/**
 * Starts the host's sign-in and follows it until it settles. The sidebar and Settings share this
 * one flow, so a sign-in started in either place shows up as running in both.
 */
export async function signInOpenKodoProvider(
  mode: OpenKodoProviderSignInMode = 'browser'
): Promise<void> {
  if (account.signingIn) {
    return
  }
  const token = ++pollToken
  publish({ signingIn: true })
  try {
    const started =
      mode === 'browser'
        ? await window.api.openkodo.loginBrowser()
        : await window.api.openkodo.loginStart()
    if (token !== pollToken) {
      return
    }
    publish({ login: started })
    let current = started
    const deadline = Date.now() + SIGN_IN_TIMEOUT_MS
    while (Date.now() < deadline && token === pollToken) {
      if (current.status !== 'browser' && current.status !== 'pending') {
        break
      }
      await delay(POLL_INTERVAL_MS)
      if (token !== pollToken) {
        return
      }
      const next = await window.api.openkodo.loginState()
      current = next
      publish({ login: next })
      if (next.status === 'connected') {
        publish({ connected: true, signingIn: false })
        void readUsage().then((usage) => publish({ usage }))
        toast.success(translate('auto.components.sidebar.SidebarAuthButton.signedIn', 'Signed in'))
        return
      }
      if (next.status === 'expired' || next.status === 'error') {
        signInFailed(next.message)
        return
      }
      if (next.status === 'idle') {
        return
      }
    }
    if (token === pollToken && Date.now() >= deadline) {
      signInFailed(
        translate(
          'auto.components.sidebar.SidebarAuthButton.timedOut',
          'Sign-in timed out. Try again.'
        )
      )
    }
  } catch (error) {
    signInFailed(error instanceof Error ? error.message : String(error))
  } finally {
    if (token === pollToken) {
      publish({ signingIn: false })
    }
  }
}

export async function signOutOpenKodoProvider(): Promise<boolean> {
  pollToken += 1
  try {
    await window.api.openkodo.logout()
  } catch (error) {
    signInFailed(error instanceof Error ? error.message : String(error))
    return false
  }
  publish({ connected: false, login: { status: 'idle' }, usage: null, signingIn: false })
  return true
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Current snapshot; the sidebar and Settings both read it through the hook. */
export function getOpenKodoProviderAccount(): OpenKodoProviderAccount {
  return account
}

/** Mirrors the host's OpenKodo provider account, loading it on first render. */
export function useOpenKodoProviderAccount(): OpenKodoProviderAccount {
  useEffect(() => {
    if (!loaded) {
      void refreshOpenKodoProviderAccount()
    }
  }, [])
  return useSyncExternalStore(subscribe, getOpenKodoProviderAccount)
}
