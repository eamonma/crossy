// Where a finger presses what everyone was like (design/post-game/PERSONALITIES.md), and the sizes it is set
// at. Each person is a row of the timeline, a finger tall and as wide as the page, so what is seen and what is
// pressed agree. Pure: where the rows are drawn in, the one pressed out.

import CoreGraphics

/// The space the rows and buttons after the last row are found in: whoever reads a press names itself this.
enum TailSpace {
    static let name = "tail"
}

enum PersonalityTarget {
    enum Kind: Hashable, Sendable {
        case person(String)
        /// The way to everyone and back.
        case everyone
    }

    /// The least a finger is given, both ways.
    static let least: CGFloat = 44

    /// `floor` is the lowest a line may stand and be pressed: past it the page has faded under the bar.
    static func hit(_ point: CGPoint, in targets: [Kind: CGRect], floor: CGFloat = .infinity) -> Kind? {
        targets.first { kind, rect in
            guard !EndgamePaperPage.isCovered(middle: rect.midY, floor: floor) else { return false }
            guard point.y >= rect.minY, point.y < rect.maxY else { return false }
            // The button has its own ground and a little round it. A person has the whole of their row.
            return kind != .everyone || (point.x >= rect.minX - 16 && point.x <= rect.maxX + 16)
        }?.key
    }
}

/// The steps the words are set at (EndgameType). They stand on a page that scrolls, so they keep them.
enum PersonalitySize {
    /// The reader's own: a moment's own size, with a moment's deck.
    static let mine = EndgameType.sentence
    static let line = EndgameType.deck(of: mine)
    /// Everyone else's.
    static let other = EndgameType.prose
}
