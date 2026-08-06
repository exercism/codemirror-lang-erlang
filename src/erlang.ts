import {parser} from "./parser.js"
import {
  LRLanguage,
  LanguageSupport,
  TreeIndentContext,
  continuedIndent,
  delimitedIndent,
  foldInside,
  foldNodeProp,
  indentNodeProp
} from "@codemirror/language"
import {styleTags, tags as t} from "@lezer/highlight"
import {CompletionSource, completeFromList} from "@codemirror/autocomplete"

const parenthesised =
  "ArgumentList ArgumentTypes ParenExpression ParenType TypeArguments TypeParameters"

const braced =
  "MapFields RecordFields Tuple TupleType"

const squared = "List ListType"

/// The blocks Erlang closes with `end`. Each indents what it holds and puts
/// the closing word back on the margin the word that opened it stood on.
function endDelimitedIndent(context: TreeIndentContext) {
  const after = context.textAfter
  const space = after.match(/^\s*/)![0].length
  const closes = after.slice(space, space + 3) == "end"
  return context.lineIndent(context.node.from) + (closes ? 0 : context.unit)
}

export const erlangLanguage = LRLanguage.define({
  name: "erlang",
  parser: parser.configure({
    props: [
      indentNodeProp.add({
        [parenthesised]: delimitedIndent({closing: ")"}),
        [braced]: delimitedIndent({closing: "}"}),
        [squared]: delimitedIndent({closing: "]"}),
        Bitstring: delimitedIndent({closing: ">>"}),
        "BlockExpression CaseExpression FunExpression IfExpression": endDelimitedIndent,
        "MaybeExpression ReceiveExpression TryExpression": endDelimitedIndent,
        // A clause body stands one step in from the head that opened it, and
        // so does the continuation of an attribute. Neither has a bracket to
        // measure against.
        "Body Guard SpecAttribute TypeAttribute": continuedIndent(),
        Comment: () => null
      }),
      foldNodeProp.add({
        [parenthesised]: foldInside,
        [braced]: foldInside,
        [squared]: foldInside,
        Bitstring: foldInside,
        // A block folds away everything between the word that opened it and
        // the `end` that closes it.
        "BlockExpression CaseExpression FunExpression IfExpression MaybeExpression ReceiveExpression TryExpression":
          node => ({from: node.from + (node.firstChild ? node.firstChild.to - node.from : 0), to: node.to - 3}),
        FunctionDefinition: node => ({from: node.from, to: node.to})
      }),
      styleTags({
        "after begin case catch cond end if of receive try when": t.controlKeyword,
        "else maybe": t.controlKeyword,
        "fun let": t.definitionKeyword,
        "and andalso band bnot bor bsl bsr bxor div not or orelse rem xor": t.operatorKeyword,
        // An attribute is a note to the compiler rather than to the runtime,
        // and the word after the hyphen is the whole of what it says.
        "AttributeName AttributeStart callback doc moduledoc nominal opaque record spec type":
          t.definitionKeyword,
        Atom: t.atom,
        QuotedAtom: t.atom,
        Char: t.character,
        Comment: t.lineComment,
        Escape: t.escape,
        Float: t.float,
        Integer: t.integer,
        Sigil: t.special(t.string),
        "String TripleString": t.string,
        "StringStart StringContent StringEnd": t.string,
        "Shebang ShellOutput ShellPrompt": t.meta,
        Universal: t.special(t.variableName),
        Variable: t.variableName,
        // The name a form defines, and the name a call reaches for. Both are
        // atoms, and where the atom stands is the only thing that tells them
        // from the atoms used as values.
        FunctionName: t.definition(t.function(t.variableName)),
        "CallExpression/Atom": t.function(t.variableName),
        "FunctionReference/Atom": t.function(t.variableName),
        "SpecName/Atom": t.function(t.variableName),
        "MacroCall/...": t.macroName,
        RecordName: t.className,
        Field: t.propertyName,
        TypeName: t.typeName,
        "TypeDefinition/TypeName": t.definition(t.typeName),
        '"++" "--" "!" "&&" "*" "/" "+" "-"': t.operator,
        '"==" "/=" "=<" "<" ">=" ">" "=:=" "=/="': t.compareOperator,
        '"=" "?=" "=>" ":=" "<-" "<:-" "<=" "<:=" "->"': t.definitionOperator,
        '"::" ".." "|" "||"': t.typeOperator,
        '"#"': t.derefOperator,
        '":"': t.punctuation,
        Ellipsis: t.punctuation,
        FormEnd: t.punctuation,
        '"," ";"': t.separator,
        '"(" ")"': t.paren,
        '"[" "]"': t.squareBracket,
        '"{" "}" "<<" ">>"': t.brace
      })
    ]
  }),
  languageData: {
    commentTokens: {line: "%"},
    closeBrackets: {brackets: ["(", "[", "{", "'", '"', "<<"]},
    indentOnInput: /^\s*(end|catch|after|of|\)|\]|\}|>>)$/
  }
})

const keywords = (
  "after and andalso band begin bnot bor bsl bsr bxor case catch cond div " +
  "else end fun if let maybe not of or orelse receive rem try when xor"
)
  .split(" ")
  .map(label => ({label, type: "keyword"}))

// The guards, the type names and the handful of modules an Erlang file reaches
// for without looking anything up.
const guards = [
  "is_atom", "is_binary", "is_bitstring", "is_boolean", "is_float",
  "is_function", "is_integer", "is_list", "is_map", "is_map_key", "is_number",
  "is_pid", "is_port", "is_record", "is_reference", "is_tuple"
].map(label => ({label, type: "function"}))

const builtins = [
  "abs", "apply", "atom_to_binary", "atom_to_list", "binary_to_atom",
  "binary_to_integer", "binary_to_list", "binary_to_term", "byte_size",
  "element", "erase", "error", "exit", "float", "float_to_list", "get",
  "hd", "integer_to_binary", "integer_to_list", "iolist_to_binary",
  "iolist_size", "length", "list_to_atom", "list_to_binary", "list_to_float",
  "list_to_integer", "list_to_tuple", "make_ref", "map_get", "map_size",
  "max", "min", "node", "now", "put", "register", "round", "self", "setelement",
  "size", "spawn", "spawn_link", "spawn_monitor", "split_binary", "throw",
  "tl", "trunc", "tuple_size", "tuple_to_list", "whereis"
].map(label => ({label, type: "function"}))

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

/// Autocompletion for Erlang's keywords, its guards and the corner of OTP
/// reached for often enough to be worth proposing.
export const erlangCompletion: CompletionSource = completeFromList([
  ...builtins,
  ...guards,
  ...keywords,
  ...modules,
  ...types
])

/// Erlang language support, with completion for keywords, guards and the
/// standard library.
export function erlang() {
  return new LanguageSupport(erlangLanguage, [
    erlangLanguage.data.of({autocomplete: erlangCompletion})
  ])
}

export {parser}
