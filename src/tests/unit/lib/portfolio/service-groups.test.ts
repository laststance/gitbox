/**
 * Unit Tests: the services of a repository
 *
 * In which group of Project Cockpit a link stands, and the one rule for what
 * a deployment is.
 *
 * @see src/lib/portfolio/service-groups.ts
 * @see src/lib/portfolio/find-deployment-url.ts
 */

import { describe, expect, test } from 'vitest'

import { findDeploymentUrl } from '@/lib/portfolio/find-deployment-url'
import { toServiceGroup } from '@/lib/portfolio/service-groups'

describe('the group of a link', () => {
  test.each([
    ['vercel', 'Deployment'],
    ['aws', 'Deployment'],
    ['production', 'Deployment'],
    ['deployment', 'Deployment'],
    ['supabase', 'Database'],
    ['aws-s3', 'Database'],
    ['sentry', 'Monitoring'],
    ['codecov', 'Monitoring'],
    ['tracking', 'Monitoring'],
    ['figma', 'Design'],
    ['storybook', 'Design'],
    ['linear', 'Product'],
    ['confluence', 'Product'],
    ['npm', 'Product'],
    ['stripe', 'Product'],
    ['clerk', 'Other'],
    ['resend', 'Other'],
    ['my-own-service', 'Other'],
    // A name every JavaScript object has
    ['constructor', 'Other'],
  ])('a link of the type %s stands in %s', (linkType, group) => {
    expect(toServiceGroup(linkType)).toBe(group)
  })
})

describe('where a repository is deployed', () => {
  const vercel = { type: 'vercel', url: 'https://gitbox.vercel.app/' }
  const production = { type: 'production', url: 'https://gitbox.dev/' }
  const sentry = { type: 'sentry', url: 'https://sentry.io/' }
  const WEBSITE = 'https://laststance.io/'

  test('is the first link to a deployment, whatever stands before it', () => {
    expect(
      findDeploymentUrl({
        links: [sentry, production, vercel],
        websiteUrl: WEBSITE,
      }),
    ).toBe('https://gitbox.dev/')
  })

  test('is the website given on GitHub when no link is a deployment', () => {
    expect(findDeploymentUrl({ links: [sentry], websiteUrl: WEBSITE })).toBe(
      'https://laststance.io/',
    )
  })

  test('is unknown without a deployment and without a website', () => {
    expect(findDeploymentUrl({ links: [sentry], websiteUrl: null })).toBeNull()
  })
})
