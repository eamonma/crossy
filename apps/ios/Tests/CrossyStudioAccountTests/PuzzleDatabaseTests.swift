import CrossyStudio
import Foundation
import XCTest

@testable import CrossyStudioAccount

// The phone's storage, on a real file. The cases of apps/web/src/studio/storage/deviceRepository.test.ts
// that a phone has: "again" stands for its reload, a second connection for its second tab.

/// A folder of its own for one test, gone after it, and a time the test sets.
final class TestStorage: @unchecked Sendable {
    let folder = FileManager.default.temporaryDirectory
        .appendingPathComponent("studio-\(UUID().uuidString)")
    private let lock = NSLock()
    private var time = 1000
    private var ids = 0

    var now: Int {
        get { lock.withLock { time } }
        set { lock.withLock { time = newValue } }
    }

    func open() -> PuzzleDatabase {
        PuzzleDatabase(
            folder: folder, now: { self.now },
            newId: {
                self.lock.withLock {
                    self.ids += 1
                    return "p\(self.ids)"
                }
            })
    }

    deinit { try? FileManager.default.removeItem(at: folder) }
}

private let cat = drawn("CAT", "#..", "...", title: " Pets ")
private let dog = drawn("DOG", "#..", "...")

final class PuzzleDatabaseTests: XCTestCase {
    private let storage = TestStorage()
    private var again: PuzzleDatabase { storage.open() }

    private func row(_ stored: StoredPuzzle?) throws -> String {
        try drawing(StudioDocument.open(XCTUnwrap(stored).document))[0]
    }
    private func ids(_ rows: [DevicePuzzle], deleted: Bool = false) -> [String] {
        rows.filter { ($0.deletedAt != nil) == deleted }.map(\.id)
    }

    // MARK: puzzles on this phone

    func test_keepsAPuzzleItsUndoStepsAndItsSummaryAcrossARelaunch() throws {
        let id = try again.create(cat)
        storage.now = 2000
        XCTAssertEqual(
            again.save(id, cat, from: 1, history: "steps"), .saved(revision: 2, at: 2000))
        // A save without undo steps leaves the ones that are there.
        _ = again.save(id, cat, from: 2)
        let stored = try XCTUnwrap(again.open(id))
        XCTAssertEqual(try StudioDocument.open(stored.document), cat)
        XCTAssertEqual(stored.revision, 3)
        XCTAssertEqual(stored.history, "steps")
        let summary = PuzzleSummary(
            title: "Pets", rows: 3, cols: 3, blocks: [3], filled: [0, 1, 2], openSquares: 8)
        let row = DevicePuzzle(
            id: id, summary: summary, revision: 3, createdAt: 1000, savedAt: 2000)
        XCTAssertEqual(try again.rows(), [row])
    }

    func test_refusesASaveFromAnOlderRevision_writesNothing_andSaysWhatIsThere_INVS6() throws {
        let (here, there) = (again, again)
        let id = try here.create(cat)
        _ = here.save(id, dog, from: 1)
        guard case .changedElsewhere(let current) = there.save(id, cat, from: 1) else {
            return XCTFail("refused")
        }
        XCTAssertEqual(current.revision, 2)
        XCTAssertEqual(try row(here.open(id)), "DOG")
    }

    func test_ofTwoSavesFromOneRevisionAtOnce_exactlyOneLands_INVS6() async throws {
        let (here, there) = (again, again)
        let id = try here.create(cat)
        async let one = Task.detached { here.save(id, cat, from: 1) }.value
        async let two = Task.detached { there.save(id, cat, from: 1) }.value
        let landed = await [one, two].filter { if case .saved = $0 { true } else { false } }
        XCTAssertEqual(landed.count, 1)
    }

    func test_listsTheLastSavedFirst() throws {
        let puzzles = again
        let first = try puzzles.create(cat)
        storage.now = 2000
        let second = try puzzles.create(cat)
        storage.now = 3000
        _ = puzzles.save(first, cat, from: 1)
        XCTAssertEqual(ids(try puzzles.rows()), [first, second])
    }

    func test_keepsADeletedPuzzleFor30Days_andBringsItBackWhole() throws {
        let puzzles = again
        let id = try puzzles.create(cat)
        try puzzles.remove(id)
        XCTAssertEqual(ids(try puzzles.rows()), [])
        XCTAssertNil(try puzzles.open(id))
        XCTAssertEqual(puzzles.save(id, cat, from: 1), .failed(.gone))
        storage.now += PuzzleDatabase.keepDeleted
        XCTAssertEqual(ids(try puzzles.rows(), deleted: true), [id])
        try puzzles.restore(id)
        XCTAssertNil(try XCTUnwrap(puzzles.rows().first).deletedAt)
        XCTAssertEqual(try row(puzzles.open(id)), "CAT")
    }

