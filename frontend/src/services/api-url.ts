const DEFAULT_API_ORIGIN = 'https://zvukmap-api.duckdns.org'

export function apiUrl(path: string) {
  return new URL(path, process.env.ZVUKMAP_API_URL || DEFAULT_API_ORIGIN)
}
