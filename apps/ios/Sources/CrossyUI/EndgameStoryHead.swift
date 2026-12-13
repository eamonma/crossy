// Story's head and its floor (design/post-game/ENDGAME-SURFACE.md section 5). Pure, so the
// drawing (EndgameStory.swift) and the tests cannot disagree.
//
// A clue is never cut. The pager line ("‹ 7 Down ›" and the close) always stays put; the clue
// and its times stay pinned under it while they leave the rows their room, and scroll with the
// page once a clue is long enough to squeeze them. The stamp that rides over the tape ("5:59 ·
// Lux") rises out of the room's bar into the sheet's floor, so the page ends above it: what the
// page holds never shows under the stamp, and never shows half cut at the floor.

import CoreGraphics
import SwiftUI

enum EndgameStoryHead {
    /// The stamp's top over the bar's top, as the tape sets it.
    static let stampRise: CGFloat = 26
    /// The stamp's height: the slug's at Story's time size.
    static var stampHeight: CGFloat { (StoryType.time * 1.62).rounded() }
    /// The clear space between the page's floor and the stamp's top.
    static let stampGap: CGFloat = 4

    /// The band at the bottom of the sheet the page draws nothing in: the stamp's room above the
    /// bar, less the space the sheet already stops short of the bar, and a gap.
    static var floorBand: CGFloat { stampRise - EndgameDock.clear + stampGap }

    /// Where the page's drawing ends, down a sheet `sheet` tall.
    static func pageFloor(_ sheet: CGFloat) -> CGFloat { max(0, sheet - floorBand) }

    /// The stamp's top, in the sheet's space (the bar's top is the sheet's floor plus the
    /// dock's clearance).
    static func stampTop(_ sheet: CGFloat) -> CGFloat { sheet + EndgameDock.clear - stampRise }

    /// The least the rows keep under a pinned head: two rows' pitch.
    static let rowsLeast: CGFloat = 2 * StoryMetrics.line

    /// Where the page keeps the row the replay is in: the follow point under a pinned head. A head
    /// that scrolls with the page is the page's top, so there the page moves only as far as keeps
    /// the row in sight (nil, the least scroll).
    static func follow(pinned: Bool) -> UnitPoint? { pinned ? StoryMetrics.follow : nil }

    /// Whether the page moves to keep the replay's row in sight. Under a pinned head it always
    /// does. Under a head that scrolls with the page the replay does not lead it, so a word opens
    /// on its clue and the clue stays until the reader scrolls; a thumb on the tape still does,
    /// since the reader asked for that row.
    static func follows(pinned: Bool, underFinger: Bool) -> Bool { pinned || underFinger }

    /// Whether the clue and its times stay pinned under the pager, for a head `facts` tall (the
    /// clue set whole and its times; nil before it is measured) over a page `page` tall. Pinned
    /// while the rows keep `rowsLeast` under it; at the accessibility sizes the head scrolls
    /// whatever its length.
    static func pins(facts: CGFloat?, page: CGFloat, stacked: Bool) -> Bool {
        guard !stacked else { return false }
        guard let facts else { return true }
        return page - (StoryMetrics.lineTop + StoryMetrics.line) - facts >= rowsLeast
    }
}
