## 1.0.2

The word being typed is no longer offered as a name it declares itself.

## 1.0.1

The README is restructured. This release is the first published from GitHub Actions, with npm provenance.

# Changelog

## 1.0.0

This is Exercism's first release of the package, published as
`@exercism/codemirror-lang-erlang`. It adds completion of the file's functions,
macros, records and variables, standard library functions after a module name,
and snippets, and parses an attribute with spaces after its hyphen, such as
`- spec f() -> ok.`.

## 0.1.0

First release.

A Lezer grammar for Erlang up to OTP 29, written from scratch: no CodeMirror 6
grammar for the language existed, on npm or anywhere else.

98.11% of 8923 files from OTP, RabbitMQ, EMQX, ejabberd, Cowboy, rebar3, Ranch,
riak_core, erlang_ls, hackney, PropEr, epgsql, mochiweb, lager, meck, elli,
gproc, gen_smtp, jsx and poolboy parse with no error node.

What it reads that a CodeMirror 5 stream mode did not: a tree. Patterns and
expressions share one rule, the way Erlang's own grammar reads a `case`, so bit
syntax and comprehensions fall out of the operators rather than needing rules
of their own. Types are a second grammar, reached from `-spec`, `-type` and the
`::` that annotates a record field.

The dialects nobody writes modules in are here too: a form may be a bare
expression, and a pasted shell session is read as its prompts, what was typed
at them and the terms printed back.
