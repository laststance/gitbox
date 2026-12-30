'use client'

import { insertCodeBlock, toggleCodeBlock } from '@platejs/code-block'
import { triggerFloatingLink } from '@platejs/link/react'
import { TablePlugin } from '@platejs/table/react'
import {
  type NodeEntry,
  type Path,
  type TElement,
  KEYS,
  PathApi,
} from 'platejs'
import type { PlateEditor } from 'platejs/react'

const insertList = (editor: PlateEditor, type: string): void => {
  editor.tf.insertNodes(
    editor.api.create.block({
      indent: 1,
      listStyleType: type,
    }),
    { select: true },
  )
}

const insertBlockMap: Record<
  string,
  (editor: PlateEditor, type: string) => void
> = {
  [KEYS.listTodo]: insertList,
  [KEYS.ol]: insertList,
  [KEYS.ul]: insertList,
  [KEYS.codeBlock]: (editor) => insertCodeBlock(editor, { select: true }),
  [KEYS.table]: (editor) =>
    editor.getTransforms(TablePlugin).insert.table({}, { select: true }),
}

const insertInlineMap: Record<
  string,
  (editor: PlateEditor, type: string) => void
> = {
  [KEYS.link]: (editor) => triggerFloatingLink(editor, { focused: true }),
}

/**
 * Makes an empty block of a type. A quote gets a paragraph: it holds blocks, and
 * one that is made with bare text is mended by its plugin, which loses the
 * cursor. The next letters went into the block above.
 */
const createEmptyBlock = (editor: PlateEditor, type: string): TElement =>
  type === KEYS.blockquote
    ? { type, children: [editor.api.create.block({ type: KEYS.p })] }
    : editor.api.create.block({ type })

type InsertBlockOptions = {
  upsert?: boolean
}

export const insertBlock = (
  editor: PlateEditor,
  type: string,
  options: InsertBlockOptions = {},
): void => {
  const { upsert = false } = options

  editor.tf.withoutNormalizing(() => {
    const block = editor.api.block()

    if (!block) return

    const [currentNode, path] = block
    const isCurrentBlockEmpty = editor.api.isEmpty(currentNode)
    const currentBlockType = getBlockType(currentNode)

    const isSameBlockType = type === currentBlockType

    if (upsert && isCurrentBlockEmpty && isSameBlockType) {
      return
    }

    if (type in insertBlockMap) {
      insertBlockMap[type]?.(editor, type)
    } else {
      editor.tf.insertNodes(createEmptyBlock(editor, type), {
        at: PathApi.next(path),
        select: true,
      })
    }

    if (!isSameBlockType && isCurrentBlockEmpty) {
      // The empty line the block was asked for in. Not found from the cursor:
      // it is in a cell when the block is a table
      const lineAfter = editor.api.node<TElement>(path)?.[0]
      if (
        lineAfter &&
        lineAfter.id === currentNode.id &&
        getBlockType(lineAfter) === currentBlockType
      ) {
        editor.tf.removeNodes({ at: path })
      }
    }
  })
}

export const insertInlineElement = (
  editor: PlateEditor,
  type: string,
): void => {
  if (insertInlineMap[type]) {
    insertInlineMap[type](editor, type)
  }
}

const setList = (
  editor: PlateEditor,
  type: string,
  entry: NodeEntry<TElement>,
): void => {
  editor.tf.setNodes(
    editor.api.create.block({
      indent: 1,
      listStyleType: type,
    }),
    {
      at: entry[1],
    },
  )
}

const setBlockMap: Record<
  string,
  (editor: PlateEditor, type: string, entry: NodeEntry<TElement>) => void
> = {
  [KEYS.listTodo]: setList,
  [KEYS.ol]: setList,
  [KEYS.ul]: setList,
  [KEYS.codeBlock]: (editor) => toggleCodeBlock(editor),
}

export const setBlockType = (
  editor: PlateEditor,
  type: string,
  { at }: { at?: Path } = {},
): void => {
  editor.tf.withoutNormalizing(() => {
    // A quote goes around the blocks, for the reason createEmptyBlock has
    if (type === KEYS.blockquote) {
      const target = at ?? editor.selection
      const isInQuote =
        target !== null && editor.api.some({ at: target, match: { type } })
      if (!isInQuote) {
        editor.tf.toggleBlock(type, { ...(at && { at }), wrap: true })
      }
      return
    }

    const setEntry = (entry: NodeEntry<TElement>): void => {
      const [node, path] = entry

      if (node[KEYS.listType]) {
        editor.tf.unsetNodes([KEYS.listType, 'indent'], { at: path })
      }
      if (type in setBlockMap) {
        return setBlockMap[type]?.(editor, type, entry)
      }
      if (node.type !== type) {
        editor.tf.setNodes({ type }, { at: path })
      }
    }

    if (at) {
      const entry = editor.api.node<TElement>(at)

      if (entry) {
        setEntry(entry)

        return
      }
    }

    const entries = editor.api.blocks({ mode: 'lowest' })

    entries.forEach((entry) => {
      setEntry(entry)
    })
  })
}

export const getBlockType = (block: TElement) => {
  if (block[KEYS.listType]) {
    if (block[KEYS.listType] === KEYS.ol) {
      return KEYS.ol
    }
    if (block[KEYS.listType] === KEYS.listTodo) {
      return KEYS.listTodo
    }
    return KEYS.ul
  }

  return block.type
}
