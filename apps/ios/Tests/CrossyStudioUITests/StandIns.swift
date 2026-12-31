import CrossyStudio
import CrossyStudioAccount
import CrossyStudioDesk
import Foundation

@testable import CrossyStudioUI

/// Accounts with no server. It keeps the rules the real one keeps: a save names the revision it replaces,
/// one press of Publish makes one edition, and a room is started on an edition people can solve.
@MainActor
final class StandInServer {
    struct Kept {
        let owner: String
        var revision: Int
        var document: StudioDocument
        var isDeleted = false
        var editions: [PublishedEdition] = []
    }
    var puzzles: [String: Kept] = [:]
    var rooms: [(gameId: String, puzzleId: String, by: String)] = []
    /// Presses of Publish that were answered.
    var presses: Set<UUID> = []
    var isOnline = true
    /// Calls wait here until they are let through. Nil: none waits.
    var waiting: [CheckedContinuation<Void, Never>]?

    func letGo() {
        let calls = waiting ?? []
        waiting = nil
        calls.forEach { $0.resume() }
    }
    func port(_ owner: String) -> Port { Port(server: self, owner: owner) }

    @MainActor
    struct Port: AccountPort, PublishingPort {
        let server: StandInServer
        let owner: String

        private func arrives() async -> Bool {
            if server.waiting != nil { await withCheckedContinuation { server.waiting!.append($0) } }
            await Task.yield()
            return server.isOnline
        }
        private func mine(_ id: String) -> Kept? { server.puzzles[id].flatMap { $0.owner == owner ? $0 : nil } }

        func list(_ shelf: Shelf) async -> Result<[ListedPuzzle], NoAnswer> {
            guard await arrives() else { return .failure(.offline()) }
            let rows = server.puzzles.filter { $0.value.owner == owner && $0.value.isDeleted == (shelf == .deleted) }
            return .success(
                rows.map { id, kept in
                    ListedPuzzle(
                        id: id, summary: PuzzleSummary(kept.document), revision: kept.revision, createdAt: 0,
                        savedAt: kept.revision, deletedAt: kept.isDeleted ? 1 : nil,
                        isPublished: kept.editions.first.map { $0.withdrawnAt == nil } ?? false)
                })
        }
        func open(_ id: String, known: Int?) async -> AccountAnswer {
            guard await arrives() else { return .none(.offline()) }
            guard let kept = mine(id) else { return .gone }
            if kept.isDeleted { return .deleted }
            if kept.revision == known { return .unchanged }
            return .opened(Held(revision: kept.revision, document: kept.document), savedAt: 0, createdAt: 0)
        }
        func create(_ id: String, _ document: StudioDocument) async -> AccountAnswer {
            guard await arrives() else { return .none(.offline()) }
            server.puzzles[id] = Kept(owner: owner, revision: 1, document: document)
            return .saved(revision: 1)
        }
        func save(_ id: String, _ document: StudioDocument, from: Int, keepPrevious: Bool) async -> AccountAnswer {
            guard await arrives() else { return .none(.offline()) }
            guard var kept = mine(id) else { return .gone }
            if kept.document == document { return .saved(revision: kept.revision) }
            guard kept.revision == from else { return .changedElsewhere }
            kept.revision += 1
            kept.document = document
            server.puzzles[id] = kept
            return .saved(revision: kept.revision)
        }
        func remove(_ id: String) async -> AccountAnswer {
            guard await arrives() else { return .none(.offline()) }
            server.puzzles[id]?.isDeleted = true
            return .removed
        }
        func restore(_ id: String) async -> AccountAnswer {
            guard await arrives() else { return .none(.offline()) }
            server.puzzles[id]?.isDeleted = false
            return .restored
        }

        func publish(_ id: String, revision: Int, key: UUID) async -> Result<PublishAnswer, NoAnswer> {
            guard await arrives() else { return .failure(.offline()) }
            guard let kept = mine(id) else { return .success(.gone) }
            guard kept.revision == revision else { return .success(.movedOn) }
            guard printOf(kept.document) != nil else { return .success(.notReady) }
            let number = kept.editions.count + 1
            let edition = PublishedEdition(
                number: number, puzzleId: "puzzle-\(number)", revision: revision, publishedAt: 0, withdrawnAt: nil)
            server.presses.insert(key)
            server.puzzles[id]?.editions.insert(edition, at: 0)
            return .success(.published(edition, unchanged: false))
        }
        func editions(_ id: String) async -> Result<EditionsAnswer, NoAnswer> {
            guard await arrives() else { return .failure(.offline()) }
            return .success(mine(id).map { .listed($0.editions) } ?? .gone)
        }
        func withdraw(_ id: String, number: Int) async -> Result<WithdrawAnswer, NoAnswer> { .success(.gone) }
        func published(_ id: String, revision: Int) async -> Result<StudioDocument?, NoAnswer> {
            guard await arrives() else { return .failure(.offline()) }
            return .success(mine(id)?.document)
        }
        func startRoom(_ puzzleId: String) async -> Result<Room?, NoAnswer> {
            guard await arrives() else { return .failure(.offline()) }
            guard server.puzzles.values.contains(where: { $0.editions.first?.puzzleId == puzzleId }) else { return .success(nil) }
            let gameId = "game-\(server.rooms.count + 1)"
            server.rooms.append((gameId, puzzleId, owner))
            return .success(Room(gameId: gameId, code: "ABCDEFGH"))
        }
        func room(_ puzzleId: String) async -> Result<Room?, NoAnswer> {
            guard await arrives() else { return .failure(.offline()) }
            let found = server.rooms.last { $0.puzzleId == puzzleId && $0.by == owner }
            return .success(found.map { Room(gameId: $0.gameId, code: "ABCDEFGH") })
        }
    }
}

