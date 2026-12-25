import CrossyCopy
import CrossyProtocol
import SwiftUI
import XCTest

@testable import CrossyUI

// What the screens say of a plan, the squares under the words, where the card may stand, and the lettering.

final class PlanWordsTests: XCTestCase {
    private var calendar = Calendar(identifier: .gregorian)
    private var now = Date()

    override func setUpWithError() throws {
        calendar.timeZone = try XCTUnwrap(TimeZone(identifier: "America/New_York"))
        now = try date("2026-12-24T15:00:00Z")
    }
    private func date(_ iso: String) throws -> Date {
        Date(timeIntervalSince1970: Double(try XCTUnwrap(WireTime.milliseconds(iso))) / 1000)
    }
    private func time(_ iso: String) throws -> String {
        var style = Date.FormatStyle(date: .omitted, time: .shortened)
        style.timeZone = calendar.timeZone
        return try date(iso).formatted(style)
    }
    private func reset(_ iso: String?) -> String? { PlanWords.reset(iso, now: now, calendar: calendar) }

    func test_whenTheCountResets_byThePersonsOwnClock() throws {
        XCTAssertNil(reset(nil))
        XCTAssertEqual(reset("2026-12-24T21:10:20.000Z"), Copy.plan.resets.at(time: try time("2026-12-24T21:11:00Z")))
        // Christmas in London, and still the day before here.
        XCTAssertEqual(reset("2026-12-25T03:00:00.000Z"), Copy.plan.resets.at(time: try time("2026-12-25T03:00:00Z")))
        XCTAssertEqual(reset("2026-12-25T14:00:00.000Z"), Copy.plan.resets.tomorrow(time: try time("2026-12-25T14:00:00Z")))
        XCTAssertTrue(try XCTUnwrap(reset("2027-01-20T15:00:00.000Z")).contains("January 20"))
        XCTAssertNil(reset("2026-12-24T14:00:00.000Z"), "a time that has passed is no reset to wait for")
    }

    func test_whatAPlanHas_andWhatIsLeft() {
        func limit(_ count: Int, _ hours: Int, left: Int = 1) -> LimitUsage {
            PlanMade.usage(count: count, hours: hours, left: left).limits[0]
        }
        XCTAssertEqual(PlanWords.every(limit(5, 24)), "5 a day")
        XCTAssertEqual(PlanWords.every(limit(2, 720)), "2 a month")
        XCTAssertEqual(PlanWords.every(limit(3, 8)), "3 every 8 hours")
        XCTAssertEqual(PlanWords.has(limit(5, 24)), "5 Slop puzzles a day")
        XCTAssertEqual(PlanWords.has(limit(1, 24)), "1 Slop puzzle a day")
        XCTAssertEqual(PlanWords.left(limit(5, 24, left: 3)), "3 left")
        XCTAssertEqual(PlanWords.left(limit(5, 24, left: 0)), Copy.plan.noneLeft)
        XCTAssertEqual(PlanWords.line(limit(5, 24), now: now, calendar: calendar), "5 a day")
        XCTAssertEqual(PlanWords.name(.free), Copy.plan.name.free)
    }

    // MARK: Squares

    private func squares(_ count: Int, left: Int, made: Int?) -> [PlanSquare]? {
        PlanSquare.of(PlanMade.usage(count: count, left: left, puzzles: made.map(PlanMade.puzzles)).limits[0])
    }

    func test_aSquareForEach_madeThenUsedThenOpen() throws {
        let some = try XCTUnwrap(squares(5, left: 2, made: 2))
        XCTAssertEqual(some.prefix(2).map(\.puzzle?.gameId), ["g0", "g1"])
        XCTAssertEqual(Array(some.dropFirst(2)), [.used, .open, .open])
        XCTAssertEqual(squares(2, left: 2, made: 0), [.open, .open])
        XCTAssertEqual(squares(2, left: 0, made: 0), [.used, .used])
    }

