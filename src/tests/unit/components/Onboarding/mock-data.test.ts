/**
 * Unit Tests: the mock data of the onboardings
 *
 * The texts of the steps name repositories and numbers. Here the rules of the
 * pages count them, so a text cannot say what the page does not show.
 *
 * @see src/components/Onboarding/mock-data.ts
 */

import { expect, test } from 'vitest'

import {
  MOCK_BOARD_IDS,
  MOCK_REPOSITORY_IDS,
  buildMockData,
} from '@/components/Onboarding/mock-data'
import { isInCockpitView } from '@/lib/portfolio/cockpit-views'
import { readFocusColumn } from '@/lib/portfolio/focus-board'
import { toServiceGroup } from '@/lib/portfolio/service-groups'
import { buildVigilLanes, matchVigilLanes } from '@/lib/portfolio/vigil'
import { countV1StepsLeft } from '@/lib/utils/count-v1-steps-left'
import { readV1State } from '@/lib/utils/read-v1-state'

const NOW = Date.parse('2026-12-30T12:00:00Z')
const mockData = buildMockData(NOW)
const { repositories } = mockData.portfolio

const namesOf = (shown: readonly { name: string }[]): string[] =>
  shown.map(({ name }) => name)

// Value: protects=the texts of the steps are true on Repository Inbox: five in the list, 3 of 8 out of it, weather-widget among them; fails_when=somebody changes a stage of the mock data; why_new=new data; seam=none; no_claim=that the texts are easy to understand
test('Repository Inbox starts with five repositories, and 3 of 8 are out of it', () => {
  const inInbox = repositories.filter(({ stage }) => stage === 'Inbox')

  expect(namesOf(inInbox)).toEqual([
    'weather-widget',
    'photo-sorter',
    'markdown-notes',
    'budget-tracker',
    'portfolio-site',
  ])
  expect(repositories).toHaveLength(8)
})

// Value: protects=the four columns of Focus Board hold what its steps name; fails_when=a stage or a board changes, or the rule of a column does; why_new=new data; seam=none; no_claim=the order in a column
test('Focus Board starts with one repository in Now, and weather-widget in Later', () => {
  const { focus } = mockData.portfolioOnBoards
  const columns = Map.groupBy(focus.repositories, ({ stage }) =>
    readFocusColumn(stage),
  )

  expect(
    Object.fromEntries(
      [...columns].map(([name, held]) => [name, namesOf(held)]),
    ),
  ).toEqual({
    Now: ['recipe-app'],
    Waiting: ['habit-tracker'],
    Later: ['weather-widget', 'photo-sorter'],
    Shipped: ['old-blog'],
  })
})

// Value: protects=Project Cockpit has two cards at first, and the one its steps point at has all they name; fails_when=recipe-app loses a link, a step or its note; why_new=new data; seam=none; no_claim=none beyond protects
test('Project Cockpit starts with two cards, and recipe-app has a plan, a note and three services', () => {
  const { cockpit } = mockData.portfolioOnBoards
  const active = cockpit.repositories.filter((repository) =>
    isInCockpitView(repository, 'active'),
  )
  const [recipeApp] = active

  expect(namesOf(active)).toEqual(['recipe-app', 'habit-tracker'])
  expect(recipeApp?.nextAction).not.toBe('')
  expect(recipeApp?.note).not.toBe('')
  expect(readV1State(recipeApp?.v1Plan ?? null)).toBe('approved')
  expect(recipeApp?.v1Plan && countV1StepsLeft(recipeApp.v1Plan)).toBe(2)
  expect(recipeApp?.links.map(({ type }) => toServiceGroup(type))).toEqual([
    'Deployment',
    'Database',
    'Monitoring',
  ])
})

// Value: protects=every lane of Vigil has one repository, weather-widget matches two, and old-blog is quiet because of its stage alone; fails_when=a rule of a lane changes and the mock data does not; why_new=new data; seam=none; no_claim=what GitHub answers
test('Vigil has one repository in each lane, and three quiet ones', async () => {
  const factsById = await mockData.factsById
  const { lanes, quiet, unansweredCount } = buildVigilLanes(
    repositories,
    factsById,
  )

  expect(
    lanes.map(({ title, entries }) => [
      title,
      entries.map(({ repository }) => repository.name),
    ]),
  ).toEqual([
    ['Build red', ['weather-widget']],
    ['Someone is waiting', ['photo-sorter']],
    ['Automation broken', ['markdown-notes']],
    ['CI blind', ['budget-tracker']],
    ["Looks maintained — isn't", ['portfolio-site']],
  ])
  expect(namesOf(quiet).toSorted()).toEqual([
    'habit-tracker',
    'old-blog',
    'recipe-app',
  ])
  expect(unansweredCount).toBe(0)
  const lanesOf = (id: number): string[] =>
    matchVigilLanes(factsById[id]!).map(({ title }) => title)
  expect(lanesOf(MOCK_REPOSITORY_IDS.weatherWidget)).toEqual([
    'Build red',
    "Looks maintained — isn't",
  ])
  expect(lanesOf(MOCK_REPOSITORY_IDS.oldBlog)).toEqual(['Build red'])
})

// Value: protects=the boards say the number of repositories that the other pages show on them; fails_when=a repository moves to another board in one place only; why_new=new data; seam=none; no_claim=none beyond protects
test('the three boards hold 3, 1 and 1 repositories', () => {
  const { boards, boardSummaries } = mockData
  const cardCounts = boards.map(({ id }) => boardSummaries[id]?.cardCount)

  expect(namesOf(boards)).toEqual(['Side projects', 'Learning', 'Finished'])
  expect(cardCounts).toEqual([3, 1, 1])
  expect(
    boards.map(
      ({ id }) =>
        repositories.filter(({ cards }) =>
          cards.some(({ boardId }) => boardId === id),
        ).length,
    ),
  ).toEqual(cardCounts)
  expect(
    boardSummaries[MOCK_BOARD_IDS.sideProjects]?.columns.map(
      ({ name, cardCount }) => `${name} ${cardCount}`,
    ),
  ).toEqual(['Ideas 2', 'Building 1'])
})

// Value: protects=no mock repository can be taken for a real one, and an age reads the same on every day; fails_when=an id is above zero, or an age is a fixed date; why_new=new data; seam=none; no_claim=none beyond protects
test('has ids below zero, and ages that are counted from the day it is played', () => {
  expect(repositories.every(({ id }) => id < 0)).toBe(true)
  const ageOf = (data: typeof mockData): number | undefined =>
    data.portfolio.repositories.find(({ name }) => name === 'weather-widget')
      ?.lastPush?.hoursAgo
  expect(ageOf(mockData)).toBe(49)
  expect(ageOf(buildMockData(NOW + 400 * 24 * 3600 * 1000))).toBe(49)
})
