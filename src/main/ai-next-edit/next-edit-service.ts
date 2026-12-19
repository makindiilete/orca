import type {
  NextEditRequest,
  NextEditResult
} from '../../shared/editor/ai-next-edit/ai-next-edit-types'
import {
  buildNextEditUserPrompt,
  editableRegion,
  regionReplacement,
  rewriteRegionFromReply
} from '../../shared/editor/ai-next-edit/next-edit-prompt'
import type { NextEditProvider } from './next-edit-provider'
import type { NextEditSpend } from './next-edit-spend'

// The editor already waits for a typing pause; this only folds requests sent back to back.
export const NEXT_EDIT_DEBOUNCE_MS = 50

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
  // Requests still in their debounce wait (free to drop) and requests already sent (paid for).
  const waiting = new Map<string, AbortController>()
  const running = new Map<string, Set<AbortController>>()
  const debounceMs = options.debounceMs ?? NEXT_EDIT_DEBOUNCE_MS

  function cancel(slot: string): void {
    waiting.get(slot)?.abort()
    waiting.delete(slot)
    running.get(slot)?.forEach((controller) => controller.abort())
    running.delete(slot)
  }

  async function predict(request: NextEditRequest): Promise<NextEditResult> {
    // A newer keystroke drops a guess not yet sent. One already sent finishes: its short reply
    // costs little more than aborting it, and the editor can still use it.
    waiting.get(request.slot)?.abort()
    const controller = new AbortController()
    waiting.set(request.slot, controller)
    const finish = (result: NextEditResult): NextEditResult => {
      if (waiting.get(request.slot) === controller) {
        waiting.delete(request.slot)
      }
      running.get(request.slot)?.delete(controller)
      return controller.signal.aborted ? { status: 'superseded' } : result
    }

    if (!options.isEnabled()) {
      return finish({ status: 'disabled' })
    }
    await wait(debounceMs, controller.signal)
    if (controller.signal.aborted) {
      return finish({ status: 'superseded' })
    }
    waiting.delete(request.slot)
    const sent = running.get(request.slot) ?? new Set<AbortController>()
    sent.add(controller)
    running.set(request.slot, sent)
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
      const original = request.text.slice(region.startOffset, region.endOffset)
      const rewritten = rewriteRegionFromReply(
        completion.text,
        original,
        request.cursorOffset - region.startOffset
      )
      if (rewritten === null) {
        return finish({ status: 'none', usage })
      }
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
