// The grammar tests prove the tree is right. These prove the things a tree is
// for: that the highlighter attaches tags to it, that the indenter knows where
// a body sits, and that a body folds. A styleTags entry naming a node that does
// not exist is the classic silent failure here, so it is worth a test that
// looks at the classes rather than at the tree.

import {test} from "node:test"
import assert from "node:assert"
import {erlang, erlangLanguage} from "../dist/index.js"
import {highlightTree, tagHighlighter, tags as t} from "@lezer/highlight"
import {EditorState} from "@codemirror/state"
import {foldable, getIndentation} from "@codemirror/language"

const probe = tagHighlighter([
  {tag: t.controlKeyword, class: "controlKeyword"},
  {tag: t.definitionKeyword, class: "definitionKeyword"},
  {tag: t.operatorKeyword, class: "operatorKeyword"},
  {tag: t.atom, class: "atom"},
  {tag: t.character, class: "character"},
  {tag: t.integer, class: "number"},
  {tag: t.float, class: "number"},
  {tag: t.string, class: "string"},
  {tag: t.special(t.string), class: "sigil"},
  {tag: t.escape, class: "escape"},
  {tag: t.lineComment, class: "comment"},
  {tag: t.macroName, class: "macroName"},
  {tag: t.className, class: "className"},
  {tag: t.propertyName, class: "propertyName"},
  {tag: t.typeName, class: "typeName"},
  {tag: t.definition(t.typeName), class: "typeDefinition"},
  {tag: t.definition(t.function(t.variableName)), class: "functionDefinition"},
  {tag: t.function(t.variableName), class: "functionCall"},
  {tag: t.special(t.variableName), class: "special"},
  {tag: t.variableName, class: "variableName"},
  {tag: t.operator, class: "operator"},
  {tag: t.compareOperator, class: "compareOperator"},
  {tag: t.definitionOperator, class: "definitionOperator"},
  {tag: t.typeOperator, class: "typeOperator"},
  {tag: t.derefOperator, class: "deref"},
  {tag: t.separator, class: "separator"},
  {tag: t.punctuation, class: "punctuation"},
  {tag: t.paren, class: "paren"},
  {tag: t.squareBracket, class: "squareBracket"},
  {tag: t.brace, class: "brace"},
  {tag: t.meta, class: "meta"}
])

/// Every (text, class) pair the highlighter produces for `source`.
function classify(source: string) {
  const tree = erlangLanguage.parser.parse(source)
  const found: [string, string][] = []
  highlightTree(tree, probe, (from, to, classes) => {
    found.push([source.slice(from, to), classes])
  })
  return found
}

function assertTagged(source: string, text: string, cls: string) {
  const found = classify(source)
  assert.ok(
    found.some(([hit, classes]) => hit === text && classes === cls),
    `expected ${JSON.stringify(text)} to be ${cls} in ${JSON.stringify(source)}, got ` +
      JSON.stringify(found.filter(([hit]) => hit === text))
  )
}

test("the words that steer a program are told from the words that compute", () => {
  assertTagged("f(X) -> case X of _ -> 1 end.", "case", "controlKeyword")
  assertTagged("f(X) -> case X of _ -> 1 end.", "of", "controlKeyword")
  assertTagged("f(X) -> case X of _ -> 1 end.", "end", "controlKeyword")
  assertTagged("f() -> receive after 1 -> ok end.", "receive", "controlKeyword")
  assertTagged("f() -> receive after 1 -> ok end.", "after", "controlKeyword")
  assertTagged("f() -> try g() catch _:_ -> ok end.", "try", "controlKeyword")
  assertTagged("f() -> try g() catch _:_ -> ok end.", "catch", "controlKeyword")
  assertTagged("f(X) -> if X -> 1 end.", "if", "controlKeyword")
  assertTagged("f() -> begin ok end.", "begin", "controlKeyword")
  assertTagged("f(X) when X > 1 -> ok.", "when", "controlKeyword")
  assertTagged("f() -> fun() -> ok end.", "fun", "definitionKeyword")
  assertTagged("f() -> 4 div 2.", "div", "operatorKeyword")
  assertTagged("f() -> a andalso b.", "andalso", "operatorKeyword")
  assertTagged("f() -> not a.", "not", "operatorKeyword")
})

test("an attribute is named by the word after its hyphen", () => {
  assertTagged("-module(m).", "module", "definitionKeyword")
  assertTagged("-export([f/0]).", "export", "definitionKeyword")
  assertTagged("-behaviour(gen_server).", "behaviour", "definitionKeyword")
  assertTagged("-ifdef(DEBUG).", "ifdef", "definitionKeyword")
  assertTagged("-spec f() -> ok.", "spec", "definitionKeyword")
  assertTagged("-type t() :: ok.", "type", "definitionKeyword")
  assertTagged("-doc false.", "doc", "definitionKeyword")
  assertTagged("-record #p{x}.", "record", "definitionKeyword")
  assertTagged("-module(m).", "-", "definitionKeyword")

  // And stays an ordinary atom in the code underneath it.
  assertTagged("f() -> {type, spec}.", "type", "atom")
  assertTagged("f() -> {type, spec}.", "spec", "atom")
  assertTagged("f() -> record(a).", "record", "functionCall")
})

