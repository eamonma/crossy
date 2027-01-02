// Where On paper puts everything (PaperPlaces; design/solve/UX.md, "On paper").

import CoreGraphics
import XCTest

@testable import CrossyUI

extension PaperPlaces {
    /// A room that is being solved in this window, on a page.
    static func places(in window: WideWindow) -> WidePlaces? { WideSums(window).map(of) }
}

final class PaperPlacesTests: XCTestCase {
    private static let side = [
        CGSize(width: 1210, height: 834), CGSize(width: 1376, height: 1032), CGSize(width: 1180, height: 820),
        CGSize(width: 1133, height: 744), CGSize(width: 951, height: 669),
    ]
    private static let up = [
        CGSize(width: 834, height: 1210), CGSize(width: 1032, height: 1376), CGSize(width: 744, height: 1133),
        CGSize(width: 605, height: 834),
    ]

    private func places(
        _ screen: CGSize, _ grid: (Int, Int) = (15, 15), _ holds: WideWindow.Holds = .noKeys, text: SlotTextSize = .large
    ) -> WidePlaces {
        PaperPlaces.places(
            in: WideWindow(
                screen: screen, safeArea: SolveSafeArea(top: 74, bottom: 20), textSize: text, rows: grid.0,
                cols: grid.1, holds: holds))!
    }

    private func each(
        _ screens: [CGSize], _ holds: [WideWindow.Holds] = [.noKeys, .keys],
        _ check: (WidePlaces, PaperSheet, CGSize, String) -> Void
    ) {
        for screen in screens {
            for grid in [(5, 5), (15, 15), (16, 15), (21, 21), (20, 12)] {
                for text in [SlotTextSize.xSmall, .large, .accessibility1, .accessibility5] {
                    for holds in holds {
                        let what = "\(screen.width)x\(screen.height) \(grid) \(text) \(holds)"
                        let places = places(screen, grid, holds, text: text)
                        guard let sheet = places.paper else { return XCTFail(what) }
                        check(places, sheet, screen, what)
                    }
                }
            }
        }
    }

    private func areApart(_ a: CGRect, _ b: CGRect) -> Bool {
        let both = a.intersection(b)
        return both.isNull || both.width <= 0.5 || both.height <= 0.5
    }

    // MARK: - As in the pictures it was chosen from

    func test_onItsSideTheGridIs660_withTheCluesBesideIt() throws {
        let places = places(CGSize(width: 1210, height: 834))
        XCTAssertEqual(places.board.size, CGSize(width: 660, height: 660))
        XCTAssertEqual(places.board.maxX, 1210 - 32)
        let lists = try XCTUnwrap(places.lists)
        XCTAssertLessThan(lists.maxX, places.board.minX)
        XCTAssertGreaterThanOrEqual(lists.width, 450)
        XCTAssertGreaterThan(lists.maxY, places.board.maxY, "the clues have the foot of the page as well")
        XCTAssertNil(places.paper?.fold, "both directions")
        XCTAssertEqual(places.paper?.setsClue, false)
    }

    func test_uprightTheGridIsTheWidthOfThePage_withOneDirectionOverIt() throws {
        let places = places(CGSize(width: 834, height: 1210))
        XCTAssertEqual(places.board.width, 834 - 2 * 42)
        let lists = try XCTUnwrap(places.lists)
        XCTAssertLessThan(lists.maxY, places.board.minY)
        XCTAssertGreaterThanOrEqual(lists.height, 250)
        XCTAssertNotNil(places.paper?.fold)
        XCTAssertEqual(places.paper?.setsClue, true)
        XCTAssertLessThan(places.clue.maxY, lists.minY, "your clue is over the others")
    }

    // MARK: - At every size

    func test_theHeadIsWhereTheBarWas_andNothingIsOverIt() {
        each(Self.side + Self.up) { places, sheet, screen, what in
            XCTAssertGreaterThanOrEqual(sheet.head.minY, 20, what)
            XCTAssertLessThanOrEqual(sheet.head.minY, 74, what)
            for other in [places.board, places.clue, places.lists, sheet.fold, places.verbs].compactMap({ $0 }) {
                XCTAssertTrue(self.areApart(sheet.head, other), what)
            }
        }
    }

