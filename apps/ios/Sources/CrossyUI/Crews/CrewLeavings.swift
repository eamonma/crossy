// Leaving a crew. The crew is gone from every list at once, and the server hears of it only once the time to
// undo it has passed, so that Undo brings back everything: the place, the colour, how long somebody has been
// in the crew, and a crew of one. When the app may not be there to say so later (it goes behind another, or
// the reader signs out) or the reader is about to be in another crew, the server hears of it at once
// (design/crews/ARCHITECTURE.md section 8). The twin of apps/web/src/crews/leaving.ts.

import CrossyProtocol
import Observation

/// A crew the reader has just left, while that can be undone.
struct CrewLeft: Equatable, Identifiable {
    let crewId: String
    let called: String
    /// Its link's, which is Undo to whoever opens it.
    let token: String?
    var id: String { crewId }
}

@MainActor
@Observable
final class CrewLeavings {
    private final class Entry {
        let left: CrewLeft
        var clock: Task<Void, Never>?
        var isHeld = false
        /// Done once the server has answered. Nil until it is told.
        var told: Task<Void, Never>?
        /// The server knows. The crew stays hidden until a list read since then says who is in what.
        var isGone = false

        init(_ left: CrewLeft) { self.left = left }
    }

    /// In the order they were left.
    @ObservationIgnored private var entries: [Entry] = []
    /// The crews no list shows.
    private(set) var hidden: Set<String> = []
    /// The ones that can still be undone.
    private(set) var lines: [CrewLeft] = []

    @ObservationIgnored private let undoFor: () -> Duration
    @ObservationIgnored private let stayAwake: () -> () -> Void
    @ObservationIgnored private let sleep: @MainActor (Duration) async throws -> Void
    @ObservationIgnored private let tell: (_ crewId: String) async -> CrewsAnswer<Void>
    /// The server has answered, for a crew that is still left.
    @ObservationIgnored var onTold: (CrewLeft, _ isGone: Bool) -> Void = { _, _ in }
    /// Leaving this crew cannot be undone any more, or was undone.
    @ObservationIgnored var onOver: (_ crewId: String) -> Void = { _ in }
    /// `hidden` is another set of crews.
    @ObservationIgnored var onHidden: () -> Void = {}
    /// The account is being deleted, and hears of nothing more: a request after it would bring some of the
    /// account back.
    @ObservationIgnored var isSilent = false

    /// `stayAwake` keeps the app running behind another until what it answers is called.
    init(
        undoFor: @escaping () -> Duration, stayAwake: @escaping () -> () -> Void,
        sleep: @escaping @MainActor (Duration) async throws -> Void,
        tell: @escaping (_ crewId: String) async -> CrewsAnswer<Void>
    ) {
        self.undoFor = undoFor
        self.stayAwake = stayAwake
        self.sleep = sleep
        self.tell = tell
    }

    func leave(_ left: CrewLeft) {
        if let was = entry(left.crewId) {
            guard was.isGone else { return }
            remove(was)
        }
        let entry = Entry(left)
        entries.append(entry)
        wait(entry)
        changed()
    }

    /// The reader is still in this crew, if the server has not been told otherwise. Says whether so.
    @discardableResult
    func undo(_ crewId: String) -> Bool {
        guard let entry = entry(crewId), entry.told == nil || entry.isGone else { return false }
        entry.clock?.cancel()
        remove(entry)
        changed()
        return entry.told == nil
    }

    func undo(by token: CrewToken) {
        for entry in entries where entry.left.token == token.value { undo(entry.left.crewId) }
    }

    /// A finger came onto what says so, or went.
    func hold(_ crewId: String, _ isHeld: Bool) {
        guard let entry = entry(crewId), entry.told == nil, entry.isHeld != isHeld else { return }
        entry.isHeld = isHeld
        entry.clock?.cancel()
        if !isHeld { wait(entry) }
    }

    func send(_ crewId: String) {
        if let entry = entry(crewId) { _ = send(entry) }
    }

    /// Tell the server of every crew that was left, before the app can be put to sleep.
    @discardableResult
    func sendAll() -> [Task<Void, Never>] { entries.map(send) }

    /// The same, back once the server has answered for each.
    func sendNow() async {
        for told in sendAll() { await told.value }
    }

    /// The same, but not waiting longer than `limit`.
    func sendNow(within limit: Duration) async {
        guard !entries.isEmpty else { return }
        let (first, over) = AsyncStream.makeStream(of: Void.self)
        Task {
            await sendNow()
            over.yield()
        }
        let clock = Task { [sleep] in
            try? await sleep(limit)
            over.yield()
        }
        for await _ in first { break }
        clock.cancel()
    }

    /// What the server knows by now, to be asked before a list is read.
    func gone() -> Set<String> { Set(entries.filter(\.isGone).map(\.left.crewId)) }

    /// A list was read that the server wrote after it knew of these: it is right about them.
    func readSince(_ gone: Set<String>) {
        let was = entries.count
        entries.removeAll { $0.isGone && gone.contains($0.left.crewId) }
        if entries.count != was { changed() }
    }

    /// Whoever left them is no longer who is reading.
    func forget() {
        for entry in entries { entry.clock?.cancel() }
        entries = []
        isSilent = false
        changed()
    }

    private func entry(_ crewId: String) -> Entry? { entries.first { $0.left.crewId == crewId } }
    private func remove(_ entry: Entry) { entries.removeAll { $0 === entry } }

    private func wait(_ entry: Entry) {
        let time = undoFor()
        entry.clock = Task { [weak self, sleep] in
            guard (try? await sleep(time)) != nil, !Task.isCancelled else { return }
            _ = self?.send(entry)
        }
    }

    private func send(_ entry: Entry) -> Task<Void, Never> {
        if let told = entry.told { return told }
        entry.clock?.cancel()
        // Asked for here and not in the task, which may first run too late.
        let done = stayAwake()
        let told = Task {
            defer { done() }
            let answer = isSilent ? .failure(CrewsFailure(.unknown)) : await tell(entry.left.crewId)
            guard entries.contains(where: { $0 === entry }) else { return }
            if case .success = answer { entry.isGone = true } else { remove(entry) }
            onTold(entry.left, entry.isGone)
            changed()
        }
        entry.told = told
        changed()
        return told
    }

    private func changed() {
        let waiting = entries.filter { $0.told == nil }.map(\.left)
        let over = lines.filter { !waiting.contains($0) }
        if waiting != lines { lines = waiting }
        for left in over { onOver(left.crewId) }
        let next = Set(entries.map(\.left.crewId))
        guard next != hidden else { return }
        hidden = next
        onHidden()
    }
}
