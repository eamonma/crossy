// What is too much. An ending of this size comes with the answer that says there is one, and nobody waits for it after
// the last letter.

import CrossyProtocol

public enum StripLimit: String, Sendable, CaseIterable {
    case boards, ms, things, shapes, bytes

    /// The most there may be.
    var most: Double {
        switch self {
        case .boards: 6
        /// Everybody waits for an ending, `hold` and all.
        case .ms: 15_000
        case .things: 20
        /// In all things together: each is drawn again at every frame.
        case .shapes: 1_200
        /// Of the strip's JSON.
        case .bytes: 96 * 1024
        }
    }
}

/// What no one drawing may pass, so that it can be read in no time.
enum DrawingLimit {
    static let colors = 64
    static let values = 256
    static let deep = 4
}

extension BoardStrip {
    /// Which limits it passes. Whoever makes one asks before it is kept, and whoever reads one asks again.
    public var over: [StripLimit] {
        StripLimit.allCases.filter { limit in
            let much: Double =
                switch limit {
                case .boards: Double(boards.count)
                case .ms: length
                case .things: Double(things.count)
                case .shapes: Double(things.reduce(0) { $0 + ($1.drawing?.count ?? 0) })
                case .bytes: Double(Written.bytes(json))
                }
            return much > limit.most || limit == .boards && much < 2
        }
    }
}
extension BoardDrawing {
    /// A layer of `art` has the last two limits by itself.
    var fits: Bool {
        Double(count) <= StripLimit.shapes.most && Double(Written.bytes(json)) <= StripLimit.bytes.most
    }
}
