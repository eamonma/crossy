//
//  FixtureStudio.swift
//  Crossy
//
//  An account, publishing and rooms with no server, for the offline walk (-i3Fixture -i3SignedIn). It keeps
//  the rules the server keeps: a save names the revision it replaces, a key makes one edition, the same puzzle
//  again adds none. What it holds goes with the app. Without `-i3Studio` the account has no Studio. Not in a
//  Release build.
//
//    -i3Studio             the account has the Studio, and two puzzles made on another device
//    -i3StudioOffline      nothing is ever heard
//    -i3StudioClash        another device changes the same square just before the first save from this one
//    -i3StudioElsewhere    another device puts a Z in the last square while this one looks away
//    -i3StudioKeep         what this phone kept the last time is still there
//

#if DEBUG
import CrossyDesign
import CrossyStudio
import CrossyStudioAccount
import CrossyStudioUI
import Foundation

@MainActor
final class FixtureStudio {
    static var features: [String] { LaunchFacts.flag("i3Studio") ? ["studio"] : [] }

    static var ports: StudioPorts {
        let server = FixtureStudio()
        // Its puzzles are its own, and go with the app as its account does.
        let folder = URL.applicationSupportDirectory.appending(path: "Studio stand-in")
        if !LaunchFacts.flag("i3StudioKeep") { try? FileManager.default.removeItem(at: folder) }
        return StudioPorts(
            account: { _ in Port(server: server) }, folder: folder, files: { .built(into: .main) },
            stayAwake: { BackgroundTime.ask(for: "studio-send") })
    }

    fileprivate struct Kept {
        var revision = 1
        var document: StudioDocument
        let createdAt = FixtureStudio.now()
        var savedAt = FixtureStudio.now()
        var deletedAt: Int?
        var editions: [PublishedEdition] = []
        var published: [Int: StudioDocument] = [:]
    }
    fileprivate var puzzles: [String: Kept] = [:]
    fileprivate var rooms: [(puzzleId: String, room: Room)] = []
    fileprivate var keys: [UUID: PublishedEdition] = [:]
    fileprivate var clashes = LaunchFacts.flag("i3StudioClash")
    fileprivate var elsewhere = LaunchFacts.flag("i3StudioElsewhere")

    nonisolated fileprivate static func now() -> Int { Int(Date().timeIntervalSince1970 * 1000) }

    init() {
        guard LaunchFacts.flag("i3Studio") else { return }
        // Two puzzles made on another device.
        let samples = StudioSample.all
        for (id, sample) in [("7d0f0a52-54f1-4d0c-9d5e-0b1f3a6c2e11", "pattern-21"), ("7d0f0a52-54f1-4d0c-9d5e-0b1f3a6c2e12", "ready-15")] {
            guard let text = samples.first(where: { $0.id == sample })?.document else { continue }
            guard let json = JSONValue(parsing: Data(text.utf8)), let document = try? StudioDocument.open(json) else { continue }
            puzzles[id] = Kept(document: document)
        }
    }

    /// Another device's copy, changed where this one was.
    fileprivate func change(_ id: String, against mine: StudioDocument) {
        guard clashes, let kept = puzzles[id] else { return }
        let (a, b) = (kept.document.grid.squares, mine.grid.squares)
        guard a.count == b.count, let at = a.indices.first(where: { a[$0].fill != b[$0].fill && b[$0].fill != nil }) else { return }
        clashes = false
        puzzles[id]!.document = kept.document.applying(.fill([at], values: [b[at].fill == "X" ? "Y" : "X"]))
        puzzles[id]!.revision += 1
    }

    @MainActor
    struct Port: AccountPort, PublishingPort {
        let server: FixtureStudio

        /// As long as a good network takes. False: offline.
        private func arrives(_ ms: Int = 350) async -> Bool {
            try? await Task.sleep(for: .milliseconds(ms))
            return !LaunchFacts.flag("i3StudioOffline")
        }

