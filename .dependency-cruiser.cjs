/**
 * Boundary rules per DESIGN.md §4: dependencies point inward only. This file is the
 * entire layering ceremony; a violation fails `pnpm lint` and therefore CI.
 */
module.exports = {
  forbidden: [
    {
      name: "engine-is-pure",
      comment:
        "INV-9: packages/engine imports nothing outside itself — no workspace packages, " +
        "no npm deps, no node builtins. Timestamps and identity arrive as data " +
        "(DESIGN.md §4, §12). Test files may import vitest.",
      severity: "error",
      from: { path: "^packages/engine/src", pathNot: "\\.test\\.ts$" },
      to: { pathNot: "^packages/engine/src" },
    },
    {
      name: "typing-is-pure",
      comment:
        "packages/typing is what a key does to a grid, for solving and the Studio alike: the engine's " +
        "navigation and nothing else. No page, no document, no storage.",
      severity: "error",
      from: { path: "^packages/typing/src", pathNot: "\\.test\\.ts$" },
      to: { pathNot: "^(packages/(typing|engine)/src|@crossy/engine$)" },
    },
    {
      name: "protocol-is-standalone",
      comment:
        "packages/protocol may use npm deps (schema tooling) but never workspace code: " +
        "it is the contract everything else depends on.",
      severity: "error",
      from: { path: "^packages/protocol/src" },
      to: { path: "^(packages/(?!protocol/)|apps/)" },
    },
    {
      name: "share-card-is-standalone",
      comment:
        "packages/share-card is the brand's mark and its link previews as pure SVG: it " +
        "imports NOTHING outside itself, no npm deps, no workspace packages and no node " +
        "builtins, so a script and the server draw the same outlines without dragging a " +
        "dependency graph along. " +
        "The engine-is-pure posture, stricter than protocol's (which allows npm schema " +
        "tooling). Test files may import vitest.",
      severity: "error",
      from: { path: "^packages/share-card/src", pathNot: "\\.test\\.ts$" },
      to: { pathNot: "^packages/share-card/src" },
    },
    {
      name: "endgame-is-pure",
      comment:
        "packages/endgame holds the endgame's pure functions (design/post-game/ENDGAME.md " +
        "section 8). Its source imports itself and packages/engine, and nothing else: no " +
        "other workspace package, no npm deps, no node builtins. That is INV-9's purity " +
        "with one allowed edge, kept so a sitting (collapseIdle) and correctness (the " +
        "comparator, solveTrace) each have one definition. The engine is allowed as the " +
        "resolved packages/ path and as the bare @crossy/engine specifier, which is how a " +
        "workspace import reads here; any other bare specifier fails. Test files may " +
        "import vitest and node builtins.",
      severity: "error",
      from: { path: "^packages/endgame/src", pathNot: "\\.test\\.ts$" },
      to: { pathNot: "^(packages/(endgame|engine)/src|@crossy/engine$)" },
    },
    {
      name: "endgame-only-in-api",
      comment:
        "Only apps/api imports packages/endgame (ENDGAME.md section 8). The server decides " +
        "what is told; a device that ran this code would be deciding it too, and has left " +
        "the contract. Matches the resolved packages/ path and the bare @crossy/ specifier, " +
        "like the extension rule below, so an import added before its dependency is " +
        "installed fails as well.",
      severity: "error",
      from: { pathNot: "^(apps/api/|packages/endgame/)" },
      to: { path: "^(packages/endgame/|@crossy/endgame(/|$))" },
    },
    {
      name: "party-is-pure",
      comment:
        "packages/party holds party mode's shared logic (PROTOCOL.md section 9a): " +
        "stepPlayback, which the session runs, and the follower's fold every client runs. " +
        "Its source imports itself and packages/protocol, and nothing else: no other " +
        "workspace package, no npm deps, no node builtins, so no IO, clock or randomness " +
        "can reach a step. That is INV-9's purity with one allowed edge, the contract's " +
        "types and patterns, kept so a field rule has one definition. Protocol is allowed " +
        "as the resolved packages/ path and as the bare @crossy/protocol specifier; any " +
        "other bare specifier fails. Test files may import vitest and node builtins.",
      severity: "error",
      from: { path: "^packages/party/src", pathNot: "\\.test\\.ts$" },
      to: { pathNot: "^(packages/(party|protocol)/src|@crossy/protocol$)" },
    },
    {
      name: "boards-is-pure",
      comment:
        "packages/boards is a dressed puzzle's boards (PROTOCOL.md section 12): what is on each and where " +
        "everything is at a given millisecond. It is told the time and has no clock, no randomness and no " +
        "page. INV-9's purity with one allowed edge, the contract's types and patterns, as party-is-pure.",
      severity: "error",
      from: {
        path: "^packages/boards/src",
        pathNot: "\\.test(-util)?\\.ts$",
      },
      to: {
        pathNot:
          "^(packages/(boards|protocol)/src|@crossy/protocol(/boards)?$)",
      },
    },
    {
      name: "a-look-is-drawn-once",
      comment:
        "A look is a rule from a grid to shapes, and whoever plays it is sent the shapes. So nothing that " +
        "plays boards imports one: a new look never needs a new app.",
      severity: "error",
      from: {
        path: "^packages/boards/src/",
        pathNot: "(^packages/boards/src/looks/|\\.test(-util)?\\.ts$)",
      },
      to: { path: "^packages/boards/src/looks/" },
    },
    {
      name: "a-look-stays-with-whoever-makes-puzzles",
      comment:
        "The same for the apps: the API may draw one, the Studio, where puzzles are made, and a lab page. A page that " +
        "people solve on is sent the shapes, and would tell how a board ends if it could draw the rest (INV-6).",
      severity: "error",
      from: {
        path: "^(apps|packages)/",
        pathNot:
          "^(apps/api/|apps/web/src/(demo|studio)/|packages/(boards|studio)/)|\\.test(-util)?\\.ts$",
      },
      to: { path: "^(packages/boards/src/looks/|@crossy/boards/looks$)" },
    },
    {
      name: "stage-is-pure",
      comment:
        "packages/stage is the show a board puts on once its puzzle is solved (PROTOCOL.md section 12): what " +
        "is left of one somebody wrote, and where everything is at a given millisecond. It is told the time and " +
        "has no clock, no randomness and no page. It takes the contract's types and the boards' small path " +
        "language, and nothing else, as boards-is-pure.",
      severity: "error",
      from: {
        path: "^packages/stage/src",
        pathNot: "\\.test(-util)?\\.ts$",
      },
      to: {
        pathNot:
          "^(packages/stage/src|packages/protocol/src/stage\\.ts|packages/boards/src/paths\\.ts|@crossy/(protocol/stage|boards/paths)$)",
      },
    },
    {
      name: "finish-sound-is-pure",
      comment:
        "packages/finish-sound is which notes a finished puzzle plays (vectors/finish-sound). It imports " +
        "nothing outside itself: no clock, no audio, no page, and no type with a letter in it (INV-6), so " +
        "every app reads the same notes and plays them its own way. INV-9's posture. Test files may import " +
        "vitest and node builtins.",
      severity: "error",
      from: { path: "^packages/finish-sound/src", pathNot: "\\.test\\.ts$" },
      to: { pathNot: "^packages/finish-sound/src" },
    },
    {
      name: "hand-is-pure",
      comment:
        "packages/hand is a handwritten letter's bytes and its shape (packages/hand/HAND.md). It imports " +
        "nothing outside itself: no clock, no page and nothing that draws, so every platform gets the same " +
        "shape from the same bytes. INV-9's posture. Test files may import vitest and node builtins.",
      severity: "error",
      from: { path: "^packages/hand/src", pathNot: "\\.test\\.ts$" },
      to: { pathNot: "^packages/hand/src" },
    },
    {
      name: "fill-is-pure",
      comment:
        "packages/fill is autofill's search (design/studio/ARCHITECTURE.md section 10): it knows " +
        "no document types, and the clock and the seed are passed in. It imports nothing outside " +
        "itself, so the same code can run in a browser worker or on a server. INV-9's posture. " +
        "Test files may import vitest, node builtins and the package's own scripts and fixtures.",
      severity: "error",
      from: { path: "^packages/fill/src", pathNot: "\\.test\\.ts$" },
      to: { pathNot: "^packages/fill/src" },
    },
    {
      name: "fill-only-in-the-studio",
      comment:
        "In an app only the Studio's autofill folder imports packages/fill, so a page a person " +
        "solves on never loads the filler or its word list. packages/slop builds with it, off any " +
        "page (slop-only-in-its-service). The rest of the Studio asks through the desk's FillPort " +
        "(packages/studio-desk), whose types come from the package.",
      severity: "error",
      from: {
        pathNot:
          "^(packages/(fill|slop|studio-desk)/|apps/web/src/studio/fill/)",
      },
      to: { path: "^(packages/fill/|@crossy/fill(/|$))" },
    },
    {
      name: "studio-is-pure",
      comment:
        "packages/studio is the rules of a puzzle being made (design/studio/ARCHITECTURE.md): " +
        "itself, protocol, engine and boards only, and of the last its looks too, since what a maker " +
        "put on is made into boards here. No IO, clock or randomness, INV-9's posture, so the " +
        "browser and the server can run the same rules. Ids and times arrive on a command. Test " +
        "files, and testing.ts which reads the vectors for them, may import more.",
      severity: "error",
      from: {
        path: "^packages/studio/src",
        pathNot: "(\\.test|/testing)\\.ts$",
      },
      to: {
        pathNot:
          "^(packages/(studio|protocol|engine|boards)/src|@crossy/(engine|protocol(/(studio|boards))?|boards(/looks)?)$)",
      },
    },
    {
      name: "puzzle-files-is-pure",
      comment:
        "packages/puzzle-files reads and writes puzzle files for the API and the Studio alike: itself, the " +
        "engine's numbering and protocol's index only. No IO, clock or randomness. It knows neither a " +
        "room's puzzle with its solution nor a maker's document. Test files may import more.",
      severity: "error",
      from: {
        path: "^packages/puzzle-files/src",
        pathNot: "\\.test(-util)?\\.ts$",
      },
      to: {
        pathNot:
          "^(packages/(puzzle-files|protocol|engine)/src|@crossy/(engine|protocol)$)",
      },
    },
    {
      name: "puzzle-files-never-reach-a-solver",
      comment:
        "INV-6: a puzzle file holds its answers. The API's puzzle library reads one, and the Studio's formats " +
        "read and write them for the maker. No screen a solver sees, and no other service, can open one.",
      severity: "error",
      from: {
        path: "^(packages|apps)/",
        pathNot:
          "^(packages/(puzzle-files|studio-formats)/|apps/api/src/puzzles/)",
      },
      to: { path: "^(packages/puzzle-files/|@crossy/puzzle-files(/|$))" },
    },
    {
      name: "studio-formats-is-pure",
      comment:
        "packages/studio-formats is between puzzle files and a maker's document: itself, the document's " +
        "rules, what can be said of a clue, and the files. No IO, clock or randomness. Test files may " +
        "import more.",
      severity: "error",
      from: {
        path: "^packages/studio-formats/src",
        pathNot: "\\.test(-util)?\\.ts$",
      },
      to: {
        pathNot:
          "^(packages/(studio-formats|studio|clues|puzzle-files|protocol)/src|@crossy/(studio|clues|puzzle-files|protocol(/studio)?)$)",
      },
    },
    {
      name: "studio-formats-stay-in-the-studio",
      comment:
        "INV-S10: only the Studio's screens turn a maker's document into a file or a file into one.",
      severity: "error",
      from: {
        path: "^(apps|packages)/",
        pathNot: "^(packages/studio-formats/|apps/web/src/studio/)",
      },
      to: { path: "^(packages/studio-formats/|@crossy/studio-formats(/|$))" },
    },
    {
      name: "the-desk-is-plain",
      comment:
        "packages/studio-desk is an open puzzle being worked on, with no screen (design/studio/DESK.md). " +
        "It runs in a browser and in an app that has a JavaScript engine and nothing else: no React, no " +
        "page, no node. Storage, the filler's thread, time and ids are handed in. tsconfig.plain.json " +
        "refuses the globals an import rule cannot see. Test files may import more.",
      severity: "error",
      from: { path: "^packages/studio-desk/src", pathNot: "\\.test\\.ts$" },
      to: {
        pathNot:
          "^(packages/(studio-desk|clues|definitions|engine|fill|protocol|studio|typing)/src/|packages/copy/generated/studio\\.ts$|@crossy/(clues|copy/studio|definitions|engine|fill|protocol(/studio)?|studio|typing)$)",
      },
    },
    {
      name: "the-desk-stays-in-the-studio",
      comment:
        "Only the Studio's screens, and the labs for them, run the desk: a solver's page never loads it, " +
        "and no server does.",
      severity: "error",
      from: {
        path: "^(apps|packages)/",
        pathNot: "^(packages/studio-desk/|apps/web/src/(studio|demo)/)",
      },
      to: { path: "^(packages/studio-desk/|@crossy/studio-desk(/|$))" },
    },
    {
      name: "definitions-is-pure",
      comment:
        "packages/definitions is what words mean: how a definition is read and shown, and the file " +
        "that holds them all. Its source imports itself, the plain letters of protocol and the " +
        "letters rule of packages/studio. Only pack.ts and local.ts, which open that file, may use " +
        "node builtins, and nothing a browser loads imports either. Test files and the scripts that " +
        "make the file may import more.",
      severity: "error",
      from: {
        path: "^packages/definitions/src",
        pathNot: "(\\.test|/pack|/local)\\.ts$",
      },
      to: {
        pathNot:
          "^(packages/definitions/src/(?!pack\\.|local\\.)|packages/(protocol|studio)/src|@crossy/(protocol|studio)$)",
      },
    },
    {
      name: "clues-is-pure",
      comment:
        "packages/clues is what can be said of a clue without judging it: its warnings, how an answer " +
        "is written, the references in its text. Pure, INV-9's posture, so the Studio runs it as " +
        "somebody types and a service runs it over a whole puzzle. Definitions and the width of print " +
        "are handed in. Test files may import more.",
      severity: "error",
      from: { path: "^packages/clues/src", pathNot: "\\.test\\.ts$" },
      to: {
        pathNot:
          "^(packages/(clues|definitions|protocol|studio)/src|@crossy/(definitions|protocol(/studio)?|studio)$)",
      },
    },
    {
      name: "clues-and-definitions-stay-off-solvers-pages",
      comment:
        "Of the web app only the Studio imports either package, so a page a person solves on never " +
        "loads a clue check, and a definition is asked for only there. scripts/definitions.ts puts " +
        "the definitions beside the build.",
      severity: "error",
      from: {
        path: "^apps/web/",
        pathNot: "^apps/web/(src/studio/|scripts/definitions\\.ts$)",
      },
      to: {
        path: "^(packages/(clues|definitions)/|@crossy/(clues|definitions)(/|$))",
      },
    },
    {
      name: "definitions-file-stays-out-of-the-browser",
      comment:
        "The file of every definition is megabytes. The site serves it in small parts; no module of " +
        "the app may hold it whole.",
      severity: "error",
      from: { path: "^apps/web/src/", pathNot: "\\.test\\.tsx?$" },
      to: {
        path: "^(packages/definitions/src/(pack|local)\\.|@crossy/definitions/(pack|local)$)",
      },
    },
    {
      name: "slop-is-pure",
      comment:
        "packages/slop makes a puzzle from a few typed words (design/slop/ARCHITECTURE.md section 2). " +
        "The model, the threads, the words, the clock and the seed are handed to its steps, so a " +
        "service can save after each and a test can run the whole with no model. Only src/node, which " +
        "opens files and threads and draws stills, may use node builtins, and no step imports it. Test files and the " +
        "command in scripts may import more.",
      severity: "error",
      from: {
        path: "^packages/slop/src",
        pathNot: "^packages/slop/src/node/|\\.test\\.ts$",
      },
      to: {
        pathNot:
          "^(packages/slop/src/(?!node/)|packages/(clues|definitions|fill|protocol|stage|studio)/src/(?!pack\\.|local\\.)|@crossy/(clues|definitions|fill|protocol(/stage|/studio)?|stage|studio)$)",
      },
    },
    {
      name: "slop-only-in-its-service",
      comment:
        "INV-6: packages/slop holds the answers and the clues of a puzzle nobody has solved. Its own " +
        "service, apps/slop, is the one app that may import it. No other app and no other package " +
        "does, so nothing a browser loads and nothing that answers a solver can reach it.",
      severity: "error",
      from: {
        path: "^(packages|apps)/",
        pathNot: "^(packages|apps)/slop/",
      },
      to: { path: "^(packages/slop/|@crossy/slop(/|$))" },
    },
    {
      name: "maker-keeps-to-its-own",
      comment:
        "apps/slop holds the letters of puzzles nobody has solved and the only copy of the model's key " +
        "(design/slop/ARCHITECTURE.md section 1). It shares nothing with the other services but the " +
        "database: of the workspace it takes the steps, what words mean and the contract, and no part " +
        "of another app or of what they share, by any chain of imports. Its suites also take the " +
        "schema, to build a database with, and the Studio's compiler, to try what was made.",
      severity: "error",
      from: {
        path: "^apps/slop/",
        pathNot: "(\\.test\\.ts$|^apps/slop/src/testing/)",
      },
      to: {
        path: "^(apps/(?!slop/)|packages/(auth|copy|db|endgame|party|share-card)/|@crossy/(auth|copy|db|endgame|party|share-card)(/|$))",
        reachable: true,
      },
    },
    {
      name: "model-sdk-only-in-the-maker",
      comment:
        "The model provider's SDK lives in one file, the maker's adapter (apps/slop/src/model.ts). " +
        "Everything else takes ModelPort, so the provider stays swappable and no other service can " +
        "come to need its key. Matches the bare specifier too, like the vendor rules below.",
      severity: "error",
      from: {
        path: "^(apps|packages)/",
        pathNot: "^apps/slop/src/model\\.ts$",
      },
      to: { path: "(^|/)@anthropic-ai/" },
    },
    {
      name: "studio-document-stays-in-the-studio",
      comment:
        "INV-S10: a puzzle being made holds letters no solver may see, so only Studio code can " +
        "name its types or read a letter (fromFill). Protocol's index never re-exports them, " +
        "and no other package or screen imports the subpath. The one exception is the type " +
        "golden, which proves no solving payload holds one.",
      severity: "error",
      from: {
        path: "^(packages|apps)/",
        pathNot:
          "^(packages/(studio|studio-desk|studio-formats|clues|slop)/|packages/protocol/src/studio/|packages/protocol/src/inv6-no-solution-leak\\.test\\.ts$|apps/(web|api)/src/studio/)",
      },
      to: { path: "^(packages/protocol/src/studio/|@crossy/protocol/studio$)" },
    },
    {
      name: "session-never-sees-the-studio",
      comment:
        "INV-S10: a maker's letters never reach the service that serves solvers, by any chain " +
        "of imports.",
      severity: "error",
      from: { path: "^apps/session/" },
      to: {
        path: "^(packages/(studio|studio-desk|studio-formats|fill|clues|slop)/|@crossy/(studio|studio-desk|studio-formats|fill|clues|slop)(/|$)|packages/protocol/src/studio/|@crossy/protocol/studio$)",
        reachable: true,
      },
    },
    {
      name: "solving-api-never-reads-the-studio",
      comment:
        "INV-S10: no module of the API that answers solvers can reach the Studio's code or its " +
        "repository, by any chain of imports; identity is among them, and is handed its cleanup " +
        "instead. Only app.ts, which composes the modules, index.ts and server.ts reach it. Slop " +
        "compiles what its maker finished, so it reaches the package and has two rules of its own " +
        "below; what the games module reads of Slop is held to this one. Test files, and a suite's " +
        "shared testing.ts, build the whole app, so they are left out.",
      severity: "error",
      from: {
        path: "^apps/api/src/",
        pathNot:
          "(^apps/api/src/((studio|slop)/|(app|index|server)\\.ts$)|(\\.test|/testing)\\.ts$)",
      },
      to: {
        path: "^(apps/api/src/studio/|packages/(studio|studio-desk|clues)/|@crossy/(studio|studio-desk|clues)(/|$))",
        reachable: true,
      },
    },
    {
      name: "slop-never-reads-a-makers-puzzle",
      comment:
        "INV-S10: Slop's routes answer people about to solve, and what a person is making in the " +
        "Studio is nothing to do with them. Slop takes the compiler from packages/studio and reaches " +
        "nothing of the API's Studio module, by any chain of imports.",
      severity: "error",
      from: {
        path: "^apps/api/src/slop/",
        pathNot: "(\\.test|/testing)\\.ts$",
      },
      to: {
        path: "^(apps/api/src/studio/|packages/clues/|@crossy/clues(/|$))",
        reachable: true,
      },
    },
    {
      name: "slop-reads-letters-in-one-file",
      comment:
        "INV-6: a finished puzzle's letters have one way out, into the library and the game " +
        "(design/slop/ARCHITECTURE.md). landing.ts is that way, and no other file of the module can " +
        "open a document.",
      severity: "error",
      from: {
        path: "^apps/api/src/slop/",
        pathNot: "(/landing|\\.test|/testing)\\.ts$",
      },
      to: { path: "^(packages/studio/|@crossy/studio(/|$))" },
    },
    {
      name: "a-slop-look-only-draws",
      comment:
        "A look (apps/web/src/slop/looks/look.ts) is art round Slop's rooms. It is told what is true and " +
        "can do nothing about it: of the app it may import the kit the looks share, the shape of a look " +
        "and the mascot, so none can reach the API, a waiting room's answers or another look.",
      severity: "error",
      from: {
        path: "^apps/web/src/slop/looks/([^/]+)/",
        pathNot: "\\.test\\.tsx?$",
      },
      to: {
        path: "^(apps/|packages/|@crossy/)",
        pathNot:
          "^apps/web/src/slop/(Mascot\\.tsx|poses\\.ts|looks/((look|useAwake)\\.ts|kit/|$1/))",
      },
    },
    {
      name: "a-slop-look-loads-when-picked",
      comment:
        "A look's code, pictures and fonts are for the ask that got it. Only the list " +
        "(apps/web/src/slop/looks/index.ts) names a look's folder, and only in an import(). The " +
        "poster where a puzzle is asked for (apps/web/src/slop/poster) is drawn with the same kit, " +
        "and loads the same way.",
      severity: "error",
      from: {
        pathNot:
          "^apps/web/src/slop/(looks/[^/]+|poster)/|\\.test(-util)?\\.tsx?$",
      },
      to: {
        path: "^apps/web/src/slop/(looks/[^/]+|poster)/",
        dynamic: false,
      },
    },
    {
      name: "share-never-reads-keystrokes",
      comment:
        "INV-6: no source file in apps/api/src/share can reach the keystrokes read model " +
        "(apps/api/src/archive/keystrokes.ts; ENDGAME.md sections 7.4 and 8), by any chain " +
        "of imports. That module returns what each person typed, to members who were " +
        "there. The share module builds a public page and card that anyone holding a link " +
        "can fetch, so a letter that reached it would be published. The rule is " +
        "transitive (reachable) because a direct ban is defeated by one re-export: a " +
        "barrel, or a helper in another folder that hands the read model on. It forbids " +
        "reaching that one module and no other: share code reads the letter-free analysis " +
        "bundle today and may read picks. Test files are excluded here and only here, " +
        "because share/routes.test.ts builds the whole app to drive /s/{token}, and the " +
        "app serves the keystrokes route; the rule below holds them to the direct ban. It " +
        "is the config's first rule between two folders of one app.",
      severity: "error",
      from: { path: "^apps/api/src/share/", pathNot: "\\.test\\.ts$" },
      to: { path: "^apps/api/src/archive/keystrokes(\\.|$)", reachable: true },
    },
    {
      name: "share-tests-never-import-keystrokes",
      comment:
        "The other half of share-never-reads-keystrokes (INV-6). A share test file may " +
        "reach the keystrokes read model only by building the app, never by importing it: " +
        "a test that read the letters directly would be the first step of share code " +
        "doing so.",
      severity: "error",
      from: { path: "^apps/api/src/share/.*\\.test\\.ts$" },
      to: { path: "^apps/api/src/archive/keystrokes(\\.|$)" },
    },
    {
      name: "copy-tables-are-standalone",
      comment:
        "packages/copy/generated holds the typed copy tables every TypeScript app imports " +
        "(docs/design/copy-catalog.md). They import nothing, so any app, the extension " +
        "included, can take them without pulling in the generator or its YAML dependency.",
      severity: "error",
      from: { path: "^packages/copy/generated" },
      to: { pathNot: "^packages/copy/generated" },
    },
    {
      name: "help-is-made-not-shipped",
      comment:
        "packages/help reads help/ and copy/ and checks them (packages/help/README.md). It is run while the " +
        "site is made, and by the checks: an app's own code never imports it, since with it would come the " +
        "words of every feature and the catalogue's parser. A type is no import.",
      severity: "error",
      from: { path: "^apps/[^/]+/src/" },
      to: {
        path: "^(packages/help/|@crossy/help(/|$))",
        dependencyTypesNot: ["type-only"],
      },
    },
    {
      name: "studio-copy-stays-in-the-studio",
      comment:
        "The Studio's words are a table of their own so that someone who only solves never " +
        "downloads them (docs/design/copy-catalog.md §6). One import from the rest of the web " +
        "app would put the whole table in its bundle.",
      severity: "error",
      from: {
        path: "^apps/",
        pathNot: "^apps/web/src/(studio/|copyCatalog\\.test\\.ts$)",
      },
      // The bare specifier is how a workspace import reads here.
      to: {
        path: "^(packages/copy/generated/studio\\.ts|@crossy/copy/studio)$",
      },
    },
    {
      name: "no-package-imports-app",
      comment: "Inner rings never import outward (DESIGN.md §4).",
      severity: "error",
      from: { path: "^packages/" },
      to: { path: "^apps/" },
    },
    {
      name: "extension-imports-protocol-only",
      comment:
        "apps/extension is deliberately dumb: detect, extract, post (DESIGN.md §7, D21). " +
        "It may import packages/protocol and nothing else from the workspace, so no " +
        "translation logic can migrate off the server ACL into the client. The one other " +
        "import is its copy table, @crossy/copy/extension (packages/copy/generated/" +
        "extension.ts, which imports nothing): wording, not puzzle logic " +
        "(docs/design/copy-catalog.md §6). Matches both the resolved packages/ path and the " +
        "bare @crossy/ specifier, like the vendor rules below, so an import added before its " +
        "dependency is installed fails too. The rule for its tests is the next one.",
      severity: "error",
      from: { path: "^apps/extension/", pathNot: "\\.test\\.ts$" },
      to: {
        path: "^(packages/|@crossy/)",
        pathNot:
          "^(packages/protocol/|@crossy/protocol(/|$)|packages/copy/generated/extension\\.ts$|@crossy/copy/extension$)",
      },
    },
    {
      name: "extension-tests-import-protocol-and-waits",
      comment:
        "The rule above, for the extension's tests, which may wait with packages/waits besides.",
      severity: "error",
      from: { path: "^apps/extension/.*\\.test\\.ts$" },
      to: {
        path: "^(packages/|@crossy/)",
        pathNot:
          "^(packages/(protocol|waits)/|@crossy/(protocol(/|$)|waits$)|packages/copy/generated/extension\\.ts$|@crossy/copy/extension$)",
      },
    },
    {
      name: "waits-are-for-tests",
      comment:
        "packages/waits is how a test waits. It imports vitest, which no page or service may ship.",
      severity: "error",
      from: { pathNot: "(\\.test(-util)?\\.tsx?$|^packages/waits/)" },
      to: { path: "^(packages/waits/|@crossy/waits$)" },
    },
    {
      name: "no-app-cross-imports",
      comment:
        "Apps are independent deployables; they share code via packages/* only.",
      severity: "error",
      from: { path: "^apps/([^/]+)/" },
      to: { path: "^apps/", pathNot: "^apps/$1/" },
    },
    {
      name: "supabase-sdk-only-in-web-identity-adapter",
      comment:
        "The Supabase vendor SDK lives in exactly one place: the web Identity adapter " +
        "(apps/web/src/identity). Everything else consumes the Identity port so the vendor " +
        "stays swappable, and the server side verifies tokens with jose and must never grow " +
        "an SDK dependency (DESIGN.md §8). Fail-closed on two axes the old rule left open: " +
        "the whole @supabase/* namespace (not just supabase-js, so a stray @supabase/ssr or " +
        "@supabase/auth-js is caught too), and the whole repo (apps/* and packages/*, so an " +
        "import in apps/api, apps/session, or any package fails lint, not merely by " +
        "convention). Matching the bare `@supabase/` specifier also catches an import added " +
        "before the dependency is installed.",
      severity: "error",
      from: { path: "^(apps|packages)/", pathNot: "^apps/web/src/identity/" },
      to: { path: "@supabase/" },
    },
    {
      name: "posthog-sdk-only-in-analytics-adapters",
      comment:
        "The PostHog vendor SDK lives only in the Analytics adapter directories: " +
        "apps/web/src/analytics today, plus the session and API analytics dirs being " +
        "built on a parallel branch and forward-declared here on purpose. Everything " +
        "else consumes the Analytics port so the vendor stays swappable (ANALYTICS.md, " +
        "the identity port pattern, DESIGN.md §8). Fail-closed like the supabase rule " +
        "above: the browser SDK, the node SDK, and the whole @posthog/* namespace are " +
        "all barred repo-wide (apps/* and packages/*), so a stray import anywhere " +
        "outside an adapter dir fails lint, not merely by convention. The to-pattern " +
        "matches the package as a path segment, so it catches both the resolved " +
        "node_modules path of an installed dependency and the bare specifier of an " +
        "import added before the dependency is installed.",
      severity: "error",
      from: {
        path: "^(apps|packages)/",
        pathNot:
          "^apps/web/src/analytics/|^apps/session/src/analytics/|^apps/api/src/analytics/",
      },
      to: { path: "(^|/)(posthog-js|posthog-node|@posthog)(/|$)" },
    },
    {
      name: "party-is-a-leaf",
      comment:
        "apps/web/src/party is party mode's home (the TV, the follower, the remote): it reads " +
        "the room, the solve screen never reads it. Nothing under the web's ui, store, input or " +
        "endgame folders imports it, so party mode can change shape without reaching into the " +
        "screens a person solves on. The one mount is the room menu's Show on a TV, held to its " +
        "one file by party-room-menu-mount. The endgame's remote is mounted from LiveApp, " +
        "through Endgame's head slot, so the endgame never imports it.",
      severity: "error",
      from: {
        path: "^apps/web/src/(ui|store|input|endgame)/",
        pathNot: "^apps/web/src/ui/GameToolbar\\.tsx$",
      },
      to: { path: "^apps/web/src/party/" },
    },
    {
      name: "party-sound-stays-in-party",
      comment:
        "apps/web/src/party/sound is the party TV's speaker: its synthesis, its player and the " +
        "rule that sound knows only what the screen shows. Only the party folder imports it, so " +
        "no other screen can start sounding a room, and the screen-only rule has one reader.",
      severity: "error",
      from: { path: "^apps/web/src/", pathNot: "^apps/web/src/party/" },
      to: { path: "^apps/web/src/party/sound/" },
    },
    {
      name: "party-room-menu-mount",
      comment:
        "The room's door (GameToolbar) mounts Show on a TV and nothing else of party mode.",
      severity: "error",
      from: { path: "^apps/web/src/ui/GameToolbar\\.tsx$" },
      to: {
        path: "^apps/web/src/party/",
        pathNot: "^apps/web/src/party/remote/ShowOnTv\\.tsx$",
      },
    },
    {
      name: "party-tv-reads-the-endgame-stage-only",
      comment:
        "The TV draws the finished board with the endgame's stage pieces, its board " +
        "(StageBoard), its bloom, the titles reveal's stage (endgame/titles) and the words for what " +
        "everyone was like (endgame/personalities/reader), and nothing else of the endgame: not " +
        "its player, its room or its column, nor a member's read of the picks route. It never imports the solve screen's input either (src/input, " +
        "LiveApp): the TV is read-only and has no key or pointer path into the room.",
      severity: "error",
      from: { path: "^apps/web/src/party/tv/" },
      to: {
        path: "^apps/web/src/(endgame/|input/|LiveApp)",
        pathNot:
          "^apps/web/src/endgame/(StageBoard\\.tsx|bloom(Drawing)?\\.ts|personalities/reader\\.ts|titles/[^/]+)$",
      },
    },
    {
      name: "grid-maths-is-pure",
      comment:
        "The web grid's maths (design/studio/GRID.md section 13) runs anywhere: units, paths, the " +
        "corner rule, the pointer model and the key maps import each other and packages/engine, " +
        "and nothing else: no DOM library, no React at runtime, no app code. Types are allowed.",
      severity: "error",
      from: {
        path: "^apps/web/src/grid/(units|paths|corners|gestures|keys)\\.ts$",
      },
      to: {
        pathNot:
          "^(apps/web/src/grid/(units|paths|corners|gestures|keys)\\.ts$|packages/engine/src/|@crossy/engine$)",
        dependencyTypesNot: ["type-only"],
      },
    },
    {
      name: "grid-knows-no-board",
      comment:
        "Shared grid pieces know no screen: nothing from the solve room, the endgame, party mode, " +
        "the Studio, a store or the component library. A board imports the grid, never the " +
        "reverse. The second path is the bare alias, so an unresolved import fails too.",
      severity: "error",
      from: { path: "^apps/web/src/grid/" },
      to: { path: "^(apps/web/src/|@/)", pathNot: "^apps/web/src/grid/" },
    },
    {
      name: "grid-never-reads-the-document",
      comment:
        "The grid receives views and sends gestures. It cannot reach the Studio's document, its " +
        "file formats or its filler (design/studio/GRID.md section 14).",
      severity: "error",
      from: { path: "^apps/web/src/grid/" },
      to: {
        path: "^(packages/(studio|studio-desk|studio-formats|fill)/|@crossy/(studio|studio-desk|studio-formats|fill)(/|$))",
      },
    },
    {
      name: "studio-is-a-leaf",
      severity: "error",
      comment:
        "Nothing a solver's screen is built from imports the Studio (design/studio/ARCHITECTURE.md " +
        "section 10). Only the router reaches it, behind a lazy import, and the dev-only labs.",
      from: {
        path: "^apps/web/src/",
        pathNot: "^apps/web/src/(studio/|demo/|App\\.)",
      },
      to: { path: "^apps/web/src/studio/" },
    },
    {
      name: "studio-stand-ins-stay-in-tests",
      severity: "error",
      comment:
        "The stand-ins in studio/contracts/fakes, and the desk's own, are for tests and labs, never for " +
        "a visitor.",
      from: {
        path: "^apps/web/src/",
        pathNot:
          "(\\.test(-util)?\\.tsx?$|^apps/web/src/(demo/|studio/contracts/fakes/|studio/.*Lab\\.tsx$))",
      },
      to: {
        path: "^(apps/web/src/studio/contracts/fakes/|packages/studio-desk/src/testing/|@crossy/studio-desk/testing$)",
      },
    },
    {
      name: "no-circular",
      severity: "error",
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    // Build output git ignores: a local web build's chunks import each other in cycles, and
    // gradle's reports carry generated JS. Anchored to our own folders: an npm package's
    // node_modules/x/dist/ must stay visible, or the purity rules lose sight of it.
    exclude: {
      path: "^(apps|packages)/[^/]+/(dist|dist-firefox|coverage)/|^apps/android/.+/build/",
    },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.base.json" },
  },
};
