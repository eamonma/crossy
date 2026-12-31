import CrossyCopy
import CrossyProtocol
import XCTest

@testable import CrossyUI

/// The last puzzles a crew solved, on its page: which they are and in what order, and what is said of when. The twin of
/// latest.test.ts and nights.test.ts in apps/web/src/crews/latest.
final class CrewLatestTests: XCTestCase {
    // MARK: Which they are

    private func at(_ day: Int) -> String { String(format: "2026-11-%02dT20:00:00.000Z", day) }
    private func game(_ id: String, _ day: Int) -> CrewPuzzleSolved {
        CrewPuzzleSolved(
            face: Sample.face(id), solve: CrewSolve(seconds: 60, by: ["maya"], others: 0), completedAt: at(day), open: true)
    }
    private func tile(_ id: String, _ day: Int, number: Int = 1) -> CrewTile {
        CrewTile(
            number: number, stone: .init(x: 0, y: 12), face: Sample.face(id), solve: CrewSolve(seconds: 60, by: ["maya"], others: 0),
            completedAt: at(day), open: true, people: [.init(userId: "maya", slot: 3)],
            squares: [0, 0, nil, 0, 0, 0, nil, 0, 0], order: [0, 1, 3, 4, 5, 7, 8], lead: nil)
    }

    func test_theyGoByTheDaySolved_soAnOldOneAddedLateIsNotTheNewest() {
        let page = CrewGames(games: [game("old", 1), game("b", 9), game("a", 8)], nextBefore: nil)
        let latest = CrewLatest.of(page, [tile("old", 1, number: 3), tile("b", 9, number: 2), tile("a", 8)])
        XCTAssertEqual(latest.map(\.id), ["b", "a", "old"])
    }

    func test_theyAreThereFromThePagesOwnList_andHaveTheirColoursOnceThoseHaveCome() {
        let page = CrewGames(games: [game("b", 9), game("a", 8)], nextBefore: nil)
        XCTAssertEqual(CrewLatest.of(page, []).map(\.tile), [nil, nil])
        XCTAssertEqual(CrewLatest.of(page, [tile("b", 9)]).map(\.tile), [tile("b", 9), nil])
    }

    func test_theyGoOnPastThePagesTen_toSixteen() {
        let all = (1...30).reversed().map { ("g\($0)", $0) }
        let page = CrewGames(games: all.prefix(10).map { game($0.0, $0.1) }, nextBefore: at(21))
        let latest = CrewLatest.of(page, all.map { tile($0.0, $0.1) })
        XCTAssertEqual(latest.map(\.id), all.prefix(16).map(\.0))
    }

    func test_oneTakenOutIsGoneAsSoonAsTheListSaysSo_andOneSolvedSinceIsThereBeforeItsColours() {
        let tiles = [tile("c", 9), tile("b", 8), tile("a", 7)]
        let whole = CrewGames(games: [game("d", 12), game("c", 9), game("a", 7)], nextBefore: nil)
        XCTAssertEqual(CrewLatest.of(whole, tiles).map(\.id), ["d", "c", "a"])
        // Past what the page has read nothing is known to be gone.
        let first = CrewGames(games: [game("d", 12), game("c", 9)], nextBefore: at(9))
        XCTAssertEqual(CrewLatest.of(first, tiles).map(\.id), ["d", "c", "b", "a"])
    }

    func test_twoSolvedAtOneMomentKeepOneOrder() {
        let page = [game("b", 9), game("a", 9)]
        for games in [page, page.reversed()] {
            XCTAssertEqual(CrewLatest.of(CrewGames(games: games, nextBefore: nil), []).map(\.id), ["b", "a"])
        }
    }

    // MARK: The night

    private let calendar = {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "America/New_York")!
        return calendar
    }()
    private func date(_ year: Int, _ month: Int, _ day: Int, _ hour: Int, _ minute: Int = 0) -> Date {
        calendar.date(from: DateComponents(year: year, month: month, day: day, hour: hour, minute: minute))!
    }
    /// Wednesday, 30 December 2026, at nine in the morning where the reader is.
    private var morning: Date { date(2026, 12, 30, 9) }
    private func say(_ month: Int, _ day: Int, _ hour: Int = 21, _ minute: Int = 0, now: Date? = nil, year: Int = 2026) -> String {
        CrewWords.night(
            date(year, month, day, hour, minute).ISO8601Format(), now: now ?? morning, calendar: calendar,
            locale: Locale(identifier: "en_GB"))
    }
    private typealias C = Copy.crews.page.together.night

    func test_itIsLastNightUntilFourInTheMorning_andYesterdayBeforeTheEvening() {
        XCTAssertEqual(say(12, 29), C.last)
        XCTAssertEqual(say(12, 30, 0, 40), C.last)
        XCTAssertEqual(say(12, 29, 14), C.yesterday)
        XCTAssertEqual(say(12, 30, 7), C.today)
    }
    func test_itIsStillTonightAfterMidnight() {
        XCTAssertEqual(say(12, 29, 22, now: date(2026, 12, 30, 1)), C.tonight)
        XCTAssertEqual(say(12, 29, 22, now: date(2026, 12, 29, 23)), C.tonight)
    }
    func test_itIsAWeekdayForAWeek_andThenTheDay_withTheMonthOnceThatIsOver() {
        XCTAssertEqual(say(12, 27), "Sunday")
        XCTAssertEqual(say(12, 24), "Thursday")
        XCTAssertEqual(say(12, 23), C.month(weekday: "Wed", day: 23))
        XCTAssertEqual(say(12, 1), C.month(weekday: "Tue", day: 1))
        XCTAssertEqual(say(10, 22), "22 October")
    }
    func test_itHasItsYearOnceItIsAnotherYear_andNotInsideAWeek() {
        XCTAssertEqual(say(12, 22, now: date(2027, 1, 20, 9)), "22 Dec 2026")
        XCTAssertEqual(say(12, 31, now: date(2027, 1, 2, 9)), "Thursday")
    }
    func test_itIsTodayForAClockALittleBehindTheServers_andNothingForADayThatCannotBeRead() {
        XCTAssertEqual(say(12, 30, 9, 5), C.today)
        XCTAssertEqual(CrewWords.night("soon", now: morning), "")
    }

    // MARK: Its colours

    /// The same as the floor's own picture of a puzzle (`field_k`): whoever solved all of it, all of it is theirs, and a
    /// black square lends no colour.
    func test_aCoverIsInTheColoursOfWhoeverSolvedIt() throws {
        let people = [SIMD3<Float>(1, 0, 0), SIMD3<Float>(0, 0, 1)] + Array(repeating: SIMD3<Float>(0, 1, 0), count: 11)
        func field(_ squares: [UInt8], _ cols: Int) -> [SIMD4<Float>] {
            FloorPuzzle.field(squares, cols: cols, rows: squares.count / cols, people: people, side: 12)
        }
        let one = field([0, 255, 0, 0, 0, 0, 0, 255, 0], 3)
        XCTAssertEqual(one.count, 144)
        for point in one {
            XCTAssertEqual(point.x, point.w, accuracy: 1e-5)
            XCTAssertEqual(point.y + point.z, 0)
            XCTAssertGreaterThan(point.w, 0.9)
        }
        let two = field([0, 0, 1, 1], 4)
        XCTAssertGreaterThan(two[0].x, 0.8)
        XCTAssertGreaterThan(two[11].z, 0.8)
        XCTAssertTrue(field([254], 1).allSatisfy { $0 == .zero }, "nobody's square has nobody's colour")
    }
}
