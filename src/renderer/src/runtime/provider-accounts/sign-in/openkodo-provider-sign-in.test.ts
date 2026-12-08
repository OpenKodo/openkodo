import { afterEach, describe, expect, it, vi } from 'vitest'
import type { OpenKodoLoginState } from '../../../../../preload/api-types'
import type * as ProviderSignIn from './openkodo-provider-sign-in'

vi.mock('@/i18n/i18n', () => ({ translate: (_key: string, fallback: string) => fallback }))
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('@/app-shell/chrome/desktop-window-chrome', () => ({
  isPairedWebClientWindow: () => false
}))

type Store = typeof ProviderSignIn

const BROWSER: OpenKodoLoginState = {
  status: 'browser',
  verificationUri: 'https://openkodo.dev/activate?redirect=openkodo%3A%2F%2Fconnect'
}
const CONNECTED: OpenKodoLoginState = {
  status: 'connected',
  email: 'person@example.com',
  plan: 'pro',
  openCodePath: 'C:/Users/me/opencode.json'
}
// One poll interval in the store; the test waits on the real clock rather than faking it.
const POLL_MS = 2000

function stubOpenKodo(overrides: Record<string, unknown>): void {
  vi.stubGlobal('window', {
    api: {
      openkodo: {
        status: async () => ({ connected: false, login: BROWSER }),
        loginBrowser: async () => BROWSER,
        loginStart: async () => BROWSER,
        loginState: async () => BROWSER,
        logout: async () => {},
        usage: async () => null,
        ...overrides
      }
    }
  })
}

async function loadStore(): Promise<Store> {
  vi.resetModules()
  return import('./openkodo-provider-sign-in')
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('OpenKodo provider sign-in', () => {
  it(
    'follows the browser handoff until the host reports the account connected',
    async () => {
      const states = [BROWSER, CONNECTED]
      const loginState = vi.fn(async () => states.shift() ?? CONNECTED)
      stubOpenKodo({ loginState })
      const store = await loadStore()

      const signIn = store.signInOpenKodoProvider('browser')
      await vi.waitFor(() => expect(store.getOpenKodoProviderAccount().signingIn).toBe(true))
      await signIn

      expect(loginState).toHaveBeenCalledTimes(2)
      expect(store.getOpenKodoProviderAccount()).toMatchObject({
        connected: true,
        signingIn: false
      })
    },
    POLL_MS * 5
  )

  it(
    'stops following and reports signed out when the person signs out mid-flow',
    async () => {
      const loginState = vi.fn(async () => BROWSER)
      stubOpenKodo({ loginState })
      const store = await loadStore()

      const signIn = store.signInOpenKodoProvider('browser')
      await vi.waitFor(() => expect(store.getOpenKodoProviderAccount().signingIn).toBe(true))

      expect(await store.signOutOpenKodoProvider()).toBe(true)
      await signIn

      expect(loginState).not.toHaveBeenCalled()
      expect(store.getOpenKodoProviderAccount()).toMatchObject({
        connected: false,
        signingIn: false,
        login: { status: 'idle' }
      })
    },
    POLL_MS * 5
  )
})
