import { enumerateHostProcesses } from '../memory/host-process-index'
import { collectSubtree } from '../memory/process-index'

/** One host sweep; each root's whole tree (the server plus its tsserver children) in bytes. */
export async function measureProcessTreesMemory(
  rootPids: readonly number[]
): Promise<Map<number, number>> {
  const totals = new Map<number, number>()
  if (rootPids.length === 0) {
    return totals
  }
  const index = await enumerateHostProcesses({ trackCpu: false })
  for (const root of rootPids) {
    let bytes = 0
    for (const pid of collectSubtree(index, root)) {
      bytes += index.byPid.get(pid)?.memory ?? 0
    }
    if (index.byPid.has(root)) {
      totals.set(root, bytes)
    }
  }
  return totals
}
