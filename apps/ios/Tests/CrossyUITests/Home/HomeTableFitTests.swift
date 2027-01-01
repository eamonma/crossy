import XCTest

@testable import CrossyUI

// The table beside the list is as large as its space lets it be, and never larger: a chair and a name past the edge
// would be cut off.

final class HomeTableFitTests: XCTestCase {
    private func chairs(_ count: Int, _ stands: CrewChair.Stands = .up) -> [CrewChair] {
        (0..<count).map {
            CrewChair(id: "\($0)", name: "Ada", initial: "A", avatarUrl: nil, slot: $0 % 12, stands: stands)
        }
    }

    /// From the outer edge of one chair to the outer edge of the one across.
    private func drawn(_ picture: CGFloat, _ count: Int, _ stands: CrewChair.Stands = .up) -> CGFloat {
        let shape = CrewTableShape(people: count, isMark: false)
        return picture * (2 * shape.reach(stands) + shape.chair)
    }

    func test_chairsAndNamesAreInsideTheirSpace_atEveryWindow() {
        for space in [CGSize(width: 830, height: 500), CGSize(width: 460, height: 640), CGSize(width: 590, height: 330)] {
            for count in [1, 2, 6, 7, 12] {
                for showsNames in [true, false] {
                    let fit = HomeTableFit(chairs(count), showsNames: showsNames)
                    let across = drawn(fit.picture(in: space), count)
                    XCTAssertLessThanOrEqual(across + (showsNames ? 100 : 16), space.width + 0.5, "\(space) \(count)")
                    XCTAssertLessThanOrEqual(across + (showsNames ? 84 : 16), space.height + 0.5, "\(space) \(count)")
                }
            }
        }
    }

    /// An empty place stands further out than somebody who is there.
    func test_aTableWithPlacesToFill_isDrawnSmallerInTheSameSpace() {
        let space = CGSize(width: 700, height: 500)
        XCTAssertLessThan(
            HomeTableFit(chairs(4, .asked), showsNames: true).picture(in: space),
            HomeTableFit(chairs(4), showsNames: true).picture(in: space))
    }

    /// Upright, the width holds it back, and the words come right under it.
    func test_itIsNoHigherThanItsWidthNeeds() {
        let fit = HomeTableFit(chairs(6), showsNames: true)
        let width: CGFloat = 480
        let height = fit.height(across: width)
        XCTAssertEqual(fit.picture(in: CGSize(width: width, height: height)), fit.picture(in: CGSize(width: width, height: 2000)))
        XCTAssertLessThan(fit.picture(in: CGSize(width: width, height: height - 20)), fit.picture(in: CGSize(width: width, height: height)))
    }
}
