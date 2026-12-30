// The maker's puzzles on this phone, in one SQLite file: each one's summary (what the list reads, and the
// save counter), its document, its undo steps and what the account has of it. A save writes all it changes
// in one transaction, so a puzzle is never half saved, and only from the revision it names (INV-S6). The
// twin of apps/web/src/studio/storage/deviceRepository.ts.
//
// The file is in the phone's backups. A puzzle made signed out, or with work the account has not had yet,
// is nowhere else, and losing the phone must not lose it. A backup is the person's own. One that is older
// than the account does no harm when it comes back: what it remembers of the account is as old as the copy
// beside it, so the two are merged like any two devices.
import CrossyStudio
import Foundation

/// Why a save did not happen.
public enum SaveFailure: Sendable, Equatable {
    case full
    case unavailable
    /// There is no such puzzle, or it is deleted.
    case gone
}

public struct StoredPuzzle: Sendable, Equatable, Unlogged {
    public let id: String
    /// As it was saved. `StudioDocument.open` reads it.
    public let document: JSONValue
    /// The phone's save counter.
    public let revision: Int
    public let savedAt: Int
    /// The undo steps, as the editor wrote them.
    public let history: String?
}

public enum SaveResult: Sendable, Equatable {
    case saved(revision: Int, at: Int)
    /// Another save landed first. Nothing was written.
    case changedElsewhere(StoredPuzzle)
    case failed(SaveFailure)
}

/// Whose a puzzle is, and what is remembered of its account copy.
struct Ownership: Equatable {
    let owner: String
    let isGone: Bool
    let record: SyncRecord
}

/// What this phone remembers of publishing a puzzle. No letters, clues or titles: a key, numbers and
/// `printOf`'s short string.
struct SentPress: Equatable, Sendable {
    let key: UUID
    let revision: Int
    /// `printOf` what was sent.
    let print: String?
}
struct LastPublished: Equatable, Sendable {
    let number: Int
    let print: String
}

/// Every call takes its turn, from any thread.
public final class PuzzleDatabase: @unchecked Sendable {
    public static let keepDeleted = 30 * 24 * 60 * 60 * 1000
    /// 1 is the first, and 2 remembers what is published. One only ever adds, so what is there stays as it
    /// is.
    private static let version = 2

    private let file: URL
    /// What could not be saved here.
    let unsaved: UnsavedPuzzles
    private let now: @Sendable () -> Int
    private let newId: @Sendable () -> String
    private let lock = NSRecursiveLock()
    private var opened: SQLite?
    private var changes = 0

    /// `folder` is made when it is not there.
    public init(
        folder: URL, now: @escaping @Sendable () -> Int, newId: @escaping @Sendable () -> String
    ) {
        file = folder.appendingPathComponent("puzzles.sqlite")
        unsaved = UnsavedPuzzles(folder: folder.appendingPathComponent("unsaved"))
        self.now = now
        self.newId = newId
    }

    /// Goes up each time the list of puzzles has something new to say.
    var news: Int { lock.withLock { changes } }

