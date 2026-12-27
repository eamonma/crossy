// Where a finger presses the words (design/post-game/PERSONALITIES.md), and the sizes they are set at.
// The lines of the open sentence stand as far apart as a finger needs, so what is seen and what is
// pressed agree: a press on a line goes to the nearest part on it, with nothing dead between the lines
// or beside a part. Pure: where the parts are drawn in, the one pressed out.

import CoreGraphics

enum PersonalityTarget {
    enum Kind: Hashable, Sendable {
        case person(String)
        /// The way to everyone's sentence and back.
        case everyone
    }

    /// The least a finger is given, both ways.
    static let least: CGFloat = 44

    /// `floor` is the lowest a line may stand and be pressed: past it the page has faded under the bar.
    static func hit(_ point: CGPoint, in targets: [Kind: [CGRect]], floor: CGFloat = .infinity) -> Kind? {
        let targets = targets.mapValues { rects in
            rects.filter { !EndgamePaperPage.isCovered(middle: $0.midY, floor: floor) }
        }
        if let button = targets[.everyone],
            button.contains(where: { reach(point.x, $0.minX, $0.maxX) <= 16 && holds($0, point.y) })
        {
            return .everyone
        }
        let parts = targets.filter { $0.key != .everyone }.flatMap { kind, rects in rects.map { (kind, $0) } }
        guard let top = parts.map({ $0.1.midY }).min(), let bottom = parts.map({ $0.1.midY }).max(),
            point.y >= top - least / 2, point.y <= bottom + least / 2
        else { return nil }
        // The line first, then what is nearest along it. A line of plain words is its neighbour's.
        let line = parts.map(\.1.midY).min { abs($0 - point.y) < abs($1 - point.y) } ?? 0
        return parts.filter { abs($0.1.midY - line) <= 4 }
            .min { reach(point.x, $0.1.minX, $0.1.maxX) < reach(point.x, $1.1.minX, $1.1.maxX) }?.0
    }

    private static func holds(_ rect: CGRect, _ y: CGFloat) -> Bool {
        abs(y - rect.midY) <= max(least, rect.height) / 2
    }

    private static func reach(_ x: CGFloat, _ lo: CGFloat, _ hi: CGFloat) -> CGFloat {
        max(lo - x, 0, x - hi)
    }
}

/// The steps the words are set at (EndgameType). They stand on a page that scrolls, so they keep them.
enum PersonalitySize {
    /// The reader's own, and everyone's.
    static let mine = EndgameType.sentence
    static let everyone = EndgameType.third
    /// The counted line: the deck of each. And the button under the words.
    static let mineLine = EndgameType.deck(of: mine)
    static let everyoneLine = EndgameType.deck(of: everyone)
    static let button = EndgameType.control

    /// The line spacing that stands two lines of the open sentence a finger's height apart.
    static func open(_ size: CGFloat) -> CGFloat {
        max(size * 0.34, PersonalityTarget.least - (size * EndgameType.faceLine).rounded(.down))
    }
}
