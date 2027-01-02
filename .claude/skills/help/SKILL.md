---
name: help
description: Write, change or read again an article of Crossy's help (help/*.md), or decide that a change needs none. Use with any change that somebody can see, when pnpm help:check fails, when the hook names an article after an edit to copy/, and before a feature's flag is added or retired.
---

# The help

Help changes in the pull request that changes the product, and is behind the same flag. The format and every
check are in `packages/help/README.md`. Read that before you touch `help/`.

## First, fix the screen

An article that explains a control means that the control is unclear (`docs/design/copy-catalog.md`, "When to
have a line at all"). Before you write, ask what one line on the screen, or one better label, would do. If
that answers the question, make that change and write no article. What is left for an article is what no screen
has a place for: something across two devices, something that other people see, the whole way through a tool,
or a question asked by somebody who is not in the product. The head's `why` says which, and a `why` you cannot
write is the sign to go back to the screen.

## Decide, for a change that somebody can see

1. Does an article cover the change? `help/coverage.yaml` names the articles of each copy surface. Change the article.
2. Does the change need an article of its own? Write the article. One that has to wait is listed under `planned`, and only
   while the help is closed.
3. Does the change need none? Give the surface `none:` and the reason, in a sentence about the surface.

## Write one

1. **Read `help/WRITING.md` first.** It is how an article is worded, with one to match. Nothing about style is
   here or in a check.
2. Look at the product, not at your memory of it: open the screen, or run the demo. Every rule you state comes
   from `vectors/`, `PROTOCOL.md` or the code. If the product keeps something from people on purpose, so does
   the help.
3. Build the article by the README. Names by their key, a real example on a board where one helps, and a part
   with `platform:` where the devices differ.
4. In `watches`, name what would make the article wrong without changing a word it quotes: the vector file that
   pins the rule, and not a whole folder of them. An article that watches too much is stamped without being
   read.
5. Do the steps on each device you wrote them for. If you could not, say so when you hand over.
6. Somebody other than the writer reads it last, with the reader's screen and trouble and nothing else. An
   agent asks for a fresh one. No check can tell whether this was done, so say in the pull request who the reader was.
7. `pnpm help:stamp <article>`, then `pnpm help:check`.

Words that only hold a place have `standIn: true`, which keeps the help closed.

## Gate one

A feature's article has the feature's `flag`, and so has a part about it in an article for everybody. A new
copy surface that belongs to a feature says `feature:` in its own file. When the flag is retired its name
leaves `packages/protocol/src/features.ts`; the checks then name every `flag:` and `feature:` to take away, and
the help becomes everybody's in the same pull request.

Ask what else would tell somebody that there is more: a sentence that stops short, "the other ways to do
this", a picture.

## Read one again

`unread` means that something the article rests on has changed. `pnpm help:read <article>` shows what, and each
sentence that quotes it with the old words and with the new. It changes no file.

Read the whole article, not only those sentences, and try the steps that the change touches. A vector file that
changed is shown by the command it prints. Change what is no longer so.

Then `pnpm help:stamp <article>` says that somebody has read the article. It refuses while a name is missing. If
the change could not have made the article wrong, and this keeps happening, the article watches too much: make
`watches` smaller.

Never stamp in order to get a build green.