    func test_dropsADeletedPuzzleForGoodAfter30Days() throws {
        let puzzles = again
        let id = try puzzles.create(cat, owner: "me")
        try puzzles.keepPublished(id, LastPublished(number: 1, print: "x"))
        puzzles.unsaved.keep(id, Unsaved(after: 1, document: dog.json))
        XCTAssertEqual(again.unsaved.read(id), Unsaved(after: 1, document: dog.json))
        try puzzles.remove(id)
        storage.now += PuzzleDatabase.keepDeleted + 1
        XCTAssertEqual(try puzzles.rows(), [])
        storage.now = 1000  // nothing left to bring back, whatever the time
        XCTAssertEqual(try puzzles.rows(), [])
        XCTAssertNil(try puzzles.lastPublished(id))
        XCTAssertNil(again.unsaved.read(id))
    }

    func test_hasNewsWhenAPuzzleChanges_andNoneWhenOnlySyncingDid() throws {
        let puzzles = again
        let id = try puzzles.create(cat, owner: "me")
        XCTAssertEqual(puzzles.news, 1)
        _ = try puzzles.keep(id, at: 1, SyncRecord(), allSaved: true)
        XCTAssertEqual(puzzles.news, 1)
        try puzzles.remove(id)
        XCTAssertEqual(puzzles.news, 2)
    }

    func test_saysTheStorageIsUnavailable() throws {
        // A file where the folder should be.
        try Data().write(to: storage.folder)
        let puzzles = again
        XCTAssertThrowsError(try puzzles.rows()) {
            XCTAssertEqual($0 as? StorageFailed, .unavailable)
        }
        XCTAssertEqual(puzzles.save("p", cat, from: 1), .failed(.unavailable))
        // It is asked again each time, so a phone that was locked works once it is not.
        try FileManager.default.removeItem(at: storage.folder)
        XCTAssertEqual(try puzzles.rows(), [])
    }

    func test_saysThePhoneIsFull_andKeepsWhatWasThere() throws {
        let puzzles = again
        let id = try puzzles.create(cat)
        try puzzles.limit(pages: 1)
        let long = cat.applying(.setNotes(String(repeating: "A note. ", count: 6000)))
        XCTAssertEqual(puzzles.save(id, long, from: 1), .failed(.full))
        XCTAssertThrowsError(try puzzles.create(long)) {
            XCTAssertEqual($0 as? StorageFailed, .full)
        }
        XCTAssertEqual(try row(puzzles.open(id)), "CAT")
        try puzzles.limit(pages: 1_000_000)
        XCTAssertEqual(puzzles.save(id, long, from: 1), .saved(revision: 2, at: 1000))
    }

    func test_leavesAFileFromANewerAppAsItIs_INVS9() throws {
        let id = try again.create(cat)
        let file = try SQLite(storage.folder.appendingPathComponent("puzzles.sqlite"))
        try file.run("PRAGMA user_version = 3")
        XCTAssertThrowsError(try again.rows())
        try file.run("PRAGMA user_version = 2")
        XCTAssertEqual(ids(try again.rows()), [id])
    }

    func test_readsAFileFromBeforeItRememberedWhatIsPublished() throws {
        let id = try again.create(cat, owner: "me")
        let file = try SQLite(storage.folder.appendingPathComponent("puzzles.sqlite"))
        try file.run("ALTER TABLE puzzles DROP COLUMN account_published")
        try file.run("PRAGMA user_version = 1")
        XCTAssertEqual(try again.rows().first?.account, AccountMark(owner: "me"))
        XCTAssertEqual(try row(again.open(id)), "CAT")
        try again.accountPublished(id, true)
        XCTAssertEqual(try again.rows().first?.account?.isPublished, true)
        try again.forgetAccount(id)
        XCTAssertEqual(try again.rows().first?.account?.isPublished, false)
    }

    func test_aFieldThisAppDoesNotKnowIsKept_INVS15() throws {
        let text = cat.json.text.dropLast() + #","later":{"n":9007199254740993}}"#
        let document = try StudioDocument.open(XCTUnwrap(JSONValue(String(text))))
        let id = try again.create(document)
        XCTAssertEqual(try again.open(id)?.document, document.json)
        XCTAssertTrue(try XCTUnwrap(again.open(id)).document.text.contains("9007199254740993"))
    }

    // MARK: what this phone remembers of the account