    /// An account that nobody counted for a while can have more puzzles than places.
    func test_morePuzzlesThanPlaces_showsTheLatest() throws {
        XCTAssertEqual(try XCTUnwrap(squares(2, left: 0, made: 4)).map(\.puzzle?.gameId), ["g2", "g3"])
    }

    func test_overTen_orAThingThatMakesNoPuzzles_isABar() {
        XCTAssertEqual(squares(10, left: 9, made: 0)?.count, 10)
        XCTAssertNil(squares(11, left: 9, made: 0))
        XCTAssertNil(squares(5, left: 3, made: nil))
    }

    // MARK: Where the card stands

    func test_theCardStandsOnAListAndNowhereElse() {
        for (screen, stands) in [
            (.home, true), (.elsewhere("puzzles", covered: false), true),
            // A sheet is over the page.
            (.elsewhere("puzzles", covered: true), false), (.elsewhere("rooms", covered: true), false),
            // A board, asking, the wait and a crew's page.
            (.room("g1"), false), (.elsewhere("slop", covered: false), false),
            (.elsewhere("crew c1", covered: false), false),
        ] as [(CrewsScreen, Bool)] {
            XCTAssertEqual(PlanCardPlace.stands(on: screen, invitations: .clear), stands, "\(screen)")
            XCTAssertFalse(PlanCardPlace.stands(on: screen, invitations: .waiting), "an invitation goes first")
            XCTAssertFalse(PlanCardPlace.stands(on: screen, invitations: .unread), "there may be one")
        }
    }

    // MARK: The drawing

    /// The web's drawing is 233 by 55, and the pen runs to its edges and no further.
    func test_theLetteringFillsItsOwnBox() {
        let box = CGRect(x: 10, y: 20, width: 466, height: 110)
        let drawn = DeluxeLetters(pen: 10).path(in: box).boundingRect
        XCTAssertEqual(drawn.minX, box.minX, accuracy: 0.5)
        XCTAssertEqual(drawn.maxX, box.maxX, accuracy: 0.5)
        XCTAssertEqual(drawn.minY, box.minY, accuracy: 0.5)
        XCTAssertEqual(drawn.maxY, box.maxY, accuracy: 0.5)
    }

    /// Points on and off the pen's line, one or two to a letter, from the web's paths. Read from what is drawn:
    /// before iOS 27, `Path.contains` is wrong at the height where two curves meet.
    func test_theLettersAreTheWebs() throws {
        let letters = DeluxeLetters(pen: 10).path(in: CGRect(x: 0, y: 0, width: 233, height: 55))
        var ink = [UInt8](repeating: 0, count: 233 * 55)
        try ink.withUnsafeMutableBytes { bytes in
            let page = try XCTUnwrap(
                CGContext(
                    data: bytes.baseAddress, width: 233, height: 55, bitsPerComponent: 8, bytesPerRow: 233,
                    space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue))
            page.translateBy(x: 0, y: 55)
            page.scaleBy(x: 1, y: -1)
            page.setFillColor(gray: 1, alpha: 1)
            page.addPath(letters.cgPath)
            page.fillPath()
        }
        for (x, y) in [
            (5, 34), (21, 18), (21, 50), (37, 3), (37, 34), (52, 34), (68, 34), (68, 18), (68, 50), (99, 27), (114, 20),
            (130, 50), (146, 50), (171, 34), (160, 19), (182, 49), (196, 34), (212, 50), (212, 34),
        ] { XCTAssertGreaterThan(ink[y * 233 + x], 200, "\(x), \(y)") }
        // The insides of the bowls, over the u, between the arms of the x, and the open mouths of the two e.
        for (x, y) in [(21, 34), (68, 26), (130, 20), (171, 5), (157, 34), (185, 34), (84, 41), (228, 41)] {
            XCTAssertLessThan(ink[y * 233 + x], 55, "\(x), \(y)")
        }
    }
}
