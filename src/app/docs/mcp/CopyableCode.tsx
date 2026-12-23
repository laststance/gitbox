'use client'

import { Check, Copy } from 'lucide-react'
import { memo, useEffect, useState } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { COARSE_HIT_TARGET_CLASS } from '@/lib/constants/touch-target'
import { areServerRenderedPropsEqual } from '@/lib/utils/are-server-rendered-props-equal'

/** How long the button says "Copied" before it can be read as "Copy" again. */
const COPIED_LABEL_DURATION_MS = 2000

interface CopyableCodeProps {
  /** Text shown and copied, line breaks included. */
  code: string
  /** Names the block: its caption, and what the button copies. */
  title: string
}

/**
 * A block of code with a button that copies it.
 *
 * Exists for the commands of the MCP Server guide, which a reader pastes into
 * a terminal or a file. `/docs/mcp` renders one per code block. The copy
 * button of the note editor (`code-block-node.tsx`) is not used here: it says
 * that it copied before it knows, and says nothing when the browser refuses.
 *
 * @param props.code - Text shown and copied.
 * @param props.title - Caption of the block and end of the button's name.
 * @returns The caption with the button, above the code in a box that scrolls.
 * @example
 * <CopyableCode title="Check command" code="curl -i http://localhost:3008" />
 */
export const CopyableCode = memo(function CopyableCode({
  code,
  title,
}: CopyableCodeProps) {
  const [isCopied, setIsCopied] = useState(false)

  useEffect(() => {
    if (!isCopied) return
    const resetTimer = setTimeout(
      () => setIsCopied(false),
      COPIED_LABEL_DURATION_MS,
    )
    return (): void => clearTimeout(resetTimer)
  }, [isCopied])

  const handleCopy = async (): Promise<void> => {
    try {
      // A page served over plain http has no clipboard: that throws here too
      await navigator.clipboard.writeText(code)
      setIsCopied(true)
    } catch {
      // An earlier copy may still say "Copied" beside the notice
      setIsCopied(false)
      toast.error('Failed to copy', {
        description: 'Select the text and copy it by hand.',
      })
    }
  }

  return (
    <div className="border-border bg-muted my-4 overflow-hidden rounded-lg border">
      <div className="border-border flex items-center justify-between gap-4 border-b py-1 pr-1 pl-4">
        <span className="text-foreground text-sm">{title}</span>
        <Button
          variant="ghost"
          size="sm"
          className={COARSE_HIT_TARGET_CLASS}
          onClick={handleCopy}
        >
          {isCopied ? (
            <Check aria-hidden="true" />
          ) : (
            <Copy aria-hidden="true" />
          )}
          {isCopied ? 'Copied' : 'Copy'}
          <span className="sr-only">{title}</span>
        </Button>
      </div>
      {/* Focusable: a long line scrolls inside the box, also by keyboard */}
      <pre
        role="region"
        aria-label={title}
        tabIndex={0}
        className="text-foreground focus-visible:ring-ring overflow-x-auto p-4 text-sm leading-relaxed focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
      >
        <code>{code}</code>
      </pre>
      <span role="status" className="sr-only">
        {isCopied ? `${title} copied` : ''}
      </span>
    </div>
  )
}, areServerRenderedPropsEqual)
