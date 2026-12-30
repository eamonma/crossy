// One maker's puzzles in their account, and publishing them, over the Studio's routes (PROTOCOL.md section
// 12c) and the rooms of section 12. Everything heard is said again in the Studio's own terms: this and
// StudioRoutes.swift are the only files that know a route or a code of the Studio's. The twin of httpAccount.ts,
// httpPublishing.ts and http.ts in apps/web/src/studio/account.
//
// Nothing here logs, and what went wrong is said without what was sent (INV-S11).
import CrossyProtocol
import CrossyStudio
import CrossyStudioAccount
import Foundation

@available(macOS 12.0, iOS 15.0, tvOS 15.0, watchOS 8.0, *)
public struct StudioAccountHTTP: AccountPort, PublishingPort {
    private static let page = 100
    /// An answer that has not come by now is not waited for. The call may have landed all the same.
    private static let longestWait = 30_000

    private let account: String
    private let signedIn: @MainActor @Sendable () -> String?
    private let client: CrossyAPIClient
    private let wait: Int

    /// For one maker. `signedIn` is who is signed in at that moment.
    public init(
        account: String, baseURL: URL, tokens: any BearerTokenProviding,
        signedIn: @escaping @MainActor @Sendable () -> String?, session: URLSession = .shared
    ) {
        self.init(
            account: account, baseURL: baseURL, tokens: tokens, signedIn: signedIn,
            session: session, wait: Self.longestWait)
    }

    init(
        account: String, baseURL: URL, tokens: any BearerTokenProviding,
        signedIn: @escaping @MainActor @Sendable () -> String?, session: URLSession, wait: Int
    ) {
        self.account = account
        self.signedIn = signedIn
        self.wait = wait
        let mine = TokensOf(account: account, tokens: tokens, signedIn: signedIn)
        client = CrossyAPIClient(baseURL: baseURL, tokenProvider: mine, session: session)
    }

    /// The token of this maker or none: the session may change while a token is being fetched (INV-S10).
    private struct TokensOf: BearerTokenProviding {
        let account: String
        let tokens: any BearerTokenProviding
        let signedIn: @MainActor @Sendable () -> String?

        func currentToken() async throws -> String { try await mine(tokens.currentToken()) }
        func refreshedToken() async throws -> String { try await mine(tokens.refreshedToken()) }

        private func mine(_ token: String) async throws -> String {
            guard await signedIn() == account else { throw SignedOutError() }
            return token
        }
    }

    // MARK: - Asking

    /// What a call that did not work means, whatever was asked.
    private enum No {
        case none(NoAnswer)
        /// Too many calls. It can say for how long, in milliseconds.
        case slowDown(Int?)
        case deleted
        case gone
        case refused(StudioErrorCode)
        /// No code of the Studio's. A 404 is a route that is not there, or not there for this maker.
        case other(status: Int?, code: String?)
    }

    private struct TooSlow: Error {}

    private func ask<Answer: Sendable>(
        _ call: @escaping @Sendable (CrossyAPIClient) async throws -> Answer
    ) async -> Result<Answer, Said> {
        guard signedIn() == account else { return .failure(Said(.none(.notSignedIn))) }
        do {
            let answer = try await withThrowingTaskGroup(of: Answer.self) { group in
                group.addTask { try await call(client) }
                group.addTask {
                    try await Task.sleep(nanoseconds: UInt64(wait) * 1_000_000)
                    throw TooSlow()
                }
                defer { group.cancelAll() }
                return try await group.next()!
            }
            return .success(answer)
        } catch {
            guard signedIn() == account else { return .failure(Said(.none(.notSignedIn))) }
            return .failure(Said(Self.why(error)))
        }
    }

    private struct Said: Error {
        let no: No
        init(_ no: No) { self.no = no }

        /// When nothing this caller knows how to say: ask again later.
        var noAnswer: NoAnswer {
            switch no {
            case .none(let why): return why
            case .slowDown(let after): return .offline(retryAfter: after)
            default: return .offline()
            }
        }
    }

    private static func why(_ error: any Error) -> No {
        if let refusal = error as? StudioRefusal {
            switch refusal.code {
            case .puzzleDeleted: return .deleted
            case .puzzleNotFound: return .gone
            default: return .refused(refusal.code)
            }
        }
        switch error as? CrossyAPIError {
        case .tokenUnavailable(let why)? where why is SignedOutError: return .none(.notSignedIn)
        case .rateLimited(let after, _)?:
            return .slowDown(after.map { Int($0 * 1000) })
        case .api(_, let said)? where said.code == .fullAccountRequired: return .none(.notSignedIn)
        case .api(let status, let said)?: return other(status, said.error)
        case .invalidResponse(let status?)?: return other(status, nil)
        default: return .none(.offline())
        }
    }

    private static func other(_ status: Int, _ code: String?) -> No {
        if status == 401 { return .none(.notSignedIn) }
        if status == 429 { return .slowDown(nil) }
        if status >= 500 { return .none(.offline()) }
        return .other(status: status, code: code)
    }

