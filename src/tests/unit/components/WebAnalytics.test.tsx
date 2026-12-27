/**
 * Unit Tests: page views without the names of repositories
 *
 * @see src/components/WebAnalytics.tsx
 */

import { render } from '@testing-library/react'
import type { BeforeSend } from '@vercel/analytics/next'
import { expect, test, vi } from 'vitest'

import { WebAnalytics } from '@/components/WebAnalytics'

const analytics = vi.hoisted(() => ({ props: vi.fn() }))

vi.mock('@vercel/analytics/next', () => ({
  Analytics: (props: { beforeSend: BeforeSend }) => {
    analytics.props(props)
    return null
  },
}))

test('a page view is counted under its path, without the open repository', () => {
  // Arrange
  render(<WebAnalytics />)
  const { beforeSend } = analytics.props.mock.calls[0]?.[0] as {
    beforeSend: BeforeSend
  }

  // Act
  const sent = beforeSend({
    type: 'pageview',
    url: 'https://gitbox-laststance.vercel.app/cockpit?repo=org%2Fsecret',
  })

  // Assert
  expect(sent).toEqual({
    type: 'pageview',
    url: 'https://gitbox-laststance.vercel.app/cockpit',
  })
})
