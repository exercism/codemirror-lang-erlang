import {
  Completion,
  CompletionContext,
  CompletionResult,
  CompletionSource,
  completeFromList,
  ifNotIn,
  snippetCompletion as snip
} from "@codemirror/autocomplete"
import {syntaxTree} from "@codemirror/language"
import {EditorState} from "@codemirror/state"
import {SyntaxNode} from "@lezer/common"
import {onlyAtCursor} from "./typed-word"

// ── Fixed lists ───────────────────────────────────────────────────────────────

const keywords = (
  "after and andalso band begin bnot bor bsl bsr bxor case catch cond div " +
  "else end fun if let maybe not of or orelse receive rem try when xor"
)
  .split(" ")
  .map(label => ({label, type: "keyword"}))

const guards = [
  "is_atom", "is_binary", "is_bitstring", "is_boolean", "is_float",
  "is_function", "is_integer", "is_list", "is_map", "is_map_key", "is_number",
  "is_pid", "is_port", "is_record", "is_reference", "is_tuple"
].map(label => ({label, type: "function"}))

// The functions Erlang imports into every module, so a file calls them without
// writing `erlang:` in front.
const builtinNames = [
  "abs", "apply", "atom_to_binary", "atom_to_list", "binary_part",
  "binary_to_atom", "binary_to_existing_atom", "binary_to_float",
  "binary_to_integer", "binary_to_list", "binary_to_term", "bit_size",
  "byte_size", "ceil", "demonitor", "element", "erase", "error", "exit",
  "float", "float_to_binary", "float_to_list", "floor", "get", "hd",
  "integer_to_binary", "integer_to_list", "iolist_size", "iolist_to_binary",
  "is_process_alive", "length", "link", "list_to_atom", "list_to_binary",
  "list_to_existing_atom", "list_to_float", "list_to_integer", "list_to_tuple",
  "make_ref", "map_get", "map_size", "max", "min", "monitor", "node", "now",
  "process_flag", "put", "register", "round", "self", "setelement", "size",
  "spawn", "spawn_link", "spawn_monitor", "split_binary", "term_to_binary",
  "throw", "tl", "trunc", "tuple_size", "tuple_to_list", "unlink", "whereis"
]

const builtins = builtinNames.map(label => ({label, type: "function"}))

const modules = [
  "application", "array", "base64", "binary", "calendar", "code", "crypto",
  "dict", "erlang", "ets", "file", "filelib", "filename", "gb_sets",
  "gb_trees", "gen_event", "gen_server", "gen_statem", "io", "io_lib",
  "json", "lists", "logger", "maps", "math", "os", "proplists", "queue",
  "rand", "re", "sets", "sofs", "string", "supervisor", "sys", "timer",
  "unicode", "uri_string"
].map(label => ({label, type: "namespace"}))

const types = [
  "any", "arity", "atom", "binary", "bitstring", "boolean", "byte", "char",
  "dynamic", "float", "function", "integer", "iodata", "iolist", "list",
  "map", "maybe_improper_list", "module", "neg_integer", "no_return", "node",
  "non_neg_integer", "none", "nonempty_list", "nonempty_string", "number",
  "pid", "port", "pos_integer", "reference", "string", "term", "timeout",
  "tuple"
].map(label => ({label, type: "type"}))

