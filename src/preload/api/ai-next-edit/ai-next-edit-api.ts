import type {
  NextEditRequest,
  NextEditResult,
  NextEditStatus
} from '../../../shared/editor/ai-next-edit/ai-next-edit-types'

export type AiNextEditApi = {
  predict: (request: NextEditRequest) => Promise<NextEditResult>
  cancel: (args: { slot: string }) => Promise<void>
  status: () => Promise<NextEditStatus>
  saveApiKey: (args: { apiKey: string }) => Promise<void>
  clearApiKey: () => Promise<void>
  warm: () => Promise<void>
}
