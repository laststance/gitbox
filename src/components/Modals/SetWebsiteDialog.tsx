/**
 * Set Website Dialog
 *
 * Sets which address the title of a repository's card opens. A card opens it
 * with "Set Website" of its menu. The address is saved as a link of the type
 * Website, so the note dialog lists the same one.
 *
 * Most repositories need no setting: without a saved website the title opens
 * the one given on GitHub, and without that the GitHub page. The line above
 * the field says which.
 */

'use client'

import { memo, useRef, useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import { match } from 'ts-pattern'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { FormError } from '@/components/ui/form-error'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useCardDialogFocusReturn } from '@/hooks/board/useCardDialogFocusReturn'
import type { WebsiteSaveOutcome } from '@/hooks/board/useWebsiteLinks'
import { NO_AUTOFILL_PROPS } from '@/lib/constants/no-autofill'
import { OUTCOME_UNKNOWN_TEXT_CLASS } from '@/lib/constants/outcome-unknown'
import { COARSE_HIT_TARGET_CLASS } from '@/lib/constants/touch-target'
import { areSameWebsites } from '@/lib/portfolio/find-website-url'
import type { RepoCardId } from '@/lib/types/brands'
import { cn } from '@/lib/utils'
import { pendingButtonLabel } from '@/lib/utils/pending-button-label'
import { reloadPage } from '@/lib/utils/reload-page'
import { replaceFirst } from '@/lib/utils/replace-first'
import { showAddress } from '@/lib/utils/show-address'
import { websiteSchema } from '@/lib/validations/project-info'

/** Ids of the field and of the texts it is described by. */
const WEBSITE_ID = 'set-website'
const WEBSITE_HINT_ID = `${WEBSITE_ID}-hint`
const WEBSITE_ERROR_ID = `${WEBSITE_ID}-error`
const UNCONFIRMED_ID = `${WEBSITE_ID}-unconfirmed`

interface SetWebsiteDialogProps {
  /** Card the dialog was opened from; it takes the focus on close */
  cardId: RepoCardId
  /**
   * `owner/name`. Read when the dialog opens and kept: a fetch can take the
   * card off the board while the dialog is open
   */
  repository: string
  /** `false` once a fetch took the card off the board: Save may be refused */
  isCardOnBoard: boolean
  /** The saved websites as the board has them now. The title opens the first */
  websites: string[]
  /** The website given on GitHub, `null` when the card has none */
  homepage: string | null
  /**
   * Saves what was typed in place of the first of the websites the board
   * shows, and resolves what became of it
   */
  onSave: (
    shownWebsites: string[],
    website: string,
  ) => Promise<WebsiteSaveOutcome>
  onClose: () => void
}

/**
 * Dialog with one field, the website of a repository.
 *
 * It has no `open` prop. {@link KanbanBoard} renders it while a website is
 * being set and removes it afterwards, so each opening starts from the website
 * the card has then. What was typed is not lost by accident: while it is not
 * saved, Escape and a press outside leave the dialog open.
 *
 * @example
 * {cardId && (
 *   <SetWebsiteDialog
 *     cardId={cardId}
 *     repository="laststance/pandabrew"
 *     isCardOnBoard
 *     websites={websiteLinks[cardId] ?? []}
 *     homepage="https://pandabrew.laststance.io/"
 *     onSave={(shownWebsites, website) => saveWebsite(cardId, shownWebsites, website)}
 *     onClose={() => setCardId(null)}
 *   />
 * )}
 */
