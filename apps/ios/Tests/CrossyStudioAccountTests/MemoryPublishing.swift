import CrossyStudio
import Foundation

@testable import CrossyStudioAccount

/// Publishing and rooms on a server that is not there, over the puzzles of a `MemoryAccount`. It keeps the
/// rules of the real one: a key makes one edition however often it is asked, the same puzzle again adds
/// none, and a withdrawn edition is not played.
@MainActor
final class MemoryPublishing {
    private let account: MemoryAccount
    private(set) var editions: [String: [PublishedEdition]] = [:]
    /// What was published, by puzzle and revision.
    private(set) var kept: [String: [Int: StudioDocument]] = [:]
    private(set) var rooms: [(puzzleId: String, room: Room)] = []
    private var keys: [UUID: PublishedEdition] = [:]
    /// Each published puzzle by its content without its title and byline.
    private var library: [String: String] = [:]

    init(_ account: MemoryAccount) { self.account = account }

    func port(_ owner: String, _ carry: @escaping Carry) -> Port {
        Port(server: self, owner: owner, carry: carry)
    }

    @MainActor
    struct Port: PublishingPort {
        let server: MemoryPublishing
        let owner: String
        let carry: Carry

        private func ask<Answer>(
            _ answer: @escaping @MainActor () -> Answer
        ) async -> Result<Answer, NoAnswer> {
            var heard: Answer?
            if let why = await carry({ heard = answer() }) { return .failure(why) }
            return heard.map(Result.success) ?? .failure(.offline())
        }

        func publish(
            _ id: String, revision: Int, key: UUID
        ) async -> Result<PublishAnswer, NoAnswer> {
            await ask { server.publish(id, revision, key, owner) }
        }

        func editions(_ id: String) async -> Result<EditionsAnswer, NoAnswer> {
            await ask {
                guard server.account.puzzles[id]?.owner == owner else { return .gone }
                return .listed(server.editions[id] ?? [])
            }
        }

        func withdraw(_ id: String, number: Int) async -> Result<WithdrawAnswer, NoAnswer> {
            await ask {
                let at = server.editions[id]?.firstIndex { $0.number == number }
                guard let at, let edition = server.editions[id]?[at] else { return .gone }
                let withdrawn = PublishedEdition(
                    number: number, puzzleId: edition.puzzleId, revision: edition.revision,
                    publishedAt: edition.publishedAt,
                    withdrawnAt: edition.withdrawnAt ?? server.account.now())
                server.editions[id]?[at] = withdrawn
                server.account.puzzles[id]?.isPublished = false
                return .withdrawn(withdrawn)
            }
        }

        func published(_ id: String, revision: Int) async -> Result<StudioDocument?, NoAnswer> {
            await ask { server.kept[id]?[revision] }
        }

        func startRoom(_ puzzleId: String) async -> Result<Room?, NoAnswer> {
            await ask {
                let isLive = server.editions.values.contains {
                    $0.first?.puzzleId == puzzleId && $0.first?.withdrawnAt == nil
                }
                guard isLive else { return nil }
                let count = server.rooms.count + 1
                let room = Room(gameId: "g\(count)", code: "CODE\(count)")
                server.rooms.insert((puzzleId, room), at: 0)
                return room
            }
        }

        func room(_ puzzleId: String) async -> Result<Room?, NoAnswer> {
            await ask { server.rooms.first { $0.puzzleId == puzzleId }?.room }
        }
    }

    private func publish(
        _ id: String, _ revision: Int, _ key: UUID, _ owner: String
    ) -> PublishAnswer {
        if let known = keys[key] {
            let now = editions[id]?.first { $0.number == known.number }
            return .published(now ?? known, unchanged: false)
        }
        guard let puzzle = account.puzzles[id], puzzle.owner == owner else { return .gone }
        if puzzle.deletedAt != nil { return .deleted }
        if puzzle.revision != revision { return .movedOn }
        guard printOf(puzzle.document) != nil else { return .notReady }
        let plain = puzzle.document.applying(.setMeta(MetaEdit(title: "Any", byline: "")))
        let content = printOf(plain)!
        let puzzleId = library[content] ?? "z\(library.count + 1)"
        library[content] = puzzleId
        let all = editions[id] ?? []
        if let latest = all.first, latest.puzzleId == puzzleId, latest.withdrawnAt == nil {
            return .published(latest, unchanged: true)
        }
        let edition = PublishedEdition(
            number: all.count + 1, puzzleId: puzzleId, revision: revision,
            publishedAt: account.now(), withdrawnAt: nil)
        editions[id] = [edition] + all
        keys[key] = edition
        kept[id, default: [:]][revision] = puzzle.document
        account.puzzles[id]?.isPublished = true
        return .published(edition, unchanged: false)
    }
}
