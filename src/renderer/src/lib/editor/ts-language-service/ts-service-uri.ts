/** file:// URI from the server to a native path (POSIX and Windows drive paths). */
export function fileUriToPath(uri: string): string | null {
  if (!uri.startsWith('file://')) {
    return null
  }
  const pathname = decodeURIComponent(new URL(uri).pathname)
  return /^\/[A-Za-z]:\//.test(pathname) ? pathname.slice(1).replaceAll('/', '\\') : pathname
}
