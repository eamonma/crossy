// The phone's puzzles as the rest of the module asks for them: away from the main thread, one thing after
// another, and telling who listens when the list has something new to say.
import CrossyStudio
import Foundation

@MainActor
final class DevicePuzzles: SyncStorage {
    let database: PuzzleDatabase
    let changed = Listeners()
    private var told: Int
    /// Nil in a test: everything then happens in place, in one order.
    private let queue: DispatchQueue?

    init(_ database: PuzzleDatabase, inPlace: Bool = false) {
        self.database = database
        told = database.news
        queue = inPlace ? nil : DispatchQueue(label: "studio.puzzles", qos: .userInitiated)
    }

    /// Ask the database something, in turn.
    func ask<T: Sendable>(
        _ work: @escaping @Sendable (PuzzleDatabase) throws -> T
    ) async throws -> T {
        let database = database
        defer { catchUp() }
        guard let queue else { return try work(database) }
        return try await withCheckedThrowingContinuation { next in
            queue.async { next.resume(with: Result { try work(database) }) }
        }
    }

    /// Ask at once and wait, for the moment the app is leaving. It can come before what is still in line,
    /// and every call names the revision it is from.
    func askNow<T>(_ work: (PuzzleDatabase) throws -> T) rethrows -> T {
        defer { catchUp() }
        return try work(database)
    }

    private func catchUp() {
        let news = database.news
        guard news != told else { return }
        told = news
        changed.tell()
    }

    func keep(_ id: String, at: Int, _ record: SyncRecord, allSaved: Bool) async throws -> Bool {
        try await ask { try $0.keep(id, at: at, record, allSaved: allSaved) }
    }

    func forgetAccount(_ id: String) async throws {
        try await ask { try $0.forgetAccount(id) }
    }
}
