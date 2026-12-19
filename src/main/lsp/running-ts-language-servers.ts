import { isPathInsideOrEqual } from '../../shared/file-access/cross-platform-path'

type RunningTsLanguageServer = {
  rootPath: string
  stop: () => Promise<void>
}

const running = new Set<RunningTsLanguageServer>()

/** Kept free of the server code so quit and worktree removal can import it cheaply. */
export function trackRunningTsLanguageServer(server: RunningTsLanguageServer): () => void {
  running.add(server)
  return () => running.delete(server)
}

export async function stopTsLanguageServersUnder(rootPath: string): Promise<void> {
  const doomed = [...running].filter((server) => isPathInsideOrEqual(rootPath, server.rootPath))
  await Promise.all(doomed.map((server) => server.stop()))
}

export async function stopAllTsLanguageServers(): Promise<void> {
  await Promise.all([...running].map((server) => server.stop()))
}
