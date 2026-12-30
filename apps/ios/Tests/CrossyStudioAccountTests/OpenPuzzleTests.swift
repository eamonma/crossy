import CrossyStudio
import XCTest

@testable import CrossyStudioAccount

// One open puzzle and the phone's storage: nothing typed is lost. The cases of
// apps/web/src/studio/store/openPuzzle.test.ts that an app without tabs has.
@MainActor
final class OpenPuzzleTests: XCTestCase {
    private let world = TestWorld()
    private lazy var phone = world.phone(.nobody)

    private func begin() async throws -> (id: String, page: OpenPuzzle, editor: TestEditor) {
        let id = try await phone.create("...")
        let page = try await phone.page(id)
        return (id, page, TestEditor(page))
    }

    func test_savesWhatIsTyped_andKeepsItWithItsUndoSteps() async throws {
        let (id, page, editor) = try await begin()
        page.run(letter(0, "C"))
        page.run(letter(1, "A"))
        XCTAssertEqual(page.saving, .saving)
        await page.save()
        XCTAssertEqual(page.saving, .saved)
        page.close()
        let again = try await phone.page(id)
        XCTAssertEqual(again.row, "CA.")
        XCTAssertEqual(again.history, editor.steps)
    }

    func test_whatIsTypedIsOnThePhoneWhenLeavingOrClosingReturns() async throws {
        let (id, page, _) = try await begin()
        func here() throws -> StudioDocument {
            try StudioDocument.open(XCTUnwrap(phone.database.open(id)).document)
        }
        page.run(letter(0, "C"))
        page.run(letter(1, "A"))
        phone.puzzles.leaving()
        XCTAssertEqual(try here(), page.document)
        XCTAssertEqual(page.saving, .saved)
        page.run(letter(2, "T"))
        page.close()
        XCTAssertEqual(try here(), page.document)
        // What was on its way when it closed lands on nothing.
        await breathe()
        XCTAssertEqual(try here(), page.document)
        XCTAssertEqual(try phone.database.rows().count, 1)
    }

    /// With the real queue: letters typed faster than they are written, and the app told to leave.
    func test_anOlderCopyNeverLandsOnANewerOne() async throws {
        let storage = TestStorage()
        let device = DevicePuzzles(storage.open())
        let puzzles = MakerPuzzles(
            device: device, session: TestSession(.nobody),
            portOf: { [world] in world.account.port($0) }, merge: alwaysClash, clock: .device)
        let id = try await puzzles.create(drawn("....."))
        guard case .open(let page) = await puzzles.open(id) else { return XCTFail() }
        for round in 0..<60 {
            page.run(letter(round % 5, round % 2 == 0 ? "A" : "B"))
            if round % 7 == 0 { await Task.yield() }
            if round % 11 == 0 { page.leaving() }
        }
        page.leaving()
        let kept = try XCTUnwrap(storage.open().open(id))
        XCTAssertEqual(try StudioDocument.open(kept.document), page.document)
        await page.save()
        XCTAssertEqual(page.saving, .saved)
        XCTAssertNil(page.copyId)
        puzzles.close()
    }

    func test_savesTheUndoStepsOnAPauseAndOnTheWayOut_neverWithEveryLetter() async throws {
        let (id, page, editor) = try await begin()
        func steps() throws -> String? { try phone.database.open(id)?.history }
        for (i, value) in ["A", "B", "C"].enumerated() {
            page.run(letter(i, value))
            await world.time.pass(100)
            XCTAssertNil(try steps())
        }
        XCTAssertEqual(page.saving, .saved)
        await world.time.pass(OpenPuzzle.pauseForSteps)
        XCTAssertEqual(try steps(), "steps")
        editor.steps = "more"
        page.run(letter(0, "Z"))
        page.leaving()
        XCTAssertEqual(try steps(), "more")
    }

    /// The first moments of a screen, before it says who edits.
    func test_savesWithoutUndoStepsWhenNobodyHasAny() async throws {
        let id = try await phone.create("...")
        let page = try await phone.page(id)
        page.run(letter(0, "C"))
        await page.save()
        XCTAssertEqual(page.saving, .saved)
    }

    func test_theCopyThatLostIsKeptAsAPuzzleOfItsOwn_INVS6() async throws {
        let (id, page, editor) = try await begin()
        try await phone.write(id, "C..")
        page.run(letter(0, "D"))
        await world.until("a copy") { page.copyId != nil }
        XCTAssertEqual(page.row, "C..")
        XCTAssertEqual(editor.took.count, 1)
        let copy = try await phone.row(page.copyId!)
        XCTAssertEqual(copy, "D..")
        page.run(letter(1, "A"))
        await page.save()
        let row = try await phone.row(id)
        XCTAssertEqual(row, "CA.")
    }

    func test_saysWhenItIsNotSavedAndWhy_andSavesAgainWhenAsked() async throws {
        let (id, page, editor) = try await begin()
        try phone.database.limit(pages: 1)
        editor.steps = String(repeating: "x", count: 2_000_000)
        page.run(letter(0, "C"))
        await page.save()
        XCTAssertEqual(page.saving, .failed(.full))
        // It waits for a change or a person, not in a loop.
        await world.time.pass(10_000)
        XCTAssertEqual(page.saving, .failed(.full))
        try phone.database.limit(pages: 1_000_000)
        await page.save()
        XCTAssertEqual(page.saving, .saved)
        let row = try await phone.row(id)
        XCTAssertEqual(row, "C..")
    }

    // MARK: what could not be saved

    private let long = StudioCommand.setNotes(String(repeating: "A note. ", count: 60_000))

