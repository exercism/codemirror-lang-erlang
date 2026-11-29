# @exercism/codemirror-lang-erlang

This is Exercism's fork of
[@codincod/codemirror-lang-erlang](https://codeberg.org/reeven/codemirror-lang-erlang),
written by CodinCod. Exercism uses it in the Erlang editor on
[exercism.org](https://exercism.org). Our changes are on the `main` branch.

The fork adds three things:

- The grammar reads an attribute with spaces after its hyphen, such as
  `- spec f() -> ok.`, which the compiler accepts.
- Completion offers the names declared in the file. That covers the file's
  functions with their arities (as `add/2` inside `-export([...])` and after
  `fun`), macros after `?`, records after `#`, a record's fields after
  `#point.` and inside its braces, and the variables of the clause around the
  cursor. Completion offers a variable bound inside a `fun` or a comprehension within
  that `fun` or comprehension.
- Completion offers the functions of `lists`, `maps`, `string`, `io`,
  `io_lib`, `math`, `proplists` and `erlang` after the module name and a colon,
  attribute names after a hyphen at the start of a line, and snippets for
  function clauses, `case`, `if`, `receive`, `fun`, `try`, `begin` and the
  `-module` and `-export` header. Completion is switched off inside
  strings and comments.

The rest of this README is upstream's.


Erlang language support for [CodeMirror 6](https://codemirror.net/), built on a
[Lezer](https://lezer.codemirror.net/) grammar written from scratch. No Lezer
grammar for Erlang existed before this one.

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

`erlang()` returns the language with completion for keywords, guards and the
corner of OTP people reach for. `erlangLanguage` is the language alone, and
`parser` the Lezer parser under it.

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

Measured against 8923 files of OTP, RabbitMQ, EMQX, ejabberd, Cowboy, rebar3
and thirteen other projects: 98.11% parse with no error node.

## What it does not read

A `-define` whose body is not an expression. `-define(F(T, R), T:R -> ok)` is
a fragment of a clause and the preprocessor pastes it into place; nothing that
parses Erlang before the preprocessor runs can read it as anything.

## Development

```bash
npm test        # the parse specs and the editor tests
npm run corpus  # error-node count over a directory of real Erlang
npm run gaps    # what it could not parse, grouped by shape
```

`npm run corpus` and `npm run gaps` want
[lezer-survey](https://codeberg.org/reeven/lezer-survey) checked out beside
this repository, and a path: `npm run corpus -- ~/corpora/erlang`.

## Licence

MIT.
