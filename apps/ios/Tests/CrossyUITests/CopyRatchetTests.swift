// The copy ratchet (docs/design/copy-catalog.md §9, "The ratchet"): every word the
// surfaces already on the catalog show or speak comes from it (copy/<surface>.yaml, read
// through `Copy.<surface>`), so a new user-facing string literal in one of their source
// files fails here. A source scan, not a compiler pass: it reads each file line by line and
// flags a literal holding a letter that opens a UI text slot on that line. Each surface
// names its files; widen a list as a surface moves onto the catalog.
//
// What it misses, on purpose (keep it simple; widen it when a miss lands):
// - a literal on a later line than the call that takes it (`Text(\n "Hi")`);
// - a literal held in a `let` or `var` first and passed in by name (for arrival, shell and
//   the lobby, the `ArrivalCopy` route is closed separately: those files may read only the
//   members listed in `arrivalCopyAllowed`; the room's speech composers and the post-game
//   maps take a stricter scan, no letter-bearing literal at all, and the room and the
//   completed room may read only the `RoomTerminal` members in `roomTerminalAllowed`);
// - slots not in `uiSlot` below (a new custom view's `title:` argument, say);
// - files outside the lists (the rest of CrossyUI and the app target), and a file's
//   `#Preview` blocks and what follows them;
// - a literal with no letters at all (numerals, interpolation-only like "\(n + 1)").

import XCTest

final class CopyRatchetTests: XCTestCase {
    // MARK: - The scans

    func test_noSettingsSourceFileCarriesAUserFacingLiteral_copyCatalog() throws {
        XCTAssertEqual(
            try Self.findings(in: Self.settingsFiles()), [],
            "Settings copy comes from copy/settings.yaml through Copy.settings; add the key "
                + "there and run `pnpm copy:gen` (docs/design/copy-catalog.md).")
    }

    func test_noArrivalOrShellSourceFileCarriesAUserFacingLiteral_copyCatalog() throws {
        XCTAssertEqual(
            try Self.findings(in: Self.arrivalAndShellFiles()), [],
            "Arrival and shell copy comes from copy/arrival.yaml, copy/shell.yaml and "
                + "copy/common.yaml through Copy; add the key there and run `pnpm copy:gen` "
                + "(docs/design/copy-catalog.md).")
    }

    func test_noLobbySourceFileCarriesAUserFacingLiteral_copyCatalog() throws {
        XCTAssertEqual(
            try Self.findings(in: Self.lobbyFiles()), [],
            "Lobby copy comes from copy/rooms.yaml, copy/join.yaml, copy/puzzles.yaml, "
                + "copy/create.yaml and copy/common.yaml through Copy; add the key there and "
                + "run `pnpm copy:gen` (docs/design/copy-catalog.md).")
    }

    func test_noCrewsSourceFileCarriesAUserFacingLiteral_copyCatalog() throws {
        let files = try Self.crewsFiles()
        XCTAssertGreaterThan(files.count, 10)
        XCTAssertEqual(
            try Self.findings(in: files), [],
            "Crews copy comes from copy/crews.yaml and copy/common.yaml through Copy; add the key "
                + "there and run `pnpm copy:gen` (docs/design/copy-catalog.md).")
    }

    /// The lab, the read-out and the panel of numbers are in debug builds alone.
    func test_noFloorSourceFileCarriesAUserFacingLiteral_copyCatalog() throws {
        let debug = ["FloorLab.swift", "FloorFixture.swift", "FloorReadout.swift", "RingsPanel.swift"]
        let files = try Self.swiftFiles(in: "Sources/CrossyUI/Floor").filter { !debug.contains($0.lastPathComponent) }
        XCTAssertGreaterThan(files.count, 10)
        XCTAssertEqual(
            try Self.findings(in: files), [],
            "The floor's copy comes from copy/crews.yaml and copy/common.yaml through Copy; add the key there and "
                + "run `pnpm copy:gen` (docs/design/copy-catalog.md).")
    }

    /// The poster's jokes are drawn as pictures and never read out, so SlopDecks holds them.
    func test_noSlopSourceFileCarriesAUserFacingLiteral_copyCatalog() throws {
        let files = try Self.slopFiles()
        XCTAssertGreaterThan(files.count, 15)
        XCTAssertEqual(
            try Self.findings(in: files), [],
            "Slop's copy comes from copy/slop.yaml and copy/common.yaml through Copy; add the key there "
                + "and run `pnpm copy:gen` (docs/design/copy-catalog.md).")
    }

