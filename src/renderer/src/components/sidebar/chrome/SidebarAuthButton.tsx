import React, { useState } from 'react'
import { Loader2, LogIn, LogOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { OpenKodoProfileSignOutConfirmDialog } from '@/components/openkodo-profiles/OpenKodoProfileSignOutConfirmDialog'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'

/** Signs in or out of the active OpenKodo profile from the bottom sidebar toolbar. */
export function SidebarAuthButton(): React.JSX.Element {
  const t = useTranslate()
  const signedIn = useAppStore((s) => s.openkodoProfileAuthStatus?.state === 'connected')
  const reconnect = useAppStore((s) => s.openkodoProfileAuthStatus?.state === 'reconnect-required')
  const signingIn = useAppStore((s) => Boolean(s.openkodoProfileSignInProgress))
  const [signOutOpen, setSignOutOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)

  const confirmSignOut = async (): Promise<void> => {
    if (signingOut) {
      return
    }
    setSigningOut(true)
    const result = await useAppStore.getState().signOutCurrentOpenKodoProfile()
    setSigningOut(false)
    if (result) {
      setSignOutOpen(false)
    }
  }

  if (signedIn) {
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
        />
      </>
    )
  }

  const label = signingIn
    ? t('auto.components.OpenKodoSignInProgress.signingIn', 'Signing in…')
    : reconnect
      ? t('auto.components.settings.openkodoAccount.signInAgain', 'Sign in again')
      : t('bots.cloudSignIn.signIn', 'Sign in')

  return (
    <Button
      type="button"
      variant="default"
      size="sm"
      className="min-w-0"
      disabled={signingIn}
      onClick={() => void useAppStore.getState().connectCurrentOpenKodoProfile()}
    >
      {signingIn ? (
        <Loader2 className="animate-spin" aria-hidden="true" />
      ) : (
        <LogIn aria-hidden="true" />
      )}
      <span className="truncate">{label}</span>
    </Button>
  )
}
