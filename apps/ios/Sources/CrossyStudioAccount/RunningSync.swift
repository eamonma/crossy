// Does what `SyncState` decides, for one puzzle, for as long as it is open here or being sent: a timer,
// one call to the account at a time, and what is remembered written down before each call. The twin of
// apps/web/src/studio/account/runSync.ts.
import CrossyStudio

/// The puzzle as it is on this phone now.
@MainActor
protocol WorkingCopy: AnyObject {
    var document: StudioDocument { get }
    /// Take a document with changes from another device in it.
    func show(_ document: StudioDocument)
    /// Put `document` on the phone. Its revision there, or nil when that failed.
    func store() async -> Int?
}

/// What syncing writes down.
@MainActor
protocol SyncStorage: AnyObject {
    /// Remember where the puzzle stands. Refused (false) when the phone's copy is no longer at `at`.
    func keep(_ id: String, at: Int, _ record: SyncRecord, allSaved: Bool) async throws -> Bool
    /// The account no longer has the puzzle. It keeps its owner.
    func forgetAccount(_ id: String) async throws
}

@MainActor
final class RunningSync {
    let changed = Listeners()
    private(set) var notice: SyncNotice

    private let id: String
    private let port: any AccountPort
    private let merge: Merge
    private let copy: any WorkingCopy
    private let storage: any SyncStorage
    private let clock: StudioClock
    private var state: SyncState
    private var isStopped = false
    private var cancel: StudioClock.Work?
    private var resting: [CheckedContinuation<Void, Never>] = []
    /// What is written down, in order. A call waits for what comes before it.
    private let written = InOrder()

    init(
        _ id: String, port: any AccountPort, merge: @escaping Merge, copy: any WorkingCopy,
        storage: any SyncStorage, record: SyncRecord, clock: StudioClock
    ) {
        self.id = id
        self.port = port
        self.merge = merge
        self.copy = copy
        self.storage = storage
        self.clock = clock
        state = SyncState(record, copy.document, now: clock.now())
        notice = Self.notice(state, clashes: 0)
        // Nothing to send may be news to the phone: undo steps saved alone look like a change to it.
        if state.isAllSaved { written.add { [self] in await writeDown() } }
        plan()
    }

    // MARK: What the open puzzle asks

    /// The maker changed the document.
    func edited() { put(.edited(copy.document)) }
    /// See whether another device changed the puzzle.
    func look() { put(.look) }
    /// Send now, and forget any wait after a failure.
    func now() { put(.now) }
    /// Bring a puzzle deleted elsewhere back, with what is here.
    func restore() { put(.restore) }

    /// Returns when nothing more will happen by itself, and what is remembered is written down.
    func rest() async {
        if isStopped { return }
        await withCheckedContinuation { continuation in
            resting.append(continuation)
            plan()
        }
    }

    func stop() {
        if isStopped { return }
        isStopped = true
        cancel?()
        let done = resting
        resting = []
        done.forEach { $0.resume() }
    }

    /// After `stop`: nothing of it is still being written.
    func finished() async { await written.done() }

    // MARK: Doing it

    /// The phone's copy first, then what is remembered of the account's: a base that is ahead of the copy
    /// beside it would read as the maker having deleted the difference.
    private func writeDown() async {
        for _ in 0..<3 where !isStopped {
            let at = await copy.store()
            // The phone is full. What it remembers is then older, which costs a needless merge at worst;
            // the account can still take the document.
            guard let at, !isStopped, copy.document == state.working else { return }
            let kept = try? await storage.keep(id, at: at, state.record, allSaved: state.isAllSaved)
            if kept ?? true { return }
        }
    }

    private func call(_ what: Call) async {
        let answer: AccountAnswer
        switch what {
        case .open(let known): answer = await port.open(id, known: known)
        case .restore: answer = await port.restore(id)
        case .save(let sent):
            if let from = sent.from {
                answer = await port.save(
                    id, sent.document, from: from, keepPrevious: sent.keepPrevious)
            } else {
                answer = await port.create(id, sent.document)
            }
        }
        put(.answered(answer))
    }

    private func put(_ event: SyncEvent) {
        if isStopped { return }
        var clashes = notice.clashes
        for effect in state.step(event, now: clock.now(), merge: merge) {
            switch effect {
            case .show(let document): copy.show(document)
            case .clashed: clashes += 1
            case .keep: written.add { [self] in await writeDown() }
            case .forget:
                // One that fails is asked for, and forgotten, the next time.
                written.add { [self] in try? await storage.forgetAccount(id) }
            case .ask(let what):
                written.add { [self] in
                    if !isStopped { Task { await call(what) } }
                }
            }
        }
        say(Self.notice(state, clashes: clashes))
        plan()
    }

    private static func notice(_ state: SyncState, clashes: Int) -> SyncNotice {
        SyncNotice(
            status: state.status, clashes: clashes, there: state.base != nil,
            held: state.isAllSaved ? state.base : nil)
    }

    private func say(_ next: SyncNotice) {
        guard next != notice else { return }
        notice = next
        changed.tell()
    }

    private func plan() {
        cancel?()
        cancel = nil
        let wait = state.dueAt.map { max(0, $0 - clock.now()) }
        if let wait { cancel = clock.after(wait) { [weak self] in self?.put(.tick) } }
        if state.isAsking || wait == 0 || resting.isEmpty { return }
        let done = resting
        resting = []
        written.add { done.forEach { $0.resume() } }
    }
}