    /// Proper names stand in StudioSources: who wrote the definitions.
    func test_noStudioSourceFileCarriesAUserFacingLiteral_copyCatalog() throws {
        let files = try Self.swiftFiles(in: "Sources/CrossyStudioUI")
        XCTAssertGreaterThan(files.count, 12)
        XCTAssertEqual(
            try Self.findings(in: files), [],
            "The Studio's copy comes from copy/studio*.yaml through Copy, and the desk's own words from the desk; "
                + "add the key there and run `pnpm copy:gen` (docs/design/copy-catalog.md).")
    }

    func test_noRoomSourceFileCarriesAUserFacingLiteral_copyCatalog() throws {
        XCTAssertEqual(
            try Self.findings(in: Self.roomFiles()), [],
            "Room copy comes from copy/room.yaml, copy/solve.yaml, copy/check.yaml and "
                + "copy/common.yaml through Copy; add the key there and run `pnpm copy:gen` "
                + "(docs/design/copy-catalog.md).")
    }

    func test_noPostGameSourceFileCarriesAUserFacingLiteral_copyCatalog() throws {
        XCTAssertEqual(
            try Self.findings(in: Self.postGameFiles()), [],
            "Post-game copy comes from copy/completion.yaml, copy/share.yaml and "
                + "room.clock.solved through Copy; add the key there and run `pnpm copy:gen` "
                + "(docs/design/copy-catalog.md).")
    }

    /// The endgame's surface (ROADMAP 18.5): every word comes from copy/endgame.yaml, the pick
    /// sentences included, so its views hold no literal in a text slot.
    func test_noEndgameSourceFileCarriesAUserFacingLiteral_copyCatalog() throws {
        let files = Self.endgameNames.map { Self.iosRoot.appendingPathComponent($0) }
        for url in files {
            XCTAssertTrue(
                FileManager.default.fileExists(atPath: url.path), "missing: \(url.path)")
        }
        XCTAssertEqual(
            try Self.findings(in: files), [],
            "Endgame copy comes from copy/endgame.yaml through Copy.endgame; add the key there "
                + "and run `pnpm copy:gen` (docs/design/copy-catalog.md).")
    }

    /// The Live Activity's words come from the catalog through the widget extension's own
    /// tables (Crossy/CrossyWidgets/Copy, copy/liveActivity.yaml); its views and the line chooser
    /// hold no literal in a text slot.
    func test_noLiveActivitySourceFileCarriesAUserFacingLiteral_copyCatalog() throws {
        let files = Self.liveActivityNames.map { Self.iosRoot.appendingPathComponent($0) }
        for url in files {
            XCTAssertTrue(
                FileManager.default.fileExists(atPath: url.path), "missing: \(url.path)")
        }
        XCTAssertEqual(
            try Self.findings(in: files), [],
            "Live Activity copy comes from copy/liveActivity.yaml and copy/completion.yaml "
                + "through the widget extension's Copy; add the key (platforms: widgets) and run "
                + "`pnpm copy:gen` (docs/design/copy-catalog.md).")
    }

    /// The speech composers hand their strings to VoiceOver, so a literal there is spoken to
    /// a person whatever slot it sits in: these files may hold no literal with a letter in it
    /// at all, a `static let` table or a bare computed body included.
    func test_noRoomSpeechComposerCarriesALetterBearingLiteral_copyCatalog() throws {
        var found: [String] = []
        for url in Self.roomSpeechFiles() + Self.postGameSpeechFiles() {
            let source = try String(contentsOf: url, encoding: .utf8)
            for finding in CopyLiteralScan.letterLiterals(in: source) {
                found.append("\(url.lastPathComponent):\(finding.line): \(finding.text)")
            }
        }
        XCTAssertEqual(
            found, [],
            "Spoken room and post-game copy comes from the catalog through Copy, as whole "
                + "messages with args (docs/design/copy-catalog.md §8).")
    }

    /// The room's ended, removed and solved lines moved to the catalog; the room and the
    /// completed room read only the RoomTerminal members that are not copy.
    func test_roomFilesReadNoOtherRoomTerminalMember_copyCatalog() throws {
        var found: [String] = []
        for url in try Self.roomFiles() + Self.postGameFiles() {
            let source = try String(contentsOf: url, encoding: .utf8)
            for member in ArrivalCopyReads.members(of: "RoomTerminal", in: source)
            where !Self.roomTerminalAllowed.contains(member) {
                found.append("\(url.lastPathComponent): RoomTerminal.\(member)")
            }
        }
        XCTAssertEqual(
            found, [],
            "The room's ended, removed and solved lines read Copy.room, Copy.common and "
                + "Copy.completion, not a RoomTerminal constant (docs/design/copy-catalog.md §9).")
    }