// Each entry is a function and the arities it comes in: `seq/2,3` is
// `lists:seq/2` and `lists:seq/3`.
const moduleFunctions: {[module: string]: string} = {
  lists:
    "all/2 any/2 append/1,2 concat/1 delete/2 droplast/1 dropwhile/2 " +
    "duplicate/2 enumerate/1,2 filter/2 filtermap/2 flatlength/1 flatmap/2 " +
    "flatten/1,2 foldl/3 foldr/3 foreach/2 join/2 keydelete/3 keyfind/3 " +
    "keymember/3 keymerge/3 keyreplace/4 keysort/2 keystore/4 keytake/3 " +
    "last/1 map/2 mapfoldl/3 mapfoldr/3 max/1 member/2 merge/1,2,3 min/1 " +
    "nth/2 nthtail/2 partition/2 prefix/2 reverse/1,2 search/2 seq/2,3 " +
    "sort/1,2 split/2 splitwith/2 sublist/2,3 subtract/2 suffix/2 sum/1 " +
    "takewhile/2 ukeysort/2 umerge/1,2 uniq/1,2 unzip/1 unzip3/1 usort/1,2 " +
    "zip/2,3 zip3/3 zipwith/3 zipwith3/4",
  maps:
    "filter/2 filtermap/2 find/2 fold/3 foreach/2 from_keys/2 from_list/1 " +
    "get/2,3 groups_from_list/2,3 intersect/2 intersect_with/3 is_key/2 " +
    "iterator/1,2 keys/1 map/2 merge/2 merge_with/3 new/0 next/1 put/3 " +
    "remove/2 size/1 take/2 to_list/1 update/3 update_with/3,4 values/1 " +
    "with/2 without/2",
  string:
    "casefold/1 chomp/1 chars/2,3 concat/2 copies/2 equal/2,3,4 find/2,3 " +
    "is_empty/1 join/2 length/1 lexemes/2 lowercase/1 next_codepoint/1 " +
    "next_grapheme/1 nth_lexeme/3 pad/2,3,4 prefix/2 replace/3,4 reverse/1 " +
    "slice/2,3 split/2,3 str/2 strip/1,2,3 substr/2,3 take/2,3,4 " +
    "titlecase/1 to_float/1 to_graphemes/1 to_integer/1 to_lower/1 " +
    "to_upper/1 tokens/2 trim/1,2,3 uppercase/1 words/1,2",
  io:
    "columns/0,1 format/1,2,3 fwrite/1,2,3 get_chars/2,3 get_line/1,2 " +
    "getopts/0,1 nl/0,1 put_chars/1,2 read/1,2 setopts/1,2 write/1,2",
  io_lib:
    "char_list/1 format/2 fwrite/2 nl/0 print/1 printable_list/1 write/1,2 " +
    "write_atom/1 write_string/1",
  math:
    "acos/1 asin/1 atan/1 atan2/2 ceil/1 cos/1 cosh/1 exp/1 floor/1 fmod/2 " +
    "log/1 log10/1 log2/1 pi/0 pow/2 sin/1 sinh/1 sqrt/1 tan/1 tanh/1 tau/0",
  proplists:
    "compact/1 delete/2 expand/2 from_map/1 get_all_values/2 get_bool/2 " +
    "get_keys/1 get_value/2,3 is_defined/2 lookup/2 lookup_all/2 " +
    "normalize/2 property/1,2 split/2 to_map/1 unfold/1",
  erlang:
    builtinNames.join(" ") + " " + guards.map(g => g.label).join(" ") + " " +
    "append_element/2 delete_element/2 display/1 halt/0,1 insert_element/3 " +
    "make_tuple/2,3 monotonic_time/0,1 phash2/1,2 process_info/1,2 send/2 " +
    "send_after/3 start_timer/3 system_time/0,1 timestamp/0"
}

function functionList(entries: string): readonly Completion[] {
  return entries.split(" ").map(entry => {
    const [label, arities] = entry.split("/")
    return arities ? {label, type: "function", detail: "/" + arities} : {label, type: "function"}
  })
}

const moduleCompletions: {[module: string]: readonly Completion[]} = Object.fromEntries(
  Object.entries(moduleFunctions).map(([module, entries]) => [module, functionList(entries)])
)

// The macros the preprocessor defines in every file.
const predefinedMacros = [
  "MODULE", "MODULE_STRING", "FILE", "LINE", "MACHINE", "FUNCTION_NAME",
  "FUNCTION_ARITY", "OTP_RELEASE"
].map(label => ({label, type: "constant", detail: "predefined"}))

// ── Snippets ──────────────────────────────────────────────────────────────────

