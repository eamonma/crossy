import CrossyStudio
import Foundation
import XCTest

@testable import CrossyStudioAccount

// INV-S11: a maker's document, title or address is in no log, error or analytics event.
@MainActor
final class LeakTests: XCTestCase {
    func test_nothingThatHoldsAPuzzlePrintsIt_INVS11() async throws {
        let world = TestWorld()
        let phone = world.phone()
        let secret = drawn(["CAT"], title: "SECRET").applying(.setNotes("SECRET"))
        let id = try await phone.puzzles.create(secret)
        let page = try await phone.page(id)
        await world.until("saved") { page.status == .saved }
        page.run(.setNotes("SECRET still"))
        let held = Held(revision: 1, document: secret)
        let sent = Sent(document: secret, from: 1, keepPrevious: true)
        let record = SyncRecord(base: held, sent: sent)
        let listed = try await phone.listed()
        let there = await phone.account.list(.kept)
        let values: [Any] = [
            held, sent, record, SyncState(record, secret, now: 0), Call.save(sent),
            AccountAnswer.opened(held, savedAt: 0, createdAt: 0), page.account as Any, page,
            listed, there, try phone.database.rows(), try phone.database.open(id) as Any,
            try phone.database.ownership(id) as Any, SyncEvent.edited(secret),
            SyncEvent.answered(.opened(held, savedAt: 0, createdAt: 0)),
            SyncNotice(status: .saved, clashes: 0, there: true, held: held),
            Unsaved(after: 1, document: secret.json),
        ]
        for value in values {
            var printed = "\(value) \(String(reflecting: value))"
            dump(value, to: &printed, maxDepth: 5)
            XCTAssertFalse(printed.contains("SECRET"), "\(type(of: value))")
        }
    }

    /// The storage's own words can quote a row, so its errors have none.
    func test_noErrorHasWords_INVS11() throws {
        let storage = TestStorage()
        try FileManager.default.createDirectory(at: storage.folder, withIntermediateDirectories: true)
        let database = storage.open()
        try database.limit(pages: 1)
        let secret = drawn("CAT", title: "SECRET")
        let fill = { for _ in 0..<500 { _ = try database.create(secret) } }
        XCTAssertThrowsError(try fill()) { error in
            let printed = "\(error) \(error as NSError) \(error.localizedDescription)"
            XCTAssertFalse(printed.contains("SECRET"), printed)
        }
    }

    func test_theModuleWritesNoLog_INVS11() throws {
        let sources = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
            .appendingPathComponent("../../Sources/CrossyStudioAccount").standardizedFileURL
        let files = try FileManager.default.contentsOfDirectory(
            at: sources, includingPropertiesForKeys: nil)
        XCTAssertFalse(files.isEmpty)
        for file in files {
            let text = try String(contentsOf: file, encoding: .utf8)
            for word in ["Logger(", "os_log", "NSLog(", " print(\"", "import OSLog"] {
                XCTAssertFalse(text.contains(word), "\(file.lastPathComponent): \(word)")
            }
        }
    }
}