    /// Letters on a phone with no room for them, and the page they were typed on closed.
    private func leaveUnsaved() async throws -> String {
        let (id, page, _) = try await begin()
        try phone.database.limit(pages: 1)
        page.run(long)
        page.run(letter(0, "C"))
        await page.save()
        XCTAssertEqual(page.saving, .failed(.full))
        page.close()
        return id
    }
    private func makeRoom() throws { try phone.database.limit(pages: 1_000_000) }

    func test_isThereWhenThePuzzleOpensAgain_andIsSavedThen_INVS6() async throws {
        let id = try await leaveUnsaved()
        let full = try await phone.page(id)
        XCTAssertEqual(full.row, "C..", "there is still no room")
        await breathe()
        XCTAssertEqual(full.saving, .failed(.full))
        full.close()
        try makeRoom()
        let page = try await phone.page(id)
        XCTAssertEqual(page.row, "C..")
        await world.until("saved") { page.saving == .saved }
        XCTAssertNil(page.copyId)
        page.run(letter(1, "A"))
        page.run(letter(0, "B"))
        page.close()
        // Kept no longer than it is needed.
        let again = try await phone.page(id)
        XCTAssertEqual(again.row, "BA.")
        XCTAssertNil(again.copyId)
        XCTAssertEqual(try phone.database.rows().count, 1)
    }

    func test_isAPuzzleOfItsOwnOnceSomethingNewerIsSaved_andThePageSaysSo_INVS6() async throws {
        let id = try await leaveUnsaved()
        try makeRoom()
        try await phone.write(id, "DOG")
        let page = try await phone.page(id)
        await world.until("a copy") { page.copyId != nil }
        XCTAssertEqual(page.row, "DOG")
        let copy = try await phone.row(XCTUnwrap(page.copyId))
        XCTAssertEqual(copy, "C..")
        page.close()
        // Once is enough.
        let again = try await phone.page(id)
        await world.time.pass(1000)
        XCTAssertNil(again.copyId)
        XCTAssertEqual(try phone.database.rows().count, 2)
    }

    /// The app can end in the background, with no page closed.
    func test_isThereAfterTheAppEnds_INVS6() async throws {
        let storage = TestStorage()
        func start(_ database: PuzzleDatabase) -> MakerPuzzles {
            MakerPuzzles(
                device: DevicePuzzles(database, inPlace: true), session: TestSession(.nobody),
                portOf: { [world] in world.account.port($0) }, merge: alwaysClash,
                clock: world.time.clock)
        }
        let database = storage.open()
        let first = start(database)
        let id = try await first.create(drawn("..."))
        guard case .open(let page) = await first.open(id) else { return XCTFail() }
        try database.limit(pages: 1)
        page.run(long)
        page.run(letter(0, "C"))
        first.leaving()
        XCTAssertEqual(page.saving, .failed(.full))
        guard case .open(let again) = await start(storage.open()).open(id) else { return XCTFail() }
        XCTAssertEqual(again.row, "C..")
        await world.until("saved") { again.saving == .saved }
    }

    func test_makesNoCopyOfWhatWasSavedAllTheSame_norOfWhatCannotBeRead() async throws {
        let id = try await phone.create("CAT")
        let unsaved = phone.database.unsaved
        for document in [drawn("CAT").json, .object(JSONObject([("schemaVersion", .null)]))] {
            unsaved.keep(id, Unsaved(after: 0, document: document))
            let page = try await phone.page(id)
            XCTAssertNil(unsaved.read(id))
            XCTAssertNil(page.copyId)
            XCTAssertEqual(page.row, "CAT")
            page.close()
        }
        XCTAssertEqual(try phone.database.rows().count, 1)
    }

    func test_leavesWhatANewerAppLeftBehindForOneThatCanReadIt_INVS9() async throws {
        let id = try await phone.create("CAT")
        var newer = JSONObject()
        newer["schemaVersion"] = .number(JSONNumber(99))
        let left = Unsaved(after: 0, document: .object(newer))
        phone.database.unsaved.keep(id, left)
        let page = try await phone.page(id)
        XCTAssertNil(page.copyId)
        page.run(letter(0, "B"))
        page.close()
        XCTAssertEqual(phone.database.unsaved.read(id), left)
    }

    func test_goesOnKeepingItWhileThereIsNoRoomForACopy_INVS6() async throws {
        let id = try await phone.create("...")
        let left = Unsaved(after: 0, document: drawn("OLD").applying(long).json)
        phone.database.unsaved.keep(id, left)
        try phone.database.limit(pages: 1)
        let page = try await phone.page(id)
        XCTAssertNil(page.copyId)
        page.close()
        XCTAssertEqual(phone.database.unsaved.read(id), left)
        try makeRoom()
        let again = try await phone.page(id)
        await world.until("a copy") { again.copyId != nil }
        XCTAssertNil(phone.database.unsaved.read(id))
    }

    func test_bringsBackAPuzzleDeletedUnderIt_withWhatIsHere() async throws {
        let (id, page, _) = try await begin()
        try phone.database.remove(id)
        page.run(letter(0, "C"))
        await breathe()
        XCTAssertEqual(page.saving, .failed(.gone))
        await page.restore()
        await page.save()
        let row = try await phone.row(id)
        XCTAssertEqual(row, "C..")
    }

    func test_deletingAnOpenPuzzleClosesIt_andKeepsWhatWasTyped() async throws {
        let (id, page, _) = try await begin()
        page.run(letter(0, "C"))
        try await phone.puzzles.remove(id)
        page.run(letter(1, "A"))
        await breathe()
        let titles = try await phone.titles(.deleted)
        XCTAssertEqual(titles, [id])
        try await phone.puzzles.restore(id)
        let row = try await phone.row(id)
        XCTAssertEqual(row, "C..")
    }
}
