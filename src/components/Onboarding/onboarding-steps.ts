import type { OnboardingPageId } from '@/lib/page-switches/model'

import { MOCK_BOARD_IDS, MOCK_REPOSITORY_IDS } from './mock-data'

/** One step of an onboarding: what it points at, and what it says. */
export interface OnboardingStep {
  title: string
  text: string
  /** Finds the part of the mock page, or of its details panel. */
  target: string
  /**
   * What the user can do. Without it the target is there to look at, and a
   * press on it does nothing.
   *
   * - `press`: moves on with the press
   * - `choose-stage`: moves on when a stage is saved. The popover stands above
   *   the target, because the list of stages opens below it
   * - `try`: the user presses as often as they like, and the step stays
   */
  handsOn?: 'press' | 'choose-stage' | 'try'
  /**
   * The step stands in the details panel, which the target of the step before
   * opens. {@link playOnboarding} opens and closes it with the steps.
   */
  isInPanel?: true
}

const { recipeApp, weatherWidget, photoSorter } = MOCK_REPOSITORY_IDS

const ofRepository = (id: number, control = ''): string =>
  `[data-repository-id="${id}"] ${control}`.trim()

const boardCard = (id: string): string => `[data-testid="board-card-${id}"]`

const STAR = `${boardCard(MOCK_BOARD_IDS.sideProjects)} button[aria-label$="favorites"]`

/**
 * The steps of the five onboardings. The numbers and names in the texts are
 * those of the mock data, which `mock-data.test.ts` holds.
 */
const ONBOARDING_STEPS: Record<OnboardingPageId, readonly OnboardingStep[]> = {
  inbox: [
    {
      title: 'Every repository in one list',
      text: 'All your GitHub repositories are here, also those on no board. A new one starts in Inbox. Its stage says what you want to do with it.',
      target: 'div:has(> [data-onboarding="selection"])',
    },
    {
      title: 'Give one a stage',
      text: 'Choose Active for weather-widget. It leaves this list, because it is no longer in Inbox.',
      target: ofRepository(weatherWidget, '[data-row-control="stage"]'),
      handsOn: 'choose-stage',
    },
    {
      title: 'See how much is left',
      text: 'This counts the repositories that have left Inbox.',
      target: '[data-onboarding="progress"]',
    },
    {
      title: 'Look at a part of them',
      text: 'Needs attention shows failing CI, open pull requests and issues, and repositories without a push in 90 days.',
      target: 'nav[aria-label="Views"]',
    },
    {
      title: 'Move many at once',
      text: 'Tick several repositories and move them together. GitBox keeps the stage. It writes nothing to GitHub.',
      target: '[data-onboarding="selection"]',
    },
  ],
  focus: [
    {
      title: 'What to work on now',
      text: 'Now is what you work on. Waiting needs somebody or something else first. Later can wait. Shipped is done.',
      target: '[data-onboarding="columns"]',
    },
    {
      title: 'Keep Now short',
      text: 'Aim for three. Above five the page warns you, and you can still go on.',
      target: '[data-onboarding="now"]',
    },
    {
      title: 'Start one',
      text: 'Press Start. weather-widget moves to Now.',
      target: ofRepository(weatherWidget, '[data-card-control="next-step"]'),
      handsOn: 'press',
    },
    {
      title: 'Or move it yourself',
      text: 'Drag a card by its handle into any column. With the keyboard: Space, an arrow key, Space.',
      target: ofRepository(photoSorter, '[data-card-control="handle"]'),
    },
    {
      title: 'Finish it',
      text: 'Press Polish when only the last touches are left. The button then says Ship, which moves the card to Shipped.',
      target: ofRepository(recipeApp, '[data-card-control="next-step"]'),
    },
  ],
  cockpit: [
    {
      title: 'What a repository needs',
      text: 'Each repository on a board has a card here. It shows the next action and the steps left in its v1 plan.',
      target: ofRepository(recipeApp),
    },
    {
      title: 'Open what is behind it',
      text: 'GitHub opens the repository. Deploy opens the place it runs on, or its website.',
      target: ofRepository(recipeApp, '[data-onboarding="outside-links"]'),
    },
    {
      title: 'Open the details',
      text: 'Press Note & links.',
      target: ofRepository(recipeApp, '[data-row-control="note"]'),
      handsOn: 'press',
    },
    {
      title: 'Its services in groups',
      text: 'Links stand under Deployment, Database, Monitoring and more. The note is below them. Edit Note & Links changes both.',
      target: 'section:has([data-edit-note])',
      isInPanel: true,
    },
  ],
  vigil: [
    {
      title: 'What needs you',
      text: 'Start at the top: the first lane is the most urgent one. Each row says why it is there.',
      target: '[data-onboarding="lanes"]',
    },
    {
      title: 'The last 13 weeks',
      text: 'The oldest week is on the left. A high bar is a week with real work. A half bar is a week with bots only.',
      target: ofRepository(weatherWidget, ':has(> [data-week-state])'),
    },
    {
      title: 'See every reason',
      text: 'Press the row.',
      target: ofRepository(weatherWidget),
      handsOn: 'press',
    },
    {
      title: 'More than one reason',
      text: 'weather-widget matches two lanes. On the page it stands in the first of them.',
      target: 'section:has([data-onboarding="reasons"])',
      isInPanel: true,
    },
    {
      title: 'What you can leave',
      text: 'These need nothing now. Press to see them. One you have set aside, with the stage Done for example, is always here.',
      target: 'section[aria-label="Quiet repositories"]',
      handsOn: 'try',
    },
  ],
  boards: [
    {
      title: 'A board holds repositories',
      text: 'The card says how many are on the board, and how many stand in each column.',
      target: boardCard(MOCK_BOARD_IDS.sideProjects),
    },
    {
      title: 'Keep it at hand',
      text: 'Press the star. The board is then in Favorites, which the sidebar links to.',
      target: STAR,
      handsOn: 'press',
    },
    {
      title: 'Put them in order',
      text: 'Drag a board by this handle.',
      target: `[data-testid="drag-handle-${MOCK_BOARD_IDS.learning}"]`,
    },
    {
      title: 'Make another one',
      text: 'Create Board asks for a name and a set of columns.',
      target: 'a[href="/boards/new"]',
    },
    {
      title: 'Work on it',
      text: 'Open a board to add repositories, and drag them from column to column.',
      target: boardCard(MOCK_BOARD_IDS.sideProjects),
    },
  ],
}

/**
 * The steps of a page's onboarding. Called by {@link OnboardingRun}.
 *
 * @param pageId - The page.
 * @param options.isFavoritesOn - Without the page Favorites no board has a
 *   star, and the step about it is left out.
 * @returns The steps in their order.
 * @example
 * listOnboardingSteps('boards', { isFavoritesOn: false }).length // => 4
 */
export function listOnboardingSteps(
  pageId: OnboardingPageId,
  { isFavoritesOn }: { isFavoritesOn: boolean },
): readonly OnboardingStep[] {
  return isFavoritesOn
    ? ONBOARDING_STEPS[pageId]
    : ONBOARDING_STEPS[pageId].filter(({ target }) => target !== STAR)
}