export const SetWebsiteDialog = memo(function SetWebsiteDialog({
  cardId,
  repository: repositoryAtOpening,
  isCardOnBoard,
  websites,
  homepage,
  onSave,
  onClose,
}: SetWebsiteDialogProps) {
  const [repository] = useState(repositoryAtOpening)
  const currentWebsite = websites[0] ?? null
  const [openedWebsite] = useState(currentWebsite)
  const [typedText, setTypedText] = useState(openedWebsite ?? '')
  const [error, setError] = useState<string>()
  const [isPending, setIsPending] = useState(false)
  // What the saved websites are once a save without an answer was stored. It
  // is the last one of this dialog: nobody knows which website a second Save
  // would replace or remove, and one field is typed again quickly
  const [websitesWhenStored, setWebsitesWhenStored] = useState<string[] | null>(
    null,
  )
  // Why the last save was refused, until the board has the other website
  const [changedMessage, setChangedMessage] = useState<string>()
  const { rememberCardMayLeave, handleCloseAutoFocus } =
    useCardDialogFocusReturn(cardId)
  const fieldRef = useRef<HTMLInputElement>(null)
  const saveButtonRef = useRef<HTMLButtonElement>(null)
  const reloadButtonRef = useRef<HTMLButtonElement>(null)

  const isUnconfirmed = websitesWhenStored !== null
  const isDisabled = isPending || isUnconfirmed

  /** Stops Escape and a press outside while closing would lose something. */
  const keepOpenOverChanges = (event: Event): void => {
    const hasUnsavedText = typedText.trim() !== (openedWebsite ?? '')
    if (isPending || (hasUnsavedText && !isUnconfirmed)) event.preventDefault()
  }

  const handleSubmit = async (
    event: FormEvent<HTMLFormElement>,
  ): Promise<void> => {
    event.preventDefault()

    const typed = websiteSchema.safeParse(typedText)
    if (!typed.success) {
      setError(typed.error.issues[0]?.message)
      fieldRef.current?.focus()
      return
    }
    // Nothing to save, also when another tab saved the same address
    if (typed.data === currentWebsite) {
      onClose()
      return
    }

    // A refused save has the board fetched, which can take the card away
    rememberCardMayLeave()
    setError(undefined)
    setChangedMessage(undefined)
    setIsPending(true)
    const outcome = await onSave(websites, typedText)

    // The controls were disabled and lost the focus. flushSync: what takes it
    // is on the page, and enabled, once this returns
    match(outcome)
      .with({ status: 'stored' }, () => onClose())
      .with({ status: 'changed' }, ({ message }) => {
        flushSync(() => {
          setIsPending(false)
          setChangedMessage(message)
        })
        saveButtonRef.current?.focus()
      })
      .with({ status: 'refused' }, ({ message }) => {
        flushSync(() => {
          setIsPending(false)
          setError(message)
        })
        fieldRef.current?.focus()
      })
      .with({ status: 'unconfirmed' }, () => {
        // A reload is the next step: it shows what was saved
        flushSync(() => {
          setIsPending(false)
          setWebsitesWhenStored(replaceFirst(websites, typed.data))
        })
        reloadButtonRef.current?.focus()
      })
      .exhaustive()
  }

  // The board was fetched, and has what the save without an answer sent
  const isSentWebsiteStored =
    isUnconfirmed && areSameWebsites(websitesWhenStored, websites)
  const news = describeNews({
    isCardOnBoard,
    isUnconfirmed,
    isSentWebsiteStored,
    openedWebsite,
    currentWebsite,
    isFieldEmpty: typedText.trim() === '',
    changedMessage,
  })

  return (
    <Dialog
      open
      // Cancel and Close end here too; neither closes while a save runs
      onOpenChange={(isOpen) => !isOpen && !isPending && onClose()}
    >
      <DialogContent
        className="sm:max-w-md"
        isCloseDisabled={isPending}
        onEscapeKeyDown={keepOpenOverChanges}
        onInteractOutside={keepOpenOverChanges}
        onCloseAutoFocus={handleCloseAutoFocus}
      >
        <DialogHeader>
          <DialogTitle>Set Website</DialogTitle>
          <DialogDescription>
            The title of{' '}
            <span className="text-foreground font-medium">{repository}</span>{' '}
            opens this address.
          </DialogDescription>
        </DialogHeader>

        {/* On the page from the start, so a screen reader hears it change.
            sr-only while it is empty: it takes no room in the dialog */}
        <div
          role="status"
          className={news ? 'text-warning text-sm' : 'sr-only'}
        >
          {news}
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor={WEBSITE_ID}>Website</Label>
            <p id={WEBSITE_HINT_ID} className="text-muted-foreground text-xs">
              {describeEmptyField(websites[1], homepage)}
            </p>
            <Input
              ref={fieldRef}
              id={WEBSITE_ID}
              type="url"
              value={typedText}
              placeholder={homepage ?? 'https://example.com'}
              onChange={(event) => {
                setTypedText(event.target.value)
                setError(undefined)
              }}
              disabled={isDisabled}
              aria-invalid={Boolean(error)}
              aria-describedby={
                error
                  ? `${WEBSITE_HINT_ID} ${WEBSITE_ERROR_ID}`
                  : WEBSITE_HINT_ID
              }
              {...NO_AUTOFILL_PROPS}
            />
            <FormError id={WEBSITE_ERROR_ID} message={error} />
          </div>

          {isUnconfirmed && !isSentWebsiteStored && (
            <div className="space-y-2">
              <p
                id={UNCONFIRMED_ID}
                role="alert"
                className={cn(OUTCOME_UNKNOWN_TEXT_CLASS, 'text-sm')}
              >
                Could not confirm that the website was saved. Reload the page to
                see what was saved.
              </p>
              <Button
                ref={reloadButtonRef}
                type="button"
                variant="outline"
                size="sm"
                className={COARSE_HIT_TARGET_CLASS}
                aria-describedby={UNCONFIRMED_ID}
                onClick={reloadPage}
              >
                Reload page
              </Button>
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button ref={saveButtonRef} type="submit" disabled={isDisabled}>
              {pendingButtonLabel(isPending, 'Save', 'Saving…')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
})

/**
 * Where the title leads once the field is saved empty: the next saved website,
 * else the one on GitHub, else the GitHub page.
 *
 * @param nextWebsite - The second link of the type Website, if there is one.
 * @param homepage - The website given on GitHub, `null` when the card has none.
 * @example
 * describeEmptyField(undefined, 'https://pandabrew.laststance.io/')
 * // => 'Leave empty to use the website on GitHub: pandabrew.laststance.io'
 */
function describeEmptyField(
  nextWebsite: string | undefined,
  homepage: string | null,
): string {
  if (nextWebsite) {
    return `Leave empty to use the next Website link: ${showAddress(nextWebsite)}`
  }
  return homepage
    ? `Leave empty to use the website on GitHub: ${showAddress(homepage)}`
    : 'Leave empty to open the GitHub page. Refresh from GitHub looks for a website there.'
}

/**
 * What happened to the card or its website since the dialog opened, `null`
 * when nothing did.
 */
function describeNews(since: {
  isCardOnBoard: boolean
  isUnconfirmed: boolean
  isSentWebsiteStored: boolean
  openedWebsite: string | null
  currentWebsite: string | null
  isFieldEmpty: boolean
  changedMessage: string | undefined
}): string | null {
  const { currentWebsite } = since
  if (!since.isCardOnBoard && !since.isUnconfirmed) {
    return 'The card left this board while this dialog was open. Save may be refused.'
  }
  if (since.isSentWebsiteStored) {
    return 'The website is saved now. You can close this dialog.'
  }
  // Nothing more is saved from here, and the message about it is below
  if (since.isUnconfirmed) return null
  if (currentWebsite !== since.openedWebsite) {
    return currentWebsite
      ? `The website was changed while this dialog was open. It is ${showAddress(currentWebsite)} now. Save ${since.isFieldEmpty ? 'removes' : 'replaces'} it.`
      : 'The website was removed while this dialog was open. Save sets the one below.'
  }
  return since.changedMessage ?? null
}
