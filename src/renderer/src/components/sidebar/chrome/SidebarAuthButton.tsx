import React, { useState } from 'react'
import { Loader2, LogOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { OpenKodoUsageMeters } from '@/components/openkodo-accounts/OpenKodoUsageMeters'
import { OpenKodoProfileSignOutConfirmDialog } from '@/components/openkodo-profiles/OpenKodoProfileSignOutConfirmDialog'
import { useTranslate } from '@/i18n/use-translate'
import { isPairedWebClientWindow } from '@/app-shell/chrome/desktop-window-chrome'
import {
  refreshOpenKodoProviderAccount,
  signInOpenKodoProvider,
  signOutOpenKodoProvider,
  useOpenKodoProviderAccount
} from '@/runtime/provider-accounts/sign-in/openkodo-provider-sign-in'

/**
 * Signs in or out of the OpenKodo provider account from the bottom sidebar toolbar.
 * The paired web client has no host to run this sign-in, so it renders nothing.
 */
export function SidebarAuthButton(): React.JSX.Element | null {
  const t = useTranslate()
  const account = useOpenKodoProviderAccount()
  const [accountOpen, setAccountOpen] = useState(false)
  const [signOutOpen, setSignOutOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)

  if (isPairedWebClientWindow()) {
    return null
  }

  const confirmSignOut = async (): Promise<void> => {
    if (signingOut) {
      return
    }
    setSigningOut(true)
    const signedOut = await signOutOpenKodoProvider()
    setSigningOut(false)
    if (signedOut) {
      setSignOutOpen(false)
    }
  }

  if (account.connected) {
    const name =
      account.usage?.email ?? (account.login.status === 'connected' ? account.login.email : '')
    const plan = account.usage?.plan ?? ''
    return (
      <>
        <Popover
          open={accountOpen}
          onOpenChange={(open) => {
            setAccountOpen(open)
            if (open) {
              void refreshOpenKodoProviderAccount()
            }
          }}
        >
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-w-0 flex-1 justify-center"
            >
              <span className="truncate">
                {name || t('auto.components.sidebar.SidebarAuthButton.account', 'Account')}
              </span>
            </Button>
          </PopoverTrigger>
          <PopoverContent side="top" align="center" sideOffset={8} className="w-64">
            <div className="space-y-3 p-3.5">
              <div className="space-y-0.5">
                <p className="truncate text-sm font-medium text-foreground">
                  {name || t('auto.components.sidebar.SidebarAuthButton.account', 'Account')}
                </p>
                {plan ? (
                  <p className="text-xs text-muted-foreground">
                    {t('auto.components.sidebar.SidebarAuthButton.plan', '{{plan}} plan', { plan })}
                  </p>
                ) : null}
              </div>
              {account.usage ? (
                <OpenKodoUsageMeters usage={account.usage} />
              ) : (
                <p className="text-xs text-muted-foreground">
                  {t(
                    'auto.components.sidebar.SidebarAuthButton.usageUnavailable',
                    'Usage is unavailable right now.'
                  )}
                </p>
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full justify-center"
                onClick={() => {
                  setAccountOpen(false)
                  setSignOutOpen(true)
                }}
              >
                <LogOut aria-hidden="true" />
                <span>{t('auto.components.settings.openkodoAccount.signOut', 'Sign out')}</span>
              </Button>
            </div>
          </PopoverContent>
        </Popover>
        <OpenKodoProfileSignOutConfirmDialog
          open={signOutOpen}
          onOpenChange={setSignOutOpen}
          onConfirm={() => void confirmSignOut()}
          signingOut={signingOut}
          title={t(
            'auto.components.sidebar.SidebarAuthButton.signOutTitle',
            'Sign out of your OpenKodo account?'
          )}
          description={t(
            'auto.components.sidebar.SidebarAuthButton.signOutDescription',
            'This removes the account key saved on this device and clears the OpenCode provider. Your local projects and worktrees stay untouched.'
          )}
        />
      </>
    )
  }

  return (
    <Button
      type="button"
      variant="default"
      size="sm"
      className="min-w-0 flex-1 justify-center"
      disabled={account.signingIn}
      title={t(
        'auto.components.sidebar.SidebarAuthButton.loginWithOpenKodo',
        'Login with OpenKodo'
      )}
      onClick={() => void signInOpenKodoProvider()}
    >
      {account.signingIn ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
      <span className="truncate">
        {account.signingIn
          ? t('auto.components.OpenKodoSignInProgress.signingIn', 'Signing in…')
          : t('auto.components.sidebar.SidebarAuthButton.loginWithOpenKodo', 'Login with OpenKodo')}
      </span>
    </Button>
  )
}
