// swift-tools-version:6.0
import PackageDescription

// The AD-2 module graph (apps/ios/ARCHITECTURE.md §2). Arrows point inward only and an
// undeclared import is a compile error, so this manifest is the app's dependency-cruiser
// and the layering ceremony is this one file. `CrossyEngine` predates the graph (Wave
// 0.2b/3): the pure domain twin, INV-9, imports nothing; `VectorRunnerTests` is its
// XCTest vector runner mirroring packages/engine/src/vectors.test.ts. The app-facing
// targets scaffold empty in Phase I0 and fill per apps/ios/ROADMAP.md; the app target
// and the widget extension live in the thin Xcode project (AD-5), never here. All test
// targets are declared up front so build waves add sources without editing this file.
let package = Package(
    name: "Crossy",
    // The development language of the generated copy tables (CrossyCopy's en.lproj); SwiftPM
    // requires it once any target ships localized resources.
    defaultLocalization: "en",
    // The app's decided floor (iOS 18, owner ruling 2026-07-10: glass needs 26, so
    // 18 through 25 renders chrome as one simple blur material fallback) and the
    // macOS the test host actually needs (@Observable wants 14). Without this, an iOS
    // build of the package assumes SwiftPM's oldest default and async protocol
    // requirements fail with "concurrency is only available in iOS 13.0.0 or newer".
    platforms: [
        .iOS("18.0"),
        .macOS(.v14),
    ],
    products: [
        .library(name: "CrossyEngine", targets: ["CrossyEngine"]),
        .library(name: "CrossyStudio", targets: ["CrossyStudio"]),
        .library(name: "CrossyStudioAccount", targets: ["CrossyStudioAccount"]),
        .library(name: "CrossyStudioDesk", targets: ["CrossyStudioDesk"]),
        .library(name: "CrossyStudioUI", targets: ["CrossyStudioUI"]),
        .library(name: "CrossyProtocol", targets: ["CrossyProtocol"]),
        .library(name: "CrossyStore", targets: ["CrossyStore"]),
        .library(name: "CrossyAPI", targets: ["CrossyAPI"]),
        .library(name: "CrossySession", targets: ["CrossySession"]),
        .library(name: "CrossyDesign", targets: ["CrossyDesign"]),
        .library(name: "CrossyCopy", targets: ["CrossyCopy"]),
        .library(name: "CrossyUI", targets: ["CrossyUI"]),
        .library(name: "CrossyParty", targets: ["CrossyParty"]),
        .library(name: "CrossyCrews", targets: ["CrossyCrews"]),
        .library(name: "CrossySlop", targets: ["CrossySlop"]),
        .library(name: "CrossyFloor", targets: ["CrossyFloor"]),
        .library(name: "CrossyLongPlayer", targets: ["CrossyLongPlayer"]),
        .library(name: "CrossyFinishSound", targets: ["CrossyFinishSound"]),
        .library(name: "CrossyBoards", targets: ["CrossyBoards"]),
        .library(name: "CrossyStage", targets: ["CrossyStage"]),
        .library(name: "CrossyShowSound", targets: ["CrossyShowSound"]),
        .library(name: "CrossyHand", targets: ["CrossyHand"]),
        .library(name: "CrossyPen", targets: ["CrossyPen"]),
    ],
    targets: [
        // domain: reducer, navigation, comparator twin; frozen and pure (INV-9)
        .target(name: "CrossyEngine"),
        // domain: a puzzle being made (design/studio/ARCHITECTURE.md): its document, what is worked
        // out from it and what each command does, pinned by vectors/studio, and the bodies of the
        // Studio's routes. Pure, no Foundation. Not to be confused with the colour theme of that name.
        .target(name: "CrossyStudio", dependencies: ["CrossyEngine"]),
        // application: a maker's puzzles on this phone and in their account (design/studio/ARCHITECTURE.md
        // sections 4.3 and 5): what is kept on the phone, what is sent and when, whose each puzzle is, and
        // publishing one. The twin of apps/web/src/studio/account. Its ports are what CrossyAPI fills.
        .target(name: "CrossyStudioAccount", dependencies: ["CrossyStudio"]),
        // adapter: the open puzzle being worked on, as packages/studio-desk decides it (design/studio/DESK.md).
        // It runs that program in JavaScriptCore, and the filler in a web view of its own, and gives a
        // screen typed values. The program is built from source and handed in: nothing here finds it.
        .target(name: "CrossyStudioDesk"),
        // adapter: the Studio's screens on the iPhone, and the way into them (design/studio/PHONE.md). A target of
        // its own because a maker's letters are in CrossyStudio's types and CrossyUI sees none of those
        // (INV-S10). It decides nothing about a puzzle: the desk and CrossyStudioAccount do.
        .target(
            name: "CrossyStudioUI",
            dependencies: ["CrossyStudio", "CrossyStudioAccount", "CrossyStudioDesk", "CrossyStore", "CrossyDesign", "CrossyCopy", "CrossyUI"]),
        // domain edge: Codable twins of every wire and REST payload (PROTOCOL.md §2–12)
        .target(name: "CrossyProtocol"),
        // application: GameStore, overlay, reconciliation, connection state machine (AD-1)
        .target(name: "CrossyStore", dependencies: ["CrossyEngine", "CrossyProtocol"]),
        // adapter: REST client, auth session, Keychain, issuer-pinned token handling. CrossyStudio
        // for the Studio's routes: a maker's letters are in its types and in no other's (INV-S10).
        .target(
            name: "CrossyAPI",
            dependencies: ["CrossyProtocol", "CrossyStudio", "CrossyStudioAccount"]),
        // adapter: URLSessionWebSocketTask transport implementing the store's port
        // It also routes the room's playback frames to the party's link (CrossyParty's port).
        .target(
            name: "CrossySession", dependencies: ["CrossyStore", "CrossyProtocol", "CrossyParty"]),
        // adapter: tokens (grounds, roster, type scale, motion); shared with the widget
        .target(name: "CrossyDesign"),
        // adapter: every user-facing string, generated from copy/*.yaml by packages/copy
        // (docs/design/copy-catalog.md). .strings and .stringsdict, not a String Catalog: a
        // catalog compiles only under SwiftPM's newer build system, so it fails `swift test`
        // on the native one. Imports nothing; anything may import it.
        .target(name: "CrossyCopy", resources: [.process("Resources")]),
        // adapter: SwiftUI views, Canvas grid, key deck, haptics. Resources/Crosstopher is his
        // plate sets, the web's own files (copied, so a folder keeps its structure).
        // Resources/Brand.xcassets is the brand wordmark, the logo generator's export.
        // Resources/Squares.xcassets is Crossy's own icons as symbols, written by packages/icons.
        // Resources/AppIconPreviews.xcassets is the app icon selector's pictures, made from the
        // app's appiconsets by docs/design/logo/app-icon/alternates/previews.py.
        // Resources/Kiln is the titles reveal's porcelain tile, four stills rendered once in Blender
        // (scripts/kiln rebuilds them). Resources/Animals.xcassets is the titles' porcelain animals,
        // a data set per still (scripts/animals/catalog.sh packs it). Resources/Slop is Slop's posters and their
        // faces, the web's own files (apps/web/src/slop/looks/kit/art), with each face's licence. Resources/Show is
        // the other faces that a show cuts letters out of a magazine in, packages/slop's own files, with theirs.
        .target(
            // CrossyParty for the endgame's remote (Sources/CrossyUI/Room), which folds the room's
            // playback; no solve view names a Room type (RoomFenceTests). CrossyCrews for the crews
            // screens (Sources/CrossyUI/Crews), which decide nothing of their own about crews, and
            // CrossySlop for Slop's (Sources/CrossyUI/Slop) likewise.
            name: "CrossyUI",
            dependencies: ["CrossyStore", "CrossyDesign", "CrossyCopy", "CrossyParty", "CrossyCrews", "CrossySlop", "CrossyFloor", "CrossyLongPlayer", "CrossyFinishSound", "CrossyBoards", "CrossyStage", "CrossyShowSound", "CrossyHand", "CrossyPen"],
            resources: [
                .copy("Resources/Crosstopher"), .process("Resources/Brand.xcassets"),
                .process("Resources/AppIconPreviews.xcassets"), .copy("Resources/Kiln"),
                .process("Resources/Squares.xcassets"),
                .copy("Resources/Slop"), .copy("Resources/Show"),
                .process("Resources/Animals.xcassets"),
            ]),
        // domain: the follower's fold over the room's playback (PROTOCOL.md §9a), pure, pinned by
        // vectors/party/follow.json, and the party's port (PartyLink) the session implements. It
        // speaks CrossyProtocol's wire shapes; the room's own step is the session's.
        .target(name: "CrossyParty", dependencies: ["CrossyProtocol"]),
        // domain: the rules about crews a client runs (PROTOCOL.md §12d), pure, pinned by
        // vectors/crews: where an invitation shows, what a crew is called, which crew a finish is,
        // the chairs, and when to ask for the invitations.
        .target(name: "CrossyCrews", dependencies: ["CrossyProtocol"]),
        // domain: Slop's waiting room (PROTOCOL.md §12e), pure: what a screen draws for an answer and what
        // may be typed, pinned by vectors/slop, the patterns as they are played, and the snake's rules.
        .target(name: "CrossySlop", dependencies: ["CrossyProtocol"]),
        // domain: a crew's solved puzzles laid round its table (PROTOCOL.md §12d, "Puzzles laid out"), pure:
        // where each lies, what is under a point, and how the crystal, the slabs and the animals move and
        // are lit. It is stepped with the time passed in, and draws nothing. Hockey/ is air hockey with the crystal
        // (design/crews/AIR-HOCKEY.md), pinned by vectors/air-hockey. Resources/air-hockey.json is
        // packages/air-hockey's own file, copied whole, and a test holds the copy to it.
        .target(name: "CrossyFloor", dependencies: ["CrossyLongPlayer"], resources: [.copy("Resources/air-hockey.json")]),
        // domain: the back of a solved puzzle (design/crews/LONG-PLAYER.md), pure: where its line, its names and
        // its words stand, and the two pictures a shader lights, by arithmetic alone. The twin of
        // packages/long-player, pinned by vectors/long-player. Resources/long-player.json is that package's own
        // file, copied whole, and a test holds the copy to it.
        .target(name: "CrossyLongPlayer", resources: [.copy("Resources/long-player.json")]),
        // domain: the piano piece of a finish (design/post-game/ENDGAME.md section 5.11), pure: the notes read from a
        // puzzle's black squares, pinned by vectors/finish-sound, and the piece put together from its files. The twin of
        // packages/finish-sound. Resources/Sounds is that package's sounds, copied whole, and a test holds the copy.
        .target(name: "CrossyFinishSound", resources: [.copy("Resources/Sounds")]),
        // The vectors/finish-sound reader, by path as below.
        .testTarget(name: "CrossyFinishSoundTests", dependencies: ["CrossyFinishSound"]),
        // domain: a dressed puzzle's boards (PROTOCOL.md §12, "A strip of boards"), pure: what of them can be read,
        // where everything is at a given millisecond and what a drawing paints, pinned by vectors/boards. It is told
        // the time and draws nothing. The twin of packages/boards.
        .target(name: "CrossyBoards", dependencies: ["CrossyProtocol"]),
        // The vectors/boards reader, by path as above.
        .testTarget(name: "CrossyBoardsTests", dependencies: ["CrossyBoards", "CrossyProtocol"]),
        // domain: the show a board puts on once its puzzle is solved (PROTOCOL.md §12, "A show"), pure: what of one
        // can be read, and where everything is at a given millisecond, pinned by vectors/stage. The twin of
        // packages/stage. CrossyBoards for how a path is read.
        .target(name: "CrossyStage", dependencies: ["CrossyProtocol", "CrossyBoards"]),
        // The vectors/stage reader, by path as above.
        .testTarget(name: "CrossyStageTests", dependencies: ["CrossyStage", "CrossyBoards", "CrossyProtocol"]),
        // domain: what a show sounds like (PROTOCOL.md §12, "A show"), pure: its fourteen sounds made from arithmetic, and
        // all that is heard of one show put together as one sound. The twin of apps/web/src/art/ending/sound, held to
        // the numbers the website keeps of its own.
        .target(name: "CrossyShowSound", dependencies: ["CrossyStage", "CrossyProtocol"]),
        // Reads the website's numbers by path, as above.
        .testTarget(name: "CrossyShowSoundTests", dependencies: ["CrossyShowSound", "CrossyStage", "CrossyProtocol"]),
        // domain: a handwritten letter (packages/hand/HAND.md), pure, no Foundation: its bytes, its text, and the shape to
        // fill, whole or up to a moment. The twin of packages/hand, pinned by vectors/hand. Writing/ leaves out the points
        // nobody can see, and nothing that reads or draws a letter uses it.
        .target(name: "CrossyHand"),
        // domain: writing with a pen, pure: what it draws cut into letters, what was rubbed out, and how two readings of a
        // letter are settled. Its ports are a reader of letters and somebody's own letters. It is apart from CrossyHand
        // because every platform draws a hand and only an iPad reads one. It knows no room, no store and no wire.
        .target(name: "CrossyPen", dependencies: ["CrossyHand"]),
        .testTarget(name: "CrossyPenTests", dependencies: ["CrossyPen", "CrossyHand"]),
        // The vectors/hand reader, by path as below, and the thinning's own tests.
        .testTarget(name: "CrossyHandTests", dependencies: ["CrossyHand"]),
        // The vectors/long-player reader, located from the checkout via #filePath like VectorRunnerTests.
        .testTarget(name: "CrossyLongPlayerTests", dependencies: ["CrossyLongPlayer"]),
        .testTarget(name: "CrossyFloorTests", dependencies: ["CrossyFloor", "CrossyLongPlayer"]),
        .testTarget(name: "VectorRunnerTests", dependencies: ["CrossyEngine"]),
        // The vectors/studio reader, located from the checkout via #filePath like VectorRunnerTests.
        .testTarget(name: "CrossyStudioTests", dependencies: ["CrossyStudio", "CrossyEngine"]),
        .testTarget(
            name: "CrossyStudioAccountTests", dependencies: ["CrossyStudioAccount", "CrossyStudio"]),
        // The vectors/studio/desk player. It builds the program from this checkout, so it needs node and
        // `pnpm install`, and tests the desk as it is here and no older file.
        .testTarget(name: "CrossyStudioDeskTests", dependencies: ["CrossyStudioDesk"]),
        // The way in and what is let go on the way out, over accounts with no server. It builds the program as
        // CrossyStudioDeskTests does.
        .testTarget(
            name: "CrossyStudioUITests",
            dependencies: ["CrossyStudioUI", "CrossyStudio", "CrossyStudioAccount", "CrossyStudioDesk"]),
        // The follow.json reader, located from the checkout via #filePath like VectorRunnerTests.
        .testTarget(name: "CrossyPartyTests", dependencies: ["CrossyParty", "CrossyProtocol"]),
        // The vectors/crews reader, by path as above.
        .testTarget(name: "CrossyCrewsTests", dependencies: ["CrossyCrews", "CrossyProtocol"]),
        // The vectors/slop reader, by path as above.
        .testTarget(name: "CrossySlopTests", dependencies: ["CrossySlop", "CrossyProtocol"]),
        // Fixtures/ holds the contract-snapshot JSON, read from the checkout via
        // #filePath (the VectorRunnerTests pattern), so it is excluded, not bundled.
        .testTarget(
            name: "CrossyProtocolTests", dependencies: ["CrossyProtocol"],
            exclude: ["Fixtures"]),
        .testTarget(name: "CrossyStoreTests", dependencies: ["CrossyStore"]),
        .testTarget(
            name: "CrossyAPITests",
            dependencies: ["CrossyAPI", "CrossyStudio", "CrossyStudioAccount"]),
        .testTarget(name: "CrossySessionTests", dependencies: ["CrossySession", "CrossyParty"]),
        .testTarget(name: "CrossyDesignTests", dependencies: ["CrossyDesign"]),
        .testTarget(name: "CrossyCopyTests", dependencies: ["CrossyCopy"]),
        // The widget extension's words: the generated WidgetCopy.swift, its tables and
        // IslandLines, which the extension compiles from its own synchronized folder (it links
        // no CrossyCopy). This target reads the same folder so the host tests can resolve them;
        // nothing ships it, and no product exposes it.
        .target(
            name: "CrossyWidgetCopy", dependencies: ["CrossyProtocol"],
            path: "Crossy/CrossyWidgets/Copy", resources: [.process("Resources")]),
        .testTarget(
            name: "CrossyWidgetCopyTests", dependencies: ["CrossyWidgetCopy", "CrossyProtocol"]),
        // CrossyEngine appears here for parity pinning only (GridPuzzle's restated
        // word-run rule held against the engine's wordBounds, the vector-runner
        // pattern); the shipping CrossyUI target still may not import it (AD-2).
        .testTarget(
            name: "CrossyUITests",
            dependencies: ["CrossyUI", "CrossyEngine", "CrossyParty", "CrossyCrews", "CrossySlop", "CrossyFloor", "CrossyLongPlayer", "CrossyFinishSound", "CrossyBoards", "CrossyHand", "CrossyPen"]),
    ]
)
