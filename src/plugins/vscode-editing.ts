/*
 * v-vscode-editing: VS Code style editing for the native <textarea> / <input>
 * inside a component.
 *
 * - Double-click selects a word the way VS Code does (no trailing space)
 * - Ctrl + Backspace / Delete deletes a word, Ctrl + Left / Right moves by
 *   word (with Shift to select)
 * - Typing a quote or bracket over a selection wraps the selection
 * - Alt + Up / Down moves lines, Shift + Alt + Up / Down copies lines,
 *   Ctrl + Shift + K deletes lines, Ctrl + L selects the line
 * - Ctrl + C / X without a selection copies / cuts the whole line, and
 *   pasting it puts it above the current line
 * - Alt + Z toggles word wrap; spaces always take up room (see hackbar.scss)
 *
 * Edits go through document.execCommand so that Ctrl + Z still works.
 */

import { Directive, Plugin, ref } from 'vue'
import {
  deleteWordLeftRange,
  deleteWordRightRange,
  lineBlockOf,
  lineEndOf,
  lineStartOf,
  wordLeft,
  wordRangeAt,
  wordRight,
} from '../utils/word-operations'

type Field = HTMLTextAreaElement | HTMLInputElement

const isMac = /Mac|iPhone|iPad/.test(navigator.platform)

/** Typing one of these over a selection wraps it (VS Code autoSurround). */
const SURROUNDING_PAIRS: Record<string, string> = {
  '"': '"',
  "'": "'",
  '`': '`',
  '(': ')',
  '[': ']',
  '{': '}',
}

const WORD_WRAP_KEY = 'hackbar.wordWrap'

/** Word wrap for every field; toggled by Alt + Z or the Word wrap switch. */
export const wordWrapEnabled = ref(true)

/** Turns word wrap on / off for every field, remembered across sessions. */
export function setWordWrap(enabled: boolean) {
  wordWrapEnabled.value = enabled
  document.documentElement.dataset.wordWrap = enabled ? 'on' : 'off'
  try {
    localStorage.setItem(WORD_WRAP_KEY, enabled ? 'on' : 'off')
  } catch {
    // Storage may be unavailable; the setting then lasts for this panel only
  }
}

function isWordWrapEnabled() {
  return wordWrapEnabled.value
}

/** Scrolls a field sideways so that the caret is visible (word wrap off). */
function revealCaret(field: Field) {
  if (isWordWrapEnabled() || !(field instanceof HTMLTextAreaElement)) {
    return
  }

  const text = field.value
  const caret = field.selectionEnd ?? 0
  const context = document.createElement('canvas').getContext('2d')!
  context.font = getComputedStyle(field).font
  const x = context.measureText(
    text.slice(lineStartOf(text, caret), caret),
  ).width

  if (x < field.scrollLeft || x > field.scrollLeft + field.clientWidth - 2) {
    field.scrollLeft = Math.max(0, x - field.clientWidth / 2)
  }
}

/** A whole line copied or cut with an empty selection. */
let lineClipboard: string | null = null

/** Set by Ctrl + C / X with an empty selection, until the copy / cut event. */
let pendingLineCopy: { field: Field; caret: number } | null = null

/** Set on the second mousedown of a double-click. */
let pendingWordSelection: {
  field: Field
  caret: number
  x: number
  y: number
} | null = null

function getField(event: Event): Field | null {
  const target = event.target
  if (target instanceof HTMLTextAreaElement) {
    return target
  }
  if (target instanceof HTMLInputElement && target.type === 'text') {
    return target
  }
  return null
}

function preventDefault(event: Event) {
  // v-disable-prevent-default replaces event.preventDefault with a no-op
  Event.prototype.preventDefault.call(event)
}

function getSelection(field: Field) {
  const start = field.selectionStart ?? 0
  const end = field.selectionEnd ?? 0
  const backward = field.selectionDirection === 'backward'
  return {
    start,
    end,
    anchor: backward ? end : start,
    active: backward ? start : end,
  }
}

function select(field: Field, anchor: number, active: number) {
  if (active < anchor) {
    field.setSelectionRange(active, anchor, 'backward')
  } else {
    field.setSelectionRange(anchor, active, 'forward')
  }
}

/** Replaces a range through execCommand, which keeps the undo stack. */
function replaceRange(field: Field, start: number, end: number, text: string) {
  field.setSelectionRange(start, end)
  if (text.length) {
    document.execCommand('insertText', false, text)
  } else if (start !== end) {
    document.execCommand('delete')
  }
}

/* Line commands */

