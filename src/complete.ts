import {syntaxTree} from "@codemirror/language"
import {
  Completion,
  CompletionContext,
  CompletionResult,
  CompletionSource,
  completeFromList,
  ifNotIn,
  snippetCompletion
} from "@codemirror/autocomplete"
import type {SyntaxNode} from "@lezer/common"
import type {Text} from "@codemirror/state"

/// Snippets for the constructs written most often in Ruby.
export const snippets: readonly Completion[] = [
  snippetCompletion("def ${name}\n\t${}\nend", {label: "def", detail: "method", type: "keyword"}),
  snippetCompletion("def ${name}(${params})\n\t${}\nend", {label: "def", detail: "method with parameters", type: "keyword"}),
  snippetCompletion("def ${name}(${params}) = ${}", {label: "def", detail: "endless method", type: "keyword"}),
  snippetCompletion("def self.${name}(${params})\n\t${}\nend", {label: "def", detail: "class method", type: "keyword"}),
  snippetCompletion("class ${Name}\n\t${}\nend", {label: "class", detail: "definition", type: "keyword"}),
  snippetCompletion("class ${Name} < ${Parent}\n\t${}\nend", {label: "class", detail: "subclass", type: "keyword"}),
  snippetCompletion("module ${Name}\n\t${}\nend", {label: "module", detail: "definition", type: "keyword"}),
  snippetCompletion("if ${condition}\n\t${}\nend", {label: "if", detail: "block", type: "keyword"}),
  snippetCompletion("if ${condition}\n\t${}\nelse\n\t${}\nend", {label: "if", detail: "/ else block", type: "keyword"}),
  snippetCompletion("unless ${condition}\n\t${}\nend", {label: "unless", detail: "block", type: "keyword"}),
  snippetCompletion("case ${value}\nwhen ${match}\n\t${}\nelse\n\t${}\nend", {label: "case", detail: "/ when", type: "keyword"}),
  snippetCompletion("case ${value}\nin ${pattern}\n\t${}\nend", {label: "case", detail: "/ in pattern", type: "keyword"}),
  snippetCompletion("while ${condition}\n\t${}\nend", {label: "while", detail: "loop", type: "keyword"}),
  snippetCompletion("until ${condition}\n\t${}\nend", {label: "until", detail: "loop", type: "keyword"}),
  snippetCompletion("begin\n\t${}\nrescue ${StandardError} => ${error}\n\t${}\nend", {label: "begin", detail: "/ rescue", type: "keyword"}),
  snippetCompletion("each do |${item}|\n\t${}\nend", {label: "each", detail: "do block", type: "method"}),
  snippetCompletion("map { |${item}| ${} }", {label: "map", detail: "block", type: "method"}),
  snippetCompletion("do |${item}|\n\t${}\nend", {label: "do", detail: "block", type: "keyword"}),
  snippetCompletion("->(${params}) { ${} }", {label: "->", detail: "lambda", type: "keyword"})
]

const keywords = (
  "alias and begin break case class def defined? do else elsif end ensure false for if " +
  "in module next nil not or redo rescue retry return self super then true undef unless " +
  "until when while yield __FILE__ __LINE__ __dir__ __method__"
)
  .split(" ")
  .map(label => ({label, type: "keyword"}))

// Methods from Kernel and Module that are called with no receiver, the way
// keywords are.
const kernelMethods = (
  "puts print p pp gets require require_relative attr_accessor attr_reader attr_writer " +
  "include extend prepend private public protected module_function raise loop catch " +
  "throw lambda proc format sprintf printf rand sleep freeze block_given?"
)
  .split(" ")
  .map(label => ({label, type: "function"}))

const types = [
  "Array", "Hash", "String", "Symbol", "Integer", "Float", "Numeric", "Rational", "Complex",
  "Range", "Regexp", "Struct", "Set", "Time", "File", "Dir", "IO", "Enumerable", "Comparable",
  "Kernel", "Object", "BasicObject", "Module", "Class", "Proc", "Method", "Thread", "Mutex",
  "Exception", "StandardError", "RuntimeError", "ArgumentError", "TypeError", "NameError",
  "NoMethodError", "NotImplementedError", "ZeroDivisionError", "IndexError", "KeyError",
  "RangeError", "StopIteration", "Math", "Data", "Enumerator", "Float::INFINITY"
].map(label => ({label, type: "class"}))

