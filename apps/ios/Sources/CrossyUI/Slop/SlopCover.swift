// What is under the foil, and when it may change. A picture comes in only once a frame with the foil whole over
// it has been drawn, however long that takes; until then the last one stays, or plain metal.

import CrossySlop
import Observation

/// What the foil is over: a joke and its picture, or the board while patterns are tried.
enum SlopUnder: Equatable {
    case joke(ask: String, SlopScene)
    case board(ask: String)
}

@MainActor
@Observable
final class SlopCover {
    /// What stands there now. Nil: nothing may yet, and plain metal does.
    private(set) var standing: SlopUnder?
    /// The phone cannot draw foil, so nothing waits for it.
    private(set) var isImpossible = false
    /// Which sheet the foil is asked to show whole. An answer about an earlier one says nothing.
    @ObservationIgnored private(set) var sheet = 0
    /// The sheet has not been seen whole yet.
    @ObservationIgnored private(set) var isOwed = false
    @ObservationIgnored private var laidFor: SlopUnder?

    /// What may be on the screen when `next` is wanted there.
    func shown(_ next: SlopUnder, isFoiled: Bool) -> SlopUnder? { isFoiled ? standing : next }

    func needsSheet(for next: SlopUnder) -> Bool { laidFor != next }

    /// A new sheet is on its way, and `next` comes in under it.
    @discardableResult
    func lay(for next: SlopUnder) -> Int {
        laidFor = next
        isOwed = true
        sheet += 1
        return sheet
    }

    /// A frame with this sheet whole has been drawn.
    func isWhole(_ sheet: Int) {
        guard isOwed, sheet == self.sheet else { return }
        isOwed = false
        standing = laidFor
    }

    /// With no foil wanted, this is what everybody sees, and what the next sheet is laid over.
    func stoodBare(_ now: SlopUnder) {
        laidFor = nil
        isOwed = false
        if standing != now { standing = now }
    }

    func giveUp() { isImpossible = true }
}
