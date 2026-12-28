/**
 * Unit Test: the board preview of the landing page
 *
 * A dropped card leaves its old column together with its element, so no
 * `dragend` event follows the drop here either.
 */

import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, test } from 'vitest'

import { KanbanPreview } from '@/app/(landing)/KanbanPreview'

/** Holds what `dragstart` writes until `drop` reads it, as a browser does. */
const createDataTransfer = () => {
  const data = new Map<string, string>()
  return {
    setData: (type: string, value: string) => data.set(type, value),
    getData: (type: string) => data.get(type) ?? '',
    effectAllowed: 'none',
    dropEffect: 'none',
  }
}

describe('Board preview of the landing page', () => {
  test('a card dropped on another column moves there and no longer looks dragged', () => {
    // Arrange
    render(<KanbanPreview />)
    const dataTransfer = createDataTransfer()
    const targetColumn = screen.getByTestId('kanban-column-production-release')

    // Act
    fireEvent.dragStart(screen.getByTestId('kanban-card-ai-agent'), {
      dataTransfer,
    })
    fireEvent.dragOver(targetColumn, { dataTransfer })
    fireEvent.drop(targetColumn, { dataTransfer })

    // Assert
    const movedCard = within(targetColumn).getByTestId('kanban-card-ai-agent')
    expect(movedCard).not.toHaveClass('opacity-50')
    expect(screen.getByTestId('column-count-idea')).toHaveTextContent('1')
    expect(
      screen.getByTestId('column-count-production-release'),
    ).toHaveTextContent('3')
  })
})
