'use client'

import { memo, useState, type FormEvent, type Ref } from 'react'

import { Button } from '@/components/ui/button'
import { FormError } from '@/components/ui/form-error'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { NEAR_LIMIT_COUNTER_TEXT_CLASS } from '@/lib/constants/character-counter'
import {
  NEXT_ACTION_MAX_LENGTH,
  priorities,
  type PortfolioEntry,
} from '@/lib/portfolio/model'
import { cn } from '@/lib/utils'

/** Ids of the fields; their labels and messages point to them. */
export const NEXT_ACTION_ID = 'portfolio-next-action'
const COUNTER_ID = `${NEXT_ACTION_ID}-counter`
const ERROR_ID = `${NEXT_ACTION_ID}-error`
const PRIORITY_ID = 'portfolio-priority'

/** The counter turns to the warning color at this share of the limit. */
const NEAR_LIMIT = Math.floor(NEXT_ACTION_MAX_LENGTH * 0.9)

/** What the form edits. */
export type NextActionDraft = Pick<PortfolioEntry, 'nextAction' | 'priority'>

interface NextActionFormProps {
  /** The field of the next action, so the focus can be put into it. */
  nextActionRef: Ref<HTMLTextAreaElement>
  /** The fields as typed and chosen. */
  draft: NextActionDraft
  /** Whether the fields are stored, said beside Save. `''` when they are. */
  saveStatus: '' | 'Not saved yet' | 'Saving…'
  onDraftChange: (draft: NextActionDraft) => void
  /** Called with Save, unless the next action is too long. */
  onSave: () => void
}

/**
 * The next action and the priority of a repository.
 *
 * {@link RepositoryDetailsPanel} holds the draft, because it has to ask
 * before it closes over an unsaved one.
 *
 * @example
 * <NextActionForm nextActionRef={ref} draft={draft} saveStatus="Not saved yet" onDraftChange={setDraft} onSave={save} />
 */
export const NextActionForm = memo(function NextActionForm({
  nextActionRef,
  draft,
  saveStatus,
  onDraftChange,
  onSave,
}: NextActionFormProps) {
  const [wasSaveTried, setWasSaveTried] = useState(false)
  const characterCount = draft.nextAction.trim().length
  const isTooLong = characterCount > NEXT_ACTION_MAX_LENGTH
  // Named on Save, and until it is right
  const error =
    wasSaveTried && isTooLong
      ? `The next action must be ${NEXT_ACTION_MAX_LENGTH} characters or less.`
      : null

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    setWasSaveTried(true)
    if (!isTooLong) onSave()
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <div className="space-y-2">
        {/* block: a label is inline, and no margin holds its field off it */}
        <Label htmlFor={NEXT_ACTION_ID} className="block">
          Next action
        </Label>
        {/* No maxLength: it would cut a pasted text without a word */}
        <Textarea
          ref={nextActionRef}
          id={NEXT_ACTION_ID}
          rows={2}
          placeholder="What is the next step?"
          value={draft.nextAction}
          onChange={(event) =>
            onDraftChange({ ...draft, nextAction: event.target.value })
          }
          aria-invalid={error !== null}
          aria-describedby={error ? `${COUNTER_ID} ${ERROR_ID}` : COUNTER_ID}
          autoComplete="off"
          // It grows with the text, so a long next action is read whole
          className="field-sizing-content max-h-60 md:text-sm"
        />
        <p
          id={COUNTER_ID}
          className={cn(
            'text-right text-xs tabular-nums',
            isTooLong
              ? 'text-destructive font-medium'
              : characterCount >= NEAR_LIMIT
                ? NEAR_LIMIT_COUNTER_TEXT_CLASS
                : 'text-muted-foreground',
          )}
        >
          {characterCount}/{NEXT_ACTION_MAX_LENGTH}
        </p>
        <FormError id={ERROR_ID} message={error} />
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        {/* gap, not space-y: Radix puts a hidden select of its own in here */}
        <div className="flex flex-col gap-2">
          <Label htmlFor={PRIORITY_ID}>Priority</Label>
          <Select
            value={draft.priority}
            onValueChange={(chosen) => {
              const priority = priorities.find((known) => known === chosen)
              if (priority) onDraftChange({ ...draft, priority })
            }}
          >
            <SelectTrigger
              id={PRIORITY_ID}
              className="h-9 w-36 pointer-coarse:h-11"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {priorities.map((priority) => (
                <SelectItem key={priority} value={priority}>
                  {priority}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center gap-3">
          {/* On the page from the start, so a screen reader hears it change */}
          <p role="status" className="text-muted-foreground text-xs">
            {saveStatus}
          </p>
          {/* Filled while there is something to save. Never `disabled`: that
              would take the focus from it after each save */}
          <Button
            type="submit"
            variant={saveStatus ? 'default' : 'outline'}
            aria-disabled={saveStatus === ''}
            className="pointer-coarse:h-11"
          >
            Save
          </Button>
        </div>
      </div>
    </form>
  )
})
