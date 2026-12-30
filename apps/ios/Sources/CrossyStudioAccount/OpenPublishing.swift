// Publishing one open puzzle: from a press of Publish to the edition it made, the rooms played on it, and
// taking it back. Nothing here is lost with an answer: a press is written down under a key of its own before
// it is sent, and asked again with that key until the account says what came of it, the next time the puzzle
// is opened if the app ends first. The twin of apps/web/src/studio/publishing/openPublishing.ts, with
// account/saved.ts and account/openOnline.ts.
import CrossyStudio
import Foundation
import Observation

@MainActor
@Observable
public final class OpenPublishing {
    /// Latest first. Nil: not known yet.
    public private(set) var editions: [PublishedEdition]?
    public private(set) var publishing: PublishStep?
    public private(set) var isWithdrawing = false
    /// Of the latest edition, unless it is withdrawn.
    public private(set) var room = RoomState.looking
    public private(set) var stop: PublishStop?
    /// Something is waiting for an answer, and why it has none.
    public private(set) var trouble: NoAnswer?
    /// Why the puzzle cannot be published from here. Nil: nothing about who is here, or where it is.
    public private(set) var hurdle: Hurdle?
    /// `printOf` what people solve now. Nil: not known.
    private(set) var print: String?

    @ObservationIgnored private let page: OpenPuzzle
    @ObservationIgnored private let portOf: (String) -> any PublishingPort
    @ObservationIgnored private let newKey: () -> UUID
    @ObservationIgnored private let asking: Asking
    @ObservationIgnored private var isClosed = false
    @ObservationIgnored private var isListing = false
    @ObservationIgnored private var isListingAgain = false
    /// Why the last press came to nothing for want of the account's copy, which may be had by now.
    @ObservationIgnored private var waited: PublishStop?
    /// Each is asked at every change of the page, until it says true.
    @ObservationIgnored private var watching: [() -> Bool] = []
    @ObservationIgnored private var stops: [() -> Void] = []

    private var id: String { page.id }
    private var device: DevicePuzzles { page.puzzles.device }

    /// It ends with the page. `portOf` gives one maker's publishing. A press goes to the maker whose
    /// puzzle it is, or waits: never to whoever has signed in since (INV-S10).
    public init(
        _ page: OpenPuzzle, portOf: @escaping (String) -> any PublishingPort,
        newKey: @escaping () -> UUID = { UUID() }
    ) {
        self.page = page
        let puzzles = page.puzzles
        self.portOf = { puzzles.hearing(portOf($0)) }
        self.newKey = newKey
        asking = Asking(clock: page.puzzles.clock)
        asking.changed = { [weak self] in
            guard let self, trouble != asking.trouble else { return }
            trouble = asking.trouble
        }
        hurdle = findHurdle()
        stops = [
            page.changed.add { [weak self] in self?.pageChanged() },
            page.woken.add { [weak self] in
                guard let self else { return }
                asking.wake()
                Task { await self.listAgain() }
            },
        ]
        heed()
        if let left = try? device.askNow({ try $0.sentPress(page.id) }) {
            publishing = .sent
            Task {
                // It waits to hear whose the puzzle is.
                if await first({ page.owner }) != nil { await finish(left) }
            }
        }
    }

    public func close() {
        if isClosed { return }
        isClosed = true
        stops.forEach { $0() }
        asking.stop()
        look()
    }

    /// What Publish has to say of the puzzle as it is on screen.
    public func view(errors: [Problem], print here: String?) -> PublishView {
        viewOf(
            editions: editions, publishing: publishing, print: print, errors: errors, here: here,
            hurdle: hurdle)
    }

    // MARK: - The account's copy

    private func pageChanged() {
        if page.isClosed { return close() }
        hurdle = findHurdle()
        if hurdle == nil, let waited, stop == waited {
            stop = nil
            self.waited = nil
        }
        look()
        heed()
    }