// Methods of the core classes, offered after a `.`.
const coreMethods = [
  "each", "each_with_index", "each_with_object", "each_char", "each_slice", "each_cons", "map",
  "flat_map", "filter_map", "select", "filter", "reject", "reduce", "inject", "sort", "sort_by",
  "min", "max", "min_by", "max_by", "minmax", "sum", "count", "find", "detect", "find_index",
  "group_by", "partition", "chunk_while", "slice_when", "tally", "zip", "take", "take_while",
  "drop", "drop_while", "first", "last", "reverse", "uniq", "flatten", "compact", "join",
  "split", "chars", "bytes", "lines", "gsub", "sub", "tr", "delete", "squeeze", "match",
  "match?", "scan", "start_with?", "end_with?", "include?", "chomp", "strip", "upcase",
  "downcase", "capitalize", "swapcase", "center", "ljust", "rjust", "length", "size",
  "empty?", "any?", "all?", "none?", "one?", "zero?", "positive?", "negative?", "even?",
  "odd?", "nil?", "is_a?", "times", "upto", "downto", "step", "abs", "round", "floor",
  "ceil", "divmod", "digits", "pow", "to_s", "to_i", "to_f", "to_a", "to_h", "to_sym",
  "to_r", "keys", "values", "key?", "fetch", "dig", "merge", "transform_values",
  "transform_keys", "push", "pop", "shift", "unshift", "insert", "concat", "product",
  "combination", "permutation", "rotate", "sample", "shuffle", "with_index", "with_object",
  "freeze", "frozen?", "dup", "clone", "inspect", "respond_to?", "send", "public_send",
  "tap", "then", "new", "call", "format"
].map(label => ({label, type: "method"}))

/// Keywords, the methods called without a receiver, the core classes and the
/// snippets.
export const globalCompletion: CompletionSource = completeFromList([
  ...snippets, ...keywords, ...kernelMethods, ...types
])

/// The methods of the core classes.
export const memberCompletion: CompletionSource = completeFromList(coreMethods)

// A method, class or module body starts a fresh set of local variables. A block
// sees the variables around it, and its own parameters and variables stay
// inside it.
const methodScopes = new Set([
  "Program", "MethodDefinition", "SingletonMethodDefinition", "ClassDefinition",
  "SingletonClassDefinition", "ModuleDefinition"
])
const blockScopes = new Set(["BraceBlock", "DoBlock", "Lambda"])

const noCompletion = [
  "String", "StringContent", "PercentLiteral", "Heredoc", "HeredocBody", "Regex", "Symbol",
  "SymbolLiteral", "QuotedSymbol", "CharLiteral", "LineComment", "BlockComment", "EndMarker",
  "MethodName", "ParameterName", "Label"
]

// Code inside `#{...}` is code, and the rest of a string is text.
function inLiteral(node: SyntaxNode) {
  for (let p: SyntaxNode | null = node; p; p = p.parent) {
    if (p.name == "Interpolation") return false
    if (p.name == "String" || p.name == "Regex" || p.name == "QuotedSymbol") return true
  }
  return false
}

type Def = {name: string, type: string, from: number}

function text(doc: Text, node: SyntaxNode) {
  return doc.sliceString(node.from, node.to)
}

// A parameter list, the block parameters, or the parameter list of a lambda
// that belongs to a scope.
function gatherParameters(doc: Text, list: SyntaxNode, out: Def[]) {
  for (let ch = list.firstChild; ch; ch = ch.nextSibling) {
    if (ch.name == "ParameterName") out.push({name: text(doc, ch), type: "variable", from: ch.from})
    else if (ch.name == "KeywordParameter") {
      const label = ch.getChild("Label")
      if (label) out.push({name: text(doc, label).replace(/:$/, ""), type: "variable", from: label.from})
    } else if (ch.name != "BraceBlock" && ch.name != "DoBlock") gatherParameters(doc, ch, out)
  }
}

