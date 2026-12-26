// Where the sentence stands under the board (design/post-game/PERSONALITIES.md): between the running
// line and the room's bar, over the log, which steps away while the board rests. Pure: the page's own
// measures in, a place out.

import CoreGraphics

struct PersonalityPlace: Equatable, Sendable {
    /// The clear space over the words where the running line is empty, and under them, over the bar.
    static let air: CGFloat = 6

    let top: CGFloat
    let height: CGFloat
    /// The titles' credits keep the running line. On a page too short for both they step aside, as they
    /// do for a caption, and come back with the offer closed or a shorter sentence up.
    let keepsCredits: Bool

    /// `band` is what the running line holds now, 0 for nothing; `least` the words' height at their
    /// smallest size.
    init(glassTop: CGFloat, band: CGFloat, bandIsCredits: Bool, least: CGFloat) {
        let floor = glassTop - Self.air
        let under = max(Self.air, band)
        let aside = bandIsCredits && least > floor - under
        keepsCredits = !aside
        top = aside ? Self.air : under
        height = max(0, floor - top)
    }

    /// The largest size whose words fit, as an index; the smallest where none do.
    static func size(_ heights: [CGFloat], in room: CGFloat) -> Int {
        heights.firstIndex { $0 <= room } ?? max(0, heights.count - 1)
    }

    /// One drag up or down the page, over words that run `over` points past their place and were drawn
    /// up `from` when it began: how far they are drawn up now, and what is left for the log. The log
    /// has nothing past the finish, so a drag up gives it nothing.
    static func drag(_ dy: CGFloat, from: CGFloat, over: CGFloat) -> (pan: CGFloat, log: CGFloat) {
        let pan = min(max(0, over), max(0, from - dy))
        return (pan, max(0, dy - from))
    }
}

/// Where a finger can press the words.
enum PersonalityTarget {
    enum Kind: Hashable, Sendable {
        case person(String)
        /// The way to everyone's sentence and back.
        case everyone
    }

    /// A finger's reach past the words: the lines stand closer than a thumb is wide, so the nearest
    /// part within this takes the press.
    static let reach: CGFloat = 16

    static func hit(_ point: CGPoint, in targets: [Kind: [CGRect]]) -> Kind? {
        var best: (kind: Kind, far: CGFloat)?
        for (kind, rects) in targets {
            for r in rects {
                let far = hypot(
                    max(r.minX - point.x, 0, point.x - r.maxX), max(r.minY - point.y, 0, point.y - r.maxY))
                if far <= reach, far < best?.far ?? .infinity { best = (kind, far) }
            }
        }
        return best?.kind
    }
}

/// The sizes the words are set at, the largest first (EndgameType's steps).
enum PersonalitySizes {
    static func of(open: Bool) -> [CGFloat] {
        let top = open ? EndgameType.third : EndgameType.sentence
        return EndgameType.descent(from: top, to: EndgameType.prose)
    }

    /// The counted line under it: two steps down, and never under what is read comfortably.
    static func line(under size: CGFloat) -> CGFloat { max(EndgameType.control, EndgameType.deck(of: size)) }
}
