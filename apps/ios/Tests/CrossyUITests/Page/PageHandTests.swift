// What a hand adds to the page where there is no pen (PageHand).

import CoreGraphics
import CrossyPen
import Foundation
import XCTest

@testable import CrossyUI

final class PageHandTests: XCTestCase {
    private let words = CGRect(x: 100, y: 200, width: 130, height: 44)

    func test_aRingGoesRoundItsWordsAndIsKnownForOne() {
        for at in 0..<60 {
            var hand = PageHand("ring \(at)")
            let ring = hand.ring(words)
            XCTAssertTrue([ring].frame.contains(words.insetBy(dx: 4, dy: 4)), "\(at)")
            XCTAssertEqual(PageRing.around([ring], ["1A": .init(number: CGRect(x: 84, y: 200, width: 12, height: 16), lines: [words])]), ["1A"], "\(at)")
        }
    }

    func test_noTwoRingsAreTheSameAndEachStaysAsItWas() {
        var (one, again, other) = (PageHand("53A Maya"), PageHand("53A Maya"), PageHand("18A Maya"))
        let ring = one.ring(words)
        XCTAssertEqual(ring, again.ring(words))
        XCTAssertNotEqual(ring, other.ring(words))
    }

    func test_aRingsEndsDoNotMeet() {
        let gaps = (0..<40).map { at -> CGFloat in
            var hand = PageHand("gap \(at)")
            let points = hand.ring(words).points
            return hypot(points[0].x - points.last!.x, points[0].y - points.last!.y)
        }
        XCTAssertGreaterThan(gaps.filter { $0 > 2 }.count, 30)
    }

    func test_aStrikeKeepsToItsLine() {
        for at in 0..<60 {
            var hand = PageHand("strike \(at)")
            let line = CGRect(x: 10, y: 50, width: 90, height: 16)
            let strike = hand.strike(line)
            XCTAssertGreaterThan([strike].frame.minY, line.minY + 2)
            XCTAssertLessThan([strike].frame.maxY, line.maxY - 1)
            XCTAssertLessThan([strike].frame.minX, line.minX)
            XCTAssertGreaterThan([strike].frame.maxX, line.maxX)
        }
    }

    func test_theMarkerCoversEveryWord() {
        var hand = PageHand("marker")
        let lines = [CGRect(x: 10, y: 50, width: 90, height: 16), CGRect(x: 10, y: 66, width: 40, height: 16)]
        let shapes = hand.marker(lines)
        XCTAssertEqual(shapes.count, 2)
        for (shape, line) in zip(shapes, lines) {
            XCTAssertLessThan(shape.map(\.x).min()!, line.minX)
            XCTAssertGreaterThan(shape.map(\.x).max()!, line.maxX)
            XCTAssertGreaterThan(shape.map(\.y).max()! - shape.map(\.y).min()!, line.height - 3)
        }
    }

    func test_aPlacePointsTheWayItGoes() {
        var hand = PageHand("place")
        let (across, down) = (hand.place(isAcross: true).frame, hand.place(isAcross: false).frame)
        XCTAssertGreaterThan(across.width, across.height * 3)
        XCTAssertGreaterThan(down.height, down.width * 3)
        XCTAssertTrue(CGRect(x: 0, y: 0, width: 1, height: 1).contains(across))
    }
}