// The names bound by a pattern in `case ... in`.
function gatherPattern(doc: Text, node: SyntaxNode, out: Def[]) {
  for (let ch = node.firstChild; ch; ch = ch.nextSibling) {
    if (ch.name == "Identifier") out.push({name: text(doc, ch), type: "variable", from: ch.from})
    else if (ch.name == "ShorthandEntry") {
      out.push({name: text(doc, ch).replace(/:$/, ""), type: "variable", from: ch.from})
    } else if (ch.name == "HashEntry") {
      const value = ch.lastChild
      if (value && value.name != "Label") gatherPattern(doc, ch, out)
    } else if (ch.name != "PinnedVariable" && ch.name != "MemberExpression" &&
               ch.name != "ScopeExpression" && ch.name != "Label") gatherPattern(doc, ch, out)
  }
}

function assignedName(doc: Text, target: SyntaxNode | null, out: Def[]) {
  if (target?.name == "Identifier") out.push({name: text(doc, target), type: "variable", from: target.from})
}

// The local variables and parameters declared directly in a scope. Nested
// scopes are left out, apart from the parameters of a block or method that
// opens the scope itself.
function gatherLocals(doc: Text, scope: SyntaxNode): Def[] {
  const out: Def[] = []
  const visit = (node: SyntaxNode) => {
    for (let ch = node.firstChild; ch; ch = ch.nextSibling) {
      if (methodScopes.has(ch.name) || blockScopes.has(ch.name)) continue
      switch (ch.name) {
        case "ParameterList":
        case "BlockParameters":
          gatherParameters(doc, ch, out)
          continue
        case "Assignment":
        case "OperatorAssignment":
          assignedName(doc, ch.firstChild, out)
          break
        case "ExpressionStatement": {
          // `a, b = 1, 2`: the names before the assignment are targets too.
          let hasAssignment = false
          for (let c = ch.firstChild; c; c = c.nextSibling) if (c.name == "Assignment") hasAssignment = true
          if (hasAssignment) {
            for (let c = ch.firstChild; c && c.name != "Assignment"; c = c.nextSibling) {
              assignedName(doc, c, out)
              if (c.name == "SplatExpression") assignedName(doc, c.lastChild, out)
            }
          }
          break
        }
        case "ForStatement":
          for (let c = ch.firstChild; c && c.name != "in"; c = c.nextSibling) assignedName(doc, c, out)
          break
        case "RescueBinding":
          assignedName(doc, ch.lastChild, out)
          break
        case "InClause":
          for (let c = ch.firstChild; c && c.name != "then" && c.name != "Body"; c = c.nextSibling) {
            if (c.name == "Identifier") assignedName(doc, c, out)
            else gatherPattern(doc, c, out)
          }
          break
      }
      visit(ch)
    }
  }
  if (scope.name == "Lambda" || scope.name == "MethodDefinition" || scope.name == "SingletonMethodDefinition") {
    const params = scope.getChild("ParameterList")
    if (params) gatherParameters(doc, params, out)
  }
  visit(scope)
  return out
}

// Methods, classes, modules and constants defined anywhere in the file. Ruby
// finds these by name at run time, so where they are written doesn't limit
// where they can be used.
function gatherGlobals(doc: Text, top: SyntaxNode, members: boolean): Def[] {
  const out: Def[] = []
  const cursor = top.cursor()
  do {
    const node = cursor.node
    if (node.name == "MethodName") {
      const name = text(doc, node)
      if (/^[A-Za-z_]/.test(name)) out.push({name, type: "method", from: node.from})
    } else if (!members && (node.name == "ClassDefinition" || node.name == "ModuleDefinition")) {
      const names = node.getChildren("Constant")
      const last = names[names.length - 1]
      if (last) out.push({name: text(doc, last), type: "class", from: last.from})
    } else if (!members && node.name == "Assignment" && node.firstChild?.name == "Constant") {
      out.push({name: text(doc, node.firstChild), type: "constant", from: node.from})
    }
  } while (cursor.next())
  return out
}

