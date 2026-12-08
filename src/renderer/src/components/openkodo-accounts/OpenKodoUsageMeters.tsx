import type { OpenKodoUsage } from '../../../../preload/api-types'
import { useTranslate } from '@/i18n/use-translate'

const usd = (micros: number): string => `$${(micros / 1_000_000).toFixed(2)}`

function Meter({
  label,
  used,
  cap
}: {
  label: string
  used: number
  cap: number
}): React.JSX.Element {
  const pct = cap > 0 ? Math.min(100, (used / cap) * 100) : 0
  return (
    <div>
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>{label}</span>
        <span className="font-mono">
          {usd(used)} / {usd(cap)}
        </span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
        <div className="h-full rounded-full bg-foreground/70" style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

/** The same three quotas the account has, wherever the account is shown. */
export function OpenKodoUsageMeters({ usage }: { usage: OpenKodoUsage }): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="space-y-2">
      <Meter
        label={t('auto.components.settings.OpenKodo.last5h', 'Last 5 hours')}
        used={usage.cost_5h_micros}
        cap={usage.credits_per_5h_micros}
      />
      <Meter
        label={t('auto.components.settings.OpenKodo.last7d', 'Last 7 days')}
        used={usage.cost_7d_micros}
        cap={usage.credits_per_week_micros}
      />
      <Meter
        label={t('auto.components.settings.OpenKodo.thisMonth', 'This month')}
        used={Math.max(0, usage.credits_included_micros - usage.credits_remaining_micros)}
        cap={usage.credits_included_micros}
      />
    </div>
  )
}
