import CoreGraphics
import XCTest

@testable import CrossyUI

// Story's head and its floor (design/post-game/ENDGAME-SURFACE.md section 5). A clue is never
// cut: a short one keeps the head pinned over the rows, and one long enough to squeeze them
// scrolls with the page, the pager line alone staying put. The stamp that rides over the tape
// never sits over the page's rows.

final class EndgameStoryHeadTests: XCTestCase {
    private let pager = StoryMetrics.lineTop + StoryMetrics.line

    // A clue of a line or two leaves the rows the room they need: the head stays pinned.
    func test_aShortClue_staysPinned() {
        XCTAssertTrue(EndgameStoryHead.pins(facts: 60, page: 240, stacked: false))
    }

    // The long clue on a phone (four lines and its times, about 133 pt in a page of 240) would
    // leave the rows about one row: the clue and its times scroll with the page instead.
    func test_aClueThatSqueezesTheRows_scrollsWithThePage() {
        XCTAssertFalse(EndgameStoryHead.pins(facts: 133, page: 240, stacked: false))
    }

    // The threshold is the page's own height: the same clue stays pinned where the page is tall
    // enough to keep the rows their room.
    func test_theThreshold_isTheAvailableHeight() {
        XCTAssertTrue(EndgameStoryHead.pins(facts: 133, page: 420, stacked: false))
        let least = pager + 133 + EndgameStoryHead.rowsLeast
        XCTAssertTrue(EndgameStoryHead.pins(facts: 133, page: least, stacked: false))
        XCTAssertFalse(EndgameStoryHead.pins(facts: 133, page: least - 1, stacked: false))
    }

    // The rows keep at least two of their own pitch under a pinned head.
    func test_theRows_keepTwoRowsUnderAPinnedHead() {
        XCTAssertGreaterThanOrEqual(EndgameStoryHead.rowsLeast, 2 * 44)
    }

    // A pinned head keeps the row the replay is in at the page's follow point. A head that
    // scrolls with the page is the page's top: the replay does not lead the page there, so a
    // word opens on its clue and the clue is never scrolled away by the replay starting. A thumb
    // on the tape still brings its row into sight, by the least scroll.
    func test_aScrollingHead_isNotLedAwayByTheReplay() {
        XCTAssertTrue(EndgameStoryHead.follows(pinned: true, underFinger: false))
        XCTAssertTrue(EndgameStoryHead.follows(pinned: true, underFinger: true))
        XCTAssertFalse(EndgameStoryHead.follows(pinned: false, underFinger: false))
        XCTAssertTrue(EndgameStoryHead.follows(pinned: false, underFinger: true))
        XCTAssertEqual(EndgameStoryHead.follow(pinned: true), StoryMetrics.follow)
        XCTAssertNil(EndgameStoryHead.follow(pinned: false))
    }

    // At the accessibility sizes the head already scrolls with the page, whatever its length.
    func test_atTheAccessibilitySizes_theHeadScrolls() {
        XCTAssertFalse(EndgameStoryHead.pins(facts: 40, page: 600, stacked: true))
    }

    // Before the clue has been measured the head reads as today: pinned.
    func test_unmeasured_staysPinned() {
        XCTAssertTrue(EndgameStoryHead.pins(facts: nil, page: 240, stacked: false))
    }

    // The stamp over the tape ("5:59 · Lux") rises out of the room's bar, above the sheet's own
    // floor. The page ends above it, so it never covers a row, at any height: what the page draws
    // stops at its floor band, and the stamp stands in that band, clear of the bar's glass.
    func test_thePage_endsAboveTheStamp() {
        for sheet in [180.0, 240, 320, 480] as [CGFloat] {
            let floor = EndgameStoryHead.pageFloor(sheet)
            let stamp = EndgameStoryHead.stampTop(sheet)
            XCTAssertLessThanOrEqual(floor, stamp, "\(sheet)")
            // The bar's top is the sheet's floor plus the dock's clearance.
            let barTop = sheet + EndgameDock.clear
            XCTAssertEqual(stamp, barTop - EndgameStoryHead.stampRise, "\(sheet)")
            XCTAssertLessThanOrEqual(stamp + EndgameStoryHead.stampHeight, barTop, "\(sheet)")
            XCTAssertEqual(floor, sheet - EndgameStoryHead.floorBand, "\(sheet)")
        }
        XCTAssertEqual(EndgameStoryHead.pageFloor(10), 0)
    }

    // The stamp's height is the slug's own at Story's time size, so the reserve is measured, not
    // guessed.
    func test_theStampsHeight_isTheSlugs() {
        XCTAssertEqual(EndgameStoryHead.stampHeight, (StoryType.time * 1.62).rounded())
    }

    // Whatever the page holds past its floor (the counts line at the end of a short page) never
    // shows half cut: the floor band is wholly clear, under a fade that comes down to nothing.
    func test_thePagesFloor_isWhollyClear() {
        let stops = PageFade.floorStops()
        XCTAssertEqual(stops.first?.location, 0)
        XCTAssertEqual(stops.last?.location, 1)
        XCTAssertEqual(PageFade.floorOpacity(at: 0), 1, accuracy: 1e-9)
        XCTAssertEqual(PageFade.floorOpacity(at: 1), 0, accuracy: 1e-9)
        // Eased: near the floor the fade is already almost clear, so no glyph reads cut.
        XCTAssertLessThan(PageFade.floorOpacity(at: 0.75), 0.2)
    }
}
