import CoreGraphics
import CrossyDesign
import XCTest

@testable import CrossyUI

// Where everything stands in the two layouts a wide window has (design/solve/UX.md, "A wide window"), checked at every
// size an iPad gives a window, at every text size, with keys and with none.

final class WidePlacesTests: XCTestCase {
    private static let side = [
        CGSize(width: 1210, height: 834), CGSize(width: 1376, height: 1032), CGSize(width: 1180, height: 820),
        CGSize(width: 1133, height: 744), CGSize(width: 951, height: 669),
    ]
    private static let up = [
        CGSize(width: 834, height: 1210), CGSize(width: 1032, height: 1376), CGSize(width: 744, height: 1133),
        CGSize(width: 605, height: 834),
    ]
    private static let safe = SolveSafeArea(top: 74, bottom: 20)
    private static let texts: [SlotTextSize] = [.xSmall, .large, .xxxLarge, .accessibility5]
    private static let grids = [(5, 5), (15, 15), (15, 16), (21, 21), (25, 25)]

    private func window(
        _ screen: CGSize, _ grid: (Int, Int) = (15, 15), holds: WideWindow.Holds = .keys, text: SlotTextSize = .large
    ) -> WideWindow {
        WideWindow(screen: screen, safeArea: Self.safe, textSize: text, rows: grid.0, cols: grid.1, holds: holds)
    }

    private func each(
        _ layouts: [WideLayout] = WideLayout.all, _ screens: [CGSize] = side + up,
        holds: [WideWindow.Holds] = [.keys, .noKeys, .story],
        _ check: (WideWindow, WidePlaces, SolveLayout, String) throws -> Void
    ) rethrows {
        for layout in layouts {
            for screen in screens {
                for grid in Self.grids {
                    for text in Self.texts {
                        for holds in holds {
                            let window = window(screen, grid, holds: holds, text: text)
                            let what = "\(layout.id) \(screen.width)x\(screen.height) \(grid) \(text) \(holds)"
                            guard let places = layout.places(in: window) else { return XCTFail(what) }
                            try check(window, places, SolveLayout(places, in: window), what)
                        }
                    }
                }
            }
        }
    }

    private func apart(_ all: [(String, CGRect)], _ what: String) {
        for (i, a) in all.enumerated() {
            for b in all[(i + 1)...] {
                let both = a.1.intersection(b.1)
                XCTAssertFalse(
                    !both.isNull && both.width > 0.5 && both.height > 0.5, "\(a.0) is over \(b.0): \(what)")
            }
        }
    }

    // MARK: - Nothing is over anything else

    func test_everythingIsInTheWindow_andNothingIsOverAnythingElse_L4() {
        each(holds: [.keys, .noKeys]) { window, places, layout, what in
            var all = [("the board", places.board), ("the clue", places.clue), ("the verbs", places.verbs)]
            if let letters = places.letters { all.append(("the letters", letters.row(0).union(letters.row(2)))) }
            // Of two rows of verbs the keys button is one.
            if let button = places.keysButton, !places.verbsAreInTwoRows { all.append(("the keys button", button)) }
            if let lists = places.lists { all.append(("the lists", lists)) }
            apart(all, what)
            let inside = CGRect(
                x: 0, y: 20, width: window.screen.width, height: window.screen.height - 20 - window.safeArea.bottom)
            for (name, rect) in all {
                XCTAssertTrue(inside.insetBy(dx: -0.5, dy: -0.5).contains(rect), "\(name) is out of the window: \(what)")
                XCTAssertGreaterThan(rect.width, 40, "\(name): \(what)")
                XCTAssertGreaterThan(rect.height, 40, "\(name): \(what)")
            }
            XCTAssertTrue(places.verbs.insetBy(dx: -0.5, dy: -0.5).contains(places.words), what)
            XCTAssertFalse(places.words.intersects(layout.reactionKey), what)
            XCTAssertEqual(places.letters != nil, window.holds == .keys, what)
        }
    }