    /// The arrival, shell and lobby files read their words through `Copy`, never a new
    /// `ArrivalCopy` constant: only the members below, which are code-keyed maps that read
    /// the catalog or are not copy, may appear.
    func test_arrivalShellAndLobbyFilesReadNoOtherArrivalCopyMember_copyCatalog() throws {
        var found: [String] = []
        for url in try Self.arrivalAndShellFiles() + Self.lobbyFiles() {
            let source = try String(contentsOf: url, encoding: .utf8)
            for member in ArrivalCopyReads.members(in: source)
            where !Self.arrivalCopyAllowed.contains(member) {
                found.append("\(url.lastPathComponent): ArrivalCopy.\(member)")
            }
        }
        XCTAssertEqual(
            found, [],
            "Arrival, shell and lobby copy reads Copy, not an ArrivalCopy constant "
                + "(docs/design/copy-catalog.md §9).")
    }

    func test_theScanCoversEverySettingsSourceFile_copyCatalog() throws {
        let names = Set(try Self.settingsFiles().map(\.lastPathComponent))
        for name in [
            "SettingsScreen.swift", "SettingsChrome.swift", "SettingsProfilePage.swift",
            "SettingsReactionsPage.swift", "SettingsSolvingPage.swift",
            "SettingsAccountPage.swift", "SettingsCopyMaps.swift",
            "SettingsLiveActivitySection.swift", "SettingsAppIconPage.swift",
            "SettingsColorsPage.swift", "ReactionsStage.swift",
            "SolvingTraceView.swift", "SwipeTestPad.swift", "ClueHopTraceView.swift",
        ] {
            XCTAssertTrue(names.contains(name), "not scanned: \(name)")
        }
    }

    /// A moved or renamed file must move its line here too, not drop out of the scan.
    func test_theScanCoversEveryArrivalAndShellSourceFile_copyCatalog() throws {
        for url in try Self.arrivalAndShellFiles() {
            XCTAssertTrue(
                FileManager.default.fileExists(atPath: url.path), "missing: \(url.path)")
        }
    }

    /// The same for the lobby, and the lobby list keeps its screens, cards, join sheet,
    /// scanner and maps (a narrowed list would pass with nothing scanned).
    func test_theScanCoversEveryLobbySourceFile_copyCatalog() throws {
        let urls = try Self.lobbyFiles()
        for url in urls {
            XCTAssertTrue(
                FileManager.default.fileExists(atPath: url.path), "missing: \(url.path)")
        }
        let names = Set(urls.map(\.lastPathComponent))
        for name in [
            "RoomsScreen.swift", "RoomCard.swift", "PuzzlesScreen.swift", "PuzzleCard.swift",
            "JoinCodeScreen.swift", "CodeSheet.swift", "CodeSheetModel.swift", "CodeSquares.swift",
            "CodeWindow.swift", "InviteScan.swift", "CameraScan.swift", "ArrivalCopy.swift",
            "ArrivalCopyMaps.swift",
        ] {
            XCTAssertTrue(names.contains(name), "not scanned: \(name)")
        }
    }

    /// The same for the room, and the room list keeps its solve screen, bar, roster, facts
    /// sheet, share menu, vote, reactions and speech files (a narrowed list would pass with
    /// nothing scanned).
    func test_theScanCoversEveryRoomSourceFile_copyCatalog() throws {
        let urls = try Self.roomFiles()
        for url in urls + Self.roomSpeechFiles() {
            XCTAssertTrue(
                FileManager.default.fileExists(atPath: url.path), "missing: \(url.path)")
        }
        let names = Set(urls.map(\.lastPathComponent))
        for name in [
            "SolveScreen.swift", "RoomBar.swift", "RoomWeather.swift", "RosterMenu.swift",
            "RosterList.swift", "RoomFactsSheet.swift", "ShareMenu.swift",
            "VoteLayer.swift", "TwoKeys.swift", "CheckVotePresentation.swift", "HoldToProposeButton.swift",
            "ReactionKeyFan.swift", "ClueSpeech.swift", "SlotAccessibility.swift",
            "ClueChrome.swift", "KeyDeck.swift", "RealRoom.swift",
        ] {
            XCTAssertTrue(names.contains(name), "not scanned: \(name)")
        }
        let speech = Set(Self.roomSpeechFiles().map(\.lastPathComponent))
        for name in [
            "ClueSpeech.swift", "SlotAccessibility.swift", "CheckVotePresentation.swift",
            "RoomCopyMaps.swift",
        ] {
            XCTAssertTrue(speech.contains(name), "not strictly scanned: \(name)")
        }
    }

