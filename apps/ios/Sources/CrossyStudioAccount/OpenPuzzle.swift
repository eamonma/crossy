// One puzzle, open on this phone: what is on screen, saved here at every change and kept in step with the
// account. The twin of apps/web/src/studio/store/openPuzzle.ts and saveLoop.ts. A browser has tabs that take
// turns to edit; an app is one, so here there is no turn to wait for.
import CrossyStudio
import Observation

/// The screen's own copy of the open puzzle, which knows how to undo.
@MainActor
public protocol PuzzleEditor: AnyObject {
    /// A document with another device's changes in it is the puzzle now. The undo steps end here.
    func took(_ document: StudioDocument)
    /// The undo steps for the document last given to `OpenPuzzle.changed`.
    var steps: String { get }
}

public enum SaveState: Sendable, Equatable {
    case saved
    case saving
    /// The puzzle is not on the phone as it is on screen.
    case failed(SaveFailure)
}

@MainActor
@Observable
public final class OpenPuzzle {
    public let id: String
    /// The undo steps it was last saved with.
    @ObservationIgnored public let history: String?
    @ObservationIgnored public weak var editor: (any PuzzleEditor)?

    public private(set) var document: StudioDocument
    public private(set) var saving = SaveState.saved
    /// Where it stands with the maker's account. Nil: whoever is here keeps puzzles on this phone.
    public private(set) var account: SyncNotice?
    /// The puzzle was saved before what was here could be, or before what it was last closed with. That is
    /// a puzzle of its own, by this id.
    public private(set) var copyId: String?
    /// Someone else has signed in since it was opened. It is not theirs to see (INV-S10): the screen
    /// closes.
    public private(set) var isSomeoneElses = false
    /// Told when `account` changes, who is signed in, or the page closes.
    @ObservationIgnored let changed = Listeners()
    /// A good moment to ask again for what got no answer.
    @ObservationIgnored let woken = Listeners()

    @ObservationIgnored let puzzles: MakerPuzzles
    @ObservationIgnored private var device: DevicePuzzles { puzzles.device }
    @ObservationIgnored private let clock: StudioClock
    @ObservationIgnored private let writer: PuzzleWriter
    @ObservationIgnored private(set) var isClosed = false
    /// Whose it is, as far as this page has heard.
    @ObservationIgnored private(set) var owner: String?

    /// Goes up with every change to the document.
    @ObservationIgnored private var turn = 0
    /// The last change saved, and the last one saved with its undo steps.
    @ObservationIgnored private var saved = 0
    @ObservationIgnored private var savedSteps = 0
    /// It has had another device's changes since, and the undo steps ended there.
    @ObservationIgnored private var hasNoSteps = false
    @ObservationIgnored private var isKeepingBoth = false
    /// What is here is also in `UnsavedPuzzles`, until it is saved.
    @ObservationIgnored private var isPutBy = false
    @ObservationIgnored private var running: Task<Void, Never>?
    @ObservationIgnored private var pause: StudioClock.Work?

    @ObservationIgnored private(set) var sync: RunningSync?
    /// Counts the times syncing started or stopped, so that a late start knows it is late.
    @ObservationIgnored private var following = 0
    @ObservationIgnored private var isStarting = false
    /// Something changed while `follow` was asking, so what it hears may be old.
    @ObservationIgnored private var asksAgain = false

    /// A pause this long is time to save the undo steps, which can be two hundred times the size of the
    /// puzzle.
    static let pauseForSteps = 1_500

    init(_ stored: StoredPuzzle, _ document: StudioDocument, _ puzzles: MakerPuzzles) {
        id = stored.id
        history = stored.history
        self.document = document
        self.puzzles = puzzles
        clock = puzzles.clock
        writer = PuzzleWriter(stored.id, revision: stored.revision)
    }

    // MARK: - Saving on the phone

    /// The maker changed the puzzle. It is on its way to the phone's storage before this returns, and to
    /// the account after.
    public func changed(to next: StudioDocument) {
        if isClosed || next == document { return }
        document = next
        turn += 1
        write()
        saveStepsSoon()
        sync?.edited()
    }

    private func write() {
        if running == nil, turn > saved { start(withSteps: false) }
    }

    private func saveStepsSoon() {
        pause?()
        pause = clock.after(Self.pauseForSteps) { [weak self] in
            Task { await self?.flush() }
        }
    }

    private func offer(withSteps: Bool) {
        if turn > saved { saving = .saving }
        let steps = withSteps ? editor?.steps ?? (hasNoSteps ? "" : nil) : nil
        writer.offer(.init(turn: turn, document: document, withSteps: withSteps, steps: steps))
    }

    private func start(withSteps: Bool) {
        offer(withSteps: withSteps)
        let (device, writer) = (device, writer)
        running = Task {
            let written = try? await device.ask { writer.write($0) }
            running = nil
            // What was typed while it was being written follows at once.
            if take(written ?? nil) { write() }
        }
    }

    /// False: it was not saved. The next change tries again, or `save`.
    @discardableResult
    private func take(_ written: PuzzleWriter.Written?) -> Bool {
        guard let written else { return true }
        switch written.result {
        case .saved:
            saved = max(saved, written.turn)
            if written.withSteps { savedSteps = max(savedSteps, written.turn) }
            if saved == turn { isSaved() }
            return true
        case .failed(let why):
            saving = .failed(why)
            return false
        case .changedElsewhere(let current):
            keepBoth(current)
            return false
        }
    }

    private func isSaved() {
        saving = .saved
        if isPutBy { device.database.unsaved.forget(id) }
        isPutBy = false
    }

