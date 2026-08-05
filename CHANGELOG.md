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