    func test_theToolsAreLargeEnoughToPress_andTheReactionsOpenOverNoneOfThem_A11() {
        each(Self.side + Self.up, [.noKeys]) { places, sheet, screen, what in
            guard let tools = sheet.tools else { return XCTFail(what) }
            let page = CGRect(x: 0, y: 20, width: screen.width, height: screen.height - 40)
            for one in [tools.reaction, tools.guess, tools.keys] {
                XCTAssertGreaterThanOrEqual(min(one.width, one.height), 44, what)
                XCTAssertTrue(self.areApart(one, tools.fan), what)
                XCTAssertTrue(self.areApart(one, places.clue), what)
                XCTAssertTrue(page.contains(one), what)
                if let fold = sheet.fold { XCTAssertTrue(self.areApart(one, fold), what) }
            }
            XCTAssertTrue(page.contains(tools.fan), what)
            if sheet.setsClue { XCTAssertTrue(self.areApart(tools.fan, places.clue), "your clue is read while they are open: \(what)") }
            for other in [places.board, places.lists].compactMap({ $0 }) { XCTAssertTrue(self.areApart(tools.fan, other), what) }
        }
    }

    /// Who asked, who called, what the room says and a vote's small keys: all of it is somewhere, and never over your
    /// clue, the other clues or the board.
    func test_whatIsSaidCoversNeitherYourClueNorTheBoard() {
        each(Self.side + Self.up) { places, sheet, screen, what in
            let says = places.says ?? places.clue
            if sheet.setsClue { XCTAssertTrue(self.areApart(says, places.clue), what) }
            for other in [places.board, places.lists, places.letters.map { $0.row(0).union($0.row(2)) }, sheet.tools?.reaction, sheet.tools?.guess, sheet.tools?.keys].compactMap({ $0 }) {
                XCTAssertTrue(self.areApart(says, other), what)
            }
            XCTAssertTrue(CGRect(x: 0, y: 20, width: screen.width, height: screen.height - 40).contains(says), what)
            XCTAssertGreaterThanOrEqual(says.width, 290, what)
        }
    }

    /// Two lines of it, at the size the clue bar has them.
    func test_whatIsSaidHasItsHeight() {
        for screen in Self.side + Self.up {
            for holds in [WideWindow.Holds.noKeys, .keys] {
                for text in [SlotTextSize.xSmall, .large, .xxxLarge, .accessibility1, .accessibility5] {
                    let places = places(screen, (15, 15), holds, text: text)
                    let says = places.says ?? places.clue
                    XCTAssertGreaterThanOrEqual(says.height, 2 * SlotTypeScale(text).clueLine + 6, "\(screen) \(holds) \(text)")
                }
            }
        }
    }

    func test_withKeysTheTypedKeysAreTheRoomsOwn_andTheCluesGiveWay() {
        each(Self.side + Self.up, [.keys]) { places, sheet, screen, what in
            XCTAssertNil(sheet.tools, what)
            XCTAssertNotNil(places.letters, what)
            XCTAssertTrue(sheet.setsClue, what)
            XCTAssertEqual(places.lists == nil, screen.height > screen.width, what)
        }
    }

    func test_aShortWindowKeepsSomeOfTheClues() {
        each(Self.up, [.noKeys]) { places, _, _, what in
            XCTAssertGreaterThanOrEqual(places.lists?.height ?? 0, 150, what)
        }
    }

    /// Your clue is large whatever it is, so its place may not be a slip.
    func test_theLineHasRoomForAClueAndForWhatIsSaid() {
        each(Self.side + Self.up) { places, _, _, what in
            XCTAssertGreaterThanOrEqual(places.clue.height, 50, what)
            XCTAssertGreaterThanOrEqual(places.clue.width, 290, what)
        }
    }
}