    /// Everything on the phone, with the undo steps. False: it could not be.
    @discardableResult
    func flush() async -> Bool {
        while !isClosed, turn > saved || turn > savedSteps {
            await running?.value
            guard running == nil, turn > saved || turn > savedSteps else { continue }
            let before = writer.revision
            start(withSteps: true)
            await running?.value
            if writer.revision == before { return false }
        }
        await running?.value
        return saved == turn
    }

    /// INV-S6: the saved copy stands, and the one that lost is kept as a puzzle of its own.
    private func keepBoth(_ current: StoredPuzzle) {
        if isKeepingBoth { return }
        isKeepingBoth = true
        let ours = document
        Task {
            defer { isKeepingBoth = false }
            guard let theirs = try? StudioDocument.open(current.document),
                let copy = try? await puzzles.create(ours, copyOf: id)
            else {
                // No room for the copy either. It stays on screen, and says why it is not saved.
                saving = .failed(.unavailable)
                if isClosed { putBy() }
                return
            }
            copyId = copy
            writer.adopt(current.revision)
            replace(with: theirs)
            saved = turn
            isSaved()
            refollow()
        }
    }

    // MARK: - What could not be saved

    /// Write down what is not saved, for the next time the puzzle opens.
    private func putBy() {
        let unsaved = Unsaved(after: writer.revision, document: document.json)
        device.database.unsaved.keep(id, unsaved)
        isPutBy = true
    }

    /// Take up what was typed as this puzzle's page last closed. If the puzzle was saved since, that
    /// stands, and what was typed is kept as a puzzle of its own (INV-S6).
    func takeUp() {
        let unsaved = device.database.unsaved
        guard let left = unsaved.read(id) else { return }
        let ours: StudioDocument
        do {
            ours = try StudioDocument.open(left.document)
        } catch CannotOpen.schemaTooNew {
            return  // A newer app left it, and can read it (INV-S9).
        } catch {
            return unsaved.forget(id)
        }
        // Its save landed after all.
        if ours == document { return unsaved.forget(id) }
        if left.after == writer.revision {
            document = ours
            turn += 1
            isPutBy = true
            write()
            return saveStepsSoon()
        }
        Task {
            // Without room for a copy, it is still there for the next time.
            guard let copy = try? await puzzles.create(ours, copyOf: id) else { return }
            // What could not be saved since may be there by now.
            if unsaved.read(id) == left { unsaved.forget(id) }
            if !isClosed { copyId = copy }
        }
    }

    private func replace(with next: StudioDocument) {
        document = next
        turn += 1
        hasNoSteps = true
        editor?.took(next)
    }

    // MARK: - What the screen can ask

    /// Save now: after a failure, or before leaving.
    public func save() async {
        sync?.now()
        await flush()
    }

    /// See what the account has now.
    public func look() { sync?.look() }

    /// The app may be about to go. Everything is on the phone, with its undo steps, when this returns, and
    /// what the account lacks is on its way.
    public func leaving() {
        if isClosed { return }
        saveNow()
        sync?.now()
    }

    private func saveNow() {
        guard turn > saved || turn > savedSteps else { return }
        offer(withSteps: true)
        let writer = writer
        take(device.askNow { writer.write($0) })
        // One that lost to another save is on its way to a puzzle of its own.
        if turn > saved, !isKeepingBoth { putBy() }
    }

    /// The puzzle was deleted on another device: bring it back, with what is here.
    public func restore() async {
        try? await puzzles.restore(id)
        write()
        sync?.restore()
    }

    public func close() {
        if isClosed { return }
        saveNow()
        isClosed = true
        pause?()
        unfollow()
        // What is not sent yet goes from the list of puzzles.
        puzzles.closed(self)
        changed.tell()
    }

    // MARK: - The account's copy

    private var isOutside: Bool {
        guard let status = sync?.notice.status else { return true }
        return status == .here || status == .gone
    }

    private func say(_ notice: SyncNotice?) {
        guard notice != account else { return }
        account = notice
        changed.tell()
    }

    private func unfollow() {
        following += 1
        sync?.stop()
        sync = nil
        say(nil)
    }

    /// Start from what the phone remembers now, whatever was known before.
    func refollow() {
        unfollow()
        isStarting = false
        Task {
            await follow()
            changed.tell()
            woken.tell()
        }
        changed.tell()
    }

    /// Something on the phone changed: the puzzle may have been given to the account just now, for the
    /// first time or again.
    func deviceChanged() {
        if isStarting {
            asksAgain = true
        } else if isOutside {
            Task { await follow() }
        }
    }

    private func follow() async {
        if isClosed { return }
        let mine = following
        isStarting = true
        let (owner, answer) = await puzzles.follow(self)
        guard mine == following else {
            if case .follows(let late) = answer { late.stop() }
            return
        }
        self.owner = owner
        let account = puzzles.session.now.account
        isSomeoneElses = owner != nil && account != nil && owner != account
        isStarting = false
        let again = asksAgain
        asksAgain = false
        switch answer {
        case .stands(let status):
            if again { return await follow() }
            sync?.stop()
            sync = nil
            say(status.map { SyncNotice(status: $0, clashes: 0, there: false, held: nil) })
        case .follows(let started):
            sync?.stop()
            sync = started
            started.changed.add { [weak self, weak started] in
                guard let self, let started, started === self.sync else { return }
                self.say(started.notice)
            }
            say(started.notice)
            started.look()
        }
    }
}

extension OpenPuzzle: WorkingCopy {
    func show(_ document: StudioDocument) { replace(with: document) }

    func store() async -> Int? {
        if isClosed { return nil }
        return await flush() ? writer.revision : nil
    }
}
