import CrossyFloor
import XCTest

@testable import CrossyUI

/// The month each puzzle of a crew belongs to: the one it was solved in, where the reader is.
final class FloorMonthsTests: XCTestCase {
    private func calendar(_ zone: String, _ kind: Calendar.Identifier = .gregorian) -> Calendar {
        var calendar = Calendar(identifier: kind)
        calendar.timeZone = TimeZone(identifier: zone)!
        return calendar
    }
    private let english = Locale(identifier: "en_GB")

    func test_aPuzzleIsOfTheMonthItWasWhereTheReaderIs() throws {
        let (york, tokyo) = (calendar("America/New_York"), calendar("Asia/Tokyo"))
        let evening = "2026-10-31T20:30:00.000Z"
        let october = try XCTUnwrap(FloorMonths.month(of: "2026-10-04T12:00:00.000Z", york))
        XCTAssertEqual(FloorMonths.month(of: evening, york), october)
        XCTAssertNotEqual(FloorMonths.month(of: evening, tokyo), FloorMonths.month(of: "2026-10-04T12:00:00.000Z", tokyo))
        XCTAssertNil(FloorMonths.month(of: "soon", york))
    }

    func test_aMonthHasItsYearOnceThatIsOver() throws {
        let york = calendar("America/New_York")
        let now = Date(timeIntervalSince1970: 1_798_650_000)
        let (this, last) = (
            try XCTUnwrap(FloorMonths.month(of: "2026-10-04T12:00:00.000Z", york)),
            try XCTUnwrap(FloorMonths.month(of: "2025-10-04T12:00:00.000Z", york)))
        XCTAssertLessThan(last, this)
        XCTAssertEqual(FloorMonths.name(this, now: now, calendar: york, locale: english), "October")
        XCTAssertEqual(FloorMonths.name(last, now: now, calendar: york, locale: english), "October 2025")
    }

    func test_aCalendarWithOtherMonthsHasItsOwn() throws {
        let hebrew = calendar("Asia/Jerusalem", .hebrew)
        // Rosh Hashanah of 5787 began on the evening of 11 September 2026.
        XCTAssertNotEqual(
            FloorMonths.month(of: "2026-09-10T12:00:00.000Z", hebrew), FloorMonths.month(of: "2026-09-14T12:00:00.000Z", hebrew))
    }

    func test_oneAfterAnother_forWhoeverHasNoHandOnIt() {
        let all: [Int?] = [30, nil, 10, 20, 20]
        XCTAssertEqual(FloorMonths.next(to: nil, by: -1, in: all), 30)
        XCTAssertEqual(FloorMonths.next(to: 30, by: -1, in: all), 20)
        XCTAssertNil(FloorMonths.next(to: 30, by: 1, in: all), "past today is every puzzle again")
        XCTAssertNil(FloorMonths.next(to: 10, by: -1, in: all))
        XCTAssertEqual(FloorMonths.next(to: nil, by: 1, in: all), 10)
        XCTAssertNil(FloorMonths.next(to: nil, by: 1, in: []))
    }

    /// Laid among the last, and solved long before them.
    func test_onAFloor_theOneThatJoinedLateIsOfItsOwnMonth() throws {
        let answer = FloorFixture.answer(200)
        let laid = FloorLaid(stones: answer.stones, tiles: answer.tiles)
        XCTAssertEqual(laid.months.count, 200)
        let months = laid.months.compactMap { $0 }
        XCTAssertEqual(months, months.sorted(), "they are counted in the order they were solved")
        XCTAssertGreaterThan(Set(months).count, 8)
        XCTAssertEqual(laid.months[60], FloorMonths.month(of: answer.tiles[61]!.completedAt))
        let few = FloorFixture.answer(3)
        XCTAssertEqual(FloorLaid(stones: few.stones, tiles: [3: few.tiles[3]!]).months.compactMap { $0 }.count, 1)
    }
}
