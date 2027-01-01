import Foundation
import XCTest

@testable import CrossyHand

/// Leaving points out (packages/hand/HAND.md). The writing here is made up, as a pen would give it: 240 points a second.
final class ThinnedTests: XCTestCase {
    /// A wavering path through a few places, with the press coming on at the start and off at the end.
    private func pen(from began: Double = 0, for seconds: Double, _ path: (Double) -> (Double, Double)) -> [HandPoint] {
        let count = Int(seconds * 240)
        return (0...count).map { k in
            let part = Double(k) / Double(count)
            let (x, y) = path(part)
            let press = min(1, 0.3 + part * 6) * min(1, 0.5 + (1 - part) * 5)
            return HandPoint(
                x: x + 0.001 * sin(part * 31), y: y + 0.001 * cos(part * 27), width: 0.04 + 0.025 * press,
                time: began + part * seconds)
        }
    }
    private func round(_ part: Double) -> (Double, Double) { (0.5 + 0.28 * sin(part * 6.4), 0.5 - 0.35 * cos(part * 6.4)) }
    private func down(_ part: Double) -> (Double, Double) { (0.3 + 0.02 * part, 0.15 + 0.7 * part) }
    private func bent(_ part: Double) -> (Double, Double) { part < 0.5 ? (0.2 + 0.6 * part, 1.6 * part) : (0.2 + 0.6 * part, 1.6 - 1.6 * part) }

    /// The furthest any point of the pen's is from what is drawn of it.
    private func furthest(_ written: [[HandPoint]], _ hand: Hand) -> Double {
        zip(written, hand.lines).flatMap { points, line in
            let curve = HandCurve.curve(line)
            return points.map { point in zip(curve, curve.dropFirst()).map { Hand.off(point, $0, $1) }.min() ?? .infinity }
        }.max() ?? .infinity
    }

    func testTheEdgeStaysWhereItWas() throws {
        for written in [[pen(for: 0.9, round)], [pen(for: 0.4, down), pen(from: 0.6, for: 0.7, round)], [pen(for: 0.6, bent)]] {
            let hand = try XCTUnwrap(Hand(written: written))
            XCTAssertLessThanOrEqual(furthest(written, hand), Hand.near)
            // Rounding to the format's own numbers moves it by half of a place and of a width at the most.
            guard case .hand(let sent) = Hand.read(try XCTUnwrap(hand.bytes)) else { return XCTFail() }
            XCTAssertLessThanOrEqual(furthest(written, sent), Hand.near + 0.003)
        }
    }

    func testALetterIsSmall() throws {
        let hand = try XCTUnwrap(Hand(written: [pen(for: 0.4, down), pen(from: 0.6, for: 0.9, round)]))
        XCTAssertLessThanOrEqual(try XCTUnwrap(hand.bytes).count, 90)
    }

    func testAPressThatComesOnAlongAStraightLineIsKept() throws {
        let line = (0...100).map { k in
            HandPoint(x: 0.2 + Double(k) * 0.006, y: 0.5, width: k < 50 ? 0.03 : 0.08, time: Double(k) / 100)
        }
        XCTAssertLessThanOrEqual(furthest([line], try XCTUnwrap(Hand(written: [line]))), Hand.near)
    }

    func testADotPressedHarderIsAsWideAsItWas() throws {
        let dot = (0...30).map { k in HandPoint(x: 0.5, y: 0.5, width: 0.03 + Double(k) * 0.001, time: Double(k) / 240) }
        let hand = try XCTUnwrap(Hand(written: [dot]))
        XCTAssertEqual(hand.outline(), [.round(HandPlace(x: 0.5, y: 0.5), radius: 0.03)])
    }

    func testTimeIsFromTheFirstPoint() throws {
        let hand = try XCTUnwrap(Hand(written: [pen(from: 7, for: 0.5, down), pen(from: 8, for: 0.5, round)]))
        XCTAssertEqual(hand.lines[0][0].time, 0)
        XCTAssertEqual(hand.lines[1][0].time, 1)
    }

    /// Ten seconds of scribble, and a pen held still for a minute, still fit.
    func testHoweverMuchIsWrittenItFits() throws {
        let scribble = pen(for: 10) { (0.5 + 0.45 * sin($0 * 190), 0.5 + 0.45 * cos($0 * 131)) }
        XCTAssertNotNil(try XCTUnwrap(Hand(written: [scribble])).bytes)
        XCTAssertNotNil(try XCTUnwrap(Hand(written: [pen(for: 60) { _ in (0.5, 0.5) }])).bytes)
    }

    func testNoLineIsDropped() {
        let dot = [HandPoint(x: 0.5, y: 0.5, width: 0.05, time: 0)]
        XCTAssertEqual(Hand(written: Array(repeating: dot, count: 12))?.lines.count, 12)
        XCTAssertNil(Hand(written: Array(repeating: dot, count: 13)))
        XCTAssertNil(Hand(written: [dot, []]))
        XCTAssertNil(Hand(written: []))
    }
}
