import { describe, expect, test } from 'vitest'

import { toAgentName } from '@/lib/utils/to-agent-name'

describe('toAgentName', () => {
  test('keeps an ordinary name as it is', () => {
    expect(toAgentName('Claude Code (gitbox)')).toBe('Claude Code (gitbox)')
  })

  // Value: protects=a name cannot turn or split the words of the consent page;
  //   fails_when=a direction mark, a line break or an invisible character
  //   stays; why_new=no page showed a name a stranger chose; seam=none;
  //   no_claim=letters that look alike
  test('drops characters that turn or break the line', () => {
    expect(toAgentName('GitBox \u202Elaiciffo\u200B\n\tagent')).toBe(
      'GitBox laiciffo agent',
    )
  })

  test('cuts a name after 100 characters, never inside one', () => {
    expect(toAgentName('🤖'.repeat(1_000))).toBe(`${'🤖'.repeat(100)}…`)
  })

  test.each([undefined, null, '', ' \u202E '])(
    'says that an agent has no name for %j',
    (registeredName) => {
      expect(toAgentName(registeredName)).toBe('An agent without a name')
    },
  )
})
