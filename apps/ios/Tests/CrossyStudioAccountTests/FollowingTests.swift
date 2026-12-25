import CrossyStudio
import XCTest

@testable import CrossyStudioAccount

// An open puzzle and the account: what its screen shows and sends. The cases of
// apps/web/src/studio/account/following.test.ts, but the one about two tabs.
@MainActor
final class FollowingTests: XCTestCase {
    private let world = TestWorld()

    /// A puzzle in the account and open on a phone.
    private func begin(
        _ merge: @escaping Merge = alwaysClash, _ rows: String...
    ) async throws -> (phone: TestPhone, id: String, page: OpenPuzzle) {
        let phone = world.phone(merge: merge)
        let id = try await phone.puzzles.create(drawn(rows.isEmpty ? ["..."] : rows))
        let page = try await phone.page(id)
        await world.until("saved") { page.status == .saved }
        return (phone, id, page)
    }

    func test_sendsWhatIsTypedAfterAMomentOfQuiet_andSaysSo() async throws {
        let (_, id, page) = try await begin()
        page.run(letter(0, "C"))
        XCTAssertEqual(page.status, .saving)
        page.run(letter(1, "A"))
        await world.until("sent") { self.world.there(id) == "CA." }
        await world.until("saved") { page.status == .saved }
        XCTAssertEqual(world.account.puzzles[id]?.revision, 2)
    }

    func test_mergesAnotherDevicesChangesIntoThePage_andEndsItsUndoSteps_INVS6() async throws {
        let (here, id, page) = try await begin(realMerge, "...", "###", "...")
        let editor = TestEditor(page)
        let other = try await world.phone(merge: realMerge).page(id)
        page.run(letter(0, "C"))
        other.run(letter(8, "T"))
        let both = ["C..", "###", "..T"]
        await world.until("both") {
            drawing(self.world.account.puzzles[id]!.document) == both
        }
        here.puzzles.moment(.look)
        await world.until("shown") { drawing(page.document) == both }
        XCTAssertEqual(editor.took.map(drawing), [both])
        XCTAssertEqual(page.account?.clashes, 0)
        // Opened again, it is what the page showed.
        page.close()
        let again = try await here.page(id)
        XCTAssertEqual(drawing(again.document), both)
        XCTAssertEqual(again.history, "")
    }

    func test_aClashKeepsWhatIsOnThisPage_theOtherAsAVersion_andSaysSoOnce_INVS6() async throws {
        let (here, id, page) = try await begin()
        let other = try await world.phone().page(id)
        other.run(letter(0, "D"))
        await world.until("theirs") { self.world.there(id) == "D.." }
        page.run(letter(0, "C"))
        await world.until("ours") { self.world.there(id) == "C.." }
        await world.until("said") { page.account?.clashes == 1 && page.status == .saved }
        XCTAssertEqual(page.account?.held?.revision, 3)
        XCTAssertEqual(world.account.puzzles[id]?.versions.map { drawing($0)[0] }, ["D.."])
        here.puzzles.moment(.look)
        await world.time.pass(5000)
        XCTAssertEqual(page.row, "C..")
        XCTAssertEqual(page.account?.clashes, 1)
    }

    func test_sendsWhatAPageLeftBehind_fromTheList_INVS6() async throws {
        let (here, id, page) = try await begin()
        here.online = false
        page.run(letter(0, "C"))
        await world.until("offline") { page.status == .offline }
        page.run(letter(1, "A"))
        page.close()
        here.online = true
        here.puzzles.moment(.online)
        await world.until("sent") { self.world.there(id) == "CA." }
        XCTAssertEqual(world.account.puzzles[id]?.versions, [])
    }

    /// The phone's own: the app can be stopped in the background, so it does not wait for the quiet.
    func test_sendsAtOnceWhenTheAppIsLeft() async throws {
        let (here, id, page) = try await begin()
        page.run(letter(0, "C"))
        here.puzzles.leaving()
        let kept = try XCTUnwrap(here.database.open(id))
        XCTAssertEqual(try StudioDocument.open(kept.document), page.document)
        await breathe()
        XCTAssertEqual(world.there(id), "C..")
        await here.puzzles.rest()
        XCTAssertEqual(page.status, .saved)
    }

    func test_keepsAPuzzleAnotherDeviceDeleted_andRestoresItWithWhatIsHere_INVS6() async throws {
        let (here, id, page) = try await begin()
        world.account.puzzles[id]?.deletedAt = world.time.now
        page.run(letter(0, "C"))
        await world.until("deleted") { page.status == .deleted }
        XCTAssertEqual(page.row, "C..")
        await page.restore()
        await world.until("back") { self.world.there(id) == "C.." }
        XCTAssertNil(world.account.puzzles[id]?.deletedAt)
        let titles = try await here.titles()
        XCTAssertEqual(titles, [id])
    }

