/**
 * Account Page
 *
 * User account management page
 * - Profile information
 * - Account data summary (boards, cards)
 * - Connected AI agents
 * - Danger zone (account deletion)
 */

import * as Sentry from '@sentry/nextjs'
import type { Metadata } from 'next'

import { requireUser } from '@/lib/auth/require-user'
import { BOARD_OF_CARD_RELATION } from '@/lib/constants/board-bundle'
import { toUserId, type UserId } from '@/lib/types/brands'
import type { ISOTimestamp } from '@/lib/types/domain-primitives'

import { AccountClient } from './AccountClient'
import { loadConnectedAgents } from './load-connected-agents'

export const metadata: Metadata = {
  title: 'Account',
  description: 'Manage your GitBox account settings',
}

export interface AccountData {
  /** `null` when the number could not be read. */
  boardsCount: number | null
  cardsCount: number | null
}

export interface UserProfile {
  id: UserId
  userName: string
  userAvatar?: string
  linkedSince: ISOTimestamp
}

export default async function AccountPage() {
  const { supabase, user } = await requireUser()

  // Fetch account data counts and the agents in parallel
  const [boardsResult, cardsResult, connectedAgents] = await Promise.all([
    supabase
      .from('board')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id),
    supabase
      .from('repocard')
      .select(`id, ${BOARD_OF_CARD_RELATION}!inner()`, {
        count: 'exact',
        head: true,
      })
      .eq('board.user_id', user.id),
    loadConnectedAgents(supabase),
  ])

  // The page stays: its other parts sign out, disconnect an agent and delete
  // the account
  for (const { error } of [boardsResult, cardsResult]) {
    if (error) {
      Sentry.captureException(error, {
        extra: { context: 'Count boards and cards', userId: user.id },
      })
    }
  }

  const accountData: AccountData = {
    boardsCount: boardsResult.count,
    cardsCount: cardsResult.count,
  }

  const userProfile: UserProfile = {
    id: toUserId(user.id),
    userName:
      user.user_metadata?.user_name ||
      user.user_metadata?.preferred_username ||
      user.email ||
      'User',
    userAvatar: user.user_metadata?.avatar_url,
    linkedSince: user.created_at,
  }

  return (
    <AccountClient
      userProfile={userProfile}
      accountData={accountData}
      connectedAgents={connectedAgents}
    />
  )
}