    private func findHurdle() -> Hurdle? {
        let who = page.puzzles.session.now
        guard who.account != nil else { return .signedOut }
        // Between opening the puzzle and the first word from the account there is nothing in the way.
        guard let status = page.account?.status else { return who.mayStart ? nil : .notAllowed }
        switch status {
        case .saved, .saving: return nil
        case .here, .gone: return .here
        case .deleted: return .deleted
        case .offline: return .offline
        case .notSignedIn: return .signInAgain
        case .tooNew: return .newer
        case .refused: return .refused
        }
    }

    private func look() { watching.removeAll { $0() } }

    /// The first answer that is not nil, asked for each time the page changes. Nil when this closes first.
    private func first<Answer>(_ answer: @escaping () -> Answer?) async -> Answer? {
        await withCheckedContinuation { next in
            let look = { [unowned self] in
                let found = isClosed ? nil : answer()
                guard isClosed || found != nil else { return false }
                next.resume(returning: found)
                return true
            }
            if !look() { watching.append(look) }
        }
    }

    private enum WhenSaved {
        case held(Held)
        case stopped(PublishStop)
    }

    /// What the account holds, once that is everything here.
    private func whenSaved() async -> WhenSaved? {
        let before = page.account?.clashes ?? 0
        if hurdle == nil, page.account?.held == nil { Task { await page.save() } }
        return await first { [unowned self] in
            if page.account?.clashes ?? 0 > before { return .stopped(.clash) }
            if let hurdle { return .stopped(.hurdle(hurdle)) }
            return page.account?.held.map(WhenSaved.held)
        }
    }

    /// Hear what was published once the puzzle is in the account, whatever was in the way.
    private func heed() {
        if isListing || isClosed || page.account?.there != true { return }
        isListing = true
        Task { await list() }
    }

    // MARK: - One call

    /// Whoever's puzzle this is, while they are signed in.
    private var port: (any PublishingPort)? {
        let who = page.puzzles.session.now
        guard let account = who.account, !who.isPaused, page.owner == account else { return nil }
        return portOf(account)
    }

    private func call<Answer>(
        _ what: (any PublishingPort) async -> Result<Answer, NoAnswer>
    ) async -> Result<Answer, NoAnswer> {
        guard let port else { return .failure(.notSignedIn) }
        return await what(port)
    }

    private func ask<Answer>(
        _ what: (any PublishingPort) async -> Result<Answer, NoAnswer>
    ) async -> Answer? {
        await asking.ask { await call(what) }
    }

    // MARK: - What is published

    /// The edition people solve now.
    private var live: PublishedEdition? {
        editions?.first.flatMap { $0.withdrawnAt == nil ? $0 : nil }
    }

    private func list() async {
        guard let answer = await ask({ [id] in await $0.editions(id) }) else { return }
        if case .listed(let editions) = answer { show(editions) } else { show([]) }
    }

    /// Another device may have published the puzzle since, or withdrawn it.
    private func listAgain() async {
        if isListingAgain { return }
        isListingAgain = true
        defer { isListingAgain = false }
        while !isClosed, let before = editions {
            guard case .listed(let next)? = await ask({ [id] in await $0.editions(id) })
            else { return }
            // What was published or withdrawn here while this was asked is later than what it says.
            guard editions == before else { continue }
            // Most looks bring no news, and what is known of the latest one stands.
            let (was, now) = (before.first, next.first)
            let isNews = now?.number != was?.number || now?.withdrawnAt != was?.withdrawnAt
            if isNews { show(next) }
            return
        }
    }

    private func show(_ next: [PublishedEdition]) {
        let before = live
        editions = next
        if live?.puzzleId != before?.puzzleId || before == nil {
            room = live == nil ? .none : .looking
            if let live { Task { await findRoom(live.puzzleId) } }
        }
        Task { await learn() }
    }

    /// With one edition in, or in place of the one with its number.
    private func with(_ edition: PublishedEdition) -> [PublishedEdition] {
        let others = (editions ?? []).filter { $0.number != edition.number }
        return (others + [edition]).sorted { $0.number > $1.number }
    }