    /// The same for the completed room: the analysis bundle's reader, the Share card, the
    /// completion moment, and the maps that choose their words (a narrowed list would pass
    /// with nothing scanned). The Analysis panel, its tabs, ribbon and titles retired on iOS
    /// (ROADMAP 18.5.6).
    func test_theScanCoversEveryPostGameSourceFile_copyCatalog() throws {
        let urls = try Self.postGameFiles()
        for url in urls + Self.postGameSpeechFiles() {
            XCTAssertTrue(
                FileManager.default.fileExists(atPath: url.path), "missing: \(url.path)")
        }
        let names = Set(urls.map(\.lastPathComponent))
        for name in [
            "RoomAnalysis.swift", "ShareCard.swift", "CompletionMoment.swift",
            "PostGameCopyMaps.swift",
        ] {
            XCTAssertTrue(names.contains(name), "not scanned: \(name)")
        }
        let speech = Set(Self.postGameSpeechFiles().map(\.lastPathComponent))
        XCTAssertTrue(speech.contains("PostGameCopyMaps.swift"), "not strictly scanned")
    }

    /// Literals the catalog leaves out on purpose (copy-catalog.md §8), by file and text.
    private static let allowed: [(file: String, text: String)] = [
        // The capture session's dispatch queue label: a debugger name, never shown.
        ("CameraScan.swift", "crossy.join.scan"),
        // The share rows' SF Symbol names, returned by ShareMenuList.symbol: not copy.
        ("ShareMenu.swift", "link"),
        ("ShareMenu.swift", "square.and.arrow.up"),
        ("ShareMenu.swift", "qrcode"),
        // The island clock's infinity mark (a glyph, written as a Unicode escape), pinned by
        // vectors/live-activity/clock-schedule.json.
        ("CrossyWidgets.swift", "\\u{221E}"),
        // Names that tell one screen from another for when invitations are asked for, never shown.
        ("ArrivalRootView.swift", "rooms"),
        ("CrewsModel.swift", "home"),
        ("CrewsModel.swift", "page:\\(name)"),
        ("CrewsModel.swift", "room:\\(gameId)"),
    ]

    /// The widget extension's view file and the chooser of its words.
    private static let endgameNames = [
        "Sources/CrossyUI/EndgameSurface.swift",
        "Sources/CrossyUI/EndgamePeople.swift",
        "Sources/CrossyUI/EndgameList.swift",
        "Sources/CrossyUI/EndgameAccess.swift",
        "Sources/CrossyUI/EndgameWordDetail.swift",
        "Sources/CrossyUI/EndgameStage.swift",
        // The titles reveal: its words are copy/endgame.yaml's endgame.title and endgame.reveal.
        "Sources/CrossyUI/EndgameTitleWords.swift",
        "Sources/CrossyUI/EndgameTitlesReveal.swift",
        "Sources/CrossyUI/EndgameTitlesStage.swift",
        // What everyone was like: its words are copy/personality.yaml's.
        "Sources/CrossyUI/Personalities/PersonalityWords.swift",
        "Sources/CrossyUI/Personalities/PersonalityView.swift",
        // The remote (Room/): its words are copy/endgame.yaml's endgame.remote.
        "Sources/CrossyUI/Room/RoomFollower.swift",
        "Sources/CrossyUI/Room/RoomRemote.swift",
    ]

    private static let liveActivityNames = [
        "Crossy/CrossyWidgets/CrossyWidgets.swift",
        "Crossy/CrossyWidgets/Copy/IslandLines.swift",
    ]

    /// The `RoomTerminal` members the room may read: the frozen-deck rule, which is not copy.
    private static let roomTerminalAllowed: Set<String> = ["deckRetired"]

    /// The `ArrivalCopy` members the arrival, shell and lobby files may still read: the
    /// code-keyed maps, which choose a catalog message and hold no words
    /// (ArrivalCopyMaps.swift, SettingsCopyMaps.swift), and the OTP length (a number, not
    /// copy). No lobby word is left for later.
    private static let arrivalCopyAllowed: Set<String> = [
        "sentence", "puzzleStartFailure", "displayNameError", "emailOTPCodeLength",
    ]

    private static func findings(in files: [URL]) throws -> [String] {
        var findings: [String] = []
        for url in files {
            let source = try Self.source(of: url)
            for finding in CopyLiteralScan.findings(in: source) {
                let allowed = Self.allowed.contains {
                    url.lastPathComponent == $0.file && finding.text == $0.text
                }
                if !allowed {
                    findings.append("\(url.lastPathComponent):\(finding.line): \(finding.text)")
                }
            }
        }
        return findings
    }

