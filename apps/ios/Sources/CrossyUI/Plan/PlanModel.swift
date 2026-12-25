// The signed-in account's own plan and what is left (PROTOCOL.md section 12f), for Settings, the card that says
// the plan is now Deluxe, and the page where a puzzle is asked for. Slop's puzzles are all that is counted, so
// an account without Slop asks for nothing and has no plan here, and nor has a guest.

import CrossyProtocol
import Foundation
import Observation

/// What the plan asks the server for. The composition root answers with the REST client, a test or the offline
/// walk with a stand-in.
public protocol PlanPort: Sendable {
    /// Nil for no answer, whatever the reason: every screen has one sentence for all of them.
    func usage() async -> Usage?
    /// The card has been closed, on every device. False when the server has not heard.
    func closeCard() async -> Bool
}

@MainActor
@Observable
public final class PlanModel {
    /// Something of this account's is counted, or may be once there is an answer.
    private var isOn = false
    /// The last answer. One that failed takes nothing away.
    private(set) var usage: Usage?
    /// There is no answer, and the last time it was asked for came to nothing.
    private(set) var hasFailed = false
    private var closing = Closing.open

    private enum Closing {
        case open
        /// Closed on this phone, and the server has not said that it knows.
        case here
        /// Closed everywhere. A read that began before then may still say otherwise.
        case everywhere
    }

    @ObservationIgnored private let port: any PlanPort
    @ObservationIgnored private let shelf: UserDefaults
    @ObservationIgnored private let now: () -> Date
    @ObservationIgnored private let sleep: @MainActor (Duration) async throws -> Void
    @ObservationIgnored private var you = ""
    /// Changes with the account, so an answer for the last one goes nowhere.
    @ObservationIgnored private var visit = 0
    @ObservationIgnored private var isInFront = false
    /// How many reads have been asked for, and the one that is out.
    @ObservationIgnored private var wanted = 0
    @ObservationIgnored private var reading: Task<Void, Never>?
    @ObservationIgnored private var isTelling = false
    @ObservationIgnored private var reset: Task<Void, Never>?

    /// Whose card was closed with nobody to tell.
    private static let closedKey = "plan.cardClosed"
    /// How often a reset that is overdue by this phone's clock is looked for.
    private static let overdue = 30

    public init(
        port: any PlanPort, shelf: UserDefaults = .standard, now: @escaping () -> Date = { Date() },
        sleep: @escaping @MainActor (Duration) async throws -> Void = { try await Task.sleep(for: $0) }
    ) {
        self.port = port
        self.shelf = shelf
        self.now = now
        self.sleep = sleep
    }

    // MARK: What is true

    /// The answer, where there is a plan to show.
    var shown: Usage? { usage?.limits.isEmpty == false ? usage : nil }
    /// There is a plan to show, or there may be once the server has answered.
    var hasSection: Bool { isOn && (usage == nil || shown != nil) }
    var slopPuzzles: LimitUsage? { shown?.limits.first { $0.name == .slopPuzzles } }
    /// What the card says, while there is one to show.
    var card: Usage? {
        guard closing == .open, let shown, shown.card, shown.plan == .deluxe else { return nil }
        return shown
    }

    /// There is a card to show, on a page with room for one (`PlanCardPlace`).
    public var hasCard: Bool { card != nil }

    // MARK: The account

    /// `GET /me` has answered.
    public func account(_ userId: String, features: [String], isGuest: Bool) {
        let isOn = features.contains(AccountFeature.slop) && !isGuest
        guard userId != you || isOn != self.isOn else { return }
        forget()
        you = userId
        self.isOn = isOn
        guard isOn else { return }
        if shelf.string(forKey: Self.closedKey) == userId { closing = .here }
        Task { await refresh() }
    }

    /// Signed out: nothing of one account is left for the next.
    public func forget() {
        visit += 1
        reset?.cancel()
        (reading, reset, isTelling) = (nil, nil, false)
        (isOn, you, usage, hasFailed, closing) = (false, "", nil, false, .open)
    }

    /// The app has come to the front, or left.
    public func inFront(_ isInFront: Bool) {
        guard isInFront != self.isInFront else { return }
        self.isInFront = isInFront
        if isInFront, isOn { Task { await refresh() } }
    }

    // MARK: Reading

    /// Ask again. Back with an answer from after this was called: a read that is out may have begun before
    /// whatever changed the count.
    public func refresh() async {
        guard isOn else { return }
        wanted += 1
        if reading == nil { reading = Task { [visit] in await read(visit) } }
        await reading?.value
    }

    /// From the button under a plan that did not load.
    func retry() async {
        hasFailed = false
        await refresh()
    }

    private func read(_ mine: Int) async {
        while true {
            let (turn, wasClosed) = (wanted, closing == .everywhere)
            let answer = await port.usage()
            guard mine == visit else { return }
            take(answer, wasClosed: wasClosed)
            if turn == wanted { break }
        }
        reading = nil
    }

    private func take(_ answer: Usage?, wasClosed: Bool) {
        defer { waitForReset() }
        guard let answer else {
            hasFailed = usage == nil
            return
        }
        (usage, hasFailed) = (answer, false)
        if !answer.card {
            closing = .open
            forgetClosed()
        } else if closing == .here {
            tell()
        } else if wasClosed {
            // Closed before this was asked for, so this is another card.
            closing = .open
        }
    }

    /// The count is read again when it is due to be whole.
    private func waitForReset() {
        reset?.cancel()
        let times = (usage?.limits ?? []).compactMap { $0.resetsAt.flatMap(WireTime.milliseconds) }
        guard let next = times.min() else { return }
        let left = Int((Double(next) / 1000 - now().timeIntervalSince1970).rounded(.up))
        let wait = left >= 0 ? left + 1 : Self.overdue
        reset = Task { [weak self, sleep] in
            guard (try? await sleep(.seconds(wait))) != nil, !Task.isCancelled else { return }
            // Behind something else, coming back reads the count.
            if let self, isInFront { await refresh() }
        }
    }

    // MARK: The card

    /// The person closed the card, or is reading their plan. Closed for good, on every device.
    func closeCard() {
        guard card != nil else { return }
        closing = .here
        shelf.set(you, forKey: Self.closedKey)
        tell()
    }

    private func tell() {
        guard !isTelling else { return }
        isTelling = true
        Task { [visit] in
            let isTold = await port.closeCard()
            guard visit == self.visit else { return }
            isTelling = false
            guard isTold, closing == .here else { return }
            closing = .everywhere
            forgetClosed()
        }
    }
    private func forgetClosed() {
        if shelf.string(forKey: Self.closedKey) == you { shelf.removeObject(forKey: Self.closedKey) }
    }
}