        func list(_ shelf: Shelf) async -> Result<[ListedPuzzle], NoAnswer> {
            guard await arrives() else { return .failure(.offline()) }
            return .success(
                server.puzzles.filter { ($0.value.deletedAt != nil) == (shelf == .deleted) }.map { id, kept in
                    ListedPuzzle(
                        id: id, summary: PuzzleSummary(kept.document), revision: kept.revision,
                        createdAt: kept.createdAt, savedAt: kept.savedAt, deletedAt: kept.deletedAt,
                        isPublished: kept.editions.first.map { $0.withdrawnAt == nil } ?? false)
                })
        }
        func open(_ id: String, known: Int?) async -> AccountAnswer {
            guard await arrives() else { return .none(.offline()) }
            guard var kept = server.puzzles[id] else { return .gone }
            if kept.deletedAt != nil { return .deleted }
            if kept.revision == known {
                guard server.elsewhere else { return .unchanged }
                server.elsewhere = false
                let last = kept.document.grid.squares.count - 1
                kept.document = kept.document.applying(.fill([last], values: ["Z"]))
                kept.revision += 1
                server.puzzles[id] = kept
            }
            return .opened(Held(revision: kept.revision, document: kept.document), savedAt: kept.savedAt, createdAt: kept.createdAt)
        }
        func create(_ id: String, _ document: StudioDocument) async -> AccountAnswer {
            guard await arrives() else { return .none(.offline()) }
            if let kept = server.puzzles[id] {
                return kept.document == document ? .saved(revision: kept.revision) : .changedElsewhere
            }
            server.puzzles[id] = Kept(document: document)
            return .saved(revision: 1)
        }
        func save(_ id: String, _ document: StudioDocument, from: Int, keepPrevious: Bool) async -> AccountAnswer {
            guard await arrives() else { return .none(.offline()) }
            server.change(id, against: document)
            guard let kept = server.puzzles[id] else { return .gone }
            if kept.deletedAt != nil { return .deleted }
            if kept.document == document { return .saved(revision: kept.revision) }
            if kept.revision != from { return .changedElsewhere }
            server.puzzles[id]!.document = document
            server.puzzles[id]!.revision += 1
            server.puzzles[id]!.savedAt = now()
            return .saved(revision: from + 1)
        }
        func remove(_ id: String) async -> AccountAnswer {
            guard await arrives() else { return .none(.offline()) }
            server.puzzles[id]?.deletedAt = now()
            return .removed
        }
        func restore(_ id: String) async -> AccountAnswer {
            guard await arrives() else { return .none(.offline()) }
            server.puzzles[id]?.deletedAt = nil
            return .restored
        }

        func publish(_ id: String, revision: Int, key: UUID) async -> Result<PublishAnswer, NoAnswer> {
            guard await arrives(900) else { return .failure(.offline()) }
            if let made = server.keys[key] { return .success(.published(made, unchanged: false)) }
            guard let kept = server.puzzles[id] else { return .success(.gone) }
            if kept.revision != revision { return .success(.movedOn) }
            guard let print = printOf(kept.document) else { return .success(.notReady) }
            if let latest = kept.editions.first, latest.puzzleId == print, latest.withdrawnAt == nil {
                return .success(.published(latest, unchanged: true))
            }
            let edition = PublishedEdition(
                number: kept.editions.count + 1, puzzleId: print, revision: revision, publishedAt: now(), withdrawnAt: nil)
            server.keys[key] = edition
            server.puzzles[id]!.editions.insert(edition, at: 0)
            server.puzzles[id]!.published[revision] = kept.document
            return .success(.published(edition, unchanged: false))
        }
        func editions(_ id: String) async -> Result<EditionsAnswer, NoAnswer> {
            guard await arrives() else { return .failure(.offline()) }
            return .success(server.puzzles[id].map { .listed($0.editions) } ?? .gone)
        }
        func withdraw(_ id: String, number: Int) async -> Result<WithdrawAnswer, NoAnswer> {
            guard await arrives(700) else { return .failure(.offline()) }
            guard let at = server.puzzles[id]?.editions.firstIndex(where: { $0.number == number }) else { return .success(.gone) }
            let was = server.puzzles[id]!.editions[at]
            let edition = PublishedEdition(
                number: number, puzzleId: was.puzzleId, revision: was.revision, publishedAt: was.publishedAt,
                withdrawnAt: was.withdrawnAt ?? now())
            server.puzzles[id]!.editions[at] = edition
            return .success(.withdrawn(edition))
        }
        func published(_ id: String, revision: Int) async -> Result<StudioDocument?, NoAnswer> {
            guard await arrives() else { return .failure(.offline()) }
            return .success(server.puzzles[id]?.published[revision])
        }
        func startRoom(_ puzzleId: String) async -> Result<Room?, NoAnswer> {
            guard await arrives(900) else { return .failure(.offline()) }
            let room = Room(gameId: "fixture-studio-\(server.rooms.count + 1)", code: "STUDIO0\(server.rooms.count + 1)")
            server.rooms.insert((puzzleId, room), at: 0)
            return .success(room)
        }
        func room(_ puzzleId: String) async -> Result<Room?, NoAnswer> {
            guard await arrives() else { return .failure(.offline()) }
            return .success(server.rooms.first { $0.puzzleId == puzzleId }?.room)
        }
        private func now() -> Int { FixtureStudio.now() }
    }
}
#else
    import CrossyStudioUI

    /// A Release build has no made-up Studio.
    enum FixtureStudio {
        static let features: [String] = []
        static let ports: StudioPorts? = nil
    }
#endif
