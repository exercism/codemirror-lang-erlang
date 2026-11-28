import {ExternalTokenizer, InputStream, Stack} from "@lezer/lr"
import {
  AttributeStart,
  Escape,
  FormEnd,
  ShellOutput,
  ShellPrompt,
  Sigil,
  StringContent,
  StringEnd,
  StringStart,
  TripleString
} from "./parser.terms.js"

const enum Ch {
  EOF = -1,
  Dash = 45,
  Tab = 9,
  Newline = 10,
  VTab = 11,
  FormFeed = 12,
  Return = 13,
  Space = 32,
  Hash = 35,
  Dollar = 36,
  Percent = 37,
  Apostrophe = 39,
  ParenL = 40,
  ParenR = 41,
  Dot = 46,
  Slash = 47,
  Digit0 = 48,
  Digit7 = 55,
  Digit9 = 57,
  Lt = 60,
  Gt = 62,
  UpperA = 65,
  UpperZ = 90,
  BracketL = 91,
  Backslash = 92,
  BracketR = 93,
  Caret = 94,
  Underscore = 95,
  Backtick = 96,
  LowerA = 97,
  LowerX = 120,
  LowerZ = 122,
  BraceL = 123,
  Pipe = 124,
  BraceR = 125,
  Tilde = 126,
  Quote = 34
}

function isSpace(ch: number) {
  return ch == Ch.Space || ch == Ch.Tab || ch == Ch.Newline || ch == Ch.Return ||
    ch == Ch.VTab || ch == Ch.FormFeed
}

function isLetter(ch: number) {
  return (ch >= Ch.LowerA && ch <= Ch.LowerZ) || (ch >= Ch.UpperA && ch <= Ch.UpperZ)
}

function isUpper(ch: number) {
  return ch >= Ch.UpperA && ch <= Ch.UpperZ
}

/// The hyphen that opens an attribute, told from the one that negates a
/// number by where it stands. A form may begin with either, and only this one
/// is followed by the lowercase word that names it, so `-module(m)` is an
/// attribute and `-1 + 2` is arithmetic the shell was handed. The compiler
/// lets spaces stand between the hyphen and the word, so `- spec f() -> ok.`
/// is an attribute too, and the spaces go into the token.
export const attributes = new ExternalTokenizer((input: InputStream, stack: Stack) => {
  if (input.next != Ch.Dash) return
  let gap = 1
  while (input.peek(gap) == Ch.Space || input.peek(gap) == Ch.Tab) gap++
  const after = input.peek(gap)
  if (!(after >= Ch.LowerA && after <= Ch.LowerZ)) return
  if (!stack.canShift(AttributeStart)) return
  input.acceptToken(AttributeStart, gap)
})

/// Whether the position stands at the start of a line, counting the spaces
/// that indent it as part of it.
function atLineStart(input: InputStream) {
  for (let back = 1; ; back++) {
    const ch = input.peek(-back)
    if (ch == Ch.EOF || ch == Ch.Newline) return true
    if (ch != Ch.Space && ch != Ch.Tab) return false
  }
}

/// A session pasted out of the Erlang shell, which is how half the Erlang
/// anybody publishes is written down: a numbered prompt, the expression typed
/// at it, and the term the shell printed back.
///
/// The prompt is only read as one where a form may begin and at the start of a
/// line, so the `2>` inside an expression stays a comparison. The answer under
/// it is whatever is left of that line, taken as one token because it is a
/// value the shell printed rather than a program anybody wrote.
export const shell = new ExternalTokenizer((input: InputStream, stack: Stack) => {
  if (stack.canShift(ShellOutput) && atLineStart(input) && !looksLikePrompt(input)) {
    let read = 0
    while (input.next != Ch.EOF && input.next != Ch.Newline) {
      input.advance()
      read++
    }
    if (read) input.acceptToken(ShellOutput)
    return
  }
  if (!stack.canShift(ShellPrompt) || !atLineStart(input) || !looksLikePrompt(input)) return
  input.advance(promptLength(input))
  input.acceptToken(ShellPrompt)
})

const looksLikePrompt = (input: InputStream) => promptLength(input) > 0

/// `1> `, `> ` and the `(node@host)7> ` a distributed node writes.
function promptLength(input: InputStream) {
  let at = 0
  if (input.peek(at) == Ch.ParenL) {
    while (input.peek(at) != Ch.EOF && input.peek(at) != Ch.ParenR && input.peek(at) != Ch.Newline) at++
    if (input.peek(at) != Ch.ParenR) return 0
    at++
  }
  while (input.peek(at) >= Ch.Digit0 && input.peek(at) <= Ch.Digit9) at++
  if (input.peek(at) != Ch.Gt) return 0
  at++
  const after = input.peek(at)
  return after == Ch.Space || after == Ch.Tab || after == Ch.Newline || after == Ch.EOF ? at : 0
}

/// The period that ends a form, told from every other period by what follows
/// it. Erlang's own scanner reads `.` as a terminator when whitespace, a
/// comment or the end of the file stands after it, and as punctuation
/// otherwise, which is what leaves `Rec#state.name` and `1..10` alone.
export const formEnd = new ExternalTokenizer(input => {
  if (input.next != Ch.Dot) return
  const after = input.peek(1)
  if (after == Ch.EOF || after == Ch.Percent || isSpace(after)) {
    input.advance()
    input.acceptToken(FormEnd)
  }
})

