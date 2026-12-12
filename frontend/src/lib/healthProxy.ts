export function rewriteApiHealthPath(path: string): string {
  return path.replace(/^\/api\/health(?=\?|$)/, '/actuator/health')
}
