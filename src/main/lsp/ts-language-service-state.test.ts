import { describe, expect, it } from 'vitest'
import {
  INITIAL_TS_SESSION_PHASE,
  nextTsSessionPhase,
  type TsSessionEvent
} from './ts-language-service-state'

const run = (...events: TsSessionEvent[]) =>
  events.reduce(nextTsSessionPhase, INITIAL_TS_SESSION_PHASE)

describe('TypeScript language server session phase', () => {
  it('reports a user stop as stopped, never as a crash, even when the process exits after', () => {
    const phase = run(
      { type: 'initialized' },
      { type: 'stop' },
      { type: 'exited', detail: 'code 1' }
    )
    expect(phase).toEqual({ state: 'ready', loading: false, stopping: true })
  })

  it('stays failed once the server dies, whatever arrives later', () => {
    const phase = run(
      { type: 'exited', detail: 'tsserver crashed' },
      { type: 'initialized' },
      { type: 'progress-begin' }
    )
    expect(phase).toEqual({
      state: 'failed',
      loading: false,
      stopping: false,
      detail: 'tsserver crashed'
    })
  })

  it('shows loading only between project-load progress begin and end', () => {
    const loading = run({ type: 'initialized' }, { type: 'progress-begin' })
    expect(loading).toMatchObject({ state: 'ready', loading: true })
    expect(nextTsSessionPhase(loading, { type: 'progress-end' })).toMatchObject({ loading: false })
  })
})
