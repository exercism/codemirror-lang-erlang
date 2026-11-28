// These tests put the cursor at the `‸` in each snippet of code and ask every
// completion source the language provides what it would offer there.

import {test} from "node:test"
import assert from "node:assert"
import {erlang} from "../dist/index.js"
import {EditorState} from "@codemirror/state"
import {ensureSyntaxTree} from "@codemirror/language"
import {CompletionContext} from "@codemirror/autocomplete"
import type {CompletionResult, CompletionSource} from "@codemirror/autocomplete"

async function labelsAt(code: string, explicit = false) {
  const pos = code.indexOf("‸")
  const doc = code.slice(0, pos) + code.slice(pos + 1)
  // A new state parses for a few milliseconds and then stops, which on a busy
  // machine leaves the tree unfinished. This finishes the parse, and the empty
  // transaction hands the finished tree to the state.
  const created = EditorState.create({doc, extensions: [erlang()]})
  ensureSyntaxTree(created, doc.length, 5000)
  const state = created.update({}).state
  const context = new CompletionContext(state, pos, explicit)
  const sources = state.languageDataAt<CompletionSource>("autocomplete", pos)
  const labels: string[] = []
  for (const source of sources) {
    const result = (await source(context)) as CompletionResult | null
    if (result) for (const option of result.options) labels.push(option.label)
  }
  return labels
}

async function offers(code: string, ...names: string[]) {
  const labels = await labelsAt(code)
  for (const name of names)
    assert.ok(labels.includes(name), `expected ${name} at the cursor in ${JSON.stringify(code)}`)
}

async function withholds(code: string, ...names: string[]) {
  const labels = await labelsAt(code)
  for (const name of names)
    assert.ok(!labels.includes(name), `did not expect ${name} at the cursor in ${JSON.stringify(code)}`)
}

test("keywords, guards, built-in functions and snippets are offered", async () => {
  await offers("f(X) -> le‸", "length", "lists")
  await offers("f(X) when is_‸", "is_integer", "is_list")
  await offers("f(X) -> ca‸", "case")
  await offers("f(X) -> re‸", "receive", "rem")
  await offers("f(X) -> fu‸", "fun", "function")
})

test("a module's functions are offered after its name and a colon", async () => {
  await offers("f(L) -> lists:‸", "map", "foldl", "reverse", "seq")
  await offers("f(M) -> maps:g‸", "get", "keys")
  await offers("f(S) -> string:‸", "split", "trim", "uppercase")
  await offers("f() -> io:‸", "format", "fwrite")
  await withholds("f(L) -> lists:‸", "case", "length", "is_list", "f")
  await withholds("f(L) -> mymod:‸", "map", "case", "f")
})

test("attribute names are offered after a hyphen at the start of a line", async () => {
  await offers("-mo‸", "module")
  await offers("-module(m).\n-exp‸", "export")
  await offers("-‸", "record", "define", "spec")
  await withholds("-mo‸", "case", "length")
})

test("the file's functions are offered with their arities", async () => {
  await offers("add(X, Y) -> X + Y.\nmain() -> ad‸", "add")
  await offers("-export([ad‸]).\nadd(X, Y) -> X + Y.\nadd(X) -> X.\n", "add/1", "add/2")
  await offers("double(X) -> 2 * X.\nmain(L) -> lists:map(fun dou‸, L).", "double/1")
})

test("variables are offered in their own clause only", async () => {
  await offers("area(Width, Height) -> Wid‸", "Width", "Height")
  await offers("f(X) -> Total = X * 2, Tot‸", "Total")
  await withholds("area(Width, Height) -> Width * Height;\narea(Size) -> Wid‸", "Width", "Height")
  await withholds("area(Width) -> Width.\nother() -> Wid‸", "Width")
})

test("a fun sees the variables around it, and its own stay inside it", async () => {
  await offers("f(L, N) -> lists:map(fun(Item) -> Ite‸ end, L).", "Item", "N")
  await withholds("f(L) -> G = fun(Inner) -> Inner end, In‸", "Inner")
})

test("a comprehension's generator variables stay inside it", async () => {
  await offers("f(L) -> [Elem * 2 || Elem <- L, El‸ > 0].", "Elem")
  await withholds("f(L) -> X = [Elem || Elem <- L], El‸", "Elem")
})

test("macros are offered after a question mark", async () => {
  await offers("-define(LIMIT, 10).\nf() -> ?LI‸", "LIMIT", "MODULE")
  await offers("-define(square(X), X * X).\nf() -> ?‸", "square")
  await withholds("-define(LIMIT, 10).\nf() -> ?LI‸", "case", "length", "f")
})

test("records are offered after a hash, and their fields after the name", async () => {
  const records = "-record(point, {x = 0 :: integer(), y = 0}).\n-record #box{width, height}.\n"
  await offers(records + "f() -> #‸", "point", "box")
  await offers(records + "f(P) -> P#point.‸", "x", "y")
  await offers(records + "f() -> #box{wi‸}", "width", "height")
  await withholds(records + "f(P) -> P#point.‸", "width", "case")
})

test("nothing is offered in strings and comments", async () => {
  await withholds("f(Name) -> \"Na‸\".", "Name", "length")
  await withholds("f(Name) -> ok. % Na‸", "Name", "case")
  await withholds("f(Name) -> \"lists:‸\".", "map")
})

test("names are offered while the clause is still being written", async () => {
  await offers("-module(m).\n\nscore(Word, Bonus) ->\n    Total = length(Word),\n    Tot‸\n\nhelper(X) -> X.\n", "Total", "Bonus", "helper")
  await offers("f(Msg) ->\n    case Msg of\n        {ok, Value} -> Val‸\n", "Value", "Msg")
})
