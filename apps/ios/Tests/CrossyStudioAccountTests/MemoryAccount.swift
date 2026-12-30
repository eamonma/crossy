import CrossyStudio

@testable import CrossyStudioAccount

/// How a call gets there and back. `deliver` may run late, twice, or never. Nil is an answer that never
/// came.
typealias Carry = @MainActor (_ deliver: @escaping @MainActor () -> Void) async -> NoAnswer?

/// The accounts of a server that is not there. It keeps the rules the real one keeps: a save names the
/// revision it replaces, the same document again is already saved, and a puzzle in the trash takes no save.
@MainActor
final class MemoryAccount {
    struct Kept {
        let owner: String
        var revision: Int
        var document: StudioDocument
        var createdAt: Int
        var savedAt: Int
        var deletedAt: Int?
        var isPublished = false
        /// Documents a clash replaced.
        var versions: [StudioDocument] = []
    }

    var puzzles: [String: Kept] = [:]
    /// Why it takes no puzzle more. What is there can still be saved.
    var refusal: Refusal?
    /// Every puzzle it was asked to take, in order.
    private(set) var offered: [String] = []
    let now: () -> Int

    init(now: @escaping () -> Int) { self.now = now }

    func port(_ owner: String, _ carry: @escaping Carry = { deliver in
        deliver()
        return nil
    }) -> Port {
        Port(account: self, owner: owner, carry: carry)
    }

    @MainActor
    struct Port: AccountPort {
        let account: MemoryAccount
        let owner: String
        let carry: Carry

        private func ask(
            _ answer: @escaping @MainActor () -> AccountAnswer
        ) async -> AccountAnswer {
            var heard: AccountAnswer?
            if let why = await carry({ heard = answer() }) { return .none(why) }
            return heard ?? .none(.offline())
        }

        /// Do it to a puzzle of this maker's.
        private func with(
            _ id: String, _ work: @escaping @MainActor (inout Kept) -> AccountAnswer
        ) async -> AccountAnswer {
            await ask {
                guard var kept = account.puzzles[id], kept.owner == owner else { return .gone }
                let answer = work(&kept)
                account.puzzles[id] = kept
                return answer
            }
        }

        func list(_ shelf: Shelf) async -> Result<[ListedPuzzle], NoAnswer> {
            var rows: [ListedPuzzle] = []
            let why = await carry {
                rows = account.puzzles.compactMap { id, kept in
                    guard kept.owner == owner, (kept.deletedAt != nil) == (shelf == .deleted)
                    else { return nil }
                    return ListedPuzzle(
                        id: id, summary: PuzzleSummary(kept.document), revision: kept.revision,
                        createdAt: kept.createdAt, savedAt: kept.savedAt, deletedAt: kept.deletedAt,
                        isPublished: kept.isPublished)
                }
            }
            return why.map(Result.failure) ?? .success(rows)
        }

        func open(_ id: String, known: Int?) async -> AccountAnswer {
            await with(id) { kept in
                if kept.deletedAt != nil { return .deleted }
                if kept.revision == known { return .unchanged }
                return .opened(
                    Held(revision: kept.revision, document: kept.document), savedAt: kept.savedAt,
                    createdAt: kept.createdAt)
            }
        }

        func create(_ id: String, _ document: StudioDocument) async -> AccountAnswer {
            await ask {
                guard let kept = account.puzzles[id] else {
                    account.offered.append(id)
                    if let refusal = account.refusal { return .refused(refusal) }
                    let now = account.now()
                    account.puzzles[id] = Kept(
                        owner: owner, revision: 1, document: document, createdAt: now, savedAt: now)
                    return .saved(revision: 1)
                }
                if kept.owner != owner { return .refused(.other) }
                if kept.deletedAt != nil { return .deleted }
                return kept.document == document
                    ? .saved(revision: kept.revision) : .changedElsewhere
            }
        }

        func save(
            _ id: String, _ document: StudioDocument, from: Int, keepPrevious: Bool
        ) async -> AccountAnswer {
            await with(id) { kept in
                if kept.deletedAt != nil { return .deleted }
                if kept.document == document { return .saved(revision: kept.revision) }
                if kept.revision != from { return .changedElsewhere }
                if keepPrevious { kept.versions.append(kept.document) }
                kept.document = document
                kept.revision += 1
                kept.savedAt = account.now()
                return .saved(revision: kept.revision)
            }
        }

        func remove(_ id: String) async -> AccountAnswer {
            await with(id) { kept in
                kept.deletedAt = kept.deletedAt ?? account.now()
                return .removed
            }
        }

        func restore(_ id: String) async -> AccountAnswer {
            await with(id) { kept in
                if kept.deletedAt != nil, let refusal = account.refusal { return .refused(refusal) }
                kept.deletedAt = nil
                return .restored
            }
        }
    }
}
