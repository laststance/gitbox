/** Schemes a browser would run or read as a page of this site's visitor. */
const REFUSED_SCHEMES = new Set([
  'javascript:',
  'data:',
  'vbscript:',
  'blob:',
  'file:',
])

/** Hosts that are the reader's own computer. */
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

/**
 * Whether GitBox sends the browser to the address an agent registered.
 *
 * Supabase Auth refuses script schemes when an agent registers. GitBox
 * navigates there itself, so it does not rely on that alone. Asked by the
 * consent page (approved before) and by its Server Actions.
 *
 * @param address - The address Supabase Auth answered, with the code in it.
 * @returns `false` for an address that is none, and for a scheme that can run
 *   script or open a file; `true` for the web and for an app's own scheme.
 * @example
 * isAgentReturnAddress('http://localhost:3118/callback?code=1') // => true
 * isAgentReturnAddress('cursor://anysphere.cursor-mcp/oauth')   // => true
 * isAgentReturnAddress('javascript:alert(1)')                   // => false
 */
export function isAgentReturnAddress(address: string): boolean {
  const url = URL.parse(address)
  return url !== null && !REFUSED_SCHEMES.has(url.protocol)
}

/**
 * Where an agent takes the user after Allow, in words for the consent page.
 *
 * The name of an agent is whatever the agent says. This is the one thing on
 * the page it cannot make up: the code goes to this address.
 *
 * @param address - The redirect address the agent registered.
 * @returns The host, "this computer" for a loopback address, or the app that
 *   owns the scheme.
 * @example
 * describeAgentReturnAddress('http://localhost:3118/callback') // => 'this computer (localhost:3118)'
 * describeAgentReturnAddress('https://claude.ai/api/callback') // => 'claude.ai'
 * describeAgentReturnAddress('cursor://anysphere.cursor-mcp')  // => 'the app that opens cursor:// links'
 */
export function describeAgentReturnAddress(address: string): string {
  const url = URL.parse(address)
  if (url === null) return 'an address GitBox cannot read'
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return `the app that opens ${url.protocol}// links`
  }
  if (LOOPBACK_HOSTS.has(url.hostname)) return `this computer (${url.host})`
  return url.host
}