    /// What people solve now, to tell what has changed since.
    private func learn() async {
        guard let edition = live else {
            print = nil
            return
        }
        // A new title joins the edition there is, so the copy kept with that edition would not show it.
        let last = try? device.askNow { try $0.lastPublished(id) }
        if let last, last.number == edition.number {
            print = last.print
            return
        }
        if let held = page.account?.held, held.revision == edition.revision {
            print = printOf(held.document)
            return
        }
        let kept = await ask { [id] in await $0.published(id, revision: edition.revision) }
        guard let document = kept ?? nil, live?.number == edition.number else { return }
        print = printOf(document)
    }

    // MARK: - A press

    /// Publish the puzzle as it is on screen now. If it changes before the account has it, whoever
    /// changed it, the press comes to nothing: half a word typed after it is not to be published.
    public func publish() async {
        if publishing != nil || isClosed { return }
        let pressed = printOf(page.document)
        let key = newKey()
        publishing = .saving
        stop = nil
        waited = nil
        guard let saved = await whenSaved() else { return }
        switch saved {
        case .stopped(let why):
            publishing = nil
            stop = why
            waited = why == .clash ? nil : why
        case .held(let held) where printOf(held.document) != pressed:
            publishing = nil
            stop = .movedOn
        case .held(let held):
            let press = SentPress(key: key, revision: held.revision, print: pressed)
            keep(press)
            await finish(press)
        }
    }

    /// A phone with no room for a line of text still publishes: this page has the press too.
    private func keep(_ press: SentPress?) {
        try? device.askNow { try $0.keepSent(id, press) }
    }

    private func finish(_ press: SentPress) async {
        publishing = .sent
        let answer = await ask { [id] in
            await $0.publish(id, revision: press.revision, key: press.key)
        }
        guard let answer else { return }  // Asked the next time, with the same key.
        keep(nil)
        publishing = nil
        if case .published(let edition, _) = answer {
            if let print = press.print {
                let last = LastPublished(number: edition.number, print: print)
                try? device.askNow { try $0.keepPublished(id, last) }
            }
            stop = nil
            show(with(edition))
            return
        }
        stop = Self.stop(for: answer)
        // What the account holds is not what this page thought.
        if answer == .movedOn { page.look() }
    }

    private static func stop(for answer: PublishAnswer) -> PublishStop? {
        switch answer {
        case .published: return nil
        case .movedOn: return .movedOn
        case .notReady: return .notReady
        case .tooOften: return .tooOften
        case .notAllowed: return .hurdle(.notAllowed)
        case .tooNew: return .hurdle(.newer)
        case .deleted: return .hurdle(.deleted)
        case .gone: return .hurdle(.here)
        }
    }

    /// Take the latest edition back.
    public func withdraw() async {
        guard let edition = live, !isWithdrawing else { return }
        isWithdrawing = true
        stop = nil
        guard let answer = await ask({ [id] in await $0.withdraw(id, number: edition.number) })
        else { return }
        isWithdrawing = false
        if case .withdrawn(let edition) = answer { show(with(edition)) } else { await list() }
    }

    // MARK: - Rooms

    /// `not`: one that is known already is not the one just asked for. It is still there to go to. False:
    /// there is no other.
    @discardableResult
    private func findRoom(_ puzzleId: String, not known: String? = nil) async -> Bool {
        guard let answer = await ask({ await $0.room(puzzleId) }), live?.puzzleId == puzzleId,
            // One was started while this was asked.
            room == .looking
        else { return true }
        guard let found = answer else {
            room = .none
            return false
        }
        room = .open(found)
        return found.gameId != known
    }

    public func startRoom() async {
        guard let puzzleId = live?.puzzleId, room != .starting else { return }
        let before = room
        var known: String?
        if case .open(let room) = room { known = room.gameId }
        room = .starting
        stop = nil
        let answer = await call { await $0.startRoom(puzzleId) }
        guard !isClosed, live?.puzzleId == puzzleId else { return }
        switch answer {
        case .success(let started?): room = .open(started)
        case .success(nil):
            // Withdrawn or replaced from another device.
            room = .none
            stop = .noRoom
            await list()
        case .failure(.notSignedIn):
            room = before
            stop = .hurdle(.signInAgain)
        case .failure(.offline):
            // It may have started. Asking again could start two, so look for it.
            room = .looking
            if await !findRoom(puzzleId, not: known) { stop = .noRoom }
        }
    }
}
