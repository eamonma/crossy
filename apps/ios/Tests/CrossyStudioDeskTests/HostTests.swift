import XCTest

@testable import CrossyStudioDesk

// What the host adds to the program: when things are told, what the device remembers, and what becomes of
// whatever was on its way when a puzzle closes or the filler stops.

@MainActor
final class HostTests: XCTestCase {
    private let storage = MemoryStorage()
    private var beside = SilentBeside()

    private func made(storage: MemoryStorage? = nil) throws -> StudioDesk {
        let files = try ProgramHere.files()
        let desk = try XCTUnwrap(
            StudioDesk(files: files, beside: beside, storage: storage ?? self.storage, outside: TestOutside().outside))
        desk.onFault = { XCTFail($0) }
        return desk
    }
    private func opened(_ theme: [String] = [], size: Int = 5) throws -> StudioDesk {
        let desk = try made()
        let new = DeskNewPuzzle(rows: size, cols: size, preset: "mini", symmetry: "rotational", themeEntries: theme)
        XCTAssertEqual(desk.open(id: "p", document: desk.create(new), draws: true), .open)
        return desk
    }

    func testAPressIsDrawnBeforeItReturnsAndSavedOnce() throws {
        let desk = try opened()
        var saves = 0
        var changes: [Set<DeskPart>] = []
        desk.onSave = { saves += 1 }
        desk.onChange = { changes.append($0) }
        let answer = desk.press(.key("a"))
        XCTAssertEqual(answer, DeskPressed(changed: true, refused: nil))
        XCTAssertEqual(desk.puzzle?.letters[0], "A")
        XCTAssertEqual(desk.place?.cursor, 1)
        XCTAssertEqual(changes.map { $0.contains(.puzzle) }, [true])
        desk.press(.square(7))
        XCTAssertEqual(changes.last, [.place])
        XCTAssertEqual(saves, 1, "the cursor is not part of the puzzle")
    }

    func testAPartThatIsNotOnScreenIsNotRead() throws {
        let desk = try opened()
        XCTAssertNil(desk.review)
        desk.shows.insert(.review)
        XCTAssertEqual(desk.review?.ready, false)
        let rows = desk.review?.list
        desk.shows.remove(.review)
        desk.press(.key("A"))
        XCTAssertEqual(desk.review?.list, rows)
        desk.shows.insert(.review)
        XCTAssertNotEqual(desk.review?.list, rows)
    }

    func testAPuzzleComesBackWhereItWasWithItsStepsAndWhatWasIgnored() throws {
        let desk = try opened()
        desk.press(.key("A"))
        desk.press(.draw(adding: true, squares: [1]))
        desk.shows.insert(.review)
        let warning = try XCTUnwrap(desk.review?.list.first { $0.kind == .warning })
        desk.press(.ignore(warning.id, true))
        let (document, history) = (desk.document(), desk.history())

        let again = try made()
        let place = StudioDesk.Place(cursor: 7, direction: .down)
        XCTAssertEqual(again.open(id: "p", document: document, history: history, at: place), .open)
        again.shows.insert(.review)
        XCTAssertEqual(again.place?.cursor, 7)
        XCTAssertEqual(again.place?.direction, .down)
        XCTAssertEqual(again.review?.list.first { $0.id == warning.id }?.ignored, true)
        again.press(.command("history.undo"))
        XCTAssertEqual(again.puzzle?.blocks, [])
    }

    func testAPuzzleThatCannotBeOpenedLeavesTheOneThatIs() throws {
        let desk = try opened()
        desk.press(.key("A"))
        XCTAssertEqual(desk.open(id: "q", document: "{}"), .damaged)
        XCTAssertEqual(desk.open(id: "q", document: #"{"schemaVersion":99,"type":"crossword"}"#), .madeByNewer)
        desk.press(.key("B"))
        XCTAssertEqual(desk.puzzle?.letters.prefix(2), ["A", "B"])
    }

    func testAnotherDevicesChangeEndsTheUndoSteps() throws {
        let desk = try opened()
        desk.watches = ["history.undo"]
        let empty = desk.document()
        desk.press(.key("A"))
        XCTAssertNil(desk.commands["history.undo"]?.reason)
        desk.take(document: empty)
        XCTAssertEqual(desk.puzzle?.letters[0], "")
        XCTAssertEqual(desk.commands["history.undo"]?.reason, "Nothing to undo")
    }

    func testAWordWhoseMeaningWasOnItsWayWhenTheProcessStoppedIsAskedForAgain() throws {
        let desk = try opened()
        for letter in "TEMPO" { desk.press(.key(String(letter))) }
        desk.press(.square(0))
        desk.shows.insert(.clues)
        XCTAssertEqual(beside.asked, ["TEMPO"])
        XCTAssertEqual(desk.clues?.definition?.status, "loading")
        beside.heard?(.stopped("process"))
        XCTAssertEqual(beside.asked, ["TEMPO", "TEMPO"])
        beside.heard?(.definition(#"{"letters":"TEMPO","definition":null}"#))
        XCTAssertEqual(desk.clues?.definition?.status, "ready")
    }

    func testTheFillerIsStartedAgainWhenItStops() throws {
        let desk = try opened()
        XCTAssertEqual(beside.told.count, 1, "the word list is asked for")
        beside.heard?(.stopped("process"))
        XCTAssertEqual(beside.ends, 1)
        XCTAssertEqual(beside.told.count, 2)
        XCTAssertEqual(desk.autofill?.words.status, .loading)
    }

    func testACommandCanAskForAScreen() throws {
        let desk = try opened()
        var shown: [String] = []
        desk.onShow = { panel, field in shown.append("\(panel) \(field)") }
        desk.press(.command("fill.words"))
        for letter in "TEMPO" { desk.press(.key(String(letter))) }
        desk.press(.command("clues.write"))
        XCTAssertEqual(shown, ["fill false", "clues true"])
    }

    func testTheTitleIsOneStepForAsLongAsItIsTyped() throws {
        let desk = try opened()
        for title in ["B", "Bo", "Bod"] { desk.press(.title(title)) }
        XCTAssertEqual(desk.puzzle?.title, "Bod")
        desk.press(.command("history.undo"))
        XCTAssertEqual(desk.puzzle?.title, "")
    }

    func testAPuzzleOpenedAfterAnotherHearsNothingMeantForTheFirst() async throws {
        let desk = try opened(["cat"])
        let first = desk.timers
        XCTAssertEqual(desk.open(id: "q", document: desk.create(
            DeskNewPuzzle(rows: 5, cols: 5, preset: "mini", symmetry: "none", themeEntries: []))), .open)
        try await Task.sleep(for: .milliseconds(20))
        XCTAssertEqual(desk.puzzle?.themeEntries, [])
        XCTAssertTrue(Set(desk.timers.keys).isDisjoint(with: first.keys))
    }

    func testWhatTheDeviceKeepsIsKeptByName() throws {
        let suite = "studio.desk.tests"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        DeskDefaults(defaults).keep("a", "1")
        DeskDefaults(defaults).keep("b", "2")
        XCTAssertEqual(DeskDefaults(defaults).kept, ["a": "1", "b": "2"])
    }
}

/// Hears everything and says nothing.
@MainActor
final class SilentBeside: BesideDesk {
    var heard: ((BesideAnswer) -> Void)?
    var told: [String] = []
    var asked: [String] = []
    var ends = 0
    func tellFiller(_ text: String) { told.append(text) }
    func lookUp(_ letters: String) { asked.append(letters) }
    func end() { ends += 1 }
}
