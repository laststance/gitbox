/**
 * Privacy Policy Page
 *
 * GDPR-compliant privacy policy for GitBox
 * - Personal project with GitHub OAuth
 * - Minimal data collection
 */

import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description: 'Privacy Policy for GitBox application',
}

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-linear-to-br from-gray-50 to-gray-100 px-4 py-12 dark:from-gray-900 dark:to-gray-800">
      <article className="bg-card mx-auto max-w-3xl rounded-xl p-8 shadow-lg">
        <header className="mb-8">
          <Link
            href="/login"
            className="text-muted-foreground hover:text-foreground text-sm"
          >
            ← Back to Login
          </Link>
          <h1 className="text-foreground mt-4 text-3xl font-bold">
            Privacy Policy
          </h1>
          <p className="text-muted-foreground mt-2 text-sm">
            Last updated: December 28, 2026
          </p>
        </header>

        <div className="prose prose-gray dark:prose-invert max-w-none">
          <section className="mb-8">
            <h2 className="mb-4 text-xl font-semibold text-gray-900 dark:text-white">
              1. Introduction
            </h2>
            <p className="mb-4 text-gray-600 dark:text-gray-300">
              GitBox (&quot;we&quot;, &quot;our&quot;, or &quot;us&quot;) is a
              personal project that helps you organize GitHub repositories in
              Kanban format. This Privacy Policy explains how we collect, use,
              and protect your information.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="mb-4 text-xl font-semibold text-gray-900 dark:text-white">
              2. Data We Collect
            </h2>
            <p className="mb-4 text-gray-600 dark:text-gray-300">
              We collect minimal data necessary to provide our service:
            </p>
            <ul className="list-disc space-y-2 pl-6 text-gray-600 dark:text-gray-300">
              <li>
                <strong>GitHub Profile Information:</strong> Username, email,
                and avatar URL (provided via GitHub OAuth)
              </li>
              <li>
                <strong>GitHub Repository Data:</strong> Names and metadata
                (description, language, stars, topics, visibility) of the
                repositories you add to boards, private ones included. We read
                the list of all repositories your GitHub account can access to
                show it to you, and keep a temporary copy so that pages load
                faster
              </li>
              <li>
                <strong>Repository Inbox:</strong> The stage, priority and next
                action you give a repository, stored with its GitHub id, private
                repositories included. Nothing is written to GitHub
              </li>
              <li>
                <strong>User-Generated Content:</strong> Board names, notes, and
                project information you create
              </li>
            </ul>
          </section>

          <section className="mb-8">
            <h2 className="mb-4 text-xl font-semibold text-gray-900 dark:text-white">
              3. How We Use Your Data
            </h2>
            <ul className="list-disc space-y-2 pl-6 text-gray-600 dark:text-gray-300">
              <li>To authenticate you via GitHub OAuth</li>
              <li>To display and manage your Kanban boards</li>
              <li>To save your preferences and settings</li>
            </ul>
            <p className="mt-4 text-gray-600 dark:text-gray-300">
              We do <strong>not</strong> sell your data, use it for advertising,
              or share it with third parties for marketing purposes.
            </p>
            <p className="mt-4 text-gray-600 dark:text-gray-300">
              If you connect an AI agent, it can read and change your boards,
              notes, links and plans until you disconnect it on your account
              page. What the agent does with this data is up to its provider.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="mb-4 text-xl font-semibold text-gray-900 dark:text-white">
              4. Data Storage
            </h2>
            <p className="mb-4 text-gray-600 dark:text-gray-300">
              Your data is stored securely using:
            </p>
            <ul className="list-disc space-y-2 pl-6 text-gray-600 dark:text-gray-300">
              <li>
                <strong>Supabase:</strong> For database storage and
                authentication (
                <a
                  href="https://supabase.com/privacy"
                  className="text-blue-600 hover:underline dark:text-blue-400"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Supabase Privacy Policy
                </a>
                )
              </li>
              <li>
                <strong>Vercel:</strong> For application hosting and for
                counting page views, without search texts and names of
                repositories (
                <a
                  href="https://vercel.com/legal/privacy-policy"
                  className="text-blue-600 hover:underline dark:text-blue-400"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Vercel Privacy Policy
                </a>
                )
              </li>
              <li>
                <strong>Sentry:</strong> For error and performance reports. We
                take search texts and the names of your repositories out of page
                addresses before a report is sent (
                <a
                  href="https://sentry.io/privacy/"
                  className="text-blue-600 hover:underline dark:text-blue-400"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Sentry Privacy Policy
                </a>
                )
              </li>
              <li>
                <strong>Local Storage:</strong> For preferences like theme
                settings (stored in your browser)
              </li>
            </ul>
          </section>

          <section className="mb-8">
            <h2 className="mb-4 text-xl font-semibold text-gray-900 dark:text-white">
              5. Your Rights (GDPR)
            </h2>
            <p className="mb-4 text-gray-600 dark:text-gray-300">
              Under GDPR, you have the following rights:
            </p>
            <ul className="list-disc space-y-2 pl-6 text-gray-600 dark:text-gray-300">
              <li>
                <strong>Right to Access:</strong> Request a copy of your data
              </li>
              <li>
                <strong>Right to Rectification:</strong> Correct inaccurate data
              </li>
              <li>
                <strong>Right to Erasure:</strong> Delete your account and all
                associated data on your account page (your name in the sidebar)
                → Delete Account
              </li>
              <li>
                <strong>Right to Data Portability:</strong> Export your data
              </li>
              <li>
                <strong>Right to Object:</strong> Object to data processing
              </li>
            </ul>
          </section>

          <section className="mb-8">
            <h2 className="mb-4 text-xl font-semibold text-gray-900 dark:text-white">
              6. Cookies
            </h2>
            <p className="text-gray-600 dark:text-gray-300">
              We use essential cookies only for authentication. We do not use
              tracking cookies or analytics that require consent.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="mb-4 text-xl font-semibold text-gray-900 dark:text-white">
              7. Contact
            </h2>
            <p className="text-gray-600 dark:text-gray-300">
              For privacy-related inquiries, please open an issue on our{' '}
              <a
                href="https://github.com/laststance/gitbox/issues"
                className="text-blue-600 hover:underline dark:text-blue-400"
                target="_blank"
                rel="noopener noreferrer"
              >
                GitHub repository
              </a>
              .
            </p>
          </section>

          <section>
            <h2 className="mb-4 text-xl font-semibold text-gray-900 dark:text-white">
              8. Changes to This Policy
            </h2>
            <p className="text-gray-600 dark:text-gray-300">
              We may update this Privacy Policy from time to time. We will
              notify you of any changes by posting the new Privacy Policy on
              this page and updating the &quot;Last updated&quot; date.
            </p>
          </section>
        </div>

        <footer className="border-border mt-8 border-t pt-8">
          <Link
            href="/terms"
            className="text-blue-600 hover:underline dark:text-blue-400"
          >
            View Terms of Use →
          </Link>
        </footer>
      </article>
    </main>
  )
}
