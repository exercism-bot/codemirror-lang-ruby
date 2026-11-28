import {ExternalTokenizer, InputStream, Stack} from "@lezer/lr"
import {
  LineComment,
  BlockComment,
  EndMarker,
  Heredoc,
  HeredocBody,
  StringStart,
  StringContent,
  StringEnd,
  Escape,
  InterpolationStart,
  SymbolStart,
  SetterSymbol,
  PercentLiteral,
  RegexStart,
  RegexEnd,
  BlockBrace,
  ParamParen,
  ArgParen,
  LoopDo,
  RescueWord,
  SetterName,
  Label,
  EndlessRangeOp,
  TernaryColon,
  BlockParamsEnd,
  sameLine,
  ModIf,
  ModUnless,
  ModWhile,
  ModUntil,
  ModRescue,
  LabelColon,
  ScopeOp,
  TopScope
} from "./parser.terms.js"

const enum Ch {
  EOF = -1,
  Newline = 10,
  Return = 13,
  Tab = 9,
  Space = 32,
  Bang = 33,
  Quote = 34,
  Hash = 35,
  Dollar = 36,
  Percent = 37,
  Amp = 38,
  Apostrophe = 39,
  ParenL = 40,
  ParenR = 41,
  Star = 42,
  Plus = 43,
  Comma = 44,
  Dash = 45,
  Dot = 46,
  Slash = 47,
  Zero = 48,
  Nine = 57,
  Colon = 58,
  Semicolon = 59,
  Less = 60,
  Equals = 61,
  Greater = 62,
  Question = 63,
  At = 64,
  UpperA = 65,
  UpperZ = 90,
  BracketL = 91,
  Backslash = 92,
  BracketR = 93,
  Caret = 94,
  Underscore = 95,
  Backtick = 96,
  LowerA = 97,
  LowerD = 100,
  LowerR = 114,
  LowerO = 111,
  LowerZ = 122,
  BraceL = 123,
  Pipe = 124,
  BraceR = 125,
  Tilde = 126
}

function isNameStart(ch: number) {
  return isWordChar(ch) && !(ch >= Ch.Zero && ch <= Ch.Nine)
}

function isWordChar(ch: number) {
  return (
    ch == Ch.Underscore ||
    (ch >= Ch.Zero && ch <= Ch.Nine) ||
    (ch >= Ch.UpperA && ch <= Ch.UpperZ) ||
    (ch >= Ch.LowerA && ch <= Ch.LowerZ) ||
    ch > 127
  )
}

function atLineStart(input: InputStream) {
  for (let back = -1; ; back--) {
    const ch = input.peek(back)
    if (ch == Ch.EOF || ch == Ch.Newline) return true
    if (ch != Ch.Space && ch != Ch.Tab && ch != Ch.Return) return false
  }
}

// A semicolon ends a statement as squarely as a newline does, so anything that
// asks whether it stands at the start of a statement accepts either.
function atStatementStart(input: InputStream) {
  for (let back = -1; ; back--) {
    const ch = input.peek(back)
    if (ch == Ch.EOF || ch == Ch.Newline || ch == Ch.Semicolon) return true
    if (ch != Ch.Space && ch != Ch.Tab && ch != Ch.Return) return false
  }
}

// ── Comments ──────────────────────────────────────────────────────────────────

/// `#` runs to the end of the line, `=begin` and `=end` bracket a block when
/// each stands at the start of its own line, and `__END__` ends the program and
/// leaves whatever follows to the program itself.
export const comments = new ExternalTokenizer((input: InputStream) => {
  if (input.next == Ch.Hash) {
    while (input.next != Ch.EOF && input.next != Ch.Newline) input.advance()
    return input.acceptToken(LineComment)
  }

  if (input.next == Ch.Equals && atLineStart(input)) {
    if (!matches(input, "=begin")) return
    for (;;) {
      while (input.next != Ch.EOF && input.next != Ch.Newline) input.advance()
      if (input.next == Ch.EOF) break
      input.advance()
      if (matches(input, "=end")) {
        while (input.next != Ch.EOF && input.next != Ch.Newline) input.advance()
        break
      }
    }
    return input.acceptToken(BlockComment)
  }

  if (input.next == Ch.Underscore && atLineStart(input) && matches(input, "__END__")) {
    while (input.next != Ch.EOF) input.advance()
    input.acceptToken(EndMarker)
  }
})

