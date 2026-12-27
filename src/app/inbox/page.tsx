/**
 * Repository Inbox
 *
 * Every repository of the user on GitHub and the stage each one has.
 * The page waits for the list only. The counts of issues and pull requests
 * are a promise: React sends them in the same response when they are there.
 */

import type { Metadata } from 'next'
import Link from 'next/link'

import { RepositoryInbox } from '@/components/Portfolio/RepositoryInbox'
import { Button } from '@/components/ui/button'
import { ROUTES } from '@/lib/constants/routes'
import { loadPortfolio } from '@/lib/portfolio/load-portfolio'

export const metadata: Metadata = {
  title: 'Repository Inbox',
  description: 'Give every GitHub repository a stage',
}

export default async function InboxPage() {
  const load = await loadPortfolio()
  if (load.status === 'ready') {
    return <RepositoryInbox portfolio={load.portfolio} />
  }

  return (
    <div className="container mx-auto px-4 py-8">
      <h1 className="text-3xl font-bold">Repository Inbox</h1>
      {load.status === 'sign-in-needed' ? (
        <div className="mt-6 space-y-4">
          <p>
            GitBox has no access to your GitHub account any more. Sign in again
            to see your repositories.
          </p>
          <Button asChild>
            <Link href={`${ROUTES.LOGIN}?next=${ROUTES.INBOX}`}>Sign in</Link>
          </Button>
        </div>
      ) : (
        <p className="mt-6">{load.message}</p>
      )}
    </div>
  )
}
