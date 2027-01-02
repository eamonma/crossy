// A ring round a clue on paper (PageRing). A loop round a clue is a ring unless it is plainly something else.

import CoreGraphics
import CrossyPen
import Foundation
import XCTest

@testable import CrossyUI

final class PageRingTests: XCTestCase {
    /// A column 150 wide, lines 16 apart: a long clue, three short ones and a long one.
    private let clues: [String: PageRing.Print] = [
        "19A": .init(number: CGRect(x: 6, y: 0, width: 14, height: 16), lines: [CGRect(x: 24, y: 0, width: 118, height: 48)]),
        "20A": .init(number: CGRect(x: 6, y: 52, width: 14, height: 16), lines: [CGRect(x: 24, y: 52, width: 18, height: 16)]),
        "21A": .init(number: CGRect(x: 6, y: 72, width: 14, height: 16), lines: [CGRect(x: 24, y: 72, width: 84, height: 16)]),
        "22A": .init(number: CGRect(x: 6, y: 92, width: 14, height: 16), lines: [CGRect(x: 24, y: 92, width: 24, height: 16)]),
        "23A": .init(number: CGRect(x: 6, y: 112, width: 14, height: 16), lines: [CGRect(x: 24, y: 112, width: 120, height: 32)]),
    ]

    private func taken(_ strokes: [PenStroke]) -> [String] { PageRing.around(strokes, clues) }

    /// Round a box, from an angle and for so much of a full turn.
    private func loop(_ box: CGRect, from: CGFloat = -2, turn: CGFloat = 1, began: Double = 0) -> PenStroke {
        let count = max(6, Int(64 * turn))
        return PenStroke(
            began: began,
            points: (0...count).map { at in
                let angle = from + CGFloat(at) / CGFloat(count) * turn * 2 * .pi
                // A hand wanders a little.
                let wander = 1 + 0.05 * sin(angle * 2.3 + from)
                return PenPoint(
                    x: Double(box.midX + box.width / 2 * cos(angle) * wander),
                    y: Double(box.midY + box.height / 2 * sin(angle) * wander), time: Double(at) / 70)
            })
    }
    private let fan = CGRect(x: 0, y: 46, width: 52, height: 28)
    private let party = CGRect(x: 0, y: 64, width: 120, height: 32)

    func test_aTightRingRoundTheShortestClue() {
        XCTAssertEqual(taken([loop(fan)]), ["20A"])
        // The words alone, with the number left outside.
        XCTAssertEqual(taken([loop(CGRect(x: 18, y: 47, width: 32, height: 26))]), ["20A"])
    }

    func test_anEndThatRunsAThirdOfTheWayRoundAgain() { XCTAssertEqual(taken([loop(party, turn: 1.33)]), ["21A"]) }

    func test_twiceRound() { XCTAssertEqual(taken([loop(party, turn: 2.1)]), ["21A"]) }

    func test_aRingLeftOpenByAFifth() {
        for from in [-2.6, -1.2, 0.3, 1.9] as [CGFloat] { XCTAssertEqual(taken([loop(party, from: from, turn: 0.8)]), ["21A"], "\(from)") }
    }

    func test_aRingMadeOfTwoLines() {
        XCTAssertEqual(taken([loop(party, from: -1.6, turn: 0.5), loop(party, from: 1.5, turn: 0.5, began: 1.2)]), ["21A"])
        XCTAssertEqual(taken([loop(party, from: -1.6, turn: -0.5), loop(party, from: -1.6, turn: 0.5, began: 1.2)]), ["21A"])
    }

    func test_aRingRoundTheNumberAlone() { XCTAssertEqual(taken([loop(CGRect(x: 1, y: 67, width: 23, height: 26))]), ["21A"]) }

    func test_aRingRoundTwoCluesIsRoundBoth() {
        XCTAssertEqual(taken([loop(CGRect(x: -4, y: 62, width: 122, height: 54))]), ["21A", "22A"])
    }

    func test_aRingRoundALongClueDoesNotTakeItsNeighbours() {
        XCTAssertEqual(taken([loop(CGRect(x: -6, y: -9, width: 158, height: 66))]), ["19A"])
        XCTAssertEqual(taken([loop(CGRect(x: -4, y: 104, width: 156, height: 48))]), ["23A"])
    }

    func test_whatIsPlainlySomethingElse() {
        // A line under it, a line through it, a bracket beside it, half a ring, and a ring on white paper.
        func line(_ x0: CGFloat, _ y0: CGFloat, _ x1: CGFloat, _ y1: CGFloat) -> PenStroke {
            PenStroke(
                began: 0,
                points: (0...20).map {
                    let part = CGFloat($0) / 20
                    return PenPoint(
                        x: Double(x0 + (x1 - x0) * part), y: Double(y0 + (y1 - y0) * part + 1.4 * sin(part * 11)),
                        time: Double($0) / 80)
                })
        }
        XCTAssertEqual(taken([line(20, 88, 112, 89)]), [])
        XCTAssertEqual(taken([line(20, 80, 112, 81)]), [])
        XCTAssertEqual(taken([loop(CGRect(x: 104, y: 60, width: 20, height: 40), from: -1.5, turn: 0.5)]), [])
        XCTAssertEqual(taken([loop(party, from: -1.6, turn: 0.5)]), [])
        XCTAssertEqual(taken([loop(CGRect(x: 300, y: 64, width: 120, height: 32))]), [])
        XCTAssertEqual(taken([]), [])
    }

    /// The last line of a long clue is short, and the white after it is white.
    func test_anOInTheWhiteAfterAShortLastLineIsALetter() {
        let clues = [
            "19A": PageRing.Print(
                number: CGRect(x: 6, y: 0, width: 14, height: 16),
                lines: [CGRect(x: 24, y: 0, width: 118, height: 16), CGRect(x: 24, y: 16, width: 110, height: 16),
                    CGRect(x: 24, y: 32, width: 22, height: 16)])
        ]
        for size in [14, 18, 24] as [CGFloat] {
            let letter = loop(CGRect(x: 60, y: 30, width: size, height: size))
            XCTAssertEqual(PageRing.around([letter], clues), [], "\(size)")
            let before = loop(CGRect(x: 48, y: 30, width: size, height: size), turn: 0.6)
            XCTAssertEqual(PageRing.around([before, letter], clues), [], "\(size)")
        }
        XCTAssertEqual(PageRing.around([loop(CGRect(x: -6, y: -9, width: 158, height: 66))], clues), ["19A"])
    }

    func test_aSmallOInTheMarginOfAClueIsALetter() {
        XCTAssertEqual(taken([loop(CGRect(x: 112, y: 73, width: 15, height: 15))]), [])
    }
}
