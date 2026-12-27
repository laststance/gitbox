import { findPresetByValue } from '@/lib/constants/link-presets'

import type { PortfolioRepository } from './model'

/** Link types that name a deployment without belonging to a hosting service. */
const DEPLOYMENT_LINK_TYPES = ['production', 'deployment']

/** Preset categories whose links lead to where the code runs. */
const DEPLOYMENT_CATEGORIES = ['Hosting', 'Cloud']

/**
 * Finds where a repository is deployed.
 *
 * The one rule for what a deployment is: a link of a hosting or cloud
 * service, a link of the type `production` or `deployment`, else the website
 * given on GitHub. Called by {@link isInView} for the view No deployment.
 *
 * @param repository - Its links and its website.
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
  const deployment = links.find(({ type }) => {
    const category = findPresetByValue(type)?.category
    return (
      DEPLOYMENT_LINK_TYPES.includes(type) ||
      (category !== undefined && DEPLOYMENT_CATEGORIES.includes(category))
    )
  })
  return deployment?.url ?? websiteUrl
}