function matches(input: InputStream, word: string) {
  for (let i = 0; i < word.length; i++) if (input.peek(i) != word.charCodeAt(i)) return false
  return true
}

// ── Heredocs ──────────────────────────────────────────────────────────────────

// `<<~SQL` promises a body, and the body starts on the line after the one the
// promise was written on. Rather than carry that promise from one token to the
// next, the body is read at the newline by looking back over the line that just
// ended. A line may promise more than one, and they arrive in the order they
// were promised.
const heredocOpener = /<<([-~])?(?:(["'`])([^"'`\n]*)\2|([A-Za-z_]\w*))/g

/// The opening `<<~SQL` is the token that carries the string, and the body that
/// follows is skipped like whitespace. That way the promise is highlighted
/// where it stands and the body is coloured without the grammar having to hold
/// a place for something that arrives a line later.
export const heredocs = new ExternalTokenizer((input: InputStream, stack: Stack) => {
  if (input.next == Ch.Less && input.peek(1) == Ch.Less && stack.canShift(Heredoc)) {
    let pos = 2
    if (input.peek(pos) == Ch.Dash || input.peek(pos) == Ch.Tilde) pos++
    const quote = input.peek(pos)
    if (quote == Ch.Quote || quote == Ch.Apostrophe || quote == Ch.Backtick) {
      pos++
      while (input.peek(pos) != quote && input.peek(pos) != Ch.EOF && input.peek(pos) != Ch.Newline) pos++
      if (input.peek(pos) != quote) return
      pos++
    } else if (isWordChar(quote) && !(quote >= Ch.Zero && quote <= Ch.Nine)) {
      while (isWordChar(input.peek(pos))) pos++
    } else {
      return
    }
    input.advance(pos)
    return input.acceptToken(Heredoc)
  }

  if (input.next != Ch.Newline) return

  const line = beforeComment(lineBefore(input))
  const names: Array<{name: string; indented: boolean}> = []
  heredocOpener.lastIndex = 0
  for (let match; (match = heredocOpener.exec(line)); ) {
    names.push({name: match[3] ?? match[4], indented: match[1] != null})
  }
  if (!names.length) return

  input.advance()
  for (const {name, indented} of names) readHeredocBody(input, name, indented)
  input.acceptToken(HeredocBody)
})

// A comment may hold anything, a worked example with `<<-XML` in it among the
// rest, and nothing in it promises a body. The line is looked at as text here
// rather than as tokens, so the comment is cut off the end of it first, which
// wants knowing which `#` stands outside a string.
function beforeComment(line: string) {
  let quote = ""
  for (let pos = 0; pos < line.length; pos++) {
    const ch = line[pos]
    if (ch == "\\") pos++
    else if (quote) { if (ch == quote) quote = "" }
    else if (ch == '"' || ch == "'" || ch == "`") quote = ch
    else if (ch == "#") return line.slice(0, pos)
  }
  return line
}

function lineBefore(input: InputStream) {
  let text = ""
  for (let back = -1; back > -4000; back--) {
    const ch = input.peek(back)
    if (ch == Ch.EOF || ch == Ch.Newline) break
    text = String.fromCharCode(ch) + text
  }
  return text
}

function readHeredocBody(input: InputStream, name: string, indented: boolean) {
  for (;;) {
    if (input.next == Ch.EOF) return
    let pos = 0
    if (indented) while (input.peek(pos) == Ch.Space || input.peek(pos) == Ch.Tab) pos++
    let i = 0
    while (i < name.length && input.peek(pos + i) == name.charCodeAt(i)) i++
    if (i == name.length) {
      const after = input.peek(pos + i)
      if (after == Ch.Newline || after == Ch.EOF || after == Ch.Return) {
        input.advance(pos + i)
        return
      }
    }
    while (input.next != Ch.EOF && input.next != Ch.Newline) input.advance()
    if (input.next == Ch.Newline) input.advance()
  }
}

// ── Strings ───────────────────────────────────────────────────────────────────

const percentClosers: Record<number, number> = {
  [Ch.ParenL]: Ch.ParenR,
  [Ch.BracketL]: Ch.BracketR,
  [Ch.BraceL]: Ch.BraceR,
  [Ch.Less]: Ch.Greater
}

function readEscape(input: InputStream) {
  input.advance()
  if (input.next != Ch.EOF) input.advance()
  input.acceptToken(Escape)
}

/// A double-quoted string is handed over in pieces so that `"a#{b}c"` can hold
/// a real expression, and which piece is wanted is read off the parser: the
/// content token is only shiftable inside a string, and a regular expression
/// wants a different closing token, so the tokenizer knows which delimiter it
/// is looking for without carrying any state of its own.
///
/// Everything that does not interpolate is one token: single quotes, and the
/// percent literals `%w %i %q %s %r` with whatever delimiter they were given.
export const strings = new ExternalTokenizer((input: InputStream, stack: Stack) => {
  const inBody = stack.canShift(StringContent)

  if (inBody && stack.canShift(RegexEnd)) {
    if (input.next == Ch.Slash) return
    if (input.next == Ch.Backslash) return readEscape(input)
    if (input.next == Ch.Hash && input.peek(1) == Ch.BraceL) {
      input.advance(2)
      return input.acceptToken(InterpolationStart)
    }
    let read = 0
    while (
      input.next != Ch.EOF &&
      input.next != Ch.Slash &&
      input.next != Ch.Backslash &&
      !(input.next == Ch.Hash && input.peek(1) == Ch.BraceL)
    ) {
      input.advance()
      read++
    }
    if (read) input.acceptToken(StringContent)
    return
  }

  if (inBody && stack.canShift(StringEnd)) {
    if (input.next == Ch.Quote || input.next == Ch.Backtick) {
      input.advance()
      return input.acceptToken(StringEnd)
    }
    if (input.next == Ch.Backslash) return readEscape(input)
    if (input.next == Ch.Hash && input.peek(1) == Ch.BraceL) {
      input.advance(2)
      return input.acceptToken(InterpolationStart)
    }
    let read = 0
    while (
      input.next != Ch.EOF &&
      input.next != Ch.Quote &&
      input.next != Ch.Backtick &&
      input.next != Ch.Backslash &&
      !(input.next == Ch.Hash && input.peek(1) == Ch.BraceL)
    ) {
      input.advance()
      read++
    }
    if (read) input.acceptToken(StringContent)
    return
  }

  if (input.next == Ch.Quote || input.next == Ch.Backtick) {
    input.advance()
    return input.acceptToken(StringStart)
  }

  // `obj.send(:count_on_hand=, 1)` names a setter and `:a==b` compares a symbol
  // with something. A token that took the longer match would read the second as
  // the first, so what follows the equals sign is looked at before it is taken.
  if (input.next == Ch.Colon && isNameStart(input.peek(1)) && stack.canShift(SetterSymbol)) {
    let pos = 1
    while (isWordChar(input.peek(pos))) pos++
    const after = input.peek(pos + 1)
    if (
      input.peek(pos) == Ch.Equals &&
      after != Ch.Equals && after != Ch.Greater && after != Ch.Tilde
    ) {
      input.advance(pos + 1)
      return input.acceptToken(SetterSymbol)
    }
  }

  // `:"a"` may hold an interpolation and is read a piece at a time. `:'a'` may
  // not, so the grammar's own tokenizer reads it whole, and this leaves it
  // alone.
  if (input.next == Ch.Colon && input.peek(1) == Ch.Quote) {
    input.advance(2)
    return input.acceptToken(SymbolStart)
  }

  if (input.next == Ch.Apostrophe) return readSingleQuoted(input)

  if (input.next == Ch.Percent) return readPercentLiteral(input)
})

function readSingleQuoted(input: InputStream) {
  input.advance()
  while (input.next != Ch.EOF && input.next != Ch.Apostrophe) {
    if (input.next == Ch.Backslash) input.advance()
    input.advance()
  }
  if (input.next == Ch.Apostrophe) input.advance()
  input.acceptToken(PercentLiteral)
}

function readPercentLiteral(input: InputStream) {
  let pos = 1
  const kind = input.peek(pos)
  if (kind == Ch.EOF) return
  if (isWordChar(kind)) {
    if (!"qQwWiIsrx".includes(String.fromCharCode(kind))) return
    pos++
  }
  const open = input.peek(pos)
  if (open == Ch.EOF || open == Ch.Space || open == Ch.Tab || open == Ch.Newline || isWordChar(open)) {
    return
  }
  // `n %= 60` is an operator assignment. The grammar skips newlines, so a new
  // statement could start at the `%` as well, and `%=` would open a literal
  // that runs to the next `=`. A bare `%=` with a space after it is how the
  // assignment is written, and a literal is never written that way.
  if (pos == 1 && open == Ch.Equals) {
    const after = input.peek(2)
    if (after == Ch.Space || after == Ch.Tab || after == Ch.Newline) return
  }
  const close = percentClosers[open] ?? open
  const nests = close != open

  input.advance(pos + 1)
  let depth = 1
  while (input.next != Ch.EOF) {
    if (input.next == Ch.Backslash) {
      input.advance(2)
      continue
    }
    if (nests && input.next == open) depth++
    else if (input.next == close && --depth == 0) break
    input.advance()
  }
  if (input.next == close) input.advance()
  while (input.next != Ch.EOF && isWordChar(input.next) && input.next < 128) input.advance()
  input.acceptToken(PercentLiteral)
}

// ── Regular expressions ───────────────────────────────────────────────────────

// A slash after a value divides and a slash where a value is wanted opens a
// regular expression. The parser settles most of it: where a division cannot
// stand, the slash is a pattern. Where both could, Ruby's own rule decides,
// which is that `a /b/` with a space in front and none behind is a call with a
// pattern for an argument and `a / b` is a division.
function looksLikeRegex(input: InputStream) {
  const before = input.peek(-1)
  const after = input.peek(1)
  const spacedLeft = before == Ch.Space || before == Ch.Tab || before == Ch.Newline || before == Ch.EOF
  const spacedRight = after == Ch.Space || after == Ch.Tab || after == Ch.EOF
  if (spacedLeft && spacedRight) return false
  if (!spacedLeft && !isOpener(before)) return false
  // Where a division could not have stood at all, the pattern is free to run
  // over as many lines as it likes, which is what `/x` mode is for.
  return closes(input, afterOpener(input) ? 4000 : 0)
}

function afterOpener(input: InputStream) {
  for (let back = -1; ; back--) {
    const ch = input.peek(back)
    if (ch == Ch.Space || ch == Ch.Tab) continue
    return ch == Ch.EOF || ch == Ch.Newline || isOpener(ch)
  }
}

function isOpener(ch: number) {
  return (
    ch == Ch.ParenL ||
    ch == Ch.BracketL ||
    ch == Ch.BraceL ||
    ch == Ch.Comma ||
    ch == Ch.Equals ||
    ch == Ch.Tilde ||
    ch == Ch.Bang ||
    ch == Ch.Pipe ||
    ch == Ch.Amp ||
    ch == Ch.Semicolon ||
    ch == Ch.Newline
  )
}

function closes(input: InputStream, overrun: number) {
  const limit = 400 + overrun
  let lines = 0
  for (let pos = 1; pos < limit; pos++) {
    const ch = input.peek(pos)
    if (ch == Ch.EOF) return false
    if (ch == Ch.Newline && !overrun) return false
    if (ch == Ch.Newline && ++lines > 40) return false
    if (ch == Ch.Backslash) {
      pos++
      continue
    }
    if (ch == Ch.Slash) return true
  }
  return false
}

export const regexes = new ExternalTokenizer((input: InputStream, stack: Stack) => {
  if (input.next != Ch.Slash) return

  if (stack.canShift(RegexEnd)) {
    input.advance()
    while (input.next != Ch.EOF && input.next < 128 && isWordChar(input.next)) input.advance()
    return input.acceptToken(RegexEnd)
  }

  if (!stack.canShift(RegexStart)) return
  if (stack.canShift(StringContent)) return
  if (!looksLikeRegex(input)) return
  input.advance()
  input.acceptToken(RegexStart)
})

// ── Words and brackets that mean two things ───────────────────────────────────

// `if`, `unless`, `while` and `until` open a statement at the start of a line
// and trail one everywhere else. This grammar skips newlines, so the line is
// the only thing that tells `x = 1` followed by `if y` from `x = 1 if y`.
const modifiers: Array<[string, number]> = [
  ["if", ModIf],
  ["unless", ModUnless],
  ["while", ModWhile],
  ["until", ModUntil]
]

/// A call written without parentheses takes its arguments from the line it
/// stands on. Nothing else in this grammar can see a newline, so the place
/// where one would end the argument list is marked with a token of no width.
/// It extends rather than replaces the tokens around it, so the argument that
/// follows is still read as itself.
export const lineMarks = new ExternalTokenizer(
  (input: InputStream) => {
    if (atLineStart(input)) return
    // The mark stands where the previous token ended, which is in front of the
    // space that follows it, so what comes after that space is what says
    // whether the line has ended. A comment ends it as squarely as a newline,
    // and a backslash carries it on.
    let pos = 0
    for (;;) {
      const ch = input.peek(pos)
      if (ch == Ch.Space || ch == Ch.Tab || ch == Ch.Return) pos++
      else if (ch == Ch.Backslash && input.peek(pos + 1) == Ch.Newline) pos += 2
      else if (ch == Ch.Hash) { while (input.peek(pos) != Ch.Newline && input.peek(pos) != Ch.EOF) pos++ }
      else break
    }
    if (!pos || !opensArgument(input, pos)) return
    input.acceptToken(sameLine)
  },
  {extend: true}
)

// `puts -x` passes a value and `count - x` takes one from another, and the
// space is the whole of the difference. Ruby reads the second character of the
// pair the same way: a sign that touches what follows it opens an argument, and
// one with room after it goes on with the expression. Everything that could
// only ever begin a value opens an argument whatever follows it.
function opensArgument(input: InputStream, pos: number) {
  const ch = input.peek(pos)
  if (ch < 0 || ch == Ch.Newline) return false
  if (isWordChar(ch) || ch == Ch.Quote || ch == Ch.Apostrophe || ch == Ch.Backtick ||
      ch == Ch.At || ch == Ch.Dollar || ch == Ch.BracketL) return true
  if (ch == Ch.Colon) return input.peek(pos + 1) != Ch.Colon
  if (ch == Ch.Star || ch == Ch.Amp || ch == Ch.Dash || ch == Ch.Plus ||
      ch == Ch.Slash || ch == Ch.Percent || ch == Ch.Bang || ch == Ch.Tilde ||
      ch == Ch.Less) {
    const after = input.peek(pos + 1)
    return after != Ch.Space && after != Ch.Tab && after != Ch.Newline &&
      after != Ch.Equals && after != Ch.EOF
  }
  return false
}

/// `A::B` reaches into a constant and `::B` starts again at the top of the
/// tree, and the two are the same two characters. What tells them apart is
/// whether anything is waiting to be reached into, which is the parser's
/// question rather than the text's: where the ordinary `::` may be shifted it
/// is the one meant, and after `class X <`, an `=` or a `(` it may not be.
export const scopes = new ExternalTokenizer((input: InputStream, stack: Stack) => {
  if (input.next != Ch.Colon) return
  if (input.peek(1) == Ch.Colon) {
    if (!stack.canShift(TopScope) || stack.canShift(ScopeOp)) return
    input.advance(2)
    return input.acceptToken(TopScope)
  }
  // A hash key written as a string ends in a quote, and the colon that makes
  // it a key is written against that quote. With a space in front of it the
  // same colon is the middle of a ternary, which is Ruby's rule as well.
  const before = input.peek(-1)
  if (before != Ch.Quote && before != Ch.Apostrophe) return
  if (!stack.canShift(LabelColon)) return
  input.advance()
  input.acceptToken(LabelColon)
})

/// `{` opens a block after a call and a hash everywhere else. The parser knows
/// where a block may stand, so it is asked, and the answer decides which token
/// this is. The same question settles the two parentheses, the two `do`s and
/// the two `rescue`s.
export const contextual = new ExternalTokenizer((input: InputStream, stack: Stack) => {
  // `x rescue nil` catches an error in one expression and `rescue` on a line of
  // its own opens a clause. Ruby tells them apart by the newline, and so does
  // this: only the second may stand at the start of a line.
  if (input.next == Ch.LowerR && matches(input, "rescue") && !isWordChar(input.peek(6))) {
    const opensAClause = atStatementStart(input)
    input.advance(6)
    return input.acceptToken(opensAClause ? RescueWord : ModRescue)
  }

  // The pipe that closes a block's parameters is the same character as the one
  // that ors two numbers, and `{ |i, k = 0| ... }` puts a number in front of it.
  // Only the closing pipe may stand where the parameters end.
  if (input.next == Ch.Pipe && stack.canShift(BlockParamsEnd)) {
    input.advance()
    return input.acceptToken(BlockParamsEnd)
  }

  // `a ? b:c` is a ternary and `f :c` passes a symbol, and both spell the colon
  // against the name that follows it. Only one of them can be waiting for the
  // middle of a ternary, so the parser is asked which is.
  if (input.next == Ch.Colon && input.peek(1) != Ch.Colon && stack.canShift(TernaryColon)) {
    input.advance()
    return input.acceptToken(TernaryColon)
  }

  // `1..` runs to no end and `1 .. 5` runs to five. Whether the range has a
  // right-hand side is a question about what follows the dots, and the parser
  // would have to guess before it could see that far.
  if (input.next == Ch.Dot && input.peek(1) == Ch.Dot) {
    let pos = input.peek(2) == Ch.Dot ? 3 : 2
    while (input.peek(pos) == Ch.Space || input.peek(pos) == Ch.Tab) pos++
    const after = input.peek(pos)
    if (after == Ch.EOF || after == Ch.Newline || after == Ch.Return || after == Ch.ParenR ||
        after == Ch.BracketR || after == Ch.BraceR || after == Ch.Comma || after == Ch.Semicolon) {
      input.advance(input.peek(2) == Ch.Dot ? 3 : 2)
      return input.acceptToken(EndlessRangeOp)
    }
    return
  }

  // `name:` is a hash key and `Name::Other` is a path through two constants.
  // A regular token would take the longer match and read `A::B` as the key `A:`
  // followed by the symbol `:B`, so the second colon is looked at first.
  if ((stack.canShift(Label) || stack.canShift(sameLine)) &&
      isWordChar(input.next) && !(input.next >= Ch.Zero && input.next <= Ch.Nine)) {
    let pos = 0
    while (isWordChar(input.peek(pos))) pos++
    if (input.peek(pos) == Ch.Colon && input.peek(pos + 1) != Ch.Colon) {
      input.advance(pos + 1)
      return input.acceptToken(Label)
    }
  }

  // `def name=(v)` defines a setter and `def name = v` is a one-line method.
  // The `=` belongs to the name only when it is written against it, which is
  // Ruby's own rule and one no grammar can see.
  if (stack.canShift(SetterName) && (isWordChar(input.next) && !(input.next >= Ch.Zero && input.next <= Ch.Nine))) {
    let pos = 0
    while (isWordChar(input.peek(pos))) pos++
    if (input.peek(pos) == Ch.Equals) {
      const after = input.peek(pos + 1)
      if (after != Ch.Equals && after != Ch.Greater && after != Ch.Tilde) {
        input.advance(pos + 1)
        return input.acceptToken(SetterName)
      }
    }
  }

  if (!atStatementStart(input)) {
    for (const [word, term] of modifiers) {
      if (input.next != word.charCodeAt(0) || !matches(input, word)) continue
      if (isWordChar(input.peek(word.length)) || !stack.canShift(term)) break
      input.advance(word.length)
      return input.acceptToken(term)
    }
  }

  // `while x do` and `xs.each do` both spell the word the same way, and only a
  // loop may take the first. Asking the parser settles it before the word is
  // ever read as a keyword.

  if (input.next == Ch.LowerD && input.peek(1) == Ch.LowerO && !isWordChar(input.peek(2))) {
    if (stack.canShift(LoopDo)) {
      input.advance(2)
      return input.acceptToken(LoopDo)
    }
    return
  }

  // A block belongs to the call it is written against, and a call ends at the
  // end of its line. So a brace that opens a line opens a hash, however much
  // the parser would have room for a block: `{ ok: true }` on a line of its own
  // is the value a method hands back.
  if (input.next == Ch.BraceL) {
    if (atLineStart(input) || !stack.canShift(BlockBrace)) return
    input.advance()
    return input.acceptToken(BlockBrace)
  }

  // The parenthesis after `def name` opens a parameter list, and the one after
  // anything else opens an expression. Only the first of those may stand where
  // a parameter list may stand, so the parser is asked which this is rather
  // than left to read `(x = 1)` both ways. Both belong to what precedes them,
  // so a parenthesis that opens a line belongs to neither.
  if (input.next != Ch.ParenL || atLineStart(input)) return
  if (stack.canShift(ParamParen)) {
    input.advance()
    return input.acceptToken(ParamParen)
  }
  // And the one that opens an argument list is told from the one that groups an
  // expression the same way: only after something that could be called.
  if (stack.canShift(ArgParen)) {
    input.advance()
    input.acceptToken(ArgParen)
  }
})
