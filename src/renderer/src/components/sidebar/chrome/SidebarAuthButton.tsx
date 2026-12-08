import React, { useState } from 'react'
import { Loader2, LogIn, LogOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { OpenKodoProfileSignOutConfirmDialog } from '@/components/openkodo-profiles/OpenKodoProfileSignOutConfirmDialog'
import { useTranslate } from '@/i18n/use-translate'
import { isPairedWebClientWindow } from '@/app-shell/chrome/desktop-window-chrome'
import {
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
    return (
      <>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-w-0"
          disabled={signingOut}
          onClick={() => setSignOutOpen(true)}
        >
          <LogOut aria-hidden="true" />
          <span className="truncate">
            {t('auto.components.settings.openkodoAccount.signOut', 'Sign out')}
          </span>
        </Button>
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
      className="min-w-0"
      disabled={account.signingIn}
      onClick={() => void signInOpenKodoProvider()}
    >
      {account.signingIn ? (
        <Loader2 className="animate-spin" aria-hidden="true" />
      ) : (
        <LogIn aria-hidden="true" />
      )}
      <span className="truncate">
        {account.signingIn
          ? t('auto.components.OpenKodoSignInProgress.signingIn', 'Signing in…')
          : t('bots.cloudSignIn.signIn', 'Sign in')}
      </span>
    </Button>
  )
}
