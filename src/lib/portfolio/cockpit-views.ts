/**
 * The views of Project Cockpit.
 */

import { needsAttention } from './health'
import type { PortfolioRepository, Stage } from './model'

/** The views in the order of the page. `id` stands in the address. */
export const COCKPIT_VIEWS = [
  { id: 'active', label: 'Active' },
  { id: 'needs-attention', label: 'Needs attention' },
  { id: 'all', label: 'All cards' },
] as const
export type CockpitViewId = (typeof COCKPIT_VIEWS)[number]['id']

/** Stages in which a repository takes some of the owner's time. */
const ACTIVE_STAGES: readonly Stage[] = [
  'Active',
  'Polish',
  'Waiting',
  'Maintenance',
]

/**
 * Whether a repository belongs into a view. Called by {@link ProjectCockpit}
 * for the cards and for the number of each view.
 *
 * @param repository - The repository.
 * @param viewId - One of {@link COCKPIT_VIEWS}.
 * @returns Whether the view shows it.
 * @example
 * isInCockpitView({ ...repository, stage: 'Maintenance' }, 'active') // => true
 * isInCockpitView({ ...repository, stage: 'Inbox' }, 'active')       // => false
 */
export function isInCockpitView(
  repository: PortfolioRepository,
  viewId: CockpitViewId,
): boolean {
  switch (viewId) {
    case 'active':
      return ACTIVE_STAGES.includes(repository.stage)
    case 'needs-attention':
      return needsAttention(repository)
    case 'all':
      return true
  }
}
