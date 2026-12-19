import type {
  NextEditRequest,
  NextEditResult
} from '../../shared/editor/ai-next-edit/ai-next-edit-types'
import {
  buildNextEditUserPrompt,
  editableRegion,
  parseRewrittenRegion,
  regionReplacement
} from '../../shared/editor/ai-next-edit/next-edit-prompt'
import type { NextEditProvider } from './next-edit-provider'
import type { NextEditSpend } from './next-edit-spend'

export const NEXT_EDIT_DEBOUNCE_MS = 300

export type NextEditServiceOptions = {
  provider: () => Promise<NextEditProvider>
  spend: NextEditSpend
  isEnabled: () => boolean
  dailyCapUsd: () => number
  /** Resolves why a file must never leave the machine, or null when it may. */
  blockReason: (request: NextEditRequest) => Promise<'secret-file' | 'ignored-file' | null>
  debounceMs?: number
}

export type NextEditService = {
  predict: (request: NextEditRequest) => Promise<NextEditResult>
  cancel: (slot: string) => void
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve()
      return
    }
    const timer = setTimeout(resolve, ms)
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        resolve()
      },
      { once: true }
    )
  })
}

export function createNextEditService(options: NextEditServiceOptions): NextEditService {
  const inFlight = new Map<string, AbortController>()
  const debounceMs = options.debounceMs ?? NEXT_EDIT_DEBOUNCE_MS

  function cancel(slot: string): void {
    inFlight.get(slot)?.abort()
    inFlight.delete(slot)
  }

  async function predict(request: NextEditRequest): Promise<NextEditResult> {
    // A newer keystroke in the same editor makes the older guess worthless: drop it at once.
    cancel(request.slot)
    const controller = new AbortController()
    inFlight.set(request.slot, controller)
    const finish = (result: NextEditResult): NextEditResult => {
      if (inFlight.get(request.slot) === controller) {
        inFlight.delete(request.slot)
      }
      return controller.signal.aborted ? { status: 'superseded' } : result
    }

    if (!options.isEnabled()) {
      return finish({ status: 'disabled' })
    }
    await wait(debounceMs, controller.signal)
    if (controller.signal.aborted) {
      return finish({ status: 'superseded' })
    }
    const blocked = await options.blockReason(request)
    if (blocked) {
      return finish({ status: 'blocked', reason: blocked })
    }
    const capUsd = options.dailyCapUsd()
    const spentTodayUsd = await options.spend.spentToday()
    if (spentTodayUsd >= capUsd) {
      return finish({ status: 'capped', spentTodayUsd, capUsd })
    }
    if (request.cursorOffset < 0 || request.cursorOffset > request.text.length) {
      return finish({ status: 'error', message: 'Cursor is outside the document.' })
    }

    const region = editableRegion(request.text, request.cursorOffset)
    const prompt = buildNextEditUserPrompt({
      ...request,
      filePath: request.displayPath ?? request.filePath,
      region
    })
    let provider: NextEditProvider | null = null
    try {
      provider = await options.provider()
      const completion = await provider.complete(prompt, controller.signal)
      const costUsd = provider.cost(completion)
      await options.spend.add(costUsd)
      const usage = {
        inputTokens: completion.inputTokens,
        outputTokens: completion.outputTokens,
        costUsd,
        firstTokenMs: completion.firstTokenMs,
        totalMs: completion.totalMs
      }
      const rewritten = parseRewrittenRegion(completion.text)
      if (rewritten === null) {
        return finish({ status: 'none', usage })
      }
      const original = request.text.slice(region.startOffset, region.endOffset)
      const edit = regionReplacement(original, rewritten, region.startOffset)
      return finish(edit ? { status: 'edit', edit, usage } : { status: 'none', usage })
    } catch (error) {
      if (controller.signal.aborted) {
        if (provider) {
          await options.spend.add(provider.abortedCost(prompt))
        }
        return finish({ status: 'superseded' })
      }
      return finish({
        status: 'error',
        message: error instanceof Error ? error.message : String(error)
      })
    }
  }

  return { predict, cancel }
}