/// Snippets for the constructs people write most often in Erlang.
export const snippets: readonly Completion[] = [
  snip("${name}(${Args}) ->\n\t${}.", {
    label: "function",
    detail: "clause",
    type: "keyword"
  }),
  snip("${name}(${Args}) when ${Guard} ->\n\t${}.", {
    label: "function",
    detail: "clause with guard",
    type: "keyword"
  }),
  snip("case ${Expression} of\n\t${Pattern} ->\n\t\t${}\nend", {
    label: "case",
    detail: "expression",
    type: "keyword"
  }),
  snip("if\n\t${Guard} ->\n\t\t${};\n\ttrue ->\n\t\t${}\nend", {
    label: "if",
    detail: "expression",
    type: "keyword"
  }),
  snip("receive\n\t${Pattern} ->\n\t\t${}\nend", {
    label: "receive",
    detail: "expression",
    type: "keyword"
  }),
  snip("receive\n\t${Pattern} ->\n\t\t${}\nafter ${Timeout} ->\n\t${}\nend", {
    label: "receive",
    detail: "with after",
    type: "keyword"
  }),
  snip("fun(${Args}) ->\n\t${}\nend", {
    label: "fun",
    detail: "anonymous function",
    type: "keyword"
  }),
  snip("try ${Expression} of\n\t${Pattern} ->\n\t\t${}\ncatch\n\t${Class}:${Reason} ->\n\t\t${}\nend", {
    label: "try",
    detail: "of catch",
    type: "keyword"
  }),
  snip("begin\n\t${}\nend", {
    label: "begin",
    detail: "block",
    type: "keyword"
  })
]

// The words that follow the hyphen of an attribute. The text they insert
// starts after the hyphen the user has typed.
const attributeSnippets: readonly Completion[] = [
  snip("module(${name}).\n\n-export([${function}/${arity}]).\n", {
    label: "module",
    detail: "header with exports",
    type: "keyword"
  }),
  snip("export([${function}/${arity}]).", {label: "export", type: "keyword"}),
  snip("import(${module}, [${function}/${arity}]).", {label: "import", type: "keyword"}),
  snip("record(${name}, {${field}}).", {label: "record", type: "keyword"}),
  snip("define(${NAME}, ${value}).", {label: "define", type: "keyword"}),
  snip("spec ${name}(${Type}) -> ${Type}.", {label: "spec", type: "keyword"}),
  snip("type ${name}() :: ${Type}.", {label: "type", type: "keyword"}),
  snip("behaviour(${gen_server}).", {label: "behaviour", type: "keyword"}),
  snip("include(\"${file}.hrl\").", {label: "include", type: "keyword"}),
  snip("include_lib(\"${app}/include/${file}.hrl\").", {label: "include_lib", type: "keyword"}),
  snip("ifdef(${NAME}).\n${}\n-endif.", {label: "ifdef", type: "keyword"})
]

// ── Names declared in the file ────────────────────────────────────────────────

const dontComplete = [
  "Comment",
  "String",
  "TripleString",
  "Sigil",
  "Char",
  "QuotedAtom",
  "Shebang",
  "ShellOutput"
]

type Declarations = {
  functions: Map<string, Set<number>>
  records: Map<string, string[]>
  macros: Map<string, number | null>
}

function text(state: EditorState, node: SyntaxNode) {
  return state.sliceDoc(node.from, node.to)
}

// The number of arguments in an argument list. An argument may carry a guard,
// which counts as part of it.
function arity(args: SyntaxNode | null) {
  if (!args) return 0
  let count = 0
  for (let ch = args.firstChild; ch; ch = ch.nextSibling)
    if (ch.name != "(" && ch.name != ")" && ch.name != "," && ch.name != "ArgumentGuard") count++
  return count
}

// The field a record declaration names in `x`, `x = 0`, `x :: integer()` and
// `x = 0 :: integer()` is the atom they all start with.
function leadingAtom(node: SyntaxNode | null): SyntaxNode | null {
  while (node && node.name == "BinaryExpression") node = node.firstChild
  return node && node.name == "Atom" ? node : null
}

