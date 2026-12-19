import Anthropic from '@anthropic-ai/sdk'
import { NEXT_EDIT_MODEL } from '../../shared/editor/ai-next-edit/ai-next-edit-types'
import {
  NEXT_EDIT_REPLY_SCHEMA,
  NEXT_EDIT_SYSTEM_PROMPT
} from '../../shared/editor/ai-next-edit/next-edit-prompt'

export type NextEditCompletion = {
  text: string
  inputTokens: number
  outputTokens: number
  cacheWriteTokens: number
  cacheReadTokens: number
  firstTokenMs: number
  totalMs: number
}

/** Any model behind next-edit: swap this to try a faster model without touching the service. */
export type NextEditProvider = {
  model: string
  complete: (userPrompt: string, signal: AbortSignal) => Promise<NextEditCompletion>
  /** USD for one completion's tokens. */
  cost: (completion: NextEditCompletion) => number
  /** Rough USD for a prompt cut off mid-stream; the API may still bill its input. */
  abortedCost: (userPrompt: string) => number
  /** Opens the connection and loads credentials without spending tokens. */
  warm: () => Promise<void>
}

// Claude Haiku 5.5 list prices per token (prompts up to 100K tokens).
const INPUT_USD = 0.1 / 1e6
const OUTPUT_USD = 0.5 / 1e6

/** apiKey null uses the SDK's own lookup: ANTHROPIC_API_KEY, then the `ant auth login` profile. */
export function createAnthropicNextEditProvider(apiKey: string | null): NextEditProvider {
  const client = apiKey ? new Anthropic({ apiKey }) : new Anthropic()
  return {
    model: NEXT_EDIT_MODEL,
    async complete(userPrompt, signal) {
      const startedAt = performance.now()
      let firstTokenAt: number | null = null
      let text = ''
      const stream = client.messages.stream({
        model: NEXT_EDIT_MODEL,
        max_tokens: 1024,
        // Speed over depth: a next-edit guess has no time to think.
        thinking: { type: 'disabled' },
        output_config: {
          effort: 'low',
          format: { type: 'json_schema', schema: NEXT_EDIT_REPLY_SCHEMA }
        },
        system: NEXT_EDIT_SYSTEM_PROMPT,
        messages: [{ role: 'user', content: userPrompt }]
      })
      const onAbort = (): void => stream.abort()
      signal.addEventListener('abort', onAbort, { once: true })
      if (signal.aborted) {
        stream.abort()
      }
      stream.on('text', (delta) => {
        firstTokenAt ??= performance.now()
        text += delta
      })
      try {
        const message = await stream.finalMessage()
        const totalMs = performance.now() - startedAt
        return {
          text,
          inputTokens: message.usage.input_tokens,
          outputTokens: message.usage.output_tokens,
          cacheWriteTokens: message.usage.cache_creation_input_tokens ?? 0,
          cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
          firstTokenMs: Math.round((firstTokenAt ?? performance.now()) - startedAt),
          totalMs: Math.round(totalMs)
        }
      } finally {
        signal.removeEventListener('abort', onAbort)
      }
    },
    cost: (c) =>
      (c.inputTokens + c.cacheWriteTokens * 1.25 + c.cacheReadTokens * 0.1) * INPUT_USD +
      c.outputTokens * OUTPUT_USD,
    // About 4 characters per token, plus the fixed system prompt.
    abortedCost: (userPrompt) =>
      ((userPrompt.length + NEXT_EDIT_SYSTEM_PROMPT.length) / 4) * INPUT_USD,
    async warm() {
      // The Models API bills nothing; it warms TLS and the `ant` credential lookup.
      await client.models.retrieve(NEXT_EDIT_MODEL).catch(() => undefined)
    }
  }
}
