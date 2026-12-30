// A maker's puzzles, wherever they are: this phone's storage and their account as one list. Everything is
// read from and written to the phone first. What the account lacks is sent by itself: an open puzzle by its
// own page, the others from here, one after another. The twin of apps/web/src/studio/account/makerPuzzles.ts.
import CrossyStudio

/// A puzzle is in the account and not on this phone, and the account cannot be asked.
public struct AccountUnreachable: Error, Sendable, Equatable {
    public init() {}
}

/// The account holds as many puzzles as it can, so one in its trash cannot come out.
public struct AccountFull: Error, Sendable, Equatable {
    public init() {}
}

public enum OpenResult {
    case open(OpenPuzzle)
    case notFound
    case madeByNewer
    /// It is there and cannot be read. It is left as it is, never deleted or written over.
    case damaged
    /// It is not on this phone, and the account cannot be asked.
    case unreachable
    case failed(StorageFailed)
}

@MainActor
public final class MakerPuzzles {
    /// The account's list is asked for again after this long, when someone looks.
    private static let listAgain = 30_000

    /// Told when the list has something new to say.
    public let changed = Listeners()
    let device: DevicePuzzles
    let clock: StudioClock
    let session: any SessionSource
    private let portOf: (String) -> any AccountPort
    private let merge: Merge
    /// How long after a change on the phone what is not open is sent.
    private let settle: Int

    private struct Seen {
        let account: String
        let kept: [ListedPuzzle]
        let deleted: [ListedPuzzle]
    }
    /// What the account last listed, and for whom.
    private var seen: Seen?
    private var askedAt: Int?
    /// What publishing has said since the account last listed anything.
    private var heard: [String: Bool] = [:]

    private struct Refused {
        /// The phone's revision that was sent. Nil: it was to come out of the account's trash.
        let revision: Int?
        /// The account was full.
        let isFull: Bool
    }
    /// What the account would not take. The same again would be refused again, unless a full account has
    /// room since.
    private var refused: [String: Refused] = [:]
    private var isClosed = false
    /// Counts sign-ins and sign-outs.
    private var turn = 0
    private var stops: [() -> Void] = []

    /// The puzzles that are open. Their pages send them.
    private var pages: [String: OpenPuzzle] = [:]
    /// Puzzles about to be open, or open.
    private var taken: Set<String> = []
    /// The puzzle being sent from here.
    private var sending: (id: String, work: Task<Bool, Never>)?
    private var sendingSync: RunningSync?

    private var timer: StudioClock.Work?
    private var round: Task<Void, Never>?
    /// Asked for while a round was going: another follows, and this says whether to list first.
    private var next: Bool?

    /// `portOf` gives one maker's account. A call made once someone else has signed in answers
    /// `notSignedIn`, so one maker's puzzle never lands in another's account (INV-S10).
    public convenience init(
        database: PuzzleDatabase, session: any SessionSource,
        portOf: @escaping (String) -> any AccountPort, clock: StudioClock = .device
    ) {
        self.init(
            device: DevicePuzzles(database), session: session, portOf: portOf,
            merge: { CrossyStudio.merge(base: $0, mine: $1, theirs: $2) }, clock: clock)
    }

    init(
        device: DevicePuzzles, session: any SessionSource,
        portOf: @escaping (String) -> any AccountPort, merge: @escaping Merge, clock: StudioClock,
        settle: Int = 2_000
    ) {
        self.device = device
        self.session = session
        self.portOf = portOf
        self.merge = merge
        self.clock = clock
        self.settle = settle
        stops = [
            device.changed.add { [weak self] in
                guard let self else { return }
                pages.values.forEach { $0.deviceChanged() }
                changed.tell()
                goSoon()
            },
            session.changed.add { [weak self] in
                guard let self else { return }
                turn += 1
                heard = [:]
                refused = [:]
                sendingSync?.stop()
                pages.values.forEach { $0.refollow() }
                changed.tell()
                goRound(look: true)
            },
        ]
    }

