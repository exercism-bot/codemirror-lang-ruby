import {parser} from "./parser.js"
import {
  LRLanguage,
  LanguageSupport,
  indentNodeProp,
  foldNodeProp,
  foldInside,
  delimitedIndent,
  continuedIndent,
  TreeIndentContext
} from "@codemirror/language"
import {styleTags, tags as t} from "@lezer/highlight"
import {CompletionSource} from "@codemirror/autocomplete"
import {keywordSource, memberMethodSource, localCompletionSource, snippets} from "./complete.js"

// A Ruby body is opened by a word and closed by `end`, so there is no bracket
// to hang the indentation on. What decides it is the first word of the line
// being typed: `end`, `else`, `elsif`, `when`, `in`, `rescue` and `ensure`
// belong to the opener rather than to the body, and come back out.
const dedenting = /^\s*(end\b|else\b|elsif\b|when\b|in\b|rescue\b|ensure\b|\})/

function bodyIndent(context: TreeIndentContext) {
  const base = context.lineIndent(context.node.from)
  return dedenting.test(context.textAfter) ? base : base + context.unit
}

const worded =
  "MethodDefinition SingletonMethodDefinition ClassDefinition SingletonClassDefinition " +
  "ModuleDefinition IfStatement UnlessStatement WhileStatement UntilStatement " +
  "ForStatement CaseStatement BeginStatement DoBlock"

const clauses = "ElsifClause ElseClause WhenClause InClause RescueClause EnsureClause"

const foldable =
  "MethodDefinition SingletonMethodDefinition ClassDefinition SingletonClassDefinition " +
  "ModuleDefinition IfStatement UnlessStatement WhileStatement UntilStatement " +
  "ForStatement CaseStatement BeginStatement DoBlock Body BodyWithRescue"

export const rubyLanguage = LRLanguage.define({
  name: "ruby",
  parser: parser.configure({
    props: [
      indentNodeProp.add({
        [worded]: bodyIndent,
        [clauses]: context => context.baseIndent + context.unit,
        "BraceBlock HashLiteral Interpolation": delimitedIndent({closing: "}"}),
        "ParameterList ArgumentList ParenthesizedExpression": delimitedIndent({closing: ")"}),
        ArrayLiteral: delimitedIndent({closing: "]"}),
        "BinaryExpression Assignment": continuedIndent(),
        BlockComment: () => null
      }),
      foldNodeProp.add({
        [foldable]: foldInside,
        "BraceBlock HashLiteral": foldInside,
        ArrayLiteral: foldInside,
        BlockComment: foldInside
      }),
      styleTags({
        "def class module alias undef": t.definitionKeyword,
        "if elsif else unless case when in while until for do then break next redo retry":
          t.controlKeyword,
        "return yield begin rescue ensure end": t.controlKeyword,
        "LoopDo ModIf ModUnless ModWhile ModUntil": t.controlKeyword,
        "RescueWord ModRescue": t.controlKeyword,
        "and or not defined? proc": t.operatorKeyword,
        "self super": t.self,
        nil: t.null,
        "true false": t.bool,
        "Integer Float": t.number,
        "String PercentLiteral CharLiteral": t.string,
        "StringStart StringEnd StringContent": t.string,
        "Heredoc HeredocBody": t.string,
        "Regex RegexStart RegexEnd": t.regexp,
        "Symbol SymbolLiteral": t.atom,
        "SymbolStart QuotedSymbol/StringContent": t.atom,
        Escape: t.escape,
        InterpolationStart: t.special(t.brace),
        LineComment: t.lineComment,
        BlockComment: t.blockComment,
        EndMarker: t.comment,
        "__FILE__ __LINE__ __dir__ __method__": t.standard(t.variableName),
        Constant: t.className,
        "ClassDefinition/Constant ModuleDefinition/Constant": t.definition(t.className),
        "MethodName/Identifier MethodName/Constant": t.definition(t.function(t.variableName)),
        "MethodName/SetterName MethodName/IndexName": t.definition(t.function(t.variableName)),
        "CommandHashEntry/Label ShorthandEntry/Label": t.labelName,
        "MethodCall/Identifier": t.function(t.variableName),
        "MethodCall/MemberExpression/Identifier": t.function(t.propertyName),
        "ParameterName/Identifier": t.definition(t.variableName),
        "MemberExpression/Identifier ScopeExpression/Identifier": t.propertyName,
        Label: t.labelName,
        InstanceVariable: t.special(t.propertyName),
        ClassVariable: t.special(t.propertyName),
        GlobalVariable: t.special(t.variableName),
        NumberedParameter: t.special(t.variableName),
        PinnedVariable: t.special(t.variableName),
        Identifier: t.variableName,
        "= SetterName/=": t.definitionOperator,
        OpAssign: t.updateOperator,
        "CompareOp EqualOp MatchOp BitOp ShiftOp AndOp OrOp PowOp UnaryOp UnaryMethodName":
          t.operator,
        "RangeOp EndlessRangeOp":
          t.operator,
        '+ - "*" "/" % < > "!" ~ ^ & | ? BlockParamsEnd': t.operator,
        "-> =>": t.punctuation,
        "( )": t.paren,
        "ParamParen ArgParen": t.paren,
        "[ ]": t.squareBracket,
        "{ } BlockBrace": t.brace,
        ". &. ::": t.derefOperator,
        ", ;": t.separator,
        TernaryColon: t.punctuation
      })
    ]
  }),
  languageData: {
    commentTokens: {line: "#"},
    closeBrackets: {brackets: ["(", "[", "{", "'", '"', "`"]},
    indentOnInput: /^\s*(end|else|elsif|when|in|rescue|ensure|\}|\)|\])$/
  }
})

/// Autocompletion for Ruby's keywords, snippets and the parts of the core
/// library that are used often enough to be worth proposing.
export const rubyCompletion: CompletionSource = keywordSource

/// Ruby language support, with completion for keywords, snippets, the core
/// library and the names declared in the file.
export function ruby() {
  return new LanguageSupport(rubyLanguage, [
    rubyLanguage.data.of({autocomplete: keywordSource}),
    rubyLanguage.data.of({autocomplete: memberMethodSource}),
    rubyLanguage.data.of({autocomplete: localCompletionSource})
  ])
}

export {localCompletionSource, snippets}
export {parser}
