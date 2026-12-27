/**
 * Unit Tests: PresetSelector
 *
 * The preset cards of `/boards/new`. A board with one column shows its cards
 * without a column, so the card of that preset is named No Columns and names
 * no column.
 *
 * @see src/app/boards/new/PresetSelector.tsx
 */

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test, vi } from 'vitest'

import { PresetSelector } from '@/app/boards/new/PresetSelector'

describe('PresetSelector', () => {
  test('offers the eight presets a board can start from, and names no column on the one without columns', () => {
    // Arrange & Act
    render(<PresetSelector value="web-app" onChange={vi.fn()} />)

    // Assert
    const presetCardTitles = screen
      .getAllByRole('radio')
      .map((presetCard) => presetCard.firstElementChild?.textContent)
    expect(presetCardTitles).toEqual([
      'Software Release',
      'Web App',
      'Electron Desktop',
      'CLI Tool',
      'Mobile',
      'macOS',
      'Tiers',
      'No Columns',
    ])
    expect(
      screen.getByRole('radio', { name: /^No Columns/ }),
    ).toHaveAccessibleName('No Columns Cards side by side on the whole board')
  })

  test('marks the current preset as the chosen one', () => {
    // Arrange & Act
    render(<PresetSelector value="web-app" onChange={vi.fn()} />)

    // Assert
    expect(screen.getByRole('radio', { name: /^Web App/ })).toBeChecked()
    expect(screen.getByRole('radio', { name: /^CLI Tool/ })).not.toBeChecked()
  })

  test('hands the preset of a clicked card to the form', async () => {
    // Arrange
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<PresetSelector value="web-app" onChange={onChange} />)

    // Act
    await user.click(screen.getByRole('radio', { name: /^CLI Tool/ }))

    // Assert
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('cli-tool')
  })
})