    public func close() {
        isClosed = true
        timer?()
        sendingSync?.stop()
        pages.values.forEach { $0.close() }
        stops.forEach { $0() }
    }

    // MARK: - One maker's account

    /// One maker's account until someone signs in or out. After that nothing is sent for them, from
    /// wherever the asking had got to.
    private struct WhileSignedIn: AccountPort {
        let port: any AccountPort
        let isStill: @MainActor () -> Bool

        func list(_ shelf: Shelf) async -> Result<[ListedPuzzle], NoAnswer> {
            isStill() ? await port.list(shelf) : .failure(.notSignedIn)
        }
        func open(_ id: String, known: Int?) async -> AccountAnswer {
            isStill() ? await port.open(id, known: known) : .none(.notSignedIn)
        }
        func create(_ id: String, _ document: StudioDocument) async -> AccountAnswer {
            isStill() ? await port.create(id, document) : .none(.notSignedIn)
        }
        func save(
            _ id: String, _ document: StudioDocument, from: Int, keepPrevious: Bool
        ) async -> AccountAnswer {
            guard isStill() else { return .none(.notSignedIn) }
            return await port.save(id, document, from: from, keepPrevious: keepPrevious)
        }
        func remove(_ id: String) async -> AccountAnswer {
            isStill() ? await port.remove(id) : .none(.notSignedIn)
        }
        func restore(_ id: String) async -> AccountAnswer {
            isStill() ? await port.restore(id) : .none(.notSignedIn)
        }
    }

    private func signedIn(_ account: String) -> any AccountPort {
        let mine = turn
        return WhileSignedIn(port: portOf(account)) { [weak self] in
            guard let self else { return false }
            return mine == turn && !isClosed && !session.now.isPaused
        }
    }

    /// False: the account did not say.
    @discardableResult
    private func readList(_ account: String, _ port: any AccountPort) async -> Bool {
        askedAt = clock.now()
        let known = heard
        async let keptAnswer = port.list(.kept)
        async let deletedAnswer = port.list(.deleted)
        let (first, second) = await (keptAnswer, deletedAnswer)
        guard !isClosed, session.now.account == account, case .success(let kept) = first,
            case .success(let deleted) = second
        else { return false }
        let before = seen?.kept.count ?? .max
        seen = Seen(account: account, kept: kept, deleted: deleted)
        if kept.count < before { hasRoom() }
        // What was heard while it was asked is later than what it says.
        for (id, isPublished) in known where heard[id] == isPublished { heard[id] = nil }
        let listed = Dictionary((kept + deleted).map { ($0.id, $0.isPublished) }) { a, _ in a }
        for row in (try? await device.ask { try $0.rows() }) ?? [] where row.isOf(account) {
            if let news = row.trashNews(kept: kept, deleted: deleted) {
                try? await device.ask { try $0.accountDeleted(row.id, news != .kept, news) }
            }
            guard let isPublished = listed[row.id], heard[row.id] == nil else { continue }
            if isPublished != row.account?.isPublished { remember(row.id, isPublished) }
        }
        changed.tell()
        return true
    }

    private func remember(_ id: String, _ isPublished: Bool) {
        Task { try? await device.ask { try $0.accountPublished(id, isPublished) } }
    }

    /// Whether people can start a room on a puzzle, heard from publishing it or withdrawing it here.
    func publishedNow(_ id: String, _ isPublished: Bool) {
        heard[id] = isPublished
        // For an app that starts where the account cannot be asked.
        remember(id, isPublished)
        changed.tell()
    }

    /// The account has room for one puzzle more.
    private func hasRoom() {
        let waiting = refused.filter(\.value.isFull)
        for id in waiting.keys { refused[id] = nil }
        if !waiting.isEmpty { goRound() }
    }

    // MARK: - Sending what is not open

