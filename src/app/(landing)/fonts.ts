import localFont from 'next/font/local'

/**
 * Display face for landing `h1`/`h2` only: Source Serif 4, Latin, as Google
 * Fonts serves it (one variable file for every weight).
 *
 * The file is in the repository because `next/font/google` downloads it during
 * `next build`, and a failed download fails the build.
 *
 * Loaded from {@link GitBoxLandingPage} so signed-in layouts do not download it.
 * Headings take `font-[family-name:var(--font-landing-display)]`; body copy
 * stays the system stack on `body`.
 */
export const landingDisplay = localFont({
  src: './source-serif-4/source-serif-4-latin.woff2',
  weight: '600 700',
  display: 'swap',
  variable: '--font-landing-display',
  adjustFontFallback: 'Times New Roman',
})