    /// The list hears of it first, and moves the phone's copy too.
    func test_restoresAPuzzleTheListHasMovedToRecentlyDeleted_INVS6() async throws {
        let (here, id, page) = try await begin()
        world.account.puzzles[id]?.deletedAt = world.time.now
        here.puzzles.moment(.look)
        await world.until("deleted") { page.status == .deleted }
        await world.time.pass(1000)
        var titles = try await here.titles(.deleted)
        XCTAssertEqual(titles, [id])
        page.run(letter(0, "C"))
        await breathe()
        XCTAssertEqual(page.saving, .failed(.gone))
        await page.restore()
        await world.until("back") { self.world.there(id) == "C.." }
        XCTAssertEqual(page.saving, .saved)
        titles = try await here.titles()
        XCTAssertEqual(titles, [id])
    }

    func test_stopsForGoodWhenTheAccountNoLongerHasIt_untilItsMakerSavesItThereAgain() async throws {
        let (here, id, page) = try await begin()
        world.account.puzzles = [:]
        page.run(letter(0, "C"))
        await world.until("gone") { page.status == .gone }
        page.run(letter(1, "A"))
        await world.time.pass(20_000)
        here.puzzles.moment(.online)
        await world.time.pass(20_000)
        XCTAssertTrue(world.account.puzzles.isEmpty)
        XCTAssertEqual(page.status, .gone)
        try await here.puzzles.saveToAccount(id)
        await world.until("sent") { self.world.there(id) == "CA." }
        await world.until("saved") { page.status == .saved }
    }

    /// On the real queue, where the answer to "is it in the account?" can be as old as the question.
    func test_startsWhenItIsSavedThereWhileItWasBeingFoundNotToBe() async throws {
        let storage = TestStorage()
        let session = TestSession(.nobody)
        let puzzles = MakerPuzzles(
            device: DevicePuzzles(storage.open()), session: session,
            portOf: { [world] in world.account.port($0) }, merge: alwaysClash, clock: .device)
        for round in 0..<10 {
            session.now = .nobody
            let id = try await puzzles.create(drawn("CAT"))
            session.now = me
            guard case .open(let page) = await puzzles.open(id) else { return XCTFail() }
            for _ in 0..<round { await Task.yield() }
            try await puzzles.saveToAccount(id)
            for _ in 0..<200 where page.status != .saved {
                try await Task.sleep(for: .milliseconds(10))
            }
            XCTAssertEqual(page.status, .saved)
            XCTAssertEqual(world.there(id), "CAT")
        }
        puzzles.close()
    }

    func test_startsWhenItsMakerSignsInAndSavesItThere_andStopsAtASignOut_INVS10() async throws {
        let here = world.phone(.nobody)
        let id = try await here.create("...")
        let page = try await here.page(id)
        here.signIn(me)
        page.run(letter(0, "C"))
        await world.time.pass(20_000)
        XCTAssertTrue(world.account.puzzles.isEmpty)
        try await here.puzzles.saveToAccount(id)
        await world.until("sent") { self.world.there(id) == "C.." }
        here.signIn(.nobody)
        page.run(letter(1, "A"))
        await world.time.pass(20_000)
        XCTAssertEqual(world.there(id), "C..")
        XCTAssertNil(page.account)
    }

    func test_saysAPuzzleIsOnlyHere_toAMakerWhoseOthersGoToTheAccount() async throws {
        let here = world.phone(.nobody)
        let id = try await here.create("...")
        here.signIn(me)
        let page = try await here.page(id)
        XCTAssertEqual(page.status, .here)
        page.run(letter(0, "C"))
        await world.time.pass(5000)
        XCTAssertEqual(page.status, .here)
    }

    // MARK: when a deletion of the account fails

    func test_neverSaysSavedWhileNothingIsSent_andSendsItAllAfterAFreshSignIn() async throws {
        let identity = TestIdentity("ada", hasFeature: true)
        let session = identity.session()
        await breathe()
        let here = world.phone(session: session)
        let id = try await here.create("...")
        let page = try await here.page(id)
        await world.until("saved") { page.status == .saved }

        // The mark goes up, the request fails, and the maker types on.
        session.isDeleting("ada")
        await world.until("said") { page.status == .notSignedIn }
        var said: [SyncStatus?] = []
        page.changed.add { said.append(page.status) }
        page.run(letter(0, "C"))
        here.puzzles.moment(.online)
        here.puzzles.moment(.look)
        await world.time.pass(60_000)
        XCTAssertEqual(page.status, .notSignedIn)
        XCTAssertFalse(said.contains(.saved))
        XCTAssertEqual(world.there(id), "...")
        let titles = try await here.titles()
        XCTAssertEqual(titles, [id])

        identity.account = nil
        session.look()
        identity.account = "ada"
        session.look()
        await world.until("sent") { self.world.there(id) == "C.." }
        await world.until("saved") { page.status == .saved }
    }

    func test_doesNotStopAnotherAccountOnTheSamePhone() async throws {
        let session = TestIdentity("ada", hasFeature: true).session()
        await breathe()
        session.isDeleting("someone-else")
        let here = world.phone(session: session)
        let id = try await here.create("CAT")
        await world.until("sent") { self.world.there(id) == "CAT" }
    }
}

/// A screen that knows how many steps it can undo.
@MainActor
final class TestEditor: PuzzleEditor {
    private(set) var took: [StudioDocument] = []
    var steps = "steps"
    init(_ page: OpenPuzzle) { page.editor = self }
    func took(_ document: StudioDocument) {
        took.append(document)
        steps = ""
    }
}