    private static var iosRoot: URL {
        URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent()  // CrossyUITests
            .deletingLastPathComponent()  // Tests
            .deletingLastPathComponent()  // apps/ios
    }

    /// Every `Settings*.swift` in CrossyUI, plus the views only the Settings pages draw.
    private static func settingsFiles() throws -> [URL] {
        let ui = iosRoot.appendingPathComponent("Sources/CrossyUI")
        let all = try FileManager.default.contentsOfDirectory(atPath: ui.path)
        let settingsOnly: Set<String> = [
            "ReactionsStage.swift", "SolvingTraceView.swift", "SwipeTestPad.swift",
            "ClueHopTraceView.swift",
        ]
        return all
            .filter {
                ($0.hasPrefix("Settings") && $0.hasSuffix(".swift")) || settingsOnly.contains($0)
            }
            .sorted()
            .map { ui.appendingPathComponent($0) }
    }

    /// The sign-in screen and its sheet, the first-run name prompt, and the shell's tab bar.
    /// Rooms and Puzzles, whose titles name a tab's place, are in the lobby list.
    private static let arrivalAndShellNames = [
        "Sources/CrossyUI/WelcomeScreen.swift",
        "Sources/CrossyUI/DisplayNameOnboardingSheet.swift",
        "Crossy/Crossy/ArrivalRootView.swift",
    ]

    private static func arrivalAndShellFiles() throws -> [URL] {
        arrivalAndShellNames.map { iosRoot.appendingPathComponent($0) }
    }

    /// The lobby (copy/rooms.yaml, join.yaml, puzzles.yaml, create.yaml): the Rooms and
    /// Puzzles screens and their cards (where a game starts), the join sheet, the QR digest
    /// and the camera behind it, and the code-keyed maps all three read. Opening a room and
    /// everything inside one (RealRoom, the kicked exits) are later surfaces.
    private static let lobbyNames = [
        "Sources/CrossyUI/RoomsScreen.swift",
        "Sources/CrossyUI/RoomCard.swift",
        "Sources/CrossyUI/PuzzlesScreen.swift",
        "Sources/CrossyUI/PuzzleCard.swift",
        "Sources/CrossyUI/JoinCodeScreen.swift",
        // The camera sheet Join a room and Show on a TV share: its words arrive as CodeSheetWords.
        "Sources/CrossyUI/CodeSheet.swift",
        "Sources/CrossyUI/CodeSheetModel.swift",
        "Sources/CrossyUI/CodeSquares.swift",
        "Sources/CrossyUI/CodeWindow.swift",
        "Sources/CrossyUI/CodeZoom.swift",
        "Sources/CrossyUI/InviteScan.swift",
        "Sources/CrossyUI/ArrivalCopy.swift",
        "Sources/CrossyUI/ArrivalCopyMaps.swift",
        "Crossy/Crossy/CameraScan.swift",
    ]

    private static func lobbyFiles() throws -> [URL] {
        try lobbyNames.map { iosRoot.appendingPathComponent($0) } + swiftFiles(in: "Sources/CrossyUI/Home")
            + swiftFiles(in: "Sources/CrossyUI/Files")
    }

    /// Crews (copy/crews.yaml): the whole folder.
    private static func crewsFiles() throws -> [URL] { try swiftFiles(in: "Sources/CrossyUI/Crews") }
    private static func slopFiles() throws -> [URL] { try swiftFiles(in: "Sources/CrossyUI/Slop") }

