import CrossyStudio
import Foundation
import XCTest

@testable import CrossyStudioAccount

let me = MakerSession(account: "me", mayStart: true)
let withoutFeature = MakerSession(account: "me", mayStart: false)

/// Who is signed in, when the test is to say.
@MainActor
final class TestSession: SessionSource {
    let changed = Listeners()
    var now: MakerSession {
        didSet { changed.tell() }
    }
    init(_ now: MakerSession) { self.now = now }
}

/// Phones with someone signed in and storage of their own, one time for all of them, and accounts that are
/// not there.
@MainActor
final class TestWorld {
    let time = TestTime()
    lazy var account = MemoryAccount(now: { [time] in time.now })
    private var phones: [TestPhone] = []

    func phone(
        _ who: MakerSession = me, merge: @escaping Merge = alwaysClash,
        session: (any SessionSource)? = nil
    ) -> TestPhone {
        let name = "phone\(phones.count + 1)"
        phones.append(TestPhone(self, name, session ?? TestSession(who), merge))
        return phones.last!
    }

    func there(_ id: String) -> String? {
        account.puzzles[id].map { drawing($0.document)[0] }
    }

    func until(
        _ what: String = "", file: StaticString = #filePath, line: UInt = #line,
        _ holds: () -> Bool
    ) async {
        let held = await time.until(holds)
        XCTAssertTrue(held, "never: \(what)", file: file, line: line)
    }
}

@MainActor
final class TestPhone {
    let database: PuzzleDatabase
    let device: DevicePuzzles
    let session: any SessionSource
    private(set) var puzzles: MakerPuzzles!
    let account: MemoryAccount.Port
    var online = true
    /// Calls that wait to be let through.
    private(set) var held: [CheckedContinuation<Void, Never>]?
    private let folder: URL

    init(_ world: TestWorld, _ name: String, _ session: any SessionSource, _ merge: @escaping Merge) {
        self.session = session
        let (time, account) = (world.time, world.account)
        self.account = account.port("me")
        folder = FileManager.default.temporaryDirectory
            .appendingPathComponent("studio-\(UUID().uuidString)")
        let ids = Count()
        database = PuzzleDatabase(
            folder: folder, now: { MainActor.assumeIsolated { time.now } },
            newId: { "\(name)-\(ids.next())" })
        device = DevicePuzzles(database, inPlace: true)
        let carry: Carry = { [weak self] deliver in
            guard let self else { return .offline() }
            if held != nil { await withCheckedContinuation { self.held!.append($0) } }
            guard self.online else { return .offline() }
            deliver()
            return nil
        }
        puzzles = MakerPuzzles(
            device: device, session: session, portOf: { account.port($0, carry) },
            merge: merge, clock: time.clock, settle: 5)
    }

    deinit { try? FileManager.default.removeItem(at: folder) }

    func signIn(_ who: MakerSession) { (session as! TestSession).now = who }
    func hold() { held = [] }
    /// Let the calls that wait go on. Later ones still wait.
    func letGo() {
        let calls = held ?? []
        calls.forEach { $0.resume() }
        held = calls.isEmpty ? held : []
    }

    /// Open a puzzle, as its screen does.
    func page(
        _ id: String, file: StaticString = #filePath, line: UInt = #line
    ) async throws -> OpenPuzzle {
        guard case .open(let puzzle) = await puzzles.open(id) else {
            XCTFail("not open", file: file, line: line)
            throw StorageFailed.unavailable
        }
        await breathe()
        return puzzle
    }

    func create(_ rows: String..., copyOf: String? = nil) async throws -> String {
        try await puzzles.create(drawn(rows), copyOf: copyOf)
    }

    /// Change a puzzle that is not open.
    func write(_ id: String, _ rows: String...) async throws {
        let next = drawn(rows)
        try await device.ask { database in
            guard let stored = try database.open(id) else { return }
            _ = database.save(id, next, from: stored.revision)
        }
    }

    func listed(_ shelf: Shelf = .kept) async throws -> [ShownPuzzle] {
        try await puzzles.list(shelf)
    }
    func titles(_ shelf: Shelf = .kept) async throws -> [String] {
        try await listed(shelf).map(\.id)
    }

    /// The first row of a puzzle as whoever is here would open it.
    func row(_ id: String) async throws -> String? {
        try await puzzles.stored(id).map { try drawing(StudioDocument.open($0.document))[0] }
    }
}

final class Count: @unchecked Sendable {
    private let lock = NSLock()
    private var n = 0
    func next() -> Int {
        lock.withLock {
            n += 1
            return n
        }
    }
}

extension OpenPuzzle {
    func run(_ command: StudioCommand) { changed(to: document.applying(command)) }
    var row: String { drawing(document)[0] }
    var status: SyncStatus? { account?.status }
}
