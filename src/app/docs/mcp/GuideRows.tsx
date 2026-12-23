import { memo } from 'react'

import { LINK_TEXT_CLASS } from '@/lib/constants/link-text'

import type { GuideRow } from './mcp-guide-content'

interface GuideRowsProps {
  rows: readonly GuideRow[]
}

/**
 * Names in code with a sentence each: the variables, the tools and the
 * answers of the MCP Server guide.
 *
 * A description list instead of a table, so that on a phone each sentence
 * stands under its name and nothing scrolls sideways. Rendered by `/docs/mcp`.
 *
 * @param props.rows - Rows in the order they are read.
 * @returns A description list with one entry per row.
 * @example
 * <GuideRows rows={READING_TOOLS} />
 */
export const GuideRows = memo(function GuideRows({ rows }: GuideRowsProps) {
  return (
    <dl className="border-border divide-border my-4 divide-y border-y">
      {rows.map((row) => (
        <div
          key={row.term}
          className="grid gap-1 py-3 sm:grid-cols-[15rem_minmax(0,1fr)] sm:gap-6"
        >
          <dt className="text-foreground font-mono text-sm wrap-anywhere">
            {row.term}
          </dt>
          <dd className="text-muted-foreground wrap-break-word">
            {/* Every second part stood between backticks */}
            {row.description.split('`').map((part, index) =>
              index % 2 === 1 ? (
                <code key={index} className="text-foreground font-mono text-sm">
                  {part}
                </code>
              ) : (
                part
              ),
            )}
            {row.link && (
              <>
                {' '}
                <a
                  href={row.link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`${LINK_TEXT_CLASS} underline underline-offset-4`}
                >
                  {row.link.label}
                </a>
              </>
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
})
