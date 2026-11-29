# @exercism/codemirror-lang-erlang

Erlang language support for [CodeMirror 6](https://codemirror.net/), built on a
[Lezer](https://lezer.codemirror.net/) grammar written from scratch. No Lezer
grammar for Erlang existed before this one. Exercism uses it in the Erlang
editor on [exercism.org](https://exercism.org).

```bash
npm install @exercism/codemirror-lang-erlang
```

```js
import {EditorView, basicSetup} from "codemirror"
import {erlang} from "@exercism/codemirror-lang-erlang"

new EditorView({
  doc: "-module(hello).\n-export([world/0]).\n\nworld() -> io:format(\"hello~n\").\n",
  extensions: [basicSetup, erlang()],
  parent: document.body
})
```

`erlang()` returns the language with completion. `erlangLanguage` is the
language without completion, and `parser` is the Lezer parser that it uses.

## Completion

Completion offers keywords, guards and the parts of OTP that people use most. It
also offers:

- The names declared in the file. That covers the file's functions with their
  arities (as `add/2` inside `-export([...])` and after `fun`), macros after
  `?`, records after `#`, a record's fields after `#point.` and inside its
  braces, and the variables of the clause around the cursor. Completion offers
  a variable bound inside a `fun` or a comprehension within that `fun` or
  comprehension.
- The functions of `lists`, `maps`, `string`, `io`, `io_lib`, `math`,
  `proplists` and `erlang` after the module name and a colon.
- Attribute names after a hyphen at the start of a line.
- Snippets for function clauses, `case`, `if`, `receive`, `fun`, `try`,
  `begin` and the `-module` and `-export` header.

Completion is switched off inside strings and comments.

## What it reads

OTP 29's Erlang, which is every version before it plus the parts that arrived
late: `maybe` blocks, sigils (`~"binary"`, `~B/verbatim/`), triple-quoted
strings, `-doc` and `-moduledoc`, the strict generators `<:-` and `<:=`, zip
generators, map comprehensions, `-nominal` types, and the record declarations
OTP 29 writes as `-record #point{x, y}.`

Two dialects come with it, because most published Erlang is written in one of
them rather than in a module. A form may be a bare expression, which is what
the shell is handed, and a pasted shell session is read as what was typed at
each prompt and the term printed under it.

The grammar reads an attribute with spaces after its hyphen, such as
`- spec f() -> ok.`, which the compiler accepts.

Measured against 8923 files of OTP, RabbitMQ, EMQX, ejabberd, Cowboy, rebar3
and thirteen other projects: 98.11% parse with no error node.

## What it does not read

A `-define` whose body is not an expression. `-define(F(T, R), T:R -> ok)` is
a fragment of a clause and the preprocessor pastes it into place; nothing that
parses Erlang before the preprocessor runs can read it as anything.

## Building and testing

```bash
npm install   # installs the dependencies and builds dist/
npm run build # regenerates the parser and rebuilds dist/
npm test      # builds, then runs the tests
```

## Licence

This code is released under an [MIT license](LICENSE).

## Contributing

Please read about how to [contribute to Exercism](https://exercism.org/docs/building).
Be sure to read the Exercism [Code of Conduct](https://exercism.org/docs/using/legal/code-of-conduct).
