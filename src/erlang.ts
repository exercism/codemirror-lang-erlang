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
import {
  erlangCompletionSource,
  erlangCompletion,
  outsideLiterals,
  snippets
} from "./complete.js"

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

/// Erlang language support, with completion for keywords, built-in functions,
/// the functions of common modules, snippets and the names declared in the
/// file.
export function erlang() {
  return new LanguageSupport(erlangLanguage, [
    erlangLanguage.data.of({autocomplete: outsideLiterals(erlangCompletion)}),
    erlangLanguage.data.of({autocomplete: outsideLiterals(erlangCompletionSource)})
  ])
}

export {parser, erlangCompletionSource, erlangCompletion, snippets}
