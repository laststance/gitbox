import localFont from 'next/font/local'

/**
 * Display face for landing `h1`/`h2` only: Mona Sans, Latin, as Google Fonts
 * serves it. The file holds weight 600 alone, so a heading takes
 * `font-semibold`; another weight needs its own file.
 *
 * The file is in the repository because `next/font/google` downloads it during
 * `next build`, and a failed download fails the build.
 *
 * Loaded from {@link GitBoxLandingPage} so signed-in layouts do not download it.
 * Headings take `font-[family-name:var(--font-landing-display)]`; body copy
 * stays the system stack on `body`.
 */
export const landingDisplay = localFont({
  src: './mona-sans/mona-sans-latin-600.woff2',
  weight: '600',
  display: 'swap',
  variable: '--font-landing-display',
  adjustFontFallback: 'Arial',
})
