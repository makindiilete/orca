import { describe, expect, it } from 'vitest'
import { buildQueue, locateHead } from './next-edit-queue'

const hunkFor = (text: string, old: string, replacement: string) => {
  const startOffset = text.indexOf(old)
  return { startOffset, endOffset: startOffset + old.length, text: replacement }
}

describe('locateHead', () => {
  it('drops a late guess once typing has continued past the text it replaces', () => {
    const asked = 'class A {\n  @IsString()\n  @MinL\n  name: string;\n}\n'
    const queue = buildQueue(asked, [hunkFor(asked, '@MinL', '@MinLength(1)')])
    // Accepting it here would leave "@MinLength(1)ength()".
    expect(
      locateHead('class A {\n  @IsString()\n  @MinLength()\n  name: string;\n}\n', queue)
    ).toBe(null)
  })

  it('drops a late insert after a half-typed word once the word was finished', () => {
    const asked = 'use(req: Request, next: NextFunc): void {\n  next();\n'
    const at = asked.indexOf('NextFunc') + 'NextFunc'.length
    const queue = buildQueue(asked, [{ startOffset: at, endOffset: at, text: 'tion' }])
    // Accepting it here would leave "NextFunctiontion".
    expect(locateHead('use(req: Request, next: NextFunction): void {\n  next();\n', queue)).toBe(
      null
    )
  })

  it('still finds a guess that only moved because lines above changed', () => {
    const asked = 'class A {\n  @MinL\n  name: string;\n}\n'
    const queue = buildQueue(asked, [hunkFor(asked, '@MinL', '@MinLength(1)')])
    expect(locateHead('// added\nclass A {\n  @MinL\n  name: string;\n}\n', queue)).toBe(9)
  })
})