function gatherDeclarations(state: EditorState): Declarations {
  const decls: Declarations = {functions: new Map(), records: new Map(), macros: new Map()}
  const top = syntaxTree(state).topNode
  for (let form = top.firstChild; form; form = form.nextSibling) {
    if (form.name == "FunctionDefinition") {
      for (const clause of form.getChildren("FunctionClause")) {
        const name = clause.getChild("FunctionName")
        if (!name || name.firstChild) continue
        const label = text(state, name)
        if (!decls.functions.has(label)) decls.functions.set(label, new Set())
        decls.functions.get(label)!.add(arity(clause.getChild("ArgumentList")))
      }
    } else if (form.name == "RecordAttribute") {
      const name = form.getChild("RecordName")
      const fields = form.getChild("RecordFields")
      if (!name) continue
      const names: string[] = []
      for (const field of fields?.getChildren("RecordField") ?? []) {
        const f = field.getChild("Field")
        if (f) names.push(text(state, f))
      }
      decls.records.set(text(state, name), names)
    } else if (form.name == "Attribute") {
      const attr = form.getChild("AttributeName")
      const args = form.getChild("ArgumentList")
      if (!attr || !args) continue
      const first = args.firstChild?.nextSibling ?? null
      const kind = text(state, attr)
      if (kind == "record" && first && (first.name == "Atom" || first.name == "QuotedAtom")) {
        const names: string[] = []
        const tuple = first.nextSibling?.nextSibling
        if (tuple?.name == "Tuple") {
          for (let ch = tuple.firstChild; ch; ch = ch.nextSibling) {
            const atom = leadingAtom(ch)
            if (atom) names.push(text(state, atom))
          }
        }
        decls.records.set(text(state, first), names)
      } else if (kind == "define" && first) {
        if (first.name == "Variable" || first.name == "Atom")
          decls.macros.set(text(state, first), null)
        else if (first.name == "CallExpression" && first.firstChild)
          decls.macros.set(text(state, first.firstChild), arity(first.getChild("ArgumentList")))
      }
    }
  }
  return decls
}

// A function clause, a fun clause, a shell form and a `-define` each bind
// their own variables. A comprehension binds the variables of its generators,
// and they are not visible outside it.
function isScope(node: SyntaxNode) {
  switch (node.name) {
    case "FunctionClause":
    case "FunClause":
    case "ExpressionForm":
    case "ShellCommand":
    case "Attribute":
      return true
    case "List":
    case "Bitstring":
    case "MapFields":
      return !!node.getChild("Qualifiers")
  }
  return false
}

function variablesInScope(state: EditorState, inner: SyntaxNode, typing: {from: number, to: number}) {
  const seen = new Set<string>()
  const options: Completion[] = []
  const walk = (node: SyntaxNode) => {
    for (let ch = node.firstChild; ch; ch = ch.nextSibling) {
      if (ch.name == "Variable") {
        const label = text(state, ch)
        if (ch.from == typing.from && ch.to == typing.to) continue
        if (label.startsWith("_") || seen.has(label)) continue
        seen.add(label)
        options.push({label, type: "variable"})
      } else if (!isScope(ch)) {
        walk(ch)
      }
    }
  }
  for (let node: SyntaxNode | null = inner; node; node = node.parent)
    if (isScope(node)) walk(node)
  return options
}

function functionOptions(decls: Declarations, withArity: boolean): Completion[] {
  const options: Completion[] = []
  for (const [name, arities] of decls.functions) {
    const sorted = [...arities].sort((a, b) => a - b)
    if (withArity) {
      for (const n of sorted) options.push({label: `${name}/${n}`, type: "function"})
    } else {
      options.push({label: name, type: "function", detail: "/" + sorted.join(",")})
    }
  }
  return options
}

// The record a `{` or a `.` belongs to, when the cursor is inside
// `#point{x = 1, ‸}` or the tree has it as an update of one.
function enclosingRecord(state: EditorState, inner: SyntaxNode): string | null {
  for (let node: SyntaxNode | null = inner; node; node = node.parent) {
    if (node.name == "RecordFields" && node.parent && node.parent.name != "RecordAttribute") {
      const names = node.parent.getChildren("RecordName")
      return names.length ? text(state, names[names.length - 1]) : null
    }
    if (isScope(node)) return null
  }
  return null
}

const word = /[\w@]*$/