function moveLines(field: Field, down: boolean) {
  const text = field.value
  const { start, end, anchor, active } = getSelection(field)
  const block = lineBlockOf(text, start, end)
  const blockText = text.slice(block.start, block.end)
  let delta: number

  if (down) {
    if (block.end >= text.length) {
      return
    }
    const nextEnd = lineEndOf(text, block.end + 1)
    const nextLine = text.slice(block.end + 1, nextEnd)
    replaceRange(field, block.start, nextEnd, nextLine + '\n' + blockText)
    delta = nextLine.length + 1
  } else {
    if (block.start === 0) {
      return
    }
    const prevStart = lineStartOf(text, block.start - 1)
    const prevLine = text.slice(prevStart, block.start - 1)
    replaceRange(field, prevStart, block.end, blockText + '\n' + prevLine)
    delta = -(prevLine.length + 1)
  }

  select(field, anchor + delta, active + delta)
}

function copyLines(field: Field, down: boolean) {
  const text = field.value
  const { start, end, anchor, active } = getSelection(field)
  const block = lineBlockOf(text, start, end)
  const blockText = text.slice(block.start, block.end)

  if (down) {
    replaceRange(field, block.end, block.end, '\n' + blockText)
    select(field, anchor + blockText.length + 1, active + blockText.length + 1)
  } else {
    replaceRange(field, block.start, block.start, blockText + '\n')
    select(field, anchor, active)
  }
}

function deleteLines(field: Field) {
  const text = field.value
  const { start, end, active } = getSelection(field)
  const block = lineBlockOf(text, start, end)
  const column = active - lineStartOf(text, active)

  let from = block.start
  let to = block.end
  if (to < text.length) {
    to++ // the line break after the block
  } else if (from > 0) {
    from-- // last line: the line break before it
  }
  replaceRange(field, from, to, '')

  // Keep the caret column on the line that takes the deleted lines' place
  const rest = field.value
  const lineStart = lineStartOf(rest, from)
  const caret =
    lineStart + Math.min(column, lineEndOf(rest, lineStart) - lineStart)
  field.setSelectionRange(caret, caret)
}

function expandLineSelection(field: Field) {
  const text = field.value
  const { start, end } = getSelection(field)
  const lineEnd = lineEndOf(text, end)

  field.setSelectionRange(
    lineStartOf(text, start),
    lineEnd < text.length ? lineEnd + 1 : lineEnd,
    'forward',
  )
}

/* Event handlers */

function onKeydown(event: KeyboardEvent) {
  const field = getField(event)
  if (!field || event.isComposing || event.keyCode === 229) {
    return
  }

  const wordModifier = isMac
    ? event.altKey && !event.ctrlKey && !event.metaKey
    : event.ctrlKey && !event.altKey && !event.metaKey
  const primaryModifier = isMac
    ? event.metaKey && !event.ctrlKey && !event.altKey
    : event.ctrlKey && !event.metaKey && !event.altKey
  const altOnly = event.altKey && !event.ctrlKey && !event.metaKey
  const text = field.value
  const selection = getSelection(field)
  let handled = true

  switch (event.key) {
    case 'Backspace':
    case 'Delete': {
      // With a selection, the browser already deletes just the selection
      if (
        !wordModifier ||
        event.shiftKey ||
        selection.start !== selection.end
      ) {
        handled = false
        break
      }
      const range =
        event.key === 'Backspace'
          ? deleteWordLeftRange(text, selection.start)
          : deleteWordRightRange(text, selection.start)
      if (range) {
        replaceRange(field, range.start, range.end, '')
      }
      break
    }
    case 'ArrowLeft':
    case 'ArrowRight': {
      if (!wordModifier) {
        handled = false
        break
      }
      const target =
        event.key === 'ArrowLeft'
          ? wordLeft(text, selection.active)
          : wordRight(text, selection.active)
      if (event.shiftKey) {
        select(field, selection.anchor, target)
      } else {
        field.setSelectionRange(target, target)
      }
      break
    }
    case 'ArrowUp':
    case 'ArrowDown': {
      if (!altOnly || !(field instanceof HTMLTextAreaElement)) {
        handled = false
        break
      }
      if (event.shiftKey) {
        copyLines(field, event.key === 'ArrowDown')
      } else {
        moveLines(field, event.key === 'ArrowDown')
      }
      break
    }
    default: {
      const key = event.key.toLowerCase()
      if (key === 'k' && primaryModifier && event.shiftKey) {
        deleteLines(field)
      } else if (key === 'l' && primaryModifier && !event.shiftKey) {
        expandLineSelection(field)
      } else if (event.code === 'KeyZ' && altOnly && !event.shiftKey) {
        setWordWrap(!isWordWrapEnabled())
        requestAnimationFrame(() => revealCaret(field))
      } else if (
        (key === 'c' || key === 'x') &&
        primaryModifier &&
        !event.shiftKey &&
        field instanceof HTMLTextAreaElement &&
        selection.start === selection.end
      ) {
        // The browser copies nothing without a selection: select the line,
        // let the native copy / cut run, and finish in onCopyOrCut
        handled = false
        const lineStart = lineStartOf(text, selection.start)
        const lineEnd = lineEndOf(text, selection.start)
        const selectionEnd = lineEnd < text.length ? lineEnd + 1 : lineEnd
        if (selectionEnd > lineStart) {
          pendingLineCopy = { field, caret: selection.start }
          field.setSelectionRange(lineStart, selectionEnd)
          setTimeout(() => {
            // No copy / cut event came: put the caret back
            if (pendingLineCopy?.field === field) {
              field.setSelectionRange(selection.start, selection.start)
              pendingLineCopy = null
            }
          }, 0)
        }
      } else {
        handled = false
      }
    }
  }

  if (handled) {
    preventDefault(event)
  }
}

