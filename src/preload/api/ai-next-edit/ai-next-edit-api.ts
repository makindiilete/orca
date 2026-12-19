import type {
  NextEditRequest,
  NextEditResult,
  NextEditStatus
} from '../../../shared/editor/ai-next-edit/ai-next-edit-types'
import type { NextEditStatsEvent } from '../../../shared/editor/ai-next-edit/next-edit-stats'

export type AiNextEditApi = {
  predict: (request: NextEditRequest) => Promise<NextEditResult>
  cancel: (args: { slot: string }) => Promise<void>
  status: () => Promise<NextEditStatus>
  saveApiKey: (args: { apiKey: string }) => Promise<void>
  clearApiKey: () => Promise<void>
  warm: () => Promise<void>
  record: (event: NextEditStatsEvent) => Promise<void>
}
