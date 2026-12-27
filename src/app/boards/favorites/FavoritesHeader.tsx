import Link from 'next/link'
import { memo } from 'react'

import { PageHeader } from '@/components/Layout/PageHeader'
import { Button } from '@/components/ui/button'
import { ROUTES } from '@/lib/constants/routes'

/** Title of `/boards/favorites`. Rendered by the page and by its skeleton. */
export const FavoritesHeader = memo(function FavoritesHeader() {
  return (
    <PageHeader
      title="Favorite Boards"
      description="Your starred boards for quick access"
      action={
        <Button asChild variant="outline" className="self-start sm:self-auto">
          <Link href={ROUTES.BOARDS}>Back to Boards</Link>
        </Button>
      }
    />
  )
})