/// Strings, in both of the shapes OTP 27 left the language with.
///
/// The ordinary `"..."` is read a piece at a time, so an escape is a token of
/// its own and can be coloured apart from the text around it. The
/// triple-quoted string is one token, because what ends it is a run of quotes
/// as long as the run that opened it and no rule can say that.
export const strings = new ExternalTokenizer((input: InputStream, stack: Stack) => {
  if (stack.canShift(StringContent)) {
    if (input.next == Ch.Quote) {
      input.advance()
      return input.acceptToken(StringEnd)
    }
    if (input.next == Ch.EOF) return input.acceptToken(StringEnd)
    if (input.next == Ch.Backslash) {
      input.advance(escapeLength(input))
      return input.acceptToken(Escape)
    }

    let read = 0
    for (;;) {
      const ch = input.next
      if (ch == Ch.EOF || ch == Ch.Quote || ch == Ch.Backslash) break
      input.advance()
      read++
    }
    if (read) input.acceptToken(StringContent)
    return
  }

  if (input.next != Ch.Quote) return
  if (input.peek(1) == Ch.Quote && input.peek(2) == Ch.Quote) {
    const quotes = runOfQuotes(input, 0)
    input.advance(quotes)
    readUntilQuotes(input, quotes)
    return input.acceptToken(TripleString)
  }
  input.advance()
  input.acceptToken(StringStart)
}, {fallback: true})

/// A sigil: `~b"bytes"`, `~"a binary"`, `~S/verbatim/`, and the triple-quoted
/// forms of all three. The name decides whether a backslash escapes anything,
/// the character after the name is the opening delimiter, and a bracket is
/// closed by its own other half.
export const sigils = new ExternalTokenizer(input => {
  if (input.next != Ch.Tilde) return
  let at = 1
  while (isLetter(input.peek(at))) at++
  const verbatim = isUpper(input.peek(1))
  const open = input.peek(at)

  if (open == Ch.Quote && input.peek(at + 1) == Ch.Quote && input.peek(at + 2) == Ch.Quote) {
    const quotes = runOfQuotes(input, at)
    input.advance(at + quotes)
    readUntilQuotes(input, quotes)
    return acceptSigil(input)
  }

  const close = closingDelimiter(open)
  if (close < 0) return
  input.advance(at + 1)
  for (;;) {
    const ch = input.next
    if (ch == Ch.EOF) return
    input.advance()
    if (ch == close) break
    if (ch == Ch.Backslash && !verbatim && input.next != Ch.EOF) input.advance()
  }
  acceptSigil(input)
})

/// The letters a sigil may carry after its closing delimiter, which say how to
/// read what stood between them.
function acceptSigil(input: InputStream) {
  while (isLetter(input.next)) input.advance()
  input.acceptToken(Sigil)
}

function closingDelimiter(open: number) {
  switch (open) {
    case Ch.ParenL: return Ch.ParenR
    case Ch.BracketL: return Ch.BracketR
    case Ch.BraceL: return Ch.BraceR
    case Ch.Lt: return Ch.Gt
    case Ch.Slash:
    case Ch.Pipe:
    case Ch.Hash:
    case Ch.Backtick:
    case Ch.Apostrophe:
    case Ch.Quote:
      return open
    default:
      return -1
  }
}

function runOfQuotes(input: InputStream, from: number) {
  let quotes = 0
  while (input.peek(from + quotes) == Ch.Quote) quotes++
  return quotes
}

/// Everything up to and including the next run of that many quote characters,
/// which is where a triple-quoted string stops.
function readUntilQuotes(input: InputStream, quotes: number) {
  for (;;) {
    if (input.next == Ch.EOF) return
    if (input.next == Ch.Quote && runOfQuotes(input, 0) >= quotes) {
      input.advance(quotes)
      return
    }
    input.advance()
  }
}

/// How far a backslash escape reaches, counting the backslash. Erlang spells a
/// code point three ways, and a backslash before a line break joins the lines.
function escapeLength(input: InputStream) {
  const next = input.peek(1)
  if (next == Ch.EOF) return 1
  if (next == Ch.LowerX) {
    if (input.peek(2) == Ch.BraceL) {
      let at = 3
      while (input.peek(at) != Ch.EOF && input.peek(at) != Ch.BraceR) at++
      return at + 1
    }
    let at = 2
    while (at < 4 && isHex(input.peek(at))) at++
    return at
  }
  if (next == Ch.Caret) return 3
  if (next >= Ch.Digit0 && next <= Ch.Digit7) {
    let at = 2
    while (at < 4 && input.peek(at) >= Ch.Digit0 && input.peek(at) <= Ch.Digit7) at++
    return at
  }
  return 2
}

function isHex(ch: number) {
  return (ch >= Ch.Digit0 && ch <= Ch.Digit9) ||
    (ch >= 97 && ch <= 102) ||
    (ch >= 65 && ch <= 70)
}
