import { describe, expect, test } from 'vitest'

import {
  describeAgentReturnAddress,
  isAgentReturnAddress,
} from '@/lib/utils/agent-return-address'

describe('isAgentReturnAddress', () => {
  test.each([
    'http://localhost:3118/callback?code=1&state=2',
    'http://127.0.0.1:33418/',
    'https://claude.ai/api/mcp/auth_callback?code=1',
    'cursor://anysphere.cursor-mcp/oauth/callback?code=1',
    'vscode://vscode.github-authentication/did-authenticate',
  ])('sends the browser to %s', (address) => {
    expect(isAgentReturnAddress(address)).toBe(true)
  })

  // Value: protects=an address an agent registered runs no script on GitBox;
  //   fails_when=a script scheme passes; why_new=GitBox navigated to no
  //   address of a stranger before; seam=none; no_claim=none beyond protects
  test.each([
    'javascript:alert(1)',
    'JavaScript://x/%0aalert(1)',
    ' javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:x',
    'blob:https://gitbox.example/1',
    'file:///etc/passwd',
    'not an address',
    '',
  ])('does not open %s', (address) => {
    expect(isAgentReturnAddress(address)).toBe(false)
  })
})

describe('describeAgentReturnAddress', () => {
  test.each([
    ['http://localhost:3118/callback', 'this computer (localhost:3118)'],
    ['http://127.0.0.1:33418/', 'this computer (127.0.0.1:33418)'],
    ['http://[::1]:3118/callback', 'this computer ([::1]:3118)'],
    ['https://claude.ai/api/mcp/auth_callback', 'claude.ai'],
    ['https://localhost.evil.example/callback', 'localhost.evil.example'],
    ['cursor://anysphere.cursor-mcp/x', 'the app that opens cursor:// links'],
    ['not an address', 'an address GitBox cannot read'],
  ])('says where %s leads', (address, place) => {
    expect(describeAgentReturnAddress(address)).toBe(place)
  })
})
