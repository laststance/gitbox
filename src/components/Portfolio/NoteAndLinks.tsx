'use client'

import { Pencil } from 'lucide-react'
import { memo } from 'react'

import { Button } from '@/components/ui/button'
import { findPresetByValue } from '@/lib/constants/link-presets'
import type { PortfolioRepository } from '@/lib/portfolio/model'
import { SERVICE_GROUPS, toServiceGroup } from '@/lib/portfolio/service-groups'

import { AddButton } from './AddButton'
import { OutsideLink, PanelSection } from './RepositoryDetailsPanel'
import type { CustomLinkType } from './useRepositoryNote'

interface NoteAndLinksProps {
  repository: PortfolioRepository
  /** The link types the user made, for their labels. */
  customLinkTypes: readonly CustomLinkType[]
  /** Opens the note dialog. Gets the pressed button, which takes the focus back. */
  onEdit: (opener: HTMLElement) => void
}

/**
 * The services behind a repository, grouped by what they are for, and its
 * note, with the way to change both.
 *
 * Stands in {@link RepositoryDetailsPanel} in place of the links and the note
 * to read. `data-edit-note` marks the button that is there whatever the note
 * and the links are. Rendered by {@link ProjectCockpit}.
 *
 * @example
 * <NoteAndLinks repository={repository} customLinkTypes={[]} onEdit={openNote} />
 */
export const NoteAndLinks = memo(function NoteAndLinks({
  repository: { links, note },
  customLinkTypes,
  onEdit,
}: NoteAndLinksProps) {
  return (
    <PanelSection title="Note & links">
      <Button
        variant="outline"
        size="sm"
        data-edit-note
        className="pointer-coarse:h-11"
        onClick={(event) => onEdit(event.currentTarget)}
      >
        <Pencil aria-hidden />
        Edit Note &amp; Links
      </Button>

      <dl className="divide-y text-sm">
        {SERVICE_GROUPS.map((group) => {
          const groupLinks = links.filter(
            ({ type }) => toServiceGroup(type) === group,
          )
          return (
            <div
              key={group}
              className="grid grid-cols-[6rem_minmax(0,1fr)] items-baseline gap-x-3 py-2"
            >
              <dt className="text-muted-foreground">{group}</dt>
              <dd className="flex flex-wrap gap-x-4 gap-y-1">
                {groupLinks.map(({ type, url }, index) => (
                  // The same link can be saved twice
                  <OutsideLink key={`${index} ${url}`} href={url}>
                    <span className="min-w-0 wrap-anywhere">
                      {readLinkTypeLabel(type, customLinkTypes)} ·{' '}
                      {new URL(url).host}
                    </span>
                  </OutsideLink>
                ))}
                {groupLinks.length === 0 && (
                  <AddButton onClick={(event) => onEdit(event.currentTarget)}>
                    Add link<span className="sr-only"> for {group}</span>
                  </AddButton>
                )}
              </dd>
            </div>
          )
        })}
      </dl>

      <div className="space-y-1 text-sm">
        <h4 className="text-muted-foreground">Note</h4>
        {note ? (
          <p className="wrap-anywhere whitespace-pre-wrap">{note}</p>
        ) : (
          <p>No note yet.</p>
        )}
      </div>
    </PanelSection>
  )
})

/** The label of a built-in type, else of one the user made, else the stored type. */
function readLinkTypeLabel(
  linkType: string,
  customLinkTypes: readonly CustomLinkType[],
): string {
  return (
    findPresetByValue(linkType)?.label ??
    customLinkTypes.find(({ value }) => value === linkType)?.label ??
    linkType
  )
}
