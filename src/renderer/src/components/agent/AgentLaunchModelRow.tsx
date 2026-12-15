import { Check } from 'lucide-react'
import { CommandItem } from '@/components/ui/command'
import type { AgentSessionModelOption } from '../../../../shared/agent-session/options/model-catalog/agent-session-model-option'
import { OpenKodoModelBadge } from './OpenKodoModelBadge'

export function AgentLaunchModelRow({
  model,
  current,
  disabled,
  onSelect
}: {
  model: Pick<AgentSessionModelOption, 'id' | 'label'>
  current: boolean
  disabled: boolean
  onSelect: () => void
}) {
  return (
    <CommandItem
      value={model.id}
      keywords={[model.label]}
      selection="palette"
      disabled={disabled}
      data-current={current}
      onSelect={onSelect}
    >
      <span className="min-w-0 flex-1 truncate">{model.label}</span>
      <OpenKodoModelBadge modelId={model.id} />
      <span className="flex size-3.5 shrink-0 items-center justify-center">
        {current ? <Check className="size-3.5 text-muted-foreground" /> : null}
      </span>
    </CommandItem>
  )
}
