// The patterns tried, as black squares that move (apps/web/src/slop/patterns.ts). An answer comes every two
// seconds with the last few patterns in it, and this plays them one after another at the screen's own pace.
import CrossyProtocol

/// What is on the board now, and what is still to be shown.
public struct PlayedPatterns: Sendable, Equatable {
    public private(set) var askId: String
    /// Nil until there is a pattern.
    public private(set) var mask: [String]?
    /// Which try it is, and nil for the one settled.
    public private(set) var n: Int?
    public private(set) var isSettled = false
    public private(set) var blocks: [SlopBlock] = []
    /// The last try put in the queue.
    private var heard = 0
    private var queue: [SlopTry] = []
    /// The pattern of the puzzle, once there is one.
    private var last: [String]?

    /// Once the pattern is settled nobody waits for more of the ones that were not.
    private static let leftWhenSettled = 1

    /// For a screen that has just come in.
    public init(_ ask: SlopAsk) {
        askId = ask.askId
        hear(ask)
    }

    /// Take in what an answer says. What shows does not change until the next `step`, but for a screen that
    /// arrives with the pattern settled, which has nothing to watch.
    public mutating func hear(_ ask: SlopAsk) {
        if ask.askId != askId {
            self = PlayedPatterns(ask)
            return
        }
        if let settled = ask.mask {
            guard last == nil else { return }
            last = settled
            if heard == 0 { settle(settled) } else { queue = queue.suffix(Self.leftWhenSettled) }
            return
        }
        let tries = ask.tries.filter { $0.n > heard }
        guard let newest = tries.last else { return }
        heard = newest.n
        queue += tries
        if mask == nil { step() }
    }

    /// Whether there is a pattern still to show.
    public var hasNext: Bool { !queue.isEmpty || (last != nil && !isSettled) }

    /// Show the next pattern.
    public mutating func step() {
        guard !queue.isEmpty else {
            if let last, !isSettled { settle(last) }
            return
        }
        let next = queue.removeFirst()
        n = next.n
        mask = next.mask
        blocks = SlopBlock.moved(blocks, to: next.mask)
    }

    /// Straight to the pattern that is final, for a screen with no time to play the rest.
    public mutating func finish() { while hasNext { step() } }

    private mutating func settle(_ settled: [String]) {
        mask = settled
        n = nil
        isSettled = true
        queue = []
        blocks = SlopBlock.moved(blocks, to: settled)
    }
}