    func test_theKeysAreLargeEnoughToPress_A11() throws {
        each(holds: [.keys, .noKeys]) { _, places, layout, what in
            for key in [layout.reactionKey, layout.previousKey, layout.directionBar, layout.nextKey, layout.pencilKey] {
                XCTAssertGreaterThanOrEqual(key.width, 44, what)
                XCTAssertGreaterThanOrEqual(key.height, 44, what)
            }
            guard let button = places.keysButton else { return XCTFail("no keys button: \(what)") }
            XCTAssertGreaterThanOrEqual(min(button.width, button.height), 44, what)
        }
    }

    /// Five reactions and the call: none too small, none over another, and the finger finds each.
    func test_theOpenFanHasRoomForAllSix_A11() {
        each(holds: [.keys, .noKeys]) { _, places, layout, what in
            for withCall in [true, false] {
                let slots = layout.fanSlots(count: 5, withCall: withCall)
                XCTAssertEqual(slots.count, 5)
                var all = slots.enumerated().map { ("reaction \($0.offset)", $0.element) }
                all.append(("the reaction key", layout.reactionKey))
                if withCall { all.append(("the call", layout.callKey)) }
                apart(all, what)
                for (i, slot) in slots.enumerated() {
                    XCTAssertGreaterThanOrEqual(slot.width, 44, what)
                    let middle = CGPoint(x: slot.midX, y: slot.midY)
                    XCTAssertEqual(layout.fanSlot(at: middle, count: 5, withCall: withCall), i, what)
                    if withCall { XCTAssertFalse(layout.isOnCallKey(middle), what) }
                }
                if withCall {
                    let call = CGPoint(x: layout.callKey.midX, y: layout.callKey.midY)
                    XCTAssertTrue(layout.isOnCallKey(call), what)
                    XCTAssertNil(layout.fanSlot(at: call, count: 5, withCall: true), what)
                }
                XCTAssertTrue(
                    slots.allSatisfy { places.verbs.insetBy(dx: -0.5, dy: -0.5).contains($0) },
                    "the fan is over something: \(what)")
            }
        }
    }

    // MARK: - The board

    func test_aGridThatCanBeReadWholeIsWhole_L4() {
        each { window, places, layout, what in
            let board = layout.restingBoard(rows: window.rows, cols: window.cols)
            let square = min(places.board.width / CGFloat(window.cols), places.board.height / CGFloat(window.rows))
            guard square >= 15 else { return XCTAssertGreaterThan(window.rows, 15, "\(square): \(what)") }
            XCTAssertEqual(board.width / board.height, CGFloat(window.cols) / CGFloat(window.rows), accuracy: 0.01, what)
            XCTAssertEqual(board.width / CGFloat(window.cols), square, accuracy: 0.02, what)
            XCTAssertLessThanOrEqual(square, WideSums.largestSquare + 0.01, what)
        }
    }

    /// Both ways is for the board: it is never the smaller, and over the keys it is the larger.
    func test_bothWaysHasTheLargerBoard() {
        for screen in Self.side + Self.up {
            for holds in [WideWindow.Holds.keys, .noKeys] {
                let window = window(screen, holds: holds)
                guard let lists = WideLayout.lists.places(in: window), let ways = WideLayout.ways.places(in: window)
                else { return XCTFail("no places") }
                XCTAssertGreaterThanOrEqual(ways.board.width, lists.board.width - 30, "\(screen) \(holds)")
            }
        }
        for screen in Self.side.prefix(3) {
            let window = window(screen)
            let lists = WideLayout.lists.places(in: window)?.board.width ?? 0
            XCTAssertGreaterThan(WideLayout.ways.places(in: window)?.board.width ?? 0, lists + 20, "\(screen)")
        }
    }

