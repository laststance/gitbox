'use client'

import * as Sentry from '@sentry/nextjs'
import { useState } from 'react'
import { toast } from 'sonner'

import type { ActionResult } from '@/lib/actions/types'
import { SERVER_ANSWER_TIME_LIMIT_MS } from '@/lib/constants/requests'
import { TOAST_WITH_ACTION_DURATION_MS } from '@/lib/constants/toast'
import { reloadPage } from '@/lib/utils/reload-page'
import { settleWithin } from '@/lib/utils/settle-within'

interface UseSwitchSavesParams<Press, Answer> {
  /** Name of the Server Action, for the report of a save without an answer. */
  action: string
  /** Sends one press to the server. */
  send: (press: Press) => Promise<ActionResult<Answer>>
  /** Takes what the server has stored, also when it answers too late. */
  onSaved: (answer: Answer) => void
  /** First line of the message about a refused save. */
  failureTitle?: string
}

/**
 * Saves a switch for the account.
 *
 * A switch moves at once: the caller lays the waiting presses over what is
 * stored. A refused save takes its press away again and says why. Nothing is
 * disabled meanwhile, so the switch keeps the focus and can be pressed again:
 * Next.js sends one save after another.
 *
 * Not `useOptimistic`: a link pressed while its transition waits for the server
 * would not lead away until then.
 *
 * Called by the switches of `/settings` ({@link PageSwitchList},
 * {@link OnboardingSwitchList}, {@link SeveralBoardsSwitch}) and by
 * {@link OnboardingHost}, which turns one off when its onboarding is finished.
 *
 * @param params - How a press is sent, and who takes the answer.
 * @returns The presses whose save is on its way, oldest first, and `save`.
 * @example
 * const { presses, save } = useSwitchSaves({ action: 'setPageSwitch', send, onSaved })
 */
export function useSwitchSaves<Press, Answer>({
  action,
  send,
  onSaved,
  failureTitle = 'The switch was not saved',
}: UseSwitchSavesParams<Press, Answer>): {
  presses: readonly Press[]
  save: (press: Press) => Promise<void>
} {
  // Boxed: two presses can be the same value
  const [waiting, setWaiting] = useState<Array<{ press: Press }>>([])

  const save = async (press: Press): Promise<void> => {
    const entry = { press }
    setWaiting((entries) => [...entries, entry])
    const request = send(press)
    // Not after the wait below: an answer that comes too late for it counts
    request.then(
      (answer) => {
        if (answer.success) onSaved(answer.data)
      },
      // The wait below has this failure too
      () => undefined,
    )

    const outcome = await settleWithin(request, SERVER_ANSWER_TIME_LIMIT_MS)
    setWaiting((entries) => entries.filter((other) => other !== entry))
    if (outcome.status !== 'answered') {
      reportUnconfirmedSwitch(action, outcome.status)
    } else if (!outcome.answer.success) {
      toast.error(failureTitle, {
        description: outcome.answer.error,
      })
    }
  }

  return { presses: waiting.map(({ press }) => press), save }
}

/** The save may have landed: the switch shows what is known, and this why. */
function reportUnconfirmedSwitch(
  action: string,
  status: 'failed' | 'overdue',
): void {
  Sentry.captureMessage('The save of a switch got no answer', {
    level: 'warning',
    tags: { action, status },
  })
  toast.warning('Could not confirm that the change was saved', {
    id: 'switch-unconfirmed',
    description: 'Reload the page to see what was saved.',
    duration: TOAST_WITH_ACTION_DURATION_MS,
    action: { label: 'Reload page', onClick: reloadPage },
  })
}
