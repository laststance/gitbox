/**
 * Account Client Component
 *
 * Client component for account management UI
 * - Profile section (avatar, username, linked since)
 * - Account Data section (boards, cards counts)
 * - Connected Agents section (AI agents, Disconnect)
 * - Danger Zone section (account deletion)
 */

'use client'

import { LayoutDashboard, FileText, LogOut } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { memo, useCallback, useState, useTransition } from 'react'

import { GithubIcon } from '@/components/icons/GithubIcon'
import { LocalDate } from '@/components/LocalDate'
import { DeleteAccountDialog } from '@/components/Modals/DeleteAccountDialog'
import { Button } from '@/components/ui/button'
import { signOut } from '@/lib/actions/auth'
import { forgetAccountOnThisBrowser } from '@/lib/redux/forget-account-on-this-browser'
import { store } from '@/lib/redux/store'
import { areServerRenderedPropsEqual } from '@/lib/utils/are-server-rendered-props-equal'

import { ConnectedAgents } from './ConnectedAgents'
import type { ConnectedAgent } from './load-connected-agents'
import type { AccountData, UserProfile } from './page'

interface AccountClientProps {
  userProfile: UserProfile
  accountData: AccountData
  /** `null` when the list could not be read. */
  connectedAgents: ConnectedAgent[] | null
}

export const AccountClient = memo(function AccountClient({
  userProfile,
  accountData,
  connectedAgents,
}: AccountClientProps) {
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [isSigningOut, startSignOutTransition] = useTransition()

  const handleSignOut = useCallback(() => {
    startSignOutTransition(async () => {
      // The write lands before the redirect, which would cancel a save still waiting
      await forgetAccountOnThisBrowser(store)
      await signOut()
    })
  }, [])

  const handleOpenDeleteDialog = useCallback(() => {
    setIsDeleteDialogOpen(true)
  }, [])

  const handleCloseDeleteDialog = useCallback(() => {
    setIsDeleteDialogOpen(false)
  }, [])

  return (
    <div className="container mx-auto max-w-2xl px-4 py-8">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-foreground text-3xl font-bold">Account</h1>
        <p className="text-muted-foreground mt-2">
          Manage your account settings and data
        </p>
      </div>

      <div className="space-y-8">
        <section className="space-y-4">
          <div className="space-y-1.5">
            <h2 className="flex items-center gap-2 text-2xl leading-none font-semibold tracking-tight">
              <GithubIcon className="h-5 w-5" />
              Profile
            </h2>
            <p className="text-muted-foreground text-sm">
              Your GitHub account information
            </p>
          </div>
          <div className="flex items-center gap-4">
            {userProfile.userAvatar ? (
              <Image
                src={userProfile.userAvatar}
                alt={userProfile.userName}
                width={64}
                height={64}
                className="h-16 w-16 rounded-full"
              />
            ) : (
              <div className="bg-muted flex h-16 w-16 items-center justify-center rounded-full">
                <GithubIcon className="text-muted-foreground h-8 w-8" />
              </div>
            )}
            <div>
              <p className="text-lg font-semibold">@{userProfile.userName}</p>
              <p className="text-muted-foreground text-sm">
                Connected via GitHub
              </p>
            </div>
          </div>
          <div className="border-t pt-4">
            <p className="text-muted-foreground text-sm">
              Linked since{' '}
              <LocalDate isoDate={userProfile.linkedSince} dateStyle="long" />
            </p>
          </div>
        </section>

        <section className="space-y-4">
          <div className="space-y-1.5">
            <h2 className="text-2xl leading-none font-semibold tracking-tight">
              Account Data
            </h2>
            <p className="text-muted-foreground text-sm">
              {accountData.boardsCount === null ||
              accountData.cardsCount === null
                ? 'Could not load the numbers. Reload the page to try again.'
                : 'Summary of your GitBox data'}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div
              className="flex flex-col items-start gap-1"
              data-testid="account-stat-boards"
            >
              <LayoutDashboard className="text-muted-foreground h-6 w-6" />
              <span className="text-2xl font-bold">
                {accountData.boardsCount ?? '–'}
              </span>
              <span className="text-muted-foreground min-h-[2lh] text-sm leading-5">
                Boards
              </span>
            </div>
            <div
              className="flex flex-col items-start gap-1"
              data-testid="account-stat-cards"
            >
              <FileText className="text-muted-foreground h-6 w-6" />
              <span className="text-2xl font-bold">
                {accountData.cardsCount ?? '–'}
              </span>
              <span className="text-muted-foreground min-h-[2lh] text-sm leading-5">
                Repository Cards
              </span>
            </div>
          </div>
        </section>

        <ConnectedAgents agents={connectedAgents} />

        <section className="border-destructive space-y-4 border-t pt-6">
          <div className="space-y-1.5">
            <h2 className="text-destructive text-2xl leading-none font-semibold tracking-tight">
              Danger Zone
            </h2>
            <p className="text-muted-foreground text-sm">
              Irreversible actions that affect your account
            </p>
          </div>
          <div className="border-destructive/20 bg-destructive/5 rounded-lg border p-4">
            <p className="text-muted-foreground text-sm">
              Deleting your account will permanently remove all your boards,
              cards, notes, links, comments, and settings. This action cannot be
              undone.
            </p>
            <p className="text-foreground mt-2 text-sm font-medium">
              Your GitHub repositories will NOT be affected.
            </p>
          </div>
          <Button
            variant="destructive"
            onClick={handleOpenDeleteDialog}
            data-testid="delete-account-button"
          >
            Delete Account
          </Button>
        </section>

        {/* Actions */}
        <div className="flex justify-between pt-4">
          {/* One link that looks like a button: a button inside a link is
              two stops for the Tab key that do the same thing */}
          <Button asChild variant="outline">
            <Link href="/boards">Back to Boards</Link>
          </Button>
          <Button
            variant="ghost"
            onClick={handleSignOut}
            disabled={isSigningOut}
            className="gap-2"
          >
            <LogOut className="h-4 w-4" />
            {isSigningOut ? 'Signing out…' : 'Sign Out'}
          </Button>
        </div>
      </div>

      {/* Delete Account Dialog */}
      <DeleteAccountDialog
        isOpen={isDeleteDialogOpen}
        onClose={handleCloseDeleteDialog}
      />
    </div>
  )
}, areServerRenderedPropsEqual)
