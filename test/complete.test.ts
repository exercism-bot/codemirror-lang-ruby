// These tests put the cursor at the `§` in a piece of code and ask every
// completion source of the language which names it offers there.

import {test} from "node:test"
import assert from "node:assert"
import {ruby} from "../dist/index.js"
import {EditorState} from "@codemirror/state"
import {CompletionContext} from "@codemirror/autocomplete"
import type {CompletionResult, CompletionSource} from "@codemirror/autocomplete"

function optionsAt(code: string, explicit = false) {
  const pos = code.indexOf("§")
  const doc = code.slice(0, pos) + code.slice(pos + 1)
  const state = EditorState.create({doc, extensions: [ruby()]})
  const context = new CompletionContext(state, pos, explicit)
  const sources = state.languageDataAt<CompletionSource>("autocomplete", pos)
  const labels: string[] = []
  for (const source of sources) {
    const result = source(context) as CompletionResult | null
    if (result) for (const option of result.options) labels.push(option.label)
  }
  return labels
}

test("keywords, snippets and the core classes are offered", () => {
  const labels = optionsAt("x = 1\nwh§")
  assert.ok(labels.includes("while"))
  assert.ok(labels.includes("def"))
  assert.ok(labels.includes("Integer"))
  assert.ok(labels.includes("puts"))
})

test("a method's parameters and locals are offered inside it", () => {
  const labels = optionsAt("def score(word, bonus = 0)\n  total = 1\n  t§\nend")
  for (const name of ["word", "bonus", "total", "score"]) assert.ok(labels.includes(name), name)
})

test("a local is offered once it has been assigned", () => {
  const labels = optionsAt("def run\n  a§\n  later = 1\nend")
  assert.ok(!labels.includes("later"))
})

test("a method body doesn't see the locals around it", () => {
  const labels = optionsAt("outer = 1\ndef run\n  o§\nend")
  assert.ok(!labels.includes("outer"))
})

test("a block sees the locals around it, and keeps its own parameters", () => {
  const inside = optionsAt("def run(list)\n  sum = 0\n  list.each { |item| s§ }\n  i\nend")
  assert.ok(inside.includes("sum"))
  assert.ok(inside.includes("item"))
  const after = optionsAt("def run(list)\n  sum = 0\n  list.each { |item| s }\n  i§\nend")
  assert.ok(!after.includes("item"))
})

test("methods, classes and constants defined anywhere are offered", () => {
  const labels = optionsAt("class Robot\n  LIMIT = 3\n  def go\n    m§\n  end\n\n  def move\n  end\nend")
  for (const name of ["move", "go", "Robot", "LIMIT"]) assert.ok(labels.includes(name), name)
})

test("names bound by multiple assignment, for, rescue and patterns are offered", () => {
  const labels = optionsAt(
    "def run(v)\n  a, b = 1, 2\n  for i in 1..3 do end\n  begin\n  rescue => err\n  end\n" +
    "  case v\n  in [first, *rest] then 1\n  end\n  x§\nend"
  )
  for (const name of ["a", "b", "i", "err", "first", "rest"]) assert.ok(labels.includes(name), name)
})

test("keyword parameters are offered without their colon", () => {
  const labels = optionsAt("def run(size:, mode: :fast)\n  s§\nend")
  assert.ok(labels.includes("size"))
  assert.ok(labels.includes("mode"))
})

test("instance variables of the class are offered after @", () => {
  const labels = optionsAt("class Clock\n  def initialize\n    @hours = 0\n  end\n  def to_s\n    @h§\n  end\nend")
  assert.ok(labels.includes("@hours"))
})

test("after a dot, methods are offered and keywords are not", () => {
  const labels = optionsAt("list = [1]\nlist.ma§")
  assert.ok(labels.includes("map"))
  assert.ok(!labels.includes("while"))
  assert.ok(!labels.includes("list"))
})

test("nothing is offered inside a string or a comment", () => {
  assert.deepEqual(optionsAt('name = 1\nx = "na§"'), [])
  assert.deepEqual(optionsAt("name = 1\n# na§"), [])
})

test("code inside an interpolation is completed", () => {
  const labels = optionsAt('name = 1\nx = "hi #{na§}"')
  assert.ok(labels.includes("name"))
})
