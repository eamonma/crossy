import XCTest

@testable import CrossyUI

/// The names round a crew's table, which is smaller on a page with solved puzzles than on one with none.
final class CrewTableNamesTests: XCTestCase {
    func test_aNameBesideTheTableNeverStandsOnIt_howeverSmallTheTableIs() {
        for people in 2...7 {
            let shape = CrewTableShape(people: people, isMark: false)
            for size in [200, 240, 252, 300, 318] as [CGFloat] {
                for name in [24, 60, 92] as [CGFloat] {
                    let (x, edge) = (shape.reach(.back) * size, shape.chair * 0.62 * size)
                    let inner = x + shape.clear(name, x: x, edge: edge, size: size) - name / 2
                    XCTAssertGreaterThanOrEqual(hypot(inner, edge), shape.top * size, "\(name) wide at \(size)")
                }
            }
        }
    }

    func test_aShortNameAndOneAtTheHeadOrTheFootStayWithTheirChair() {
        let shape = CrewTableShape(people: 4, isMark: false)
        XCTAssertEqual(shape.clear(24, x: -92, edge: 20, size: 240), 0)
        XCTAssertEqual(shape.clear(92, x: 0, edge: 112, size: 240), 0)
        XCTAssertEqual(shape.clear(92, x: 0, edge: -112, size: 240), 0)
    }
}