/// Completes Erlang: keywords, guards, built-in functions, types, modules,
/// snippets, the functions of common modules after `lists:` and the like, and
/// the names declared in the file. After `?` it offers macros, after `#`
/// records, and after a record's `.` or inside its braces its fields.
/// Variables come from the clause around the cursor. It offers nothing in
/// strings and comments.
export const erlangCompletionSource: CompletionSource = (
  context: CompletionContext
): CompletionResult | null => {
  const {state, pos} = context
  const line = state.doc.lineAt(pos)
  const before = state.sliceDoc(line.from, pos)

  // `-mod‸` at the start of a line names an attribute.
  const attribute = /^\s*-\s*([a-z][\w@]*)?$/.exec(before)
  if (attribute) {
    return {from: pos - (attribute[1]?.length ?? 0), options: attributeSnippets, validFor: /^[\w@]*$/}
  }

  // `lists:fo‸` asks for a function from another module. A module listed
  // here gets its functions, and any other module gets nothing, because the
  // file says nothing about what it exports.
  const remote = /(?:^|[^\w@?#'])([a-z][\w@]*):([a-z][\w@]*)?$/.exec(before)
  if (remote) {
    const options = moduleCompletions[remote[1]]
    if (!options) return null
    return {from: pos - (remote[2]?.length ?? 0), options, validFor: /^[\w@]*$/}
  }

  const inner = syntaxTree(state).resolveInner(pos, -1)

  // `?MA‸` and `??Arg` ask for a macro.
  const macro = /\?\??([\w@]*)$/.exec(before)
  if (macro) {
    const decls = gatherDeclarations(state)
    const options: Completion[] = [...predefinedMacros]
    for (const [label, args] of decls.macros)
      options.push({label, type: "constant", detail: args == null ? "macro" : `macro/${args}`})
    return {from: pos - macro[1].length, options, validFor: /^[\w@]*$/}
  }

  // `#po‸` asks for a record, and `#point.‸` for one of its fields.
  const recordField = /#([a-z][\w@]*)\.([a-z][\w@]*)?$/.exec(before)
  if (recordField) {
    const fields = gatherDeclarations(state).records.get(recordField[1]) ?? []
    return {
      from: pos - (recordField[2]?.length ?? 0),
      options: fields.map(label => ({label, type: "property"})),
      validFor: /^[\w@]*$/
    }
  }
  const record = /#([a-z][\w@]*)?$/.exec(before)
  if (record) {
    const records = gatherDeclarations(state).records
    return {
      from: pos - (record[1]?.length ?? 0),
      options: [...records.keys()].map(label => ({label, type: "class"})),
      validFor: /^[\w@]*$/
    }
  }

  const typed = context.matchBefore(word)!
  if (typed.from == typed.to && !context.explicit) return null
  const from = typed.from

  const decls = gatherDeclarations(state)
  const formStart = Math.max(0, pos - 2000)
  const recent = state.sliceDoc(formStart, pos)

  // In `-export([ad‸` and after `fun ad‸`, a function is named with its arity.
  if (/-\s*export\s*\(\s*\[[^\]]*$/.test(recent) || /\bfun\s+[a-z][\w@]*$/.test(before)) {
    return {from, options: functionOptions(decls, true), validFor: /^[\w@]*$/}
  }

  const options: Completion[] = [
    ...variablesInScope(state, inner, {from, to: pos}),
    ...functionOptions(decls, false)
  ].filter(o => !onlyAtCursor(context, o.label))
  const recordName = enclosingRecord(state, inner)
  if (recordName)
    for (const label of decls.records.get(recordName) ?? []) options.push({label, type: "property"})

  return {from, options, validFor: /^[\w@]*$/}
}

/// Completion for the fixed lists: keywords, guards, built-in functions,
/// module names, types and snippets. It stays quiet where
/// `erlangCompletionSource` handles a context of its own: after `mod:`, `?`
/// and `#`, and in the attribute name after a hyphen.
const fixedList = completeFromList([
  ...snippets,
  ...builtins,
  ...guards,
  ...keywords,
  ...modules,
  ...types
])

export const erlangCompletion: CompletionSource = context => {
  const before = context.state.sliceDoc(context.state.doc.lineAt(context.pos).from, context.pos)
  if (/^\s*-\s*[\w@]*$/.test(before)) return null
  if (/[:?#.][\w@]*$/.test(before)) return null
  return fixedList(context)
}

/// Wraps a completion source so it says nothing in strings and comments.
export function outsideLiterals(source: CompletionSource): CompletionSource {
  return ifNotIn(dontComplete, source)
}
