---
status: normative
---

# The help: its format and its checks

The articles are in `help/`, one file each. This package reads them, checks them, and gives the site what it
draws. How to word an article is `help/WRITING.md`. When to write one, and how to work on one, is the skill
`.claude/skills/help/SKILL.md`.

| File                  | What                                                                 | Written by                                 |
| --------------------- | -------------------------------------------------------------------- | ------------------------------------------ |
| `help/<article>.md`   | an article, at `/help/<article>`                                     | people                                     |
| `help/contents.yaml`  | whether the help is open, and the groups                             | people                                     |
| `help/coverage.yaml`  | each surface of the copy catalogue: its articles, or why it has none | people                                     |
| `help/read.json`      | what each article was held to when it was last read                  | `pnpm help:stamp <article>`                |
| `help/shortcuts.json` | the website's shortcuts and their keys                               | `pnpm --filter @crossy/web help:shortcuts` |

`pnpm help:check` runs in `pnpm lint`, and `repo.test.ts` runs the same checks in `pnpm test`.
`pnpm help:planned` lists the articles that are to be written.

## An article

```markdown
---
title: Put several letters in one square
group: playing # a group of help/contents.yaml
entry: REBUS # the article's word in the crossword on the first page
platforms: [web, ios, android] # the devices it speaks of
flag: studio # only for an article behind a feature
standIn: true # only for words that hold a place
watches: # what it rests on and does not quote
  vectors: [v1/reducer/normalization.json] # a file, or a folder and all that is in it
  keys: [solve.rebus.start]
why: Why no screen could say this.
reader: Who it was written for. # optional
answer: # the first line: one text, or one for each device
  ios, android: Tap {solve.rebus.legend} on the letter keys.
  web: Press {keys:rebus}.
---

What stands before the first heading.

## On a phone

platform: ios, android

1. Tap the square.
2. Tap {solve.rebus.legend}.

## In a puzzle you are making

flag: studio

See [Make your first puzzle](first-puzzle).
```

An article has paragraphs, lists, `##` headings and these. Anything else of Markdown is refused.

- **A name on the screen** is `{its.key}` in `copy/`, never typed. Its arguments follow: `{arrival.welcome.continueWith provider=apple}`.
  It is looked up in the catalogue itself, so what only a phone shows can be quoted too.
- **A shortcut** is `{keys:its id}`, and the site draws the keys of the reader's own keyboard.
- **A link** goes to another article by its name.
- **A part** is for everybody unless `platform:` or `flag:` stands under its heading.
- **A board** is drawn by the product's own code from this:

````markdown
```board
shows: try # room: as somebody in it sees it. making: a maker's grid. try: one to type in
rows: [SWEET., W#A##B, A#G##E, R#E##A, MARKET] # # is a black square and . an empty one
you: 1A 6 # the sixth square of 1 Across
friends: { Mara: 4A 3 }
theme: [1A] # making: the theme entries
suggested: [4A] # making: the words not accepted yet
wants: { 1A 6: HEART } # try: what the reader has to put where
says: What the board shows.
done: What is said once it is there. # try
```
````

## The checks

Each has a test in which it fails on purpose (`src/checks/checks.test.ts`), and a message that says how to
get it green.

- **Names.** A quoted or watched key exists, is shown on every device that the part speaks of, reads the
  same on each, and has its arguments. A watched vector exists.
- **Gates.** Nothing tells somebody of a feature that they do not have. An article or a part has a `flag`
  from `packages/protocol/src/features.ts`; a surface of the catalogue that belongs to a feature says so with
  `feature:` in its own file. Without the flag a part may not quote such a surface, say the feature's own word
  (`src/features.ts`) or link to one of its articles.
- **Coverage.** Every surface has an article, a plan for one, or a reason for none, in a sentence. A plan is
  no reason.
- **Reading.** `help/read.json` holds every name, shortcut and vector file an article rests on, as it was when
  the article was last read. When one changes, `pnpm help:read <article>` shows each sentence that quotes it,
  with the old words and with the new, and changes no file. `pnpm help:stamp <article>` comes after the
  reading, and refuses while a name is missing. The order, the layout and the notes of a vector file or a copy
  file change nothing.
- **Opening.** `open: true` in `help/contents.yaml` is refused while an article is planned or a stand-in.

- **Endings.** No sentence trails off in "in it", "on it", "for it" and the like. A verb and "it" is plain
  English. The pattern is the copy lint's (`ENDS_LOOSELY`).

An article of more than 250 words for one reader, and words like "something", are mentioned and pass. The
rest of `help/WRITING.md` is for a reader to judge.

## What the site is given

`siteFor(help, features)` is everything that somebody with those features has, and null while the help is
closed. What they do not have is not in it, and nothing in it says that there is more: the crossword is made
for the articles that are there, so it has no hole and no number is missing; a group with nothing left is not
there; and `pageAt` answers the address of a hidden article as it answers one that never was. `gating.test.ts`
draws the repo's own help for somebody with no feature, with each one alone and with all, and looks through
everything for what they should not see.

Hidden is not secret. This repository is public, and so is whatever a browser downloads. What must be secret
is not written here.

## Not built: steps that wait for a phone's release

A website change is live minutes after it is merged, and a phone's build comes later. Steps for a phone that
quote a key newer than the build people have should wait for that build. `help/released.yaml` would name that build on
each phone, and `platform` already says which parts it is about.
