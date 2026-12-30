import { findWebsiteUrl } from './find-website-url'
import type { PortfolioRepository } from './model'
import { toServiceGroup } from './service-groups'

/**
 * Finds where a repository is deployed: the first link of the group
 * Deployment ({@link toServiceGroup}), else its website
 * ({@link findWebsiteUrl}).
 *
 * Called by {@link isInView} for the view No deployment, and by
 * {@link CockpitCard} for its `Deploy` link.
 *
 * @param repository - Its links and the website given on GitHub.
 * @returns The address, or `null` when nothing says it is deployed.
 * @example
 * findDeploymentUrl({ links: [{ type: 'vercel', url: 'https://a.vercel.app/' }], websiteUrl: null })
 * // => 'https://a.vercel.app/'
 * findDeploymentUrl({ links: [{ type: 'sentry', url: 'https://sentry.io/' }], websiteUrl: null }) // => null
 */
export function findDeploymentUrl({
  links,
  websiteUrl,
}: Pick<PortfolioRepository, 'links' | 'websiteUrl'>): string | null {
  const deployment = links.find(
    ({ type }) => toServiceGroup(type) === 'Deployment',
  )
  return deployment?.url ?? findWebsiteUrl({ links, websiteUrl })
}
