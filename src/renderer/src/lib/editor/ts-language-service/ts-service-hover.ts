import type * as Monaco from 'monaco-editor'
import {
  readyTsServiceDocument,
  requestTsService,
  toLspPosition,
  toMonacoRange
} from './ts-service-client'
import type { LspRange } from './ts-service-client'

type MarkedString = string | { language: string; value: string }
type LspHover = {
  contents: MarkedString | MarkedString[] | { kind: string; value: string }
  range?: LspRange
}

function toMarkdown(content: MarkedString | { kind: string; value: string }): string {
  if (typeof content === 'string') {
    return content
  }
  if ('language' in content) {
    return `\`\`\`${content.language}\n${content.value}\n\`\`\``
  }
  return content.value
}

/** The project server's hover (real and inferred types); null means fall back to tree-sitter. */
export async function provideTsServiceHover(
  model: Monaco.editor.ITextModel,
  position: Monaco.Position,
  token: Monaco.CancellationToken
): Promise<Monaco.languages.Hover | null> {
  const handle = readyTsServiceDocument(model)
  if (!handle) {
    return null
  }
  const hover = await requestTsService<LspHover>(
    handle,
    'textDocument/hover',
    { position: toLspPosition(position) },
    token
  )
  if (!hover?.contents) {
    return null
  }
  const parts = Array.isArray(hover.contents) ? hover.contents : [hover.contents]
  const contents = parts.map(toMarkdown).filter((value) => value.trim().length > 0)
  if (contents.length === 0) {
    return null
  }
  return {
    range: hover.range ? toMonacoRange(hover.range) : undefined,
    contents: contents.map((value) => ({ value }))
  }
}
