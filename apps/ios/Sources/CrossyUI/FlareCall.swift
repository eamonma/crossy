// Calling the room (design/solve/FLARE.md F1 to F5): the call key at the end of the reaction
// row calls the room over to your square. Its grammar is pure, the ReactionFanModel discipline: the
// key's gesture only reports touches, and this decides. A hold of about half a second sends,
// with a fill that tracks it; an early release sends nothing; a plain tap sends nothing and
// teaches the hold; assistive activation sends at once, since a hold is hard to perform there
// and activating is already deliberate. After a send the key rests about 8 seconds, longer
// than the server's one-per-5-seconds limit, so this phone never meets the limit.

import Foundation

public struct FlareCall: Equatable, Sendable {
    /// The hold that sends (F3).
    public static let holdSeconds: TimeInterval = 0.5
    /// A release sooner than this is a plain tap: it shows the hold hint (F3).
    public static let tapSeconds: TimeInterval = 0.25
    /// The rest after a send (F5).
    public static let restSeconds: TimeInterval = 8
    /// How long the sender's quiet line stands (F5).
    public static let sentLineSeconds: TimeInterval = 2.5
    /// How long the hold hint stands after a plain tap (F3).
    public static let hintSeconds: TimeInterval = 2

    public enum Effect: Equatable, Sendable {
        case none
        /// Teach the hold: show `room.flare.holdHint` for a moment.
        case hint
        /// Put the flare on the wire, now.
        case send
    }

    /// When the current hold began; nil with no finger on the key.
    public private(set) var heldSince: TimeInterval?
    /// When the rest after the last send ends.
    public private(set) var restingUntil: TimeInterval?

    public init() {}

    /// Who has the button (F2): a host or solver, only while the game is ongoing.
    public static func isOffered(isSeated: Bool, status: RoomStatus) -> Bool {
        isSeated && status == .ongoing
    }

    public func isResting(at now: TimeInterval) -> Bool {
        guard let restingUntil else { return false }
        return now < restingUntil
    }

    /// The fill, 0 to 1, tracking the hold (F3).
    public func progress(at now: TimeInterval) -> Double {
        guard let heldSince else { return 0 }
        return min(1, max(0, (now - heldSince) / Self.holdSeconds))
    }

    /// A finger came down on the key. A resting key takes no hold.
    public mutating func holdBegan(at now: TimeInterval) {
        guard !isResting(at: now) else { return }
        heldSince = now
    }

    /// The hold's timer fired: send once the hold is long enough, exactly once.
    public mutating func holdTicked(at now: TimeInterval) -> Effect {
        guard let heldSince, now - heldSince >= Self.holdSeconds - 1e-9 else { return .none }
        return sent(at: now)
    }

    /// The finger lifted. Long enough is a send (a late tick still counts); a plain tap teaches
    /// the hold; anything between cancels.
    public mutating func holdEnded(at now: TimeInterval) -> Effect {
        guard let heldSince else { return .none }
        self.heldSince = nil
        let held = now - heldSince
        if held >= Self.holdSeconds - 1e-9 { return sent(at: now) }
        return held < Self.tapSeconds ? .hint : .none
    }

    /// The hold ends without a word: the finger slid away, or the key left (F2).
    public mutating func cancel() {
        heldSince = nil
    }

    /// VoiceOver, Switch Control or Voice Control activated the key (F3).
    public mutating func activate(at now: TimeInterval) -> Effect {
        guard !isResting(at: now) else { return .none }
        return sent(at: now)
    }

    private mutating func sent(at now: TimeInterval) -> Effect {
        heldSince = nil
        restingUntil = now + Self.restSeconds
        return .send
    }

    /// What the call points at (F4): the cursor's square and direction, or the other direction
    /// when no word runs through the square this way. The sender's own direction never changes.
    public static func target(
        selection: GridSelection, puzzle: GridPuzzle, clues: ClueBook
    ) -> GridSelection {
        func hasWord(_ isAcross: Bool) -> Bool {
            if clues.across.isEmpty && clues.down.isEmpty {
                return puzzle.wordCells(through: selection.cell, isAcross: isAcross).count > 1
            }
            return clues.clue(at: selection.cell, isAcross: isAcross) != nil
        }
        if hasWord(selection.isAcross) { return selection }
        return GridSelection(cell: selection.cell, isAcross: !selection.isAcross)
    }
}