    /// False: the account cannot be asked, so there is no point in going on.
    private func send(
        _ row: DevicePuzzle, _ who: MakerSession, _ port: any AccountPort
    ) async -> Bool {
        let id = row.id
        guard let work = row.work(for: who) else { return true }
        if work == .save {
            if let known = refused[id]?.revision, known == row.revision { return true }
            return await save(id)
        }
        let isDeleted = work == .remove
        switch await (isDeleted ? port.remove(id) : port.restore(id)) {
        case .removed, .restored:
            try? await device.ask { try $0.accountDeleted(id, isDeleted) }
            refused[id] = nil
            if isDeleted { hasRoom() }
        case .gone: try? await device.forgetAccount(id)
        // A full account may still take what is typed in the puzzles it has.
        case .refused(let why): refused[id] = Refused(revision: nil, isFull: why == .tooMany)
        default: return false
        }
        return true
    }

    private func save(_ id: String) async -> Bool {
        // Its page sends it.
        if taken.contains(id) { return true }
        let work = Task { await saveUnopened(id) }
        sending = (id, work)
        let goOn = await work.value
        sending = nil
        sendingSync = nil
        return goOn
    }

    private func saveUnopened(_ id: String) async -> Bool {
        // One that cannot be read stays where it is, and opening it says so.
        guard let found = try? await device.ask({ try $0.open(id) }),
            let document = try? StudioDocument.open(found.document)
        else { return true }
        let copy = UnopenedPuzzle(found, document, device)
        guard case .follows(let sync) = await start(id, copy, unlessTaken: true).1 else { return true }
        sendingSync = sync
        await sync.rest()
        sync.stop()
        await sync.finished()
        switch sync.notice.status {
        case .offline, .notSignedIn: return false
        case .refused(let why):
            refused[id] = Refused(revision: copy.revision, isFull: why == .tooMany)
        case .tooNew: refused[id] = Refused(revision: copy.revision, isFull: false)
        default: refused[id] = nil
        }
        return true
    }

    /// Send everything the account lacks, one puzzle at a time.
    private func goAround(look: Bool) async {
        let who = session.now
        guard let account = who.account, !isClosed else { return }
        // One port for the round, so a round that someone signs out of ends there.
        let port = signedIn(account)
        if look { await readList(account, port) }
        // When the phone's storage says no, the next round asks again.
        for row in (try? await device.ask { try $0.rows() }) ?? [] {
            if isClosed { return }
            if await !send(row, who, port) { return }
        }
    }

    private func goRound(look: Bool = false) {
        if isClosed { return }
        timer?()
        if round != nil {
            next = look || next == true
            return
        }
        round = Task {
            await goAround(look: look)
            round = nil
            guard let again = next else { return }
            next = nil
            goRound(look: again)
        }
    }

    private func goSoon() {
        timer?()
        if !isClosed { timer = clock.after(settle) { [weak self] in self?.goRound() } }
    }

    /// A good moment to ask again.
    public func moment(_ moment: Moment) {
        for sync in pages.values.compactMap(\.sync) {
            // A sign-in may work now that did not before.
            let mayWork = moment == .look && sync.notice.status == .notSignedIn
            if moment == .online || mayWork { sync.now() } else { sync.look() }
        }
        if moment != .tick { pages.values.forEach { $0.woken.tell() } }
        goRound(look: moment != .tick)
    }

    /// The app may be about to go: what is on screen is on the phone when this returns, and what the
    /// account lacks is on its way.
    public func leaving() {
        pages.values.forEach { $0.leaving() }
        goRound()
    }

    /// Nothing is on its way to the account, or can be for now. For the time an app is given in the
    /// background.
    public func rest() async {
        for sync in pages.values.compactMap(\.sync) where sync.notice.status == .saving {
            await sync.rest()
        }
        while let round { await round.value }
    }

    // MARK: - One puzzle

    enum Follows {
        case follows(RunningSync)
        /// Nothing is sent, and this is what to say of it. Nil: whoever is here keeps puzzles on this
        /// phone.
        case stands(SyncStatus?)
    }

