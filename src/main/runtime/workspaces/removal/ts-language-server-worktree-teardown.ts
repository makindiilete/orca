import { splitWorktreeIdForFilesystem } from '../../../../shared/worktree/id'
import { stopTsLanguageServersUnder } from '../../../lsp/running-ts-language-servers'
import type { WorktreeSweepTracker } from './forced-sweep-settlement'
import { settleBeforeDeadline } from './settle-before-deadline'

/** A removed worktree keeps no TypeScript server, and Windows cannot delete a running server's cwd. */
export function sweepTsLanguageServersForWorktree(
  worktreeId: string,
  deadline: number,
  sweeps: WorktreeSweepTracker
): Promise<void> {
  const worktreePath = splitWorktreeIdForFilesystem(worktreeId)?.worktreePath
  if (!worktreePath) {
    return Promise.resolve()
  }
  return settleBeforeDeadline(
    sweeps.track(() => stopTsLanguageServersUnder(worktreePath)),
    undefined,
    deadline,
    undefined
  )
}