    // MARK: - The maker's puzzles

    public func list(_ shelf: Shelf) async -> Result<[ListedPuzzle], NoAnswer> {
        var puzzles: [ListedPuzzle] = []
        var cursor: String?
        repeat {
            let from = cursor
            let answer = await ask {
                try await $0.studioPuzzles(
                    trash: shelf == .deleted, limit: Self.page, cursor: from)
            }
            switch answer {
            case .failure(let said): return .failure(said.noAnswer)
            case .success(let page):
                puzzles += page.puzzles.map(ListedPuzzle.init)
                cursor = page.next
            }
        } while cursor != nil
        return .success(puzzles)
    }

    public func open(_ id: String, known: Int?) async -> AccountAnswer {
        switch await ask({ try await $0.openStudioPuzzle(id, known: known) }) {
        case .success(.unchanged): return .unchanged
        case .success(.opened(let opened)):
            do {
                let document = try StudioDocument.open(opened.document)
                return .opened(
                    Held(revision: opened.revision, document: document),
                    savedAt: milliseconds(opened.updatedAt),
                    createdAt: milliseconds(opened.createdAt))
            } catch CannotOpen.schemaTooNew {
                return .tooNew
            } catch {
                return .none(.offline())
            }
        case .failure(let said):
            switch said.no {
            case .deleted: return .deleted
            case .gone: return .gone
            default: return .none(said.noAnswer)
            }
        }
    }

    public func create(_ id: String, _ document: StudioDocument) async -> AccountAnswer {
        // A maker without the feature hears what an unknown route says.
        saved(
            await ask { try await $0.createStudioPuzzle(id, document) }, unknown: .refused(.other))
    }

    public func save(
        _ id: String, _ document: StudioDocument, from: Int, keepPrevious: Bool
    ) async -> AccountAnswer {
        // An API older than this app has no such route. The puzzle is not gone.
        let answer = await ask {
            try await $0.saveStudioPuzzle(id, document, from: from, keepingPrevious: keepPrevious)
        }
        return saved(answer, unknown: .none(.offline()))
    }

    private func saved(
        _ answer: Result<PuzzleSaved, Said>, unknown: AccountAnswer
    ) -> AccountAnswer {
        let said: Said
        switch answer {
        case .success(let saved): return .saved(revision: saved.revision)
        case .failure(let failed): said = failed
        }
        switch said.no {
        case .none, .slowDown: return .none(said.noAnswer)
        case .deleted: return .deleted
        case .gone: return .gone
        case .other(status: 404, _): return unknown
        case .other: return .refused(.other)
        case .refused(.revisionMismatch): return .changedElsewhere
        case .refused(.schemaTooOld), .refused(.schemaUnknown): return .tooNew
        case .refused(.documentTooLarge): return .refused(.tooLarge)
        case .refused(.limitReached): return .refused(.tooMany)
        case .refused: return .refused(.other)
        }
    }

    public func remove(_ id: String) async -> AccountAnswer {
        moved(await ask { try await $0.deleteStudioPuzzle(id) }, .removed)
    }

    public func restore(_ id: String) async -> AccountAnswer {
        moved(await ask { _ = try await $0.undeleteStudioPuzzle(id) }, .restored)
    }

    private func moved(_ answer: Result<Void, Said>, _ done: AccountAnswer) -> AccountAnswer {
        guard case .failure(let said) = answer else { return done }
        switch said.no {
        case .gone: return .gone
        // An account that is full takes nothing out of its trash.
        case .refused(.limitReached): return .refused(.tooMany)
        default: return .none(said.noAnswer)
        }
    }

    // MARK: - Publishing

    public func publish(
        _ id: String, revision: Int, key: UUID
    ) async -> Result<PublishAnswer, NoAnswer> {
        let answer = await ask {
            try await $0.publishStudioPuzzle(id, revision: revision, key: key)
        }
        switch answer {
        case .success(let made):
            return .success(.published(PublishedEdition(made.edition), unchanged: made.unchanged))
        case .failure(let said):
            switch said.no {
            case .slowDown: return .success(.tooOften)
            case .deleted: return .success(.deleted)
            case .gone: return .success(.gone)
            case .refused(.revisionMismatch): return .success(.movedOn)
            case .refused(.notPublishable): return .success(.notReady)
            case .refused(.schemaTooOld), .refused(.schemaUnknown): return .success(.tooNew)
            // What the feature's guard says.
            case .other(status: 404, _): return .success(.notAllowed)
            default: return .failure(said.noAnswer)
            }
        }
    }

    public func editions(_ id: String) async -> Result<EditionsAnswer, NoAnswer> {
        switch await ask({ try await $0.studioEditions(id) }) {
        case .success(let editions):
            return .success(.listed(editions.map(PublishedEdition.init)))
        case .failure(let said):
            switch said.no {
            case .deleted: return .success(.deleted)
            case .gone: return .success(.gone)
            default: return .failure(said.noAnswer)
            }
        }
    }

