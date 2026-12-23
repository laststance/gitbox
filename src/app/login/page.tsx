/**
 * Login Page
 *
 * Sign in with GitHub OAuth
 * - Landing page with "Sign in with GitHub" button
 * - Simple and clean design
 * - Accessibility support (keyboard navigation)
 * - `next` in the address is where the visitor was going; the form carries it on
 */

import type { Metadata } from 'next'
import Link from 'next/link'

import { ClearFailedRefreshAttempts } from '@/app/login/ClearFailedRefreshAttempts'
import { GithubIcon } from '@/components/icons/GithubIcon'
import { signInWithGitHub } from '@/lib/actions/auth'
import { LINK_TEXT_CLASS } from '@/lib/constants/link-text'
import { sanitizeNextPath } from '@/lib/utils/sanitize-next'

export const metadata: Metadata = {
  title: 'Login',
  description: 'Sign in to GitBox with your GitHub account',
}

interface LoginPageProps {
  searchParams: Promise<{ next?: string | string[] }>
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const { next: rawNext } = await searchParams
  const next = sanitizeNextPath(
    typeof rawNext === 'string' ? rawNext : null,
    '',
  )

  return (
    <main className="bg-background flex min-h-screen items-center justify-center">
      <ClearFailedRefreshAttempts />
      <div className="bg-card w-full max-w-md space-y-8 rounded-xl p-8 shadow-lg">
        {/* Logo / Title */}
        <div className="text-center">
          <h1 className="text-foreground text-4xl font-bold">GitBox</h1>
          <p className="text-muted-foreground mt-2 text-sm">
            Manage GitHub repositories in Kanban format
          </p>
        </div>

        {/* Login Form */}
        <div className="mt-8">
          <form action={signInWithGitHub}>
            {next && <input type="hidden" name="next" value={next} />}
            <button
              type="submit"
              className="bg-primary text-primary-foreground hover:bg-primary/90 focus:ring-ring flex w-full items-center justify-center gap-3 rounded-lg px-4 py-3 transition-colors focus:ring-2 focus:ring-offset-2 focus:outline-none"
            >
              <GithubIcon className="h-5 w-5" aria-hidden="true" />
              <span className="font-semibold">Sign in with GitHub</span>
            </button>
          </form>

          {/* Additional Info */}
          <p className="text-muted-foreground mt-4 text-center text-xs">
            By signing in, you agree to our{' '}
            <Link
              href="/terms"
              className={`${LINK_TEXT_CLASS} hover:text-link hover:underline`}
            >
              Terms of Use
            </Link>{' '}
            and{' '}
            <Link
              href="/privacy"
              className={`${LINK_TEXT_CLASS} hover:text-link hover:underline`}
            >
              Privacy Policy
            </Link>
          </p>
        </div>
      </div>
    </main>
  )
}
