/**
 * What the links of a repository are for: Project Cockpit shows them in these
 * groups.
 */

import {
  findPresetByValue,
  type LinkTypeCategory,
} from '@/lib/constants/link-presets'

/** The groups in the order of the page. */
export const SERVICE_GROUPS = [
  'Deployment',
  'Database',
  'Monitoring',
  'Design',
  'Product',
  'Other',
] as const
export type ServiceGroup = (typeof SERVICE_GROUPS)[number]

/** A new category does not compile until it has a group. */
const GROUP_BY_CATEGORY: Record<LinkTypeCategory, ServiceGroup> = {
  Hosting: 'Deployment',
  Cloud: 'Deployment',
  Database: 'Database',
  Storage: 'Database',
  Monitoring: 'Monitoring',
  Testing: 'Monitoring',
  Project: 'Product',
  Docs: 'Product',
  Publishing: 'Product',
  Payment: 'Product',
  Auth: 'Other',
  Email: 'Other',
  Custom: 'Other',
}

/** Link types that belong elsewhere than their category, or have none. */
const GROUP_BY_TYPE: ReadonlyMap<string, ServiceGroup> = new Map([
  ['production', 'Deployment'],
  ['deployment', 'Deployment'],
  // Links from before the link types
  ['tracking', 'Monitoring'],
  ['figma', 'Design'],
  ['storybook', 'Design'],
])

/**
 * Finds the group of a link type.
 *
 * It is the one rule for what a deployment is: {@link findDeploymentUrl} asks
 * it for the `Deploy` link and for the view No deployment. Also called by
 * {@link NoteAndLinks}.
 *
 * @param linkType - `type` of a saved link.
 * @returns The group; `Other` for a type the user made.
 * @example
 * toServiceGroup('vercel')     // => 'Deployment'
 * toServiceGroup('figma')      // => 'Design'
 * toServiceGroup('my-service') // => 'Other'
 */
export function toServiceGroup(linkType: string): ServiceGroup {
  const category = findPresetByValue(linkType)?.category ?? 'Custom'
  return GROUP_BY_TYPE.get(linkType) ?? GROUP_BY_CATEGORY[category]
}