    private static func swiftFiles(in folder: String) throws -> [URL] {
        let folder = iosRoot.appendingPathComponent(folder)
        return try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)
            .filter { $0.pathExtension == "swift" }
    }

    /// The room (copy/room.yaml, solve.yaml, check.yaml): the solve screen and its clue
    /// chrome, slot, keys and grid; the room bar, its clock and weather; the roster, the
    /// facts sheet and the hold control; the share menu; the vote card and its presentation;
    /// the reaction keys; the kicked exit; and the app's room that would not open. The
    /// completed room is its own list below.
    private static let roomNames = [
        "Sources/CrossyUI/SolveScreen.swift",
        "Sources/CrossyUI/ClueChrome.swift",
        "Sources/CrossyUI/ClueBook.swift",
        "Sources/CrossyUI/ClueSlotType.swift",
        "Sources/CrossyUI/KeyDeck.swift",
        "Sources/CrossyUI/CrossyGridView.swift",
        "Sources/CrossyUI/RoomBar.swift",
        "Sources/CrossyUI/RoomBarContents.swift",
        "Sources/CrossyUI/RoomWords.swift",
        "Sources/CrossyUI/RoomWeather.swift",
        "Sources/CrossyUI/RosterMenu.swift",
        "Sources/CrossyUI/RosterList.swift",
        "Sources/CrossyUI/RoomFactsSheet.swift",
        "Sources/CrossyUI/HoldToProposeButton.swift",
        "Sources/CrossyUI/ShareMenu.swift",
        "Sources/CrossyUI/InPlace/ClueBarSays.swift",
        "Sources/CrossyUI/InPlace/PlaceViews.swift",
        "Sources/CrossyUI/InPlace/Places.swift",
        "Sources/CrossyUI/Asks/AskLayer.swift",
        "Sources/CrossyUI/Asks/RoomAsking.swift",
        "Sources/CrossyUI/Flare/FlareLayer.swift",
        "Sources/CrossyUI/Flare/RoomFlare.swift",
        "Sources/CrossyUI/Reactions/RoomReactions.swift",
        "Sources/CrossyUI/Vote/KeysTurning.swift",
        "Sources/CrossyUI/Vote/RoomVote.swift",
        "Sources/CrossyUI/Vote/TwoKeys.swift",
        "Sources/CrossyUI/Vote/VoteKeys.swift",
        "Sources/CrossyUI/Vote/VoteKeysLayout.swift",
        "Sources/CrossyUI/Vote/VoteLayer.swift",
        "Sources/CrossyUI/Vote/VotePair.swift",
        "Sources/CrossyUI/ReactionKeyFan.swift",
        "Sources/CrossyUI/ReactionFan.swift",
        "Sources/CrossyUI/TerminalChrome.swift",
        "Crossy/Crossy/RealRoom.swift",
        "Crossy/Crossy/ContentView.swift",
        // Everyone round the board, and your colour there.
        "Sources/CrossyUI/Around/AroundModel.swift",
        "Sources/CrossyUI/Around/AroundPeople.swift",
        "Sources/CrossyUI/Around/AroundLine.swift",
        "Sources/CrossyUI/Around/YourColour.swift",
        // Show on a TV (Screens/): its words are copy/remote.yaml's remote.tv and join's camera lines.
        "Sources/CrossyUI/Screens/ScreensModel.swift",
        "Sources/CrossyUI/Screens/ScreensMenu.swift",
        "Sources/CrossyUI/Screens/ShowOnTVSheet.swift",
        "Crossy/Crossy/ScreensLive.swift",
    ]

    /// The files that compose what VoiceOver says in the room: their strings are spoken, so
    /// they take the strict scan as well as the line scan.
    private static let roomSpeechNames = [
        "Sources/CrossyUI/ClueSpeech.swift",
        "Sources/CrossyUI/SlotAccessibility.swift",
        "Sources/CrossyUI/Vote/CheckVotePresentation.swift",
        "Sources/CrossyUI/RoomCopyMaps.swift",
        "Sources/CrossyUI/RoomNotice.swift",
    ]

    private static func roomSpeechFiles() -> [URL] {
        roomSpeechNames.map { iosRoot.appendingPathComponent($0) }
    }

    private static func roomFiles() throws -> [URL] {
        (roomNames + roomSpeechNames).map { iosRoot.appendingPathComponent($0) }
    }

    /// The completed room (copy/completion.yaml, share.yaml and room.clock.solved): the
    /// analysis bundle's reader, the Share card and the completion moment. The sealed pill and
    /// the share menu's card row are in RoomBar.swift and ShareMenu.swift, scanned with the
    /// room; the endgame has its own scan. Left out: the Live Activity and widgets, and the
    /// labs (IslandLab).
    private static let postGameNames = [
        "Sources/CrossyUI/RoomAnalysis.swift",
        "Sources/CrossyUI/ShareCard.swift",
        "Sources/CrossyUI/CompletionMoment.swift",
    ]

    /// The completed room's spoken lines are chosen here, so it takes the strict scan too.
    private static let postGameSpeechNames = [
        "Sources/CrossyUI/PostGameCopyMaps.swift"
    ]

    private static func postGameSpeechFiles() -> [URL] {
        postGameSpeechNames.map { iosRoot.appendingPathComponent($0) }
    }

    private static func postGameFiles() throws -> [URL] {
        (postGameNames + postGameSpeechNames).map { iosRoot.appendingPathComponent($0) }
    }

    /// A scanned file's source, up to its first `#Preview`: previews are lab fixtures, not
    /// what the app shows.
    private static func source(of url: URL) throws -> String {
        let source = try String(contentsOf: url, encoding: .utf8)
        guard let preview = source.range(of: "\n#Preview") else { return source }
        return String(source[..<preview.lowerBound])
    }

    // MARK: - The member check holds its own line

    func test_theMemberCheckReadsEveryArrivalCopyMember_copyCatalog() {
        XCTAssertEqual(
            ArrivalCopyReads.members(
                in: #"Text(verbatim: ArrivalCopy.welcomeLine) + ArrivalCopy.sentence(forCode: c)"#),
            ["welcomeLine", "sentence"])
        XCTAssertEqual(
            ArrivalCopyReads.members(in: "// ArrivalCopy.welcomeLine in a comment"), [])
        XCTAssertEqual(
            ArrivalCopyReads.members(
                of: "RoomTerminal",
                in: "Text(verbatim: RoomTerminal.kickedNotice) // RoomTerminal.abandonedNotice"),
            ["kickedNotice"])
    }

    // MARK: - The strict scan holds its own line

    func test_theStrictScanFlagsEveryLetterBearingLiteral_copyCatalog() {
        let flagged = [
            #"public static let waiting = "Hi""#,
            #"public static var slotLabel: String { "Hi" }"#,
            #"case .proposer: return "Hi. \(line).""#,
            #"let line = open ? "Hi" : Copy.room.reactions.isOpen"#,
            #"parts.map { "\($0) Hi" }"#,
        ]
        for line in flagged {
            XCTAssertEqual(
                CopyLiteralScan.letterLiterals(in: line).count, 1, "missed: \(line)")
        }
    }

    func test_theStrictScanLetsPunctuationInterpolationAndCommentsThrough_copyCatalog() {
        let clean = [
            #"return ".?!".contains(last) ? text : text + ".""#,
            #"let value = open ? Copy.room.reactions.isOpen : "" // closed"#,
            #"Text(verbatim: "\(index + 1)")"#,
            #"// "Hi" in a comment"#,
            #"/// The slot's value: "6 Across, 8 letters.""#,
        ]
        for line in clean {
            XCTAssertEqual(CopyLiteralScan.letterLiterals(in: line), [], "flagged: \(line)")
        }
    }

    // MARK: - The scanner holds its own line

    func test_theScannerFlagsALiteralInEveryUITextSlot_copyCatalog() {
        let flagged = [
            #"Text("Hi")"#,
            #"Text(verbatim: "Hi")"#,
            #"Label("Hi", systemImage: "plus")"#,
            #"Button("Hi") { go() }"#,
            #"TextField("Hi", text: $draft)"#,
            #"Toggle("Hi", isOn: $on)"#,
            #".accessibilityLabel("Hi")"#,
            #".accessibilityLabel(Text(verbatim: "Hi"))"#,
            #".accessibilityHint("Hi")"#,
            #".accessibilityValue(on ? "Hi" : "")"#,
            #".navigationTitle("Hi")"#,
            #".settingsPageTitle("Hi")"#,
            #".confirmationDialog("Hi", isPresented: $shown)"#,
            #"SettingsFooter(text: "Hi", g: g)"#,
            #"SettingsErrorLine(text: "Hi")"#,
            #"EmojiKeyboardField(text: $draft, placeholder: "Hi")"#,
            #"return "Hi""#,
            #"case .relaxed: return "Hi""#,
            #"Tab("Hi", systemImage: "house", value: ShellTab.rooms) {"#,
        ]
        for line in flagged {
            XCTAssertEqual(
                CopyLiteralScan.findings(in: line).map(\.text), ["Hi"], "missed: \(line)")
        }
    }

    func test_theScannerLetsCodesSymbolsAndNumeralsThrough_copyCatalog() {
        let clean = [
            #"Image(systemName: "arrow.up.right")"#,
            #"case "RATE_LIMITED": return Copy.common.errors.rateLimited"#,
            #"Text(verbatim: "\(index + 1)")"#,
            #"Text(verbatim: Copy.settings.title)"#,
            #"// Text("a comment names a literal")"#,
            #"/// The row reads "Add your name" when there is no name."#,
            #"UserDefaults(suiteName: "preview.settings")"#,
            #"previewSettings(name: "Ada Lovelace")"#,
            #"Tab(Copy.shell.nav.rooms, systemImage: "house", value: ShellTab.rooms) {"#,
            #"Label(Copy.arrival.email.title, systemImage: "envelope")"#,
        ]
        for line in clean {
            XCTAssertEqual(
                CopyLiteralScan.findings(in: line).map(\.text), [], "flagged: \(line)")
        }
    }
}

