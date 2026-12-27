/**
 * Board Preset Definitions
 *
 * Status List preset patterns for board creation.
 * Shared between client (CreateBoardForm) and server (board creation).
 *
 * @example
 * import { BOARD_PRESETS, DEFAULT_PRESET_ID } from '@/lib/constants/board-presets'
 *
 * // Get the default preset
 * const preset = BOARD_PRESETS[DEFAULT_PRESET_ID]
 * // => { id: 'web-app', label: 'Web App', columns: [...] }
 */

/** Single column definition within a preset */
export interface PresetColumn {
  /** Column display name */
  name: string
  /** Column header color (hex) */
  color: string
}

/** Board preset definition */
export interface BoardPreset {
  /** Unique identifier (kebab-case) */
  id: string
  /** Display name shown on the radio card */
  label: string
  /** Short description for context */
  description: string
  /** Columns this preset creates */
  columns: readonly PresetColumn[]
}

/**
 * The presets a user can pick, in the order of their cards on `/boards/new`
 * ({@link PresetSelector}), and every preset {@link createBoard} accepts:
 * {@link presetIdSchema} validates against this list.
 *
 * `single-column` is also what {@link MoveToAnotherBoardDialog} creates when
 * the user makes the destination board inside the dialog: a board that only
 * has to hold cards. A board with one column shows no column at all
 * ({@link CardGrid}).
 */
export const PRESET_IDS = [
  'software-release',
  'web-app',
  'electron-desktop',
  'cli-tool',
  'mobile',
  'macos',
  'tiers',
  'single-column',
] as const

/** Any preset {@link createBoard} accepts. */
export type PresetId = (typeof PRESET_IDS)[number]

export const DEFAULT_PRESET_ID: PresetId = 'web-app'

/** Column definitions of every preset, keyed by id. */
export const BOARD_PRESETS: Record<PresetId, BoardPreset> = {
  'software-release': {
    id: 'software-release',
    label: 'Software Release',
    description: 'Track repos through release lifecycle',
    columns: [
      { name: 'Pending', color: '#8B7355' },
      { name: 'Planning', color: '#6B8E23' },
      { name: 'Focus Development', color: '#CD853F' },
      { name: 'MVP Release', color: '#4682B4' },
      { name: 'Production Release', color: '#556B2F' },
    ],
  },
  'web-app': {
    id: 'web-app',
    label: 'Web App',
    description: 'Categorize web application repos',
    columns: [
      { name: 'Frontend', color: '#3B82F6' },
      { name: 'Backend', color: '#10B981' },
      { name: 'Fullstack', color: '#8B5CF6' },
      { name: 'Library', color: '#F59E0B' },
      { name: 'Infrastructure', color: '#6366F1' },
    ],
  },
  'electron-desktop': {
    id: 'electron-desktop',
    label: 'Electron Desktop',
    description: 'Organize Electron ecosystem repos',
    columns: [
      { name: 'Main App', color: '#2563EB' },
      { name: 'Plugin', color: '#7C3AED' },
      { name: 'Theme', color: '#EC4899' },
      { name: 'Utility', color: '#14B8A6' },
      { name: 'Build Tool', color: '#F97316' },
    ],
  },
  'cli-tool': {
    id: 'cli-tool',
    label: 'CLI Tool',
    description: 'Manage command-line tool repos',
    columns: [
      { name: 'Command', color: '#059669' },
      { name: 'Framework', color: '#4F46E5' },
      { name: 'Generator', color: '#D97706' },
      { name: 'Linter', color: '#DC2626' },
      { name: 'Config', color: '#6B7280' },
    ],
  },
  mobile: {
    id: 'mobile',
    label: 'Mobile',
    description: 'iOS, Android, and cross-platform repos',
    columns: [
      { name: 'iOS', color: '#3B82F6' },
      { name: 'Android', color: '#22C55E' },
      { name: 'Cross-Platform', color: '#A855F7' },
      { name: 'Backend', color: '#EF4444' },
      { name: 'Library', color: '#F59E0B' },
    ],
  },
  macos: {
    id: 'macos',
    label: 'macOS',
    description: 'macOS native application repos',
    columns: [
      { name: 'Native App', color: '#0EA5E9' },
      { name: 'Menu Bar', color: '#8B5CF6' },
      { name: 'Widget', color: '#F43F5E' },
      { name: 'Utility', color: '#14B8A6' },
      { name: 'System Extension', color: '#64748B' },
    ],
  },
  tiers: {
    id: 'tiers',
    label: 'Tiers',
    description: 'Rank repos by importance',
    columns: [
      { name: 'Tier 1', color: '#DC2626' },
      { name: 'Tier 2', color: '#F59E0B' },
      { name: 'Tier 3', color: '#3B82F6' },
      { name: 'Tier 4', color: '#6B7280' },
    ],
  },
  'single-column': {
    id: 'single-column',
    label: 'No Columns',
    description: 'Cards side by side on the whole board',
    // Name and color of the column the migration of issue #213 gave the
    // board it created, so a board made in the move dialog looks the same
    columns: [{ name: 'Repositories', color: '#6B7280' }],
  },
} as const
