import type { TsServiceState } from '../../shared/editor/ts-language-service/ts-language-service-types'

export type TsSessionPhase = {
  state: TsServiceState
  loading: boolean
  /** Set once the user switched it off; a later exit is expected, not a failure. */
  stopping: boolean
  detail?: string
}

export type TsSessionEvent =
  | { type: 'initialized' }
  | { type: 'progress-begin' }
  | { type: 'progress-end' }
  | { type: 'start-failed'; detail: string }
  | { type: 'exited'; detail: string }
  | { type: 'stop' }

export const INITIAL_TS_SESSION_PHASE: TsSessionPhase = {
  state: 'starting',
  loading: false,
  stopping: false
}

export function nextTsSessionPhase(phase: TsSessionPhase, event: TsSessionEvent): TsSessionPhase {
  if (phase.stopping || phase.state === 'failed') {
    return phase
  }
  switch (event.type) {
    case 'initialized':
      return phase.state === 'starting' ? { ...phase, state: 'ready' } : phase
    case 'progress-begin':
      return { ...phase, loading: true }
    case 'progress-end':
      return { ...phase, loading: false }
    case 'start-failed':
    case 'exited':
      return { state: 'failed', loading: false, stopping: false, detail: event.detail }
    case 'stop':
      return { ...phase, loading: false, stopping: true }
  }
}