    private func database() throws -> SQLite {
        if let opened { return opened }
        let folder = file.deletingLastPathComponent()
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        } catch { throw StorageFailed.unavailable }
        let db = try SQLite(file)
        // A commit is on the disk before it answers, and a reader never sees half of one.
        try db.run("PRAGMA journal_mode = WAL")
        try db.run("PRAGMA synchronous = FULL")
        let found = try db.run("PRAGMA user_version").first?.first?.int ?? 0
        // Written by a newer app: left as it is.
        guard found <= Self.version else { throw StorageFailed.unavailable }
        if found < 1 { try Self.first(db) }
        if found < 2 { try Self.second(db) }
        opened = db
        return db
    }

    /// For tests: a phone with no more room than this.
    func limit(pages: Int) throws {
        try lock.withLock { _ = try database().run("PRAGMA max_page_count = \(pages)") }
    }

    private static func first(_ db: SQLite) throws {
        try db.transaction {
            try db.run(
                """
                CREATE TABLE puzzles (
                  id TEXT PRIMARY KEY, summary TEXT NOT NULL, revision INTEGER NOT NULL,
                  created_at INTEGER NOT NULL, saved_at INTEGER NOT NULL, deleted_at INTEGER,
                  owner TEXT, account_revision INTEGER, account_saved INTEGER,
                  account_deleted INTEGER NOT NULL, account_gone INTEGER NOT NULL)
                """)
            try db.run("CREATE TABLE documents (id TEXT PRIMARY KEY, document TEXT NOT NULL)")
            try db.run("CREATE TABLE histories (id TEXT PRIMARY KEY, history TEXT NOT NULL)")
            try db.run(
                """
                CREATE TABLE accounts (
                  id TEXT PRIMARY KEY, base_revision INTEGER, base TEXT, sent TEXT,
                  sent_from INTEGER, sent_keeps INTEGER)
                """)
            try db.run(
                "CREATE TABLE presses (id TEXT PRIMARY KEY, key TEXT NOT NULL, revision INTEGER NOT NULL, print TEXT)"
            )
            try db.run(
                "CREATE TABLE published (id TEXT PRIMARY KEY, number INTEGER NOT NULL, print TEXT NOT NULL)"
            )
            try db.run("PRAGMA user_version = 1")
        }
    }

    private static func second(_ db: SQLite) throws {
        try db.transaction {
            try db.run(
                "ALTER TABLE puzzles ADD COLUMN account_published INTEGER NOT NULL DEFAULT 0")
            try db.run("PRAGMA user_version = 2")
        }
    }

    private func transact<T>(_ work: (SQLite) throws -> T) throws -> T {
        try lock.withLock {
            let db = try database()
            return try db.transaction { try work(db) }
        }
    }

    // MARK: - Rows

    private static let columns = """
        id, summary, revision, created_at, saved_at, deleted_at, owner, account_revision,
        account_saved, account_deleted, account_gone, account_published
        """

    private func row(_ values: [SQLValue]) -> DevicePuzzle? {
        guard let id = values[0].text, let text = values[1].text,
            let summary = try? JSONDecoder().decode(PuzzleSummary.self, from: Data(text.utf8)),
            let revision = values[2].int, let createdAt = values[3].int,
            let savedAt = values[4].int
        else { return nil }
        let mark = values[6].text.map { owner in
            var mark = AccountMark(owner: owner)
            mark.revision = values[7].int
            mark.saved = values[8].int
            mark.isDeleted = values[9] == .int(1)
            mark.isGone = values[10] == .int(1)
            mark.isPublished = values[11] == .int(1)
            return mark
        }
        return DevicePuzzle(
            id: id, summary: summary, revision: revision, createdAt: createdAt, savedAt: savedAt,
            deletedAt: values[5].int, account: mark)
    }

    private func row(_ id: String, _ db: SQLite) throws -> DevicePuzzle? {
        try db.run("SELECT \(Self.columns) FROM puzzles WHERE id = ?", [.text(id)]).first
            .flatMap(row)
    }

    private func write(_ row: DevicePuzzle, _ db: SQLite) throws {
        let summary = String(decoding: try JSONEncoder().encode(row.summary), as: UTF8.self)
        let mark = row.account
        try db.run(
            "INSERT OR REPLACE INTO puzzles (\(Self.columns)) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [
                .text(row.id), .text(summary), .int(row.revision), .int(row.createdAt),
                .int(row.savedAt), SQLValue(row.deletedAt), SQLValue(mark?.owner),
                SQLValue(mark?.revision), SQLValue(mark?.saved),
                .int(mark?.isDeleted == true ? 1 : 0), .int(mark?.isGone == true ? 1 : 0),
                .int(mark?.isPublished == true ? 1 : 0),
            ])
    }

    private func write(
        _ row: DevicePuzzle, _ document: String, _ history: String?, _ db: SQLite
    ) throws {
        try write(row, db)
        try db.run("INSERT OR REPLACE INTO documents VALUES (?, ?)", [.text(row.id), .text(document)])
        if let history {
            try db.run(
                "INSERT OR REPLACE INTO histories VALUES (?, ?)", [.text(row.id), .text(history)])
        }
    }

    private func read(_ row: DevicePuzzle, _ db: SQLite) throws -> StoredPuzzle {
        let id = [SQLValue.text(row.id)]
        let text = try db.run("SELECT document FROM documents WHERE id = ?", id).first?.first?.text
        let history = try db.run("SELECT history FROM histories WHERE id = ?", id).first?.first
        // A document that is not JSON reads as null, which `StudioDocument.open` calls damaged.
        return StoredPuzzle(
            id: row.id, document: text.flatMap { JSONValue($0) } ?? .null, revision: row.revision,
            savedAt: row.savedAt, history: history?.text)
    }

    /// Change a puzzle's row alone, or with what is remembered of its account copy. `to` says nil to leave
    /// both as they are.
    @discardableResult
    private func change(
        _ id: String, isNews: Bool, record: SyncRecord? = nil,
        _ to: (DevicePuzzle) -> DevicePuzzle?
    ) throws -> Bool {
        let done = try transact { db in
            guard let next = try row(id, db).flatMap(to) else { return false }
            try write(next, db)
            if let record { try write(record, of: id, db) }
            return true
        }
        if done, isNews { tell() }
        return done
    }

    private func tell() { lock.withLock { changes += 1 } }

    // MARK: - Puzzles

    /// Every puzzle on the phone, whoever's it is, deleted ones too, the last saved first.
    public func rows() throws -> [DevicePuzzle] {
        try transact { db in
            try clearOut(db)
            return try db.run("SELECT \(Self.columns) FROM puzzles ORDER BY saved_at DESC, id")
                .compactMap(row)
        }
    }

    /// Puzzles deleted more than 30 days ago go for good, the next time anyone looks.
    private func clearOut(_ db: SQLite) throws {
        let old = [SQLValue.int(now() - Self.keepDeleted)]
        let gone = try db.run("SELECT id FROM puzzles WHERE deleted_at < ?", old)
        for id in gone {
            for table in ["puzzles", "documents", "histories", "accounts", "presses", "published"] {
                try db.run("DELETE FROM \(table) WHERE id = ?", id)
            }
            if let id = id[0].text { unsaved.forget(id) }
        }
    }

    /// Nil when there is no such puzzle, or it is deleted.
    public func open(_ id: String) throws -> StoredPuzzle? {
        try transact { db in
            guard let row = try row(id, db), row.deletedAt == nil else { return nil }
            return try read(row, db)
        }
    }

    /// The document may be mid-edit; it is stored whole. Without a history, the one kept stays.
    public func save(
        _ id: String, _ document: StudioDocument, from base: Int, history: String? = nil
    ) -> SaveResult {
        // The slow part, before the lock.
        let text = document.json.text
        let summary = PuzzleSummary(document)
        do {
            let result = try transact { db -> SaveResult in
                guard var row = try row(id, db), row.deletedAt == nil else { return .failed(.gone) }
                guard row.revision == base else { return .changedElsewhere(try read(row, db)) }
                row.summary = summary
                row.savedAt = now()
                row.revision += 1
                try write(row, text, history, db)
                return .saved(revision: row.revision, at: row.savedAt)
            }
            if case .saved = result { tell() }
            return result
        } catch StorageFailed.full {
            return .failed(.full)
        } catch {
            return .failed(.unavailable)
        }
    }

    /// The new puzzle's id, a UUID, which the account knows it by too. `owner`: whose it is from the
    /// start, so no moment of it is nobody's.
    public func create(_ document: StudioDocument, owner: String? = nil) throws -> String {
        let id = newId()
        let at = now()
        let row = DevicePuzzle(
            id: id, summary: PuzzleSummary(document), revision: 1, createdAt: at, savedAt: at,
            account: owner.map(AccountMark.init))
        try transact { try write(row, document.json.text, nil, $0) }
        tell()
        return id
    }

    public func remove(_ id: String) throws {
        let at = now()
        try change(id, isNews: true) { row in
            var row = row
            row.deletedAt = at
            return row
        }
    }

    public func restore(_ id: String) throws {
        try change(id, isNews: true) { row in
            var row = row
            row.deletedAt = nil
            return row
        }
    }

    // MARK: - What the account has

    private func write(_ record: SyncRecord, of id: String, _ db: SQLite) throws {
        let (base, sent) = (record.base, record.sent)
        try db.run(
            "INSERT OR REPLACE INTO accounts VALUES (?, ?, ?, ?, ?, ?)",
            [
                .text(id), SQLValue(base?.revision), SQLValue(base?.document.json.text),
                SQLValue(sent?.document.json.text), SQLValue(sent?.from),
                SQLValue(sent.map { $0.keepPrevious ? 1 : 0 }),
            ])
    }

    /// Whose the puzzle is and what is remembered. Nil when it is nobody's. It throws `CannotOpen` for a
    /// memory that a newer app wrote.
    func ownership(_ id: String) throws -> Ownership? {
        let (mark, values) = try transact { db in
            let found = try db.run(
                "SELECT base_revision, base, sent, sent_from, sent_keeps FROM accounts WHERE id = ?",
                [.text(id)])
            return (try row(id, db)?.account, found.first ?? [])
        }
        guard let mark else { return nil }
        func document(_ value: SQLValue) throws -> StudioDocument? {
            guard let text = value.text else { return nil }
            return try StudioDocument.open(JSONValue(text) ?? .null)
        }
        var record = SyncRecord()
        if !values.isEmpty {
            let base = try document(values[1])
            let sent = try document(values[2])
            record = SyncRecord(
                base: base.flatMap { base in
                    values[0].int.map { Held(revision: $0, document: base) }
                },
                sent: sent.map {
                    Sent(document: $0, from: values[3].int, keepPrevious: values[4] == .int(1))
                })
        }
        return Ownership(owner: mark.owner, isGone: mark.isGone, record: record)
    }

    /// The puzzle belongs to this account from now on, and goes there. One that belongs to another stays
    /// with it.
    func give(_ id: String, to owner: String) throws {
        try change(id, isNews: true, record: SyncRecord()) { row in
            if let mark = row.account, mark.owner != owner || !mark.isGone { return nil }
            var row = row
            row.account = AccountMark(owner: owner)
            return row
        }
    }

    /// Remember where the puzzle stands. Refused (false) when the phone's copy is no longer at `at`: it
    /// has been saved since, and what is remembered then is newer.
    func keep(_ id: String, at: Int, _ record: SyncRecord, allSaved: Bool) throws -> Bool {
        try change(id, isNews: false, record: record) { row in
            guard let mark = row.account, !mark.isGone, row.revision == at else { return nil }
            var row = row
            row.account?.revision = record.base?.revision
            row.account?.saved = allSaved ? at : nil
            return row
        }
    }

    /// Put a puzzle from the account on the phone, unless it is there.
    func put(_ id: String, owner: String, _ held: Held, createdAt: Int, savedAt: Int) throws {
        var mark = AccountMark(owner: owner)
        mark.revision = held.revision
        mark.saved = 1
        let new = DevicePuzzle(
            id: id, summary: PuzzleSummary(held.document), revision: 1, createdAt: createdAt,
            savedAt: savedAt, account: mark)
        let isNew = try transact { db in
            guard try row(id, db) == nil else { return false }
            try write(new, held.document.json.text, nil, db)
            try write(SyncRecord(base: held), of: id, db)
            return true
        }
        if isNew { tell() }
    }

    /// What the copy here does when the account's trash has the puzzle, or no longer does.
    enum Follow: Equatable {
        /// Nothing: this phone asked for it.
        case stay
        /// The same: another device did it.
        case deleted(at: Int)
        case kept
    }

    func accountDeleted(_ id: String, _ isDeleted: Bool, _ follow: Follow = .stay) throws {
        try change(id, isNews: follow != .stay) { row in
            guard row.account != nil else { return nil }
            var row = row
            row.account?.isDeleted = isDeleted
            switch follow {
            case .stay: break
            case .deleted(let at): row.deletedAt = at
            case .kept: row.deletedAt = nil
            }
            return row
        }
    }

    /// Remember whether people can start a room on it.
    func accountPublished(_ id: String, _ isPublished: Bool) throws {
        try change(id, isNews: false) { row in
            guard let mark = row.account, !mark.isGone, mark.isPublished != isPublished
            else { return nil }
            var row = row
            row.account?.isPublished = isPublished
            return row
        }
    }

    /// The account no longer has the puzzle. It keeps its owner.
    func forgetAccount(_ id: String) throws {
        try change(id, isNews: true, record: SyncRecord()) { row in
            guard let owner = row.account?.owner else { return nil }
            var row = row
            row.account = AccountMark(owner: owner)
            row.account?.isGone = true
            return row
        }
    }

    // MARK: - Publishing

    /// A press of Publish that is not answered yet, written down before it is sent.
    func sentPress(_ id: String) throws -> SentPress? {
        let found = try transact {
            try $0.run("SELECT key, revision, print FROM presses WHERE id = ?", [.text(id)])
        }
        guard let values = found.first, let revision = values[1].int,
            let key = values[0].text.flatMap(UUID.init(uuidString:))
        else { return nil }
        return SentPress(key: key, revision: revision, print: values[2].text)
    }

    func keepSent(_ id: String, _ press: SentPress?) throws {
        _ = try transact { db in
            guard let press else { return try db.run("DELETE FROM presses WHERE id = ?", [.text(id)]) }
            return try db.run(
                "INSERT OR REPLACE INTO presses VALUES (?, ?, ?, ?)",
                [.text(id), .text(press.key.uuidString), .int(press.revision), SQLValue(press.print)])
        }
    }

    /// What people solve, as this phone last published it. A new title joins the edition there is, so the
    /// version kept with that edition would not show it.
    func lastPublished(_ id: String) throws -> LastPublished? {
        let found = try transact {
            try $0.run("SELECT number, print FROM published WHERE id = ?", [.text(id)])
        }
        guard let values = found.first, let number = values[0].int, let print = values[1].text
        else { return nil }
        return LastPublished(number: number, print: print)
    }

    func keepPublished(_ id: String, _ last: LastPublished) throws {
        _ = try transact {
            try $0.run(
                "INSERT OR REPLACE INTO published VALUES (?, ?, ?)",
                [.text(id), .int(last.number), .text(last.print)])
        }
    }
}
