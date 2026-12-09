/*
 * Word and line operations that behave like the VS Code editor.
 *
 * The word logic is ported from VS Code (Copyright (c) Microsoft Corporation,
 * MIT License):
 *   src/vs/editor/common/core/wordCharacterClassifier.ts
 *   src/vs/editor/common/cursor/cursorWordOperations.ts
 *
 * VS Code works with (lineNumber, column) positions. Here a position is a
 * 0-based offset into the whole text and `col` is a 0-based caret index
 * inside one line.
 */

/** Same as VS Code's default `editor.wordSeparators`. */
export const USUAL_WORD_SEPARATORS = '`~!@#$%^&*()-=+[{]}\\|;:\'",.<>/?'

export interface TextRange {
  start: number
  end: number
}

/* Character classes (WordCharacterClass) */
const CHAR_REGULAR = 0
const CHAR_WHITESPACE = 1
const CHAR_SEPARATOR = 2

/* Word types (WordType) */
const WORD_NONE = 0
const WORD_REGULAR = 1
const WORD_SEPARATOR = 2

interface FoundWord {
  start: number
  end: number
  wordType: number
  nextCharClass: number
}

const separatorCodes = new Set(
  Array.from(USUAL_WORD_SEPARATORS, ch => ch.charCodeAt(0)),
)

function classify(code: number) {
  if (code === 32 /* space */ || code === 9 /* tab */) {
    return CHAR_WHITESPACE
  }
  return separatorCodes.has(code) ? CHAR_SEPARATOR : CHAR_REGULAR
}

function isWhitespace(ch: string | undefined) {
  return ch === ' ' || ch === '\t'
}

/* Lines */

export function lineStartOf(text: string, offset: number) {
  return offset <= 0 ? 0 : text.lastIndexOf('\n', offset - 1) + 1
}

export function lineEndOf(text: string, offset: number) {
  const end = text.indexOf('\n', offset)
  return end < 0 ? text.length : end
}

function lineAt(text: string, offset: number) {
  const start = lineStartOf(text, offset)
  const end = lineEndOf(text, offset)
  return { start, end, col: offset - start, line: text.slice(start, end) }
}

/* Word finding on a single line (ported as-is) */

function findEndOfWord(line: string, wordType: number, startIndex: number) {
  for (let i = startIndex; i < line.length; i++) {
    const cls = classify(line.charCodeAt(i))
    if (cls === CHAR_WHITESPACE) {
      return i
    }
    if (wordType === WORD_REGULAR && cls === CHAR_SEPARATOR) {
      return i
    }
    if (wordType === WORD_SEPARATOR && cls === CHAR_REGULAR) {
      return i
    }
  }
  return line.length
}

function findStartOfWord(line: string, wordType: number, startIndex: number) {
  for (let i = startIndex; i >= 0; i--) {
    const cls = classify(line.charCodeAt(i))
    if (cls === CHAR_WHITESPACE) {
      return i + 1
    }
    if (wordType === WORD_REGULAR && cls === CHAR_SEPARATOR) {
      return i + 1
    }
    if (wordType === WORD_SEPARATOR && cls === CHAR_REGULAR) {
      return i + 1
    }
  }
  return 0
}

function findPreviousWord(line: string, col: number): FoundWord | null {
  let wordType = WORD_NONE

  for (let i = col - 1; i >= 0; i--) {
    const cls = classify(line.charCodeAt(i))

    if (cls === CHAR_REGULAR) {
      if (wordType === WORD_SEPARATOR) {
        const end = findEndOfWord(line, wordType, i + 1)
        return { start: i + 1, end, wordType, nextCharClass: cls }
      }
      wordType = WORD_REGULAR
    } else if (cls === CHAR_SEPARATOR) {
      if (wordType === WORD_REGULAR) {
        const end = findEndOfWord(line, wordType, i + 1)
        return { start: i + 1, end, wordType, nextCharClass: cls }
      }
      wordType = WORD_SEPARATOR
    } else if (cls === CHAR_WHITESPACE) {
      if (wordType !== WORD_NONE) {
        const end = findEndOfWord(line, wordType, i + 1)
        return { start: i + 1, end, wordType, nextCharClass: cls }
      }
    }
  }

  if (wordType !== WORD_NONE) {
    const end = findEndOfWord(line, wordType, 0)
    return { start: 0, end, wordType, nextCharClass: CHAR_WHITESPACE }
  }

  return null
}

function findNextWord(line: string, col: number): FoundWord | null {
  let wordType = WORD_NONE

  for (let i = col; i < line.length; i++) {
    const cls = classify(line.charCodeAt(i))

    if (cls === CHAR_REGULAR) {
      if (wordType === WORD_SEPARATOR) {
        const start = findStartOfWord(line, wordType, i - 1)
        return { start, end: i, wordType, nextCharClass: cls }
      }
      wordType = WORD_REGULAR
    } else if (cls === CHAR_SEPARATOR) {
      if (wordType === WORD_REGULAR) {
        const start = findStartOfWord(line, wordType, i - 1)
        return { start, end: i, wordType, nextCharClass: cls }
      }
      wordType = WORD_SEPARATOR
    } else if (cls === CHAR_WHITESPACE) {
      if (wordType !== WORD_NONE) {
        const start = findStartOfWord(line, wordType, i - 1)
        return { start, end: i, wordType, nextCharClass: cls }
      }
    }
  }

  if (wordType !== WORD_NONE) {
    const start = findStartOfWord(line, wordType, line.length - 1)
    return { start, end: line.length, wordType, nextCharClass: CHAR_WHITESPACE }
  }

  return null
}