/// A phone with somebody signed in, and its way into the Studio.
@MainActor
final class StandInPhone {
    var signedIn: String?
    let server: StandInServer
    let store: UserDefaults
    let folder = FileManager.default.temporaryDirectory.appending(path: "studio-ui-\(UUID().uuidString)")
    private let suite = "studio-ui-\(UUID().uuidString)"
    /// Times the app asked to stay awake, and how many are over.
    private(set) var awake = (asked: 0, over: 0)
    /// Times the Studio's files were read.
    private(set) var reads = 0
    private var made: StudioDoor?

    init(_ signedIn: String? = "me", server: StandInServer = StandInServer()) {
        self.signedIn = signedIn
        self.server = server
        store = UserDefaults(suiteName: suite)!
    }
    deinit {
        try? FileManager.default.removeItem(at: folder)
        UserDefaults.standard.removePersistentDomain(forName: suite)
    }

    var door: StudioDoor {
        if made == nil { restart() }
        return made!
    }
    /// The app is closed and opened again.
    func restart() {
        let ports = StudioPorts(
            account: { [server] in server.port($0) }, folder: folder,
            files: { [weak self] in
                self?.reads += 1
                return (try? ProgramHere.files()) ?? StudioFiles(program: "", words: { nil }, definitions: { _ in nil })
            },
            stayAwake: { [weak self] in
                self?.awake.asked += 1
                return { self?.awake.over += 1 }
            })
        made = StudioDoor(ports: ports, signedIn: { [weak self] in self?.signedIn }, store: store)
    }
    func signOut() {
        signedIn = nil
        door.forget()
    }
    /// Signed in, and `GET /me` has answered.
    func signIn(_ account: String, features: [String] = ["studio"], isGuest: Bool = false) {
        signedIn = account
        door.account(account, features: features, isGuest: isGuest)
    }
}

/// A 3 by 3 that could be published: every letter, a clue for every entry and a title.
func ready(title: String = "Pets") -> StudioDocument {
    let rows = ["CAT", "ORE", "WED"]
    let new = NewPuzzle(rows: 3, cols: 3, preset: .custom, symmetry: Symmetry.none, title: title)
    let filled = StudioDocument.create(new).applying(.fill(Array(0..<9), values: rows.joined().map { String($0) }))
    return ["CAT", "ORE", "WED", "COW", "ARE", "TED"].reduce(filled) { document, answer in
        let clue = NewClue(id: answer, parts: [.text("clue for \(answer)")], source: .maker)
        return document.applying(.addClue(Letters(answer), clue)).applying(.acceptClue(Letters(answer), id: answer))
    }
}

/// Wait for something that happens by itself.
@MainActor
func until(_ seconds: Double = 5, _ isSo: () -> Bool) async -> Bool {
    let from = Date()
    while !isSo() {
        if Date().timeIntervalSince(from) > seconds { return false }
        try? await Task.sleep(for: .milliseconds(5))
    }
    return true
}

/// The Studio's program as this checkout has it, built once for a run of tests, no word list, and
/// definitions that know no word.
enum ProgramHere {
    struct NotBuilt: Error {}
    static let checkout = (0..<5).reduce(URL(fileURLWithPath: #filePath)) { url, _ in url.deletingLastPathComponent() }

    static func files() throws -> StudioFiles {
        let index = Data(#"{"complete":true,"words":0,"shards":{}}"#.utf8)
        return StudioFiles(
            program: try built.get(), words: { nil }, definitions: { $0 == "index.json" ? index : nil })
    }
    private static let built = Result { () throws -> String in
        let to = FileManager.default.temporaryDirectory.appending(path: "studio-ui-\(UUID().uuidString).js")
        defer { try? FileManager.default.removeItem(at: to) }
        let run = Process()
        run.executableURL = URL(filePath: "/usr/bin/env")
        run.arguments = ["pnpm", "--filter", "@crossy/studio-desk", "bundle", to.path]
        run.currentDirectoryURL = checkout
        run.standardOutput = Pipe()
        try run.run()
        run.waitUntilExit()
        guard run.terminationStatus == 0 else { throw NotBuilt() }
        return try String(contentsOf: to, encoding: .utf8)
    }
}
