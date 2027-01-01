import CoreGraphics
import XCTest

@testable import CrossyUI

// The finished room with its page beside the board (design/solve/UX.md, "A wide window"): the log, a word's story and
// the bar are all in the page's own place, and under a phone's board nothing of them has moved.

final class WideStoryTests: XCTestCase {
    private func layout(_ width: CGFloat, _ height: CGFloat) -> SolveLayout? {
        let window = WideWindow(
            screen: CGSize(width: width, height: height), safeArea: SolveSafeArea(top: 74, bottom: 20), textSize: .large,
            rows: 15, cols: 15, holds: .story)
        return WideLayout.lists.places(in: window).map { SolveLayout($0, in: window) }
    }

    func test_besideTheBoardAWordsStoryHasThePagesPlace_andStopsOverTheBar() throws {
        for (w, h) in [(1210, 834), (1376, 1032), (951, 669)] as [(CGFloat, CGFloat)] {
            let layout = try XCTUnwrap(layout(w, h))
            let page = EndgameSurface.page(in: layout)
            let dock = EndgameDock(page: page)
            XCTAssertTrue(page.isBeside(layout.gridViewport))
            XCTAssertTrue(page.frame.contains(dock.bar), "\(w)")
            XCTAssertFalse(dock.bar.intersects(layout.boardBand), "\(w)")
            let story = EndgameStory.frame(viewport: layout.gridViewport, dock: dock, page: page)
            XCTAssertEqual(story.minX, page.frame.minX)
            XCTAssertEqual(story.minY, page.frame.minY)
            XCTAssertEqual(story.width, page.frame.width)
            XCTAssertEqual(story.maxY, dock.bar.minY - EndgameDock.clear)
        }
    }

    func test_underTheBoardItIsAsItWas() throws {
        let phone = SolveLayout.make(
            screen: CGSize(width: 393, height: 852), safeArea: SolveSafeArea(top: 113, bottom: 34))
        for layout in [phone, try XCTUnwrap(layout(834, 1210))] {
            let page = EndgameSurface.page(in: layout)
            let dock = EndgameDock(page: page)
            XCTAssertFalse(page.isBeside(layout.gridViewport))
            let story = EndgameStory.frame(viewport: layout.gridViewport, dock: dock, page: page)
            XCTAssertEqual(story, EndgameStory.frame(viewport: layout.gridViewport, dock: dock))
            XCTAssertEqual(story.minY, layout.gridViewport.maxY)
        }
    }

    /// It is in the window, whole, and covers none of the board or of the finished board's controls.
    func test_theWayOutOfAnEndingIsBesideTheBoard_playingAndAskedForAgain() throws {
        for (w, h) in [(1210, 834), (1376, 1032), (951, 669)] as [(CGFloat, CGFloat)] {
            let layout = try XCTUnwrap(layout(w, h))
            let bar = EndgameDock(page: EndgameSurface.page(in: layout)).bar
            for again in [false, true] {
                let way = RoomEndingLayer.wayOut(layout, again: again)
                XCTAssertTrue(CGRect(origin: .zero, size: layout.screen).contains(way), "\(w) \(again)")
                XCTAssertFalse(way.intersects(layout.gridViewport), "\(w) \(again)")
            }
            XCTAssertFalse(RoomEndingLayer.wayOut(layout, again: true).intersects(bar), "\(w)")
        }
    }
}
