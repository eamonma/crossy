// Held Backspace (design/solve/UX.md, 17.6). The first delete is the press path's, at
// touch-down, like every key. If the finger is still down after 350 ms, Backspace
// repeats about twelve times a second, each step through the same Backspace rules as a
// tap (SelectionModel.repeatBackspace), with a soft tick. The repeat ends itself when a
// step would change nothing, which includes the word's start: a held key never crosses
// into the previous word, whatever the per-device pref says; only a fresh press does.
// Release, a second key, the app resigning, and the deck going away stop it too.
//
// The timing is a pure state machine over an injected clock (KeyRepeat), pinned in
// KeyRepeatTests without real timers. The driver below owns only the timer that feeds
// it. No other key repeats.

import Foundation

/// The repeat's timing. Idle until a key goes down; armed through the delay; then
/// repeating, one step per interval. `tick(now:)` reports whether a step is due.
public struct KeyRepeat: Equatable, Sendable {
    public enum Phase: Equatable, Sendable {
        case idle
        /// Held, waiting out the delay: the first repeat is due at `firesAt`.
        case armed(firesAt: TimeInterval)
        /// Repeating: the next step is due at `nextAt`.
        case repeating(nextAt: TimeInterval)
    }

    /// How long a key must stay down before it repeats.
    public static let delay: TimeInterval = 0.35
    /// The repeat's pitch: about twelve steps a second.
    public static let interval: TimeInterval = 0.083

    public private(set) var phase: Phase = .idle

    public init() {}

    /// When the next step is due, or nil when idle: the driver sleeps until then.
    public var nextDeadline: TimeInterval? {
        switch phase {
        case .idle: return nil
        case .armed(let at), .repeating(let at): return at
        }
    }

    /// The key went down (its own press already fired): arm from this instant.
    public mutating func down(at now: TimeInterval) {
        phase = .armed(firesAt: now + Self.delay)
    }

    /// Whether a step is due at `now`. At most one step per tick: a late tick (a
    /// stalled main thread) fires once and reschedules from now, never a burst.
    public mutating func tick(now: TimeInterval) -> Bool {
        guard let due = nextDeadline, now >= due else { return false }
        let next = due + Self.interval
        phase = .repeating(nextAt: next > now ? next : now + Self.interval)
        return true
    }

    /// The finger lifted.
    public mutating func up() { phase = .idle }

    /// Every other stop: a second key, the app resigning, the deck leaving, a step
    /// that changed nothing.
    public mutating func cancel() { phase = .idle }
}

/// The timer that feeds a KeyRepeat: sleeps to each deadline, ticks the model with
/// the clock, and runs the step. A step that changes nothing cancels the repeat. The
/// room holds one; every stop routes to `up` or `cancel`.
@MainActor
final class KeyRepeatDriver {
    private var model = KeyRepeat()
    private var loop: Task<Void, Never>?
    private let clock: () -> TimeInterval

    init(clock: @escaping () -> TimeInterval = { ProcessInfo.processInfo.systemUptime }) {
        self.clock = clock
    }

    var isHeld: Bool { model.phase != .idle }

    /// The key went down and its press fired. `step` runs one repeat and returns
    /// whether it changed anything.
    func down(step: @escaping @MainActor () -> Bool) {
        loop?.cancel()
        model.down(at: clock())
        loop = Task { @MainActor [weak self] in
            while !Task.isCancelled {
                guard let self, let deadline = self.model.nextDeadline else { return }
                let wait = max(0, deadline - self.clock())
                try? await Task.sleep(for: .seconds(wait))
                guard !Task.isCancelled else { return }
                guard self.model.tick(now: self.clock()) else { continue }
                guard step() else {
                    self.cancel()
                    return
                }
                KeyHaptics.shared.repeatTick()
            }
        }
    }

    func up() {
        model.up()
        stopLoop()
    }

    func cancel() {
        model.cancel()
        stopLoop()
    }

    private func stopLoop() {
        loop?.cancel()
        loop = nil
    }
}