/* Cursor movement */

/** `cursorWordLeft` (Ctrl + Left): to the start of the previous word. */
export function wordLeft(text: string, offset: number) {
  let { start, end, col } = lineAt(text, offset)

  if (col === 0 && start > 0) {
    end = start - 1
    start = lineStartOf(text, end)
    col = end - start
  }

  const prev = findPreviousWord(text.slice(start, end), col)
  return start + (prev ? prev.start : 0)
}

/** `cursorWordEndRight` (Ctrl + Right): to the end of the next word. */
export function wordRight(text: string, offset: number) {
  let { start, end, col } = lineAt(text, offset)

  if (col === end - start && end < text.length) {
    start = end + 1
    end = lineEndOf(text, start)
    col = 0
  }

  const line = text.slice(start, end)
  let next = findNextWord(line, col)
  if (
    next &&
    next.wordType === WORD_SEPARATOR &&
    next.end - next.start === 1 &&
    next.nextCharClass === CHAR_REGULAR
  ) {
    // Skip over a word made up of one single separator and followed by a regular character
    next = findNextWord(line, next.end)
  }

  return start + (next ? next.end : line.length)
}

/* Deletion */

/** `deleteWordLeft` (Ctrl + Backspace) with whitespace heuristics. */
export function deleteWordLeftRange(
  text: string,
  offset: number,
): TextRange | null {
  if (offset === 0) {
    return null
  }

  const { start, col, line } = lineAt(text, offset)

  // More than one whitespace before the caret: delete only the whitespace
  let lastNonWhitespace = col - 1
  while (lastNonWhitespace >= 0 && isWhitespace(line[lastNonWhitespace])) {
    lastNonWhitespace--
  }
  if (lastNonWhitespace + 1 < col - 1) {
    return { start: start + lastNonWhitespace + 1, end: offset }
  }

  const prev = findPreviousWord(line, col)
  if (prev) {
    return { start: start + prev.start, end: offset }
  }
  if (col > 0) {
    return { start, end: offset }
  }
  // At the start of a line: join it with the previous one
  return { start: start - 1, end: offset }
}

/** `deleteWordRight` (Ctrl + Delete) with whitespace heuristics. */
export function deleteWordRightRange(
  text: string,
  offset: number,
): TextRange | null {
  if (offset === text.length) {
    return null
  }

  const { start, end, col, line } = lineAt(text, offset)

  let firstNonWhitespace = col
  while (
    firstNonWhitespace < line.length &&
    isWhitespace(line[firstNonWhitespace])
  ) {
    firstNonWhitespace++
  }
  if (col < firstNonWhitespace) {
    return { start: offset, end: start + firstNonWhitespace }
  }

  const next = findNextWord(line, col)
  if (next) {
    return { start: offset, end: start + next.end }
  }
  if (col < line.length || end === text.length) {
    return { start: offset, end }
  }

  // At the end of a line: delete the line break and up to the next word
  const nextStart = end + 1
  const nextLine = text.slice(nextStart, lineEndOf(text, nextStart))
  const word = findNextWord(nextLine, 0)
  return {
    start: offset,
    end: nextStart + (word ? word.start : nextLine.length),
  }
}

/* Selection */

/** The range a double-click selects (`WordOperations.word`). */
export function wordRangeAt(text: string, offset: number): TextRange {
  const { start, col, line } = lineAt(text, offset)
  const prev = findPreviousWord(line, col)
  const next = findNextWord(line, col)

  const touches = (word: FoundWord | null, inclusiveEnd: boolean) =>
    !!word &&
    word.start <= col &&
    (inclusiveEnd ? col <= word.end : col < word.end)

  let wordStart: number
  let wordEnd: number

  if (prev && touches(prev, prev.wordType === WORD_REGULAR)) {
    wordStart = prev.start
    wordEnd = prev.end
  } else if (next && touches(next, next.wordType === WORD_REGULAR)) {
    wordStart = next.start
    wordEnd = next.end
  } else {
    // Between words: select the whitespace in between
    wordStart = prev ? prev.end : 0
    wordEnd = next ? next.start : line.length
  }

  return { start: start + wordStart, end: start + wordEnd }
}

/**
 * Lines touched by a selection. A multi-line selection that ends at the very
 * start of a line does not include that line (VS Code behaviour).
 */
export function lineBlockOf(
  text: string,
  selectionStart: number,
  selectionEnd: number,
): TextRange {
  let last = selectionEnd
  if (selectionEnd > selectionStart && text[selectionEnd - 1] === '\n') {
    last = selectionEnd - 1
  }
  return {
    start: lineStartOf(text, selectionStart),
    end: lineEndOf(text, last),
  }
}
