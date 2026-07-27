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
import {completeFromList, CompletionSource} from "@codemirror/autocomplete"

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

const keywords = (
  "alias and begin break case class def defined? do else elsif end ensure false for if " +
  "in module next nil not or redo rescue retry return self super then true undef unless " +
  "until when while yield __FILE__ __LINE__ __dir__ __method__ lambda proc require " +
  "require_relative attr_accessor attr_reader attr_writer include extend prepend " +
  "private public protected module_function raise loop catch throw"
)
  .split(" ")
  .map(label => ({label, type: "keyword"}))

// The classes and methods somebody reaches for without looking them up, which
// is the half of the core library worth proposing.
const types = [
  "Array", "Hash", "String", "Symbol", "Integer", "Float", "Numeric", "Rational", "Complex",
  "Range", "Regexp", "Struct", "Set", "Time", "File", "Dir", "IO", "Enumerable", "Comparable",
  "Kernel", "Object", "BasicObject", "Module", "Class", "Proc", "Method", "Thread", "Mutex",
  "Exception", "StandardError", "RuntimeError", "ArgumentError", "TypeError", "NameError",
  "NoMethodError", "ZeroDivisionError", "IndexError", "KeyError", "StopIteration", "Math"
].map(label => ({label, type: "class"}))

const methods = [
  "puts", "print", "p", "pp", "gets", "each", "each_with_index", "each_with_object", "map",
  "flat_map", "select", "reject", "reduce", "inject", "sort", "sort_by", "min", "max",
  "min_by", "max_by", "sum", "count", "find", "detect", "group_by", "partition", "zip",
  "take", "take_while", "drop", "drop_while", "first", "last", "reverse", "uniq", "flatten",
  "compact", "join", "split", "gsub", "sub", "match", "scan", "chomp", "strip", "to_s",
  "to_i", "to_f", "to_a", "to_h", "to_sym", "freeze", "frozen?", "dup", "clone", "inspect",
  "respond_to?", "send", "instance_variable_get", "define_method", "new", "times", "upto",
  "downto", "step", "format", "sprintf", "printf"
].map(label => ({label, type: "method"}))

/// Autocompletion for Ruby's keywords and the parts of the core library that
/// are used often enough to be worth proposing.
export const rubyCompletion: CompletionSource = completeFromList([...keywords, ...types, ...methods])

/// Ruby language support, with completion for keywords and the core library.
export function ruby() {
  return new LanguageSupport(rubyLanguage, [rubyLanguage.data.of({autocomplete: rubyCompletion})])
}

export {parser}