function gatherInstanceVariables(doc: Text, node: SyntaxNode): Def[] {
  let scope: SyntaxNode = node
  for (let p: SyntaxNode | null = node; p; p = p.parent) {
    scope = p
    if (p.name == "ClassDefinition" || p.name == "ModuleDefinition" || p.name == "SingletonClassDefinition") break
  }
  const out: Def[] = []
  const cursor = scope.cursor()
  do {
    if (cursor.name == "InstanceVariable" || cursor.name == "ClassVariable") {
      out.push({name: doc.sliceString(cursor.from, cursor.to), type: "variable", from: cursor.from})
    }
  } while (cursor.next())
  return out
}

function dedupe(defs: Def[], skip: (d: Def) => boolean): Completion[] {
  const seen = new Set<string>()
  const result: Completion[] = []
  for (const d of defs) {
    if (seen.has(d.name) || skip(d)) continue
    seen.add(d.name)
    result.push({label: d.name, type: d.type})
  }
  return result
}

/// Completes the names declared in the file. Local variables and parameters
/// are offered in the scope that declares them, once they have been declared.
/// Methods, classes and constants are offered everywhere. After `@`, the
/// instance variables of the surrounding class are offered.
export const localCompletionSource: CompletionSource = (context: CompletionContext): CompletionResult | null => {
  const doc = context.state.doc
  const tree = syntaxTree(context.state)
  const inner = tree.resolveInner(context.pos, -1)
  if (noCompletion.includes(inner.name) || inLiteral(inner)) return null

  if (inner.name == "InstanceVariable" || inner.name == "ClassVariable") {
    const options = dedupe(gatherInstanceVariables(doc, inner), d => d.from == inner.from)
    return {from: inner.from, options, validFor: /^@{1,2}\w*$/}
  }

  const word = context.matchBefore(/[A-Za-z_][\w]*[?!]?$/)
  if (!word && !context.explicit) return null
  const from = word ? word.from : context.pos

  const before = doc.sliceString(Math.max(0, from - 2), from)
  const isMember = /(\.|&\.)$/.test(before) && !/\.\.$/.test(before)

  const defs: Def[] = []
  if (!isMember) {
    for (let p: SyntaxNode | null = inner; p; p = p.parent) {
      if (!blockScopes.has(p.name) && !methodScopes.has(p.name)) continue
      for (const d of gatherLocals(doc, p)) if (d.from < from) defs.push(d)
      if (methodScopes.has(p.name)) break
    }
  }
  defs.push(...gatherGlobals(doc, tree.topNode, isMember))

  return {
    from,
    options: dedupe(defs, d => d.from == from),
    validFor: /^[\w]*[?!]?$/
  }
}

/// Completes a method of the core classes after a `.`.
export const memberMethodSource: CompletionSource = (context: CompletionContext) => {
  const inner = syntaxTree(context.state).resolveInner(context.pos, -1)
  if (noCompletion.includes(inner.name) || inLiteral(inner)) return null
  const word = context.matchBefore(/[A-Za-z_]\w*[?!]?$/)
  const from = word ? word.from : context.pos
  const before = context.state.doc.sliceString(Math.max(0, from - 2), from)
  if (!/(\.|&\.)$/.test(before) || /\.\.$/.test(before)) return null
  return memberCompletion(context)
}

/// Completes keywords, snippets, the core classes and the methods called
/// without a receiver, everywhere outside strings, comments, symbols and
/// member access.
export const keywordSource: CompletionSource = ifNotIn(noCompletion, (context: CompletionContext) => {
  if (inLiteral(syntaxTree(context.state).resolveInner(context.pos, -1))) return null
  const word = context.matchBefore(/[A-Za-z_]\w*[?!]?$/)
  const from = word ? word.from : context.pos
  const before = context.state.doc.sliceString(Math.max(0, from - 2), from)
  if (/(\.|&\.|::)$/.test(before) && !/\.\.$/.test(before)) return null
  return globalCompletion(context)
})