    private let record = SyncRecord(
        base: Held(revision: 7, document: cat),
        sent: Sent(document: dog, from: 7, keepPrevious: false))

    func test_remembersItAcrossARelaunchAndThroughSavesOnThePhone() throws {
        let puzzles = again
        let id = try puzzles.create(cat)
        XCTAssertNil(try puzzles.ownership(id))
        try puzzles.give(id, to: "me")
        XCTAssertEqual(
            try puzzles.ownership(id), Ownership(owner: "me", isGone: false, record: SyncRecord()))
        XCTAssertTrue(try puzzles.keep(id, at: 1, record, allSaved: true))
        _ = puzzles.save(id, dog, from: 1)
        XCTAssertEqual(
            try again.ownership(id), Ownership(owner: "me", isGone: false, record: record))
        let row = try XCTUnwrap(again.rows().first)
        XCTAssertEqual(row.revision, 2)
        XCTAssertEqual(row.account?.revision, 7)
        XCTAssertEqual(row.account?.saved, 1)
    }

    func test_refusesWhatIsRememberedOnceThePuzzleWasSavedSince_INVS6() throws {
        let puzzles = again
        let id = try puzzles.create(cat, owner: "me")
        _ = puzzles.save(id, dog, from: 1)
        XCTAssertFalse(try puzzles.keep(id, at: 1, record, allSaved: true))
        XCTAssertNil(try puzzles.ownership(id)?.record.base)
    }

    func test_leavesAPuzzleWithTheAccountItBelongsTo_INVS10() throws {
        let puzzles = again
        let id = try puzzles.create(cat, owner: "me")
        _ = try puzzles.keep(id, at: 1, record, allSaved: false)
        try puzzles.give(id, to: "someone else")
        XCTAssertEqual(
            try puzzles.ownership(id), Ownership(owner: "me", isGone: false, record: record))
    }

    func test_putsAPuzzleFromTheAccountHere_andNeverOverOneThatIsHere() throws {
        let puzzles = again
        try puzzles.put(
            "a", owner: "me", Held(revision: 7, document: cat), createdAt: 10, savedAt: 20)
        XCTAssertEqual(try puzzles.open("a")?.revision, 1)
        XCTAssertEqual(try puzzles.open("a")?.savedAt, 20)
        var mark = AccountMark(owner: "me")
        mark.revision = 7
        mark.saved = 1
        XCTAssertEqual(try puzzles.rows().first?.account, mark)
        _ = puzzles.save("a", dog, from: 1)
        try puzzles.put(
            "a", owner: "me", Held(revision: 8, document: cat), createdAt: 10, savedAt: 20)
        XCTAssertEqual(try row(puzzles.open("a")), "DOG")
        XCTAssertEqual(try puzzles.ownership("a")?.record.base?.revision, 7)
    }

    func test_notesThatTheAccountDeletedAPuzzle_andForgetsOneItLost() throws {
        let puzzles = again
        try puzzles.put(
            "a", owner: "me", Held(revision: 7, document: cat), createdAt: 1, savedAt: 1)
        try puzzles.accountDeleted("a", true, .deleted(at: 900))
        XCTAssertNil(try puzzles.open("a"))
        XCTAssertEqual(try puzzles.rows().first?.deletedAt, 900)
        XCTAssertEqual(try puzzles.rows().first?.account?.isDeleted, true)
        try puzzles.accountDeleted("a", false, .kept)
        XCTAssertNotNil(try puzzles.open("a"))
        try puzzles.forgetAccount("a")
        let gone = Ownership(owner: "me", isGone: true, record: SyncRecord())
        XCTAssertEqual(try puzzles.ownership("a"), gone)
        XCTAssertEqual(try row(puzzles.open("a")), "CAT")
        // It is still its maker's. They may save it to their account again, from the start.
        try puzzles.give("a", to: "someone else")
        XCTAssertEqual(try puzzles.ownership("a"), gone)
        try puzzles.give("a", to: "me")
        XCTAssertEqual(
            try puzzles.ownership("a"), Ownership(owner: "me", isGone: false, record: SyncRecord()))
    }

    // MARK: a press of Publish

    func test_aPressSurvivesTheAppEnding() throws {
        let press = SentPress(key: UUID(), revision: 7, print: nil)
        try again.keepSent("a", press)
        XCTAssertEqual(try again.sentPress("a"), press)
        try again.keepSent("a", nil)
        XCTAssertNil(try again.sentPress("a"))
        try again.keepPublished("a", LastPublished(number: 2, print: "x"))
        XCTAssertEqual(try again.lastPublished("a"), LastPublished(number: 2, print: "x"))
    }
}