    private func start(
        _ id: String, _ copy: any WorkingCopy, unlessTaken: Bool = false
    ) async -> (owner: String?, Follows) {
        let known: Ownership?
        do {
            known = try await device.ask { try $0.ownership(id) }
        } catch {
            return (nil, .stands(error is CannotOpen ? .tooNew : nil))
        }
        let who = session.now
        if unlessTaken, taken.contains(id) { return (known?.owner, .stands(nil)) }
        guard let known else { return (nil, .stands(who.keepsIn == nil ? nil : .here)) }
        return (known.owner, follows(known, id, copy, who))
    }

    private func follows(
        _ known: Ownership, _ id: String, _ copy: any WorkingCopy, _ who: MakerSession
    ) -> Follows {
        guard let account = who.account, known.owner == account else { return .stands(nil) }
        if known.isGone { return .stands(.gone) }
        let isNew = known.record.base == nil && known.record.sent == nil
        if isNew, !who.mayStart { return .stands(nil) }
        return .follows(
            RunningSync(
                id, port: signedIn(account), merge: merge, copy: copy, storage: device,
                record: known.record, clock: clock))
    }

    /// Keep the open puzzle in step with the account. One that is not in the account of a maker who keeps
    /// puzzles there says so, and nothing is sent.
    func follow(_ puzzle: OpenPuzzle) async -> (owner: String?, Follows) {
        await start(puzzle.id, puzzle)
    }

    func closed(_ puzzle: OpenPuzzle) {
        guard pages[puzzle.id] === puzzle else { return }
        pages[puzzle.id] = nil
        taken.remove(puzzle.id)
        goRound()
    }

    /// Open a puzzle to edit. Opened again while it is open, the first page closes.
    public func open(_ id: String) async -> OpenResult {
        pages[id]?.close()
        taken.insert(id)
        if sending?.id == id {
            sendingSync?.stop()
            _ = await sending?.work.value
        }
        let result = await read(id)
        guard case .open(let puzzle) = result else {
            taken.remove(id)
            return result
        }
        pages[id]?.close()
        taken.insert(id)
        pages[id] = puzzle
        puzzle.takeUp()
        puzzle.refollow()
        return result
    }

    private func read(_ id: String) async -> OpenResult {
        do {
            guard let stored = try await stored(id) else { return .notFound }
            return .open(OpenPuzzle(stored, try StudioDocument.open(stored.document), self))
        } catch CannotOpen.schemaTooNew {
            return .madeByNewer
        } catch is CannotOpen {
            return .damaged
        } catch is AccountUnreachable {
            return .unreachable
        } catch let why as StorageFailed {
            return .failed(why)
        } catch {
            return .failed(.unavailable)
        }
    }

    private func row(_ id: String) async throws -> DevicePuzzle? {
        try await device.ask { try $0.rows() }.first { $0.id == id }
    }

    /// The puzzle as this phone has it, brought here from the account when only the account does. Nil when
    /// whoever is here has no such puzzle.
    func stored(_ id: String) async throws -> StoredPuzzle? {
        if let row = try await row(id) {
            guard row.isShown(to: session.now) else { return nil }
            return try await device.ask { try $0.open(id) }
        }
        guard let account = session.now.account else { return nil }
        switch await signedIn(account).open(id, known: nil) {
        case .none: throw AccountUnreachable()
        case .tooNew: throw CannotOpen.schemaTooNew
        case .opened(let held, let savedAt, let createdAt):
            return try await device.ask {
                try $0.put(id, owner: account, held, createdAt: createdAt, savedAt: savedAt)
                return try $0.open(id)
            }
        default: return nil
        }
    }

    /// It is deleted, and its maker can still restore it. For a puzzle that `open` does not find.
    public func isDeleted(_ id: String) async throws -> Bool {
        if let row = try await row(id) {
            return row.isShown(to: session.now) && row.deletedAt != nil
        }
        guard let account = session.now.account else { return false }
        switch await signedIn(account).open(id, known: nil) {
        case .none: throw AccountUnreachable()
        case .deleted: return true
        default: return false
        }
    }

