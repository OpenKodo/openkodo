import { Badge } from '@/components/ui/badge'

const OPENKODO_MODEL_PREFIX = 'openkodo/'

/** A capsule marking models served by the OpenKodo plan, whatever harness lists them. */
export function OpenKodoModelBadge({ modelId }: { modelId: string }) {
  if (!modelId.startsWith(OPENKODO_MODEL_PREFIX)) {
    return null
  }
  return <Badge variant="referenceLabel">OpenKodo</Badge>
}