    public func withdraw(
        _ id: String, number: Int
    ) async -> Result<WithdrawAnswer, NoAnswer> {
        switch await ask({ try await $0.withdrawStudioEdition(id, number: number) }) {
        case .success(let edition): return .success(.withdrawn(PublishedEdition(edition)))
        case .failure(let said):
            switch said.no {
            case .deleted: return .success(.deleted)
            case .gone, .refused(.editionNotFound): return .success(.gone)
            default: return .failure(said.noAnswer)
            }
        }
    }

    public func published(
        _ id: String, revision: Int
    ) async -> Result<StudioDocument?, NoAnswer> {
        var cursor: String?
        repeat {
            let from = cursor
            switch await ask({ try await $0.studioVersions(id, cursor: from) }) {
            case .failure(let said): return none(said)
            case .success(let page):
                let kept = page.versions.first { $0.kind == .edition && $0.revision == revision }
                if let kept { return await version(id, kept.id) }
                cursor = page.next
            }
        } while cursor != nil
        return .success(nil)
    }

    private func version(_ id: String, _ version: String) async -> Result<StudioDocument?, NoAnswer> {
        switch await ask({ try await $0.openStudioVersion(id, version) }) {
        case .success(let opened): return .success(try? StudioDocument.open(opened.document))
        case .failure(let said): return none(said)
        }
    }

    private func none(_ said: Said) -> Result<StudioDocument?, NoAnswer> {
        switch said.no {
        case .deleted, .gone, .refused(.versionNotFound): return .success(nil)
        default: return .failure(said.noAnswer)
        }
    }

    // MARK: - Rooms

    public func startRoom(_ puzzleId: String) async -> Result<Room?, NoAnswer> {
        switch await ask({ try await $0.createGame(CreateGameRequest(puzzleId: puzzleId)) }) {
        case .success(let game): return .success(Room(gameId: game.gameId, code: game.inviteCode))
        case .failure(let said): return noRoom(said)
        }
    }

    public func room(_ puzzleId: String) async -> Result<Room?, NoAnswer> {
        switch await ask({ try await $0.listGames(limit: Self.page) }) {
        case .failure(let said): return noRoom(said)
        case .success(let page):
            let going = page.rows.filter {
                $0.puzzle.puzzleId == puzzleId && $0.createdBy == account
                    && $0.completedAt == nil && $0.abandonedAt == nil
            }
            let newest = going.max { milliseconds($0.createdAt) < milliseconds($1.createdAt) }
            return .success(
                newest.flatMap { game in
                    game.inviteCode.map { Room(gameId: game.gameId, code: $0) }
                })
        }
    }

    private func noRoom(_ said: Said) -> Result<Room?, NoAnswer> {
        if case .other(_, "PUZZLE_NOT_FOUND") = said.no { return .success(nil) }
        return .failure(said.noAnswer)
    }
}

// MARK: - Reading

/// An ISO 8601 time. One that does not read is as old as can be.
@available(macOS 12.0, iOS 15.0, tvOS 15.0, watchOS 8.0, *)
private func milliseconds(_ time: String) -> Int {
    let precise = Date.ISO8601FormatStyle(includingFractionalSeconds: true)
    let date = (try? precise.parse(time)) ?? (try? Date.ISO8601FormatStyle().parse(time))
    return Int(((date?.timeIntervalSince1970 ?? 0) * 1000).rounded())
}

@available(macOS 12.0, iOS 15.0, tvOS 15.0, watchOS 8.0, *)
extension ListedPuzzle {
    /// The picture's rows are read into squares: `#` black, `_` void, `o` filled.
    fileprivate init(_ puzzle: AccountPuzzle) {
        let squares = Array(puzzle.picture.joined())
        self.init(
            id: puzzle.id,
            summary: PuzzleSummary(
                title: puzzle.title.trimmingCharacters(in: .whitespacesAndNewlines),
                rows: puzzle.rows, cols: puzzle.cols,
                blocks: squares.indices.filter { squares[$0] == "#" || squares[$0] == "_" },
                filled: squares.indices.filter { squares[$0] == "o" },
                openSquares: puzzle.progress.squares),
            revision: puzzle.revision, createdAt: milliseconds(puzzle.createdAt),
            savedAt: milliseconds(puzzle.updatedAt),
            deletedAt: puzzle.deletedAt.map(milliseconds), isPublished: puzzle.published)
    }
}

@available(macOS 12.0, iOS 15.0, tvOS 15.0, watchOS 8.0, *)
extension PublishedEdition {
    fileprivate init(_ edition: Edition) {
        self.init(
            number: edition.number, puzzleId: edition.puzzleId, revision: edition.revision,
            publishedAt: milliseconds(edition.publishedAt),
            withdrawnAt: edition.withdrawnAt.map(milliseconds))
    }
}