/// The line scanner behind the ratchet: string literals with a letter in them whose
/// preceding text on the line ends in a UI text slot.
enum CopyLiteralScan {
    struct Finding: Equatable {
        let line: Int
        let text: String
    }

    /// What may sit right before a literal for it to count as shown or spoken text: a
    /// text-taking view or modifier's opening, a text-ish argument label, a ternary arm
    /// inside one, or a `return` (a copy map handing back English).
    private static let uiSlot = try! NSRegularExpression(
        pattern: #"""
            (?x)
            (?: \b(?:Text|Label|Button|TextField|SecureField|Toggle|Picker|Link|Section|Menu|Tab)
                  \( (?:\s*verbatim:)?
              | \.(?:accessibilityLabel|accessibilityHint|accessibilityValue|navigationTitle
                    |settingsPageTitle|confirmationDialog|alert|help)
                  \( (?:\s*Text\((?:\s*verbatim:)?)?
              | \b(?:text|label|title|placeholder|prompt|message|mark):
              | \breturn
            )
            (?:[^"]*(?:\?|\s:)\s*)?   # a ternary arm, `on ? "a" : "b"` (not `systemImage:`)
            \s*$
            """#)

    /// Every literal with a letter outside any interpolation, whatever precedes it: the
    /// strict scan for files whose strings are spoken.
    static func letterLiterals(in source: String) -> [Finding] {
        var found: [Finding] = []
        for (index, rawLine) in source.components(separatedBy: "\n").enumerated() {
            let line = stripComment(rawLine)
            for literal in literals(in: line) where hasLetter(literal.body) {
                found.append(Finding(line: index + 1, text: literal.body))
            }
        }
        return found
    }

    static func findings(in source: String) -> [Finding] {
        var found: [Finding] = []
        for (index, rawLine) in source.components(separatedBy: "\n").enumerated() {
            let line = stripComment(rawLine)
            for literal in literals(in: line) where hasLetter(literal.body) {
                let before = String(line[..<literal.start])
                let range = NSRange(before.startIndex..., in: before)
                if uiSlot.firstMatch(in: before, range: range) != nil {
                    found.append(Finding(line: index + 1, text: literal.body))
                }
            }
        }
        return found
    }

    /// The line up to a `//` that sits outside any literal.
    private static func stripComment(_ line: String) -> String {
        var inLiteral = false
        var previous: Character = " "
        var index = line.startIndex
        while index < line.endIndex {
            let c = line[index]
            if c == "\"" && previous != "\\" { inLiteral.toggle() }
            if !inLiteral && c == "/" && previous == "/" {
                return String(line[..<line.index(before: index)])
            }
            previous = c
            index = line.index(after: index)
        }
        return line
    }

    /// Each one-line `"..."` literal: where it opens, and its body.
    private static func literals(in line: String) -> [(start: String.Index, body: String)] {
        var result: [(String.Index, String)] = []
        var open: String.Index?
        var previous: Character = " "
        var index = line.startIndex
        while index < line.endIndex {
            let c = line[index]
            if c == "\"" && previous != "\\" {
                if let start = open {
                    result.append((start, String(line[line.index(after: start)..<index])))
                    open = nil
                } else {
                    open = index
                }
            }
            previous = c
            index = line.index(after: index)
        }
        return result
    }

    /// A letter outside any `\( ... )` interpolation.
    private static func hasLetter(_ body: String) -> Bool {
        let withoutInterpolation = body.replacingOccurrences(
            of: #"\\\([^)]*\)"#, with: "", options: .regularExpression)
        return withoutInterpolation.unicodeScalars.contains {
            CharacterSet.letters.contains($0)
        }
    }
}

/// The members of a type (`ArrivalCopy` by default) a source reads, outside `//` comments, in
/// order of first read.
enum ArrivalCopyReads {
    static func members(of type: String = "ArrivalCopy", in source: String) -> [String] {
        let member = try! NSRegularExpression(pattern: #"\b"# + type + #"\.(\w+)"#)
        var found: [String] = []
        for rawLine in source.components(separatedBy: "\n") {
            let line = rawLine.components(separatedBy: "//").first ?? ""
            let range = NSRange(line.startIndex..., in: line)
            for match in member.matches(in: line, range: range) {
                if let name = Range(match.range(at: 1), in: line).map({ String(line[$0]) }),
                    !found.contains(name)
                {
                    found.append(name)
                }
            }
        }
        return found
    }
}
