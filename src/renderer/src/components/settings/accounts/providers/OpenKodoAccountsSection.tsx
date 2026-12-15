import type { OpenKodoUsage } from '../../../../../../preload/api-types'
import { useTranslate } from '../../../../i18n/use-translate'
import { Button } from '../../../ui/button'
import { OpenKodoUsageMeters } from '../../../openkodo-accounts/OpenKodoUsageMeters'
import { SettingsGroup } from '../../section-layout/SettingsGroup'
import {
  refreshOpenKodoProvider,
  refreshOpenKodoProviderAccount,
  signInOpenKodoProvider,
  signOutOpenKodoProvider,
  useOpenKodoProviderAccount
} from '@/runtime/provider-accounts/sign-in/openkodo-provider-sign-in'

const accountName = (usage: OpenKodoUsage | null, email: string | null): string =>
  usage?.email ?? email ?? ''

// Sign-in runs in the main process; the shared store follows it for the sidebar too.
export function OpenKodoAccountsSection(): React.JSX.Element {
  const t = useTranslate()
  const account = useOpenKodoProviderAccount()
  const { login, usage } = account

  const body = (): React.JSX.Element => {
    if (account.connected) {
      const writtenTo = login.status === 'connected' ? login.openCodePath : null
      return (
        <div className="space-y-3 py-2">
          <div className="flex items-center justify-between gap-4 text-sm">
            <span className="text-muted-foreground">
              {t('auto.components.settings.OpenKodo.account', 'Account')}
            </span>
            <span className="truncate font-mono text-xs">
              {accountName(usage, login.status === 'connected' ? login.email : null)}
            </span>
          </div>
          {usage ? (
            <OpenKodoUsageMeters usage={usage} />
          ) : (
            <p className="text-xs text-muted-foreground">
              {t(
                'auto.components.sidebar.SidebarAuthButton.usageUnavailable',
                'Usage is unavailable right now.'
              )}
            </p>
          )}
          {writtenTo ? (
            <p className="text-xs text-muted-foreground">
              {t('auto.components.settings.OpenKodo.writtenTo', 'OpenCode provider written to')}{' '}
              <code className="break-all">{writtenTo}</code>
            </p>
          ) : null}
          <div className="flex gap-2 pt-1">
            <Button variant="ghost" size="sm" onClick={() => void refreshOpenKodoProvider()}>
              {t('auto.components.settings.OpenKodo.refresh', 'Refresh')}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => void signOutOpenKodoProvider()}>
              {t('auto.components.settings.OpenKodo.disconnect', 'Disconnect')}
            </Button>
          </div>
        </div>
      )
    }
    if (login.status === 'browser') {
      return (
        <div className="space-y-3 py-2">
          <p className="text-sm text-muted-foreground">
            {t(
              'auto.components.settings.OpenKodo.finishInBrowser',
              'Finish signing in in your browser. This window updates on its own.'
            )}
          </p>
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={() => void window.api.shell.openUrl(login.verificationUri)}>
              {t('auto.components.settings.OpenKodo.openBrowser', 'Open browser')}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => void refreshOpenKodoProviderAccount()}>
              {t('auto.components.settings.OpenKodo.approved', 'I approved it')}
            </Button>
          </div>
        </div>
      )
    }
    if (login.status === 'pending') {
      return (
        <div className="space-y-3 py-2">
          <p className="text-sm text-muted-foreground">
            {t(
              'auto.components.settings.OpenKodo.enterCode',
              'Enter this code at openkodo.dev/activate. The browser should have opened already.'
            )}
          </p>
          <div className="rounded-md border border-black/10 px-4 py-3 text-center font-mono text-2xl tracking-[0.2em] dark:border-white/10">
            {login.userCode}
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={() => void window.api.shell.openUrl(login.verificationUri)}>
              {t('auto.components.settings.OpenKodo.openBrowser', 'Open browser')}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => void refreshOpenKodoProviderAccount()}>
              {t('auto.components.settings.OpenKodo.approved', 'I approved it')}
            </Button>
          </div>
        </div>
      )
    }
    return (
      <div className="space-y-2 py-2">
        {login.status === 'expired' || login.status === 'error' ? (
          <p className="text-sm text-destructive">{login.message}</p>
        ) : null}
        <p className="text-sm text-muted-foreground">
          {t(
            'auto.components.settings.OpenKodo.connectHint',
            'Sign in with your OpenKodo account. The app creates a key for this device and fills in the model provider for you.'
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            disabled={account.signingIn}
            onClick={() => void signInOpenKodoProvider('browser')}
          >
            {account.signingIn
              ? t('auto.components.settings.OpenKodo.starting', 'Starting…')
              : t('auto.components.settings.OpenKodo.connectBrowser', 'Continue in browser')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={account.signingIn}
            onClick={() => void signInOpenKodoProvider('code')}
          >
            {t('auto.components.settings.OpenKodo.useCode', 'Use a device code')}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div key="openkodo" id="accounts-openkodo" className="scroll-mt-6">
      <SettingsGroup
        title={t('auto.components.settings.OpenKodo.title', 'OpenKodo')}
        description={t(
          'auto.components.settings.OpenKodo.description',
          'Your OpenKodo subscription, connected to this app.'
        )}
      >
        {body()}
      </SettingsGroup>
    </div>
  )
}