    func test_withNoKeysTheBoardOrTheListsHaveTheirRoom() {
        for layout in WideLayout.all {
            for screen in Self.side + Self.up {
                guard let keys = layout.places(in: window(screen)), let none = layout.places(in: window(screen, holds: .noKeys))
                else { return XCTFail("no places") }
                let lists = { (one: WidePlaces) in one.lists.map { $0.width * $0.height } ?? 0 }
                XCTAssertGreaterThan(
                    none.board.width * none.board.height + lists(none),
                    keys.board.width * keys.board.height + lists(keys), "\(layout.id) \(screen)")
            }
        }
    }

    /// Both ways draws its board up between the bar's buttons, and keeps clear of them.
    func test_aBoardBesideTheBarKeepsClearOfItsButtons() {
        each([.ways], Self.side, holds: [.keys, .noKeys]) { window, places, _, what in
            guard places.board.minY < window.safeArea.top else { return }
            XCTAssertGreaterThanOrEqual(places.board.minX, WideSums.barEnd - 0.5, what)
            XCTAssertLessThanOrEqual(places.board.maxX, window.screen.width - WideSums.barEnd + 0.5, what)
        }
    }

    // MARK: - The finish

    /// The story has the side of the board, from the bar to the window's foot, or all there is under it.
    func test_theStoryStandsBesideTheBoard_orUnderIt_andIsTheSameForBoth() {
        for screen in Self.side + Self.up {
            let window = window(screen, holds: .story)
            guard let places = WideLayout.lists.places(in: window) else { return XCTFail("no places") }
            XCTAssertEqual(WideLayout.ways.places(in: window), places)
            XCTAssertEqual(places.story.maxY, screen.height)
            XCTAssertEqual(places.story.maxX, screen.width)
            XCTAssertFalse(places.story.insetBy(dx: 0.5, dy: 0.5).intersects(places.board), "\(screen)")
            XCTAssertGreaterThanOrEqual(places.story.width, 380, "\(screen)")
            XCTAssertGreaterThanOrEqual(places.story.height, 300, "\(screen)")
            let isBeside = EndgamePageFrame(frame: places.story, safeBottom: 20).isBeside(
                SolveLayout(places, in: window).gridViewport)
            XCTAssertEqual(isBeside, screen.width > screen.height, "\(screen)")
        }
    }

    /// On its side the board stands where the solve had it with no keys, so a finish at a keyboard moves nothing.
    func test_onItsSideTheFinishedBoardIsWhereBothListsHadIt() {
        for screen in Self.side {
            let (solve, story) = (window(screen, holds: .noKeys), window(screen, holds: .story))
            XCTAssertEqual(
                WideLayout.lists.places(in: solve)?.board, WideLayout.lists.places(in: story)?.board, "\(screen)")
        }
    }

    // MARK: - The phone's room

    func test_noPhoneHasEither() {
        let phones: [CGSize] = [
            CGSize(width: 320, height: 568), CGSize(width: 375, height: 667), CGSize(width: 390, height: 844),
            CGSize(width: 393, height: 852), CGSize(width: 402, height: 874), CGSize(width: 420, height: 912),
            CGSize(width: 430, height: 932), CGSize(width: 440, height: 956), CGSize(width: 466, height: 678),
        ]
        for layout in WideLayout.all {
            for phone in phones {
                XCTAssertNil(layout.places(in: window(phone)), "\(phone)")
                let turned = CGSize(width: phone.height, height: phone.width)
                XCTAssertNil(layout.places(in: window(turned)), "\(turned)")
            }
        }
    }

    /// A window dragged narrow or short is the phone's room, whole.
    func test_aNarrowOrShortWindowHasThePhonesRoom() {
        for screen in [
            CGSize(width: 375, height: 1210), CGSize(width: 500, height: 800), CGSize(width: 1210, height: 420),
            CGSize(width: 800, height: 600), CGSize(width: 600, height: 620),
        ] {
            for layout in WideLayout.all { XCTAssertNil(layout.places(in: window(screen)), "\(screen)") }
        }
    }
}
