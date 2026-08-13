## 0.2.0 (unreleased)

### New features

Five things ordinary published Ruby does that this grammar could not read,
found by parsing 12000 files of gems rather than the Rosetta Code corpus the
first release was written on. That corpus went from 88.46% to 95.19% clean.

A constant may be named from the top of the tree. `class X < ::Rails::Railtie`
names the class the application defined even where the one being written has a
Railtie of its own. Which of the two a `::` opens is a question about what came
before it, so tokens.ts asks the parser: where the ordinary `::` may be shifted
it is the one meant. tree-sitter-ruby settles the same question by requiring the
ordinary one to touch the name in front of it.

A hash key may be a quoted string. `'xmlns:xlink': href` is how a key with a
colon in it is written, and the colon has to touch the closing quote; with a
space in front of it the same colon is the middle of a ternary. A parenthesised
argument list also takes `foo(bar:)`, which passes what `bar` holds under the
name it has.

A brace that opens a line opens a hash. A block belongs to the call it is
written against and a call ends at the end of its line, so `{ ok: true }` on a
line of its own is the value a method hands back.

A method may take its parameters without parentheses: `def proceed point,
*args, &block`.

## 0.1.2 (2026-08-06)

The repository link, which npm renders as a link and a browser cannot follow
with `git+` in front of it.

## 0.1.1 (2026-07-29)

A line in the README saying what this was written for, and a link to the
platform it was written for. Nothing in the code changed.

## 0.1.0 (2026-07-27)

### First release

Ruby language support: a Lezer grammar covering Ruby 3.3, plus highlighting,
folding, indentation and completion.

There is an existing `codemirror-lang-ruby`, and it is good at the famously
hard parts of Ruby's lexer. What it is not good at is ordinary code. On the
same 1445 Ruby files from Rosetta Code, that package parses 790 of them with no
error node (54.70%, 3557 error nodes); this one parses 1382 (95.64%, 223 error
nodes). Of the 63 files this one does not parse, 39 are not Ruby.

The difference is mostly one rule. Ruby ends a statement at a newline, and a
grammar that skips newlines cannot see where `x = 1` stops and `if y` starts.