test("literals", () => {
  assertTagged("f() -> 42.", "42", "number")
  assertTagged("f() -> 16#ff.", "16#ff", "number")
  assertTagged("f() -> 1.5e3.", "1.5e3", "number")
  assertTagged("f() -> $a.", "$a", "character")
  assertTagged("f() -> ok.", "ok", "atom")
  assertTagged("f() -> 'an atom'.", "'an atom'", "atom")
  assertTagged("f() -> _.", "_", "special")
  assertTagged("f(Acc) -> Acc.", "Acc", "variableName")
})

test("strings, their escapes, and the two newer kinds", () => {
  assertTagged('f() -> "hi".', '"hi"', "string")
  assertTagged('f() -> "a\\nb".', "\\n", "escape")
  assertTagged('f() -> ~"a binary".', '~"a binary"', "sigil")
  assertTagged('f() -> ~b/bytes/.', "~b/bytes/", "sigil")
  assertTagged('f() -> """\n  text\n  """.', '"""\n  text\n  """', "string")
})

test("a pasted shell session is not the program", () => {
  assertTagged("1> ok.\nok\n", "1>", "meta")
  assertTagged("1> ok.\nok\n", "ok", "meta")

  // What was typed at the prompt still is.
  assertTagged("1> lists:seq(1, 2).\n", "lists", "atom")
})

test("comments", () => {
  assertTagged("f() -> ok. % a note", "% a note", "comment")
  assertTagged("%%% a heading\nf() -> ok.", "%%% a heading", "comment")
})

test("a name is coloured by where it stands", () => {
  assertTagged("compute(X) -> X.", "compute", "functionDefinition")
  assertTagged("f() -> compute(1).", "compute", "functionCall")
  assertTagged("f() -> fun compute/1.", "compute", "functionCall")
  assertTagged("-spec compute(A) -> A.", "compute", "functionCall")
  assertTagged("f(S) -> S#state.count.", "state", "className")
  assertTagged("f(S) -> S#state.count.", "count", "propertyName")
  assertTagged("f() -> #state{count = 1}.", "count", "propertyName")
  assertTagged("-type name() :: atom().", "name", "typeDefinition")
  assertTagged("-type name() :: atom().", "atom", "typeName")
  assertTagged("-spec f() -> integer().", "integer", "typeName")
})

test("a macro is a macro, name and question mark together", () => {
  assertTagged("f() -> ?MODULE.", "?MODULE", "macroName")
  assertTagged("f() -> ?limit.", "?limit", "macroName")
  assertTagged("f() -> ?assertEqual(1, 2).", "?assertEqual", "macroName")
})

test("operators are told apart by what they do", () => {
  assertTagged("f() -> 1 + 2.", "+", "operator")
  assertTagged("f() -> a ++ b.", "++", "operator")
  assertTagged("f() -> a =:= b.", "=:=", "compareOperator")
  assertTagged("f() -> A = 1.", "=", "definitionOperator")
  assertTagged("f() -> #{a => 1}.", "=>", "definitionOperator")
  assertTagged("f() -> [X || X <- L].", "<-", "definitionOperator")
  assertTagged("f() -> ok.", "->", "definitionOperator")
  assertTagged("-type t() :: ok.", "::", "typeOperator")
  assertTagged("f() -> [X || X <- L].", "||", "typeOperator")
  assertTagged("f(S) -> S#state.count.", "#", "deref")
  assertTagged("f() -> ok.", ".", "punctuation")
})

function indentAtEnd(source: string) {
  const state = EditorState.create({doc: source, extensions: [erlang()]})
  return getIndentation(state, source.length)
}

// The step is the editor's own indent unit, which is two until something
// says otherwise.
test("a body is indented under what opened it", () => {
  assert.equal(indentAtEnd("f(X) -> case X of\n"), 2)
  assert.equal(indentAtEnd("f() -> receive\n"), 2)
  assert.equal(indentAtEnd("f() -> try\n"), 2)
  assert.equal(indentAtEnd("f() -> begin\n"), 2)
  assert.equal(indentAtEnd("f() -> g(\n"), 2)
  assert.equal(indentAtEnd("f() -> [\n  1,\n"), 2)
})

test("the word that closes a block goes back out", () => {
  assert.equal(indentAtEnd("f(X) -> case X of\n    a -> 1\nend"), 0)
  assert.equal(indentAtEnd("f() -> begin\n    ok\nend"), 0)
})

function foldsAt(source: string, at: number) {
  const state = EditorState.create({doc: source, extensions: [erlang()]})
  return foldable(state, at, state.doc.lineAt(at).to)
}

test("blocks and brackets fold", () => {
  const block = "f(X) ->\n    case X of\n        a -> 1\n    end.\n"
  assert.ok(foldsAt(block, block.indexOf("case")))

  const list = "f() ->\n    [\n     1,\n     2\n    ].\n"
  assert.ok(foldsAt(list, list.indexOf("[")))
})