function onBeforeInput(event: InputEvent) {
  const field = getField(event)
  if (!field || event.inputType !== 'insertText' || event.isComposing) {
    return
  }

  const open = event.data ?? ''
  const close = SURROUNDING_PAIRS[open]
  const { start, end } = getSelection(field)
  if (!close || start === end) {
    return
  }

  preventDefault(event)
  const selected = field.value.slice(start, end)
  replaceRange(field, start, end, open + selected + close)
  // Keep the wrapped text selected, like VS Code
  field.setSelectionRange(start + 1, end + 1)
}

function applyWordSelection(release?: MouseEvent) {
  if (!pendingWordSelection) {
    return
  }

  const { field, caret, x, y } = pendingWordSelection
  const text = field.value
  const word = wordRangeAt(text, caret)
  const dragged =
    !!release && Math.hypot(release.clientX - x, release.clientY - y) > 5

  if (!dragged) {
    field.setSelectionRange(word.start, word.end, 'forward')
    return
  }

  // Dragged after the double-click: keep the extent the browser selected,
  // without the whitespace it adds after the last word
  let { start, end } = getSelection(field)
  start = Math.min(start, word.start)
  end = Math.max(end, word.end)
  while (end > word.end && (text[end - 1] === ' ' || text[end - 1] === '\t')) {
    end--
  }
  if (start < word.start) {
    select(field, end, start)
  } else {
    select(field, start, end)
  }
}

function onMousedown(event: MouseEvent) {
  const field = getField(event)
  if (!field || event.button !== 0 || event.detail !== 2 || event.shiftKey) {
    return
  }

  // The first click of the double-click left the caret where it was clicked
  const { start, end } = getSelection(field)
  if (start !== end) {
    return
  }

  pendingWordSelection = {
    field,
    caret: start,
    x: event.clientX,
    y: event.clientY,
  }
  // Fix the selection right after the browser made its own word selection,
  // and again once the button is released (the browser may have changed it)
  setTimeout(() => applyWordSelection(), 0)
  document.addEventListener(
    'mouseup',
    release => {
      setTimeout(() => {
        applyWordSelection(release)
        pendingWordSelection = null
      }, 0)
    },
    { once: true, capture: true },
  )
}

function onCopyOrCut(event: ClipboardEvent) {
  const field = getField(event)
  if (!field || !event.clipboardData) {
    return
  }

  const pending = pendingLineCopy
  pendingLineCopy = null
  if (pending?.field !== field) {
    lineClipboard = null
    return
  }

  const { caret } = pending
  field.setSelectionRange(caret, caret)
  const text = field.value
  const line = text.slice(lineStartOf(text, caret), lineEndOf(text, caret))
  lineClipboard = line + '\n'
  event.clipboardData.setData('text/plain', lineClipboard)
  preventDefault(event)

  if (event.type === 'cut') {
    deleteLines(field)
  }
}

function onPaste(event: ClipboardEvent) {
  const field = getField(event)
  if (!field || lineClipboard === null) {
    return
  }

  const pasted = event.clipboardData
    ?.getData('text/plain')
    .replace(/\r\n/g, '\n')
  const { start, end } = getSelection(field)
  if (
    pasted !== lineClipboard ||
    start !== end ||
    !(field instanceof HTMLTextAreaElement)
  ) {
    return
  }

  // A whole line goes above the current line, like VS Code
  preventDefault(event)
  const lineStart = lineStartOf(field.value, start)
  replaceRange(field, lineStart, lineStart, pasted)
  field.setSelectionRange(start + pasted.length, start + pasted.length)
}

const listeners: Array<[string, EventListener]> = [
  ['keydown', onKeydown as EventListener],
  ['beforeinput', onBeforeInput as EventListener],
  ['mousedown', onMousedown as EventListener],
  ['copy', onCopyOrCut as EventListener],
  ['cut', onCopyOrCut as EventListener],
  ['paste', onPaste as EventListener],
]

const directive: Directive<HTMLElement> = {
  mounted: el => {
    el.setAttribute('data-vscode-editing', '')
    listeners.forEach(([name, listener]) => el.addEventListener(name, listener))
  },
  beforeUnmount: el => {
    listeners.forEach(([name, listener]) =>
      el.removeEventListener(name, listener),
    )
  },
}

const plugin: Plugin = {
  install: app => {
    let saved: string | null = null
    try {
      saved = localStorage.getItem(WORD_WRAP_KEY)
    } catch {
      // Storage unavailable: word wrap stays on
    }
    setWordWrap(saved !== 'off')
    app.directive('vscode-editing', directive)
  },
}

export default plugin