    // MARK: - What the list asks

    /// Newest first. The account's part is as it last said, and is asked for again when that is a while
    /// ago.
    public func list(_ which: Shelf) async throws -> [ShownPuzzle] {
        let rows = try await device.ask { try $0.rows() }
        let who = session.now
        let isOld = askedAt.map { clock.now() - $0 > Self.listAgain } ?? true
        if who.account != nil, isOld { goRound(look: true) }
        let there = seen.flatMap { $0.account == who.account ? $0 : nil }
        let listed = (which == .kept ? there?.kept : there?.deleted) ?? []
        return shelf(which, here: rows, there: listed, for: who).map { puzzle in
            var puzzle = puzzle
            puzzle.isPublished = heard[puzzle.id] ?? puzzle.isPublished
            return puzzle
        }
    }

    /// Ask the account for its list now. False: it did not say.
    public func refresh() async -> Bool {
        guard let account = session.now.account else { return false }
        let isHeard = await readList(account, signedIn(account))
        goRound()
        return isHeard
    }

    /// Puzzles go to an account by themselves, for whoever is here now.
    public var isKeeping: Bool { session.now.keepsIn != nil }

    /// The new puzzle's id. `copyOf`: the puzzle it was made from, whose owner it keeps: a copy holds
    /// someone's work as much as the puzzle did.
    public func create(_ document: StudioDocument, copyOf: String? = nil) async throws -> String {
        var owner: String?
        if let copyOf { owner = try await device.ask { try $0.ownership(copyOf)?.owner } }
        // Asked after the wait: someone else may have signed in during it (INV-S10).
        let to = owner ?? session.now.keepsIn
        return try await device.ask { try $0.create(document, owner: to) }
    }

    /// To recently deleted, for 30 days.
    public func remove(_ id: String) async throws {
        if try await row(id) == nil { return try await inAccount(id) { await $0.remove(id) } }
        pages[id]?.close()
        try await device.ask { try $0.remove(id) }
        goRound()
    }

    public func restore(_ id: String) async throws {
        if try await row(id) == nil { return try await inAccount(id) { await $0.restore(id) } }
        try await device.ask { try $0.restore(id) }
        goRound()
    }

    /// Do it to a puzzle that is in the account and not on this phone.
    private func inAccount(
        _ id: String, _ work: (any AccountPort) async -> AccountAnswer
    ) async throws {
        guard let account = session.now.account else { return }
        let port = signedIn(account)
        switch await work(port) {
        case .none: throw AccountUnreachable()
        case .refused: throw AccountFull()
        default: break
        }
        await readList(account, port)
    }

    /// Put a puzzle that is on this phone only in the account too.
    public func saveToAccount(_ id: String) async throws {
        guard let account = session.now.keepsIn else { return }
        try await device.ask { try $0.give(id, to: account) }
        refused[id] = nil
        goRound()
    }
}

/// A puzzle being sent that nobody has open.
@MainActor
private final class UnopenedPuzzle: WorkingCopy {
    private let id: String
    private let device: DevicePuzzles
    private(set) var document: StudioDocument
    private var kept: StudioDocument
    private(set) var revision: Int

    init(_ stored: StoredPuzzle, _ document: StudioDocument, _ device: DevicePuzzles) {
        id = stored.id
        revision = stored.revision
        self.device = device
        self.document = document
        kept = document
    }

    func show(_ document: StudioDocument) { self.document = document }

    func store() async -> Int? {
        if document == kept { return revision }
        let (id, saving, from) = (id, document, revision)
        // What came from another device ends the undo steps, as it does in an open puzzle.
        let result = try? await device.ask { $0.save(id, saving, from: from, history: "") }
        guard case .saved(let saved, _)? = result else { return nil }
        revision = saved
        kept = saving
        return saved
    }
}
