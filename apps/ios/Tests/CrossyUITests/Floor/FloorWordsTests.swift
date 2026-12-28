import CrossyCopy
import CrossyProtocol
import SwiftUI
import XCTest

@testable import CrossyUI

/// What is said of the floor, on the card, on a puzzle's back and to a screen reader.
final class FloorWordsTests: XCTestCase {
    private let words = FloorWords(people: [Sample.maya, Sample.theo, Sample.priya], you: "theo")

    private func tile(
        by: [String] = ["maya", "theo"], others: Int = 0, seconds: Double? = 2460, open: Bool = true,
        lead: CrewTile.Lead? = nil, people: [CrewTile.Painter] = [.init(userId: "maya", slot: 0), .init(userId: nil, slot: 4)],
        squares: [Int?] = [0, 0, nil, 0, 0, 0, nil, 0, 0], at: String = "2026-12-22T12:00:00.000Z"
    ) -> CrewTile {
        CrewTile(
            number: 1, stone: .init(x: 0, y: 12), face: Sample.face(), solve: CrewSolve(seconds: seconds, by: by, others: others),
            completedAt: at, open: open, people: people, squares: squares,
            order: [0, 1, 3, 4, 5, 7, 8], lead: lead)
    }
    private var day: String { FloorWords.day("2026-12-22T12:00:00.000Z") }

    func test_aPuzzle_isItsNameItsDayAndWhoWasThere_andUpInTheHandHowLongItTook() {
        XCTAssertTrue(day.contains("2026"))
        XCTAssertEqual(words.puzzle(tile()), FloorSaid("Loose Change", day, "Maya Lindqvist and You"))
        XCTAssertEqual(
            words.puzzle(tile(others: 1), isUp: true).lines,
            [
                Copy.crews.laid.solvedOn(date: day, time: CrewWords.time(2460)),
                CopyList.names(["Maya Lindqvist", "You", Copy.crews.page.together.others(count: 1)]),
            ])
        XCTAssertEqual(words.puzzle(tile(seconds: nil), isUp: true).lines.first, day)
    }

    func test_pressedByWhoeverHadNoSeat_itSaysWhyItDoesNotOpen() {
        XCTAssertEqual(words.closed(tile(open: false)), FloorSaid("Loose Change", Copy.crews.laid.closed))
    }

    func test_anAnimal_saysItsTitleAndWhomItIsFor() throws {
        let mine = try XCTUnwrap(words.animal(tile(lead: .init(kind: "ice-breaker", by: [0], cell: 0))))
        XCTAssertEqual(mine.title, Copy.endgame.title.iceBreaker.name)
        XCTAssertEqual(mine.lines.first, "Maya Lindqvist")
        let room = try XCTUnwrap(words.animal(tile(lead: .init(kind: "wave", by: [], cell: nil))))
        XCTAssertEqual(room.lines.first, "Maya Lindqvist and You", "a title of the whole room is everybody's")
        let left = try XCTUnwrap(words.animal(tile(lead: .init(kind: "closer", by: [1], cell: 0))))
        XCTAssertEqual(left.lines.first, Copy.crews.page.together.others(count: 1), "somebody who has left is not named")
        XCTAssertNil(words.animal(tile(lead: .init(kind: "a-new-one", by: [0], cell: 0))))
    }

    func test_turnedBack_itSaysTheDayAndWhichWasNewest() {
        XCTAssertEqual(FloorWords.night(5, of: 9, newest: tile()).title, day)
        XCTAssertEqual(FloorWords.night(5, of: 9, newest: tile()).lines.last, Copy.crews.laid.newest(title: "Loose Change"))
        XCTAssertEqual(FloorWords.night(9, of: 9, newest: tile()).title, Copy.crews.laid.today)
        XCTAssertEqual(FloorWords.night(0, of: 9, newest: nil).title, Copy.crews.laid.before)
    }

    // MARK: Its back. How it is set is vectors/long-player's.

    func test_theBack_hasRealNames_theReadersToo_inTheOrderTheyCameIn_withTheColoursTheyWore() {
        let back = words.back(of: tile(people: [.init(userId: "theo", slot: 4), .init(userId: "maya", slot: 2)], squares: [1, 0]))
        XCTAssertEqual(back.there.people, [.init(name: Sample.theo.name, slot: 4), .init(name: "Maya Lindqvist", slot: 2)])
        XCTAssertEqual(back.there.there, [])
        XCTAssertEqual(back.there.others, 0)
        XCTAssertEqual(back.slots, [4, 2])
    }
    func test_theBack_countsWhoIsNotInTheCrew_asTheCardDoes() {
        let back = words.back(
            of: tile(by: ["maya"], others: 1, people: [.init(userId: "maya", slot: 2), .init(userId: nil, slot: nil)], squares: [0, 1]))
        XCTAssertEqual(back.there.people[1], .init(name: nil, slot: nil))
        XCTAssertEqual(back.there.othersSaid, Copy.crews.page.together.others(count: 1))
        XCTAssertEqual(back.slots, [2, nil])
    }
    /// Somebody a title is for joins the people, with no square and no colour.
    func test_theBack_saysWhoPlacedNothingAfterThoseWhoDid_inTheCrewsColourForThem() {
        let back = words.back(
            of: tile(by: ["maya", "theo"], people: [.init(userId: "maya", slot: 5), .init(userId: "theo", slot: nil)], squares: [0, 0]))
        XCTAssertEqual(back.there.people, [.init(name: "Maya Lindqvist", slot: 5)])
        XCTAssertEqual(back.there.there, [.init(name: Sample.theo.name, slot: Sample.theo.slot)])
    }
    func test_theBack_hasTheDayAndTheTime_andTheDayAloneWhereNoTimeIsKnown() {
        let back = words.back(of: tile())
        XCTAssertEqual(back.facts.count, 2)
        XCTAssertTrue(back.facts[0].contains("2026"))
        XCTAssertEqual(back.facts[1], CrewWords.timeBriefly(2460))
        XCTAssertEqual(back.number, Copy.crews.laid.number(number: 1))
        XCTAssertEqual(back.title, "Loose Change")
        XCTAssertEqual(words.back(of: tile(seconds: nil)).facts.count, 1)
        XCTAssertEqual(words.back(of: tile(at: "soon")).facts, [CrewWords.timeBriefly(2460)], "no empty line for a day it cannot read")
    }
    func test_aTimeWhereThereIsHardlyRoomForIt() {
        let brief = Copy.crews.time.brief.self
        XCTAssertEqual(CrewWords.timeBriefly(20), brief.underMinute)
        XCTAssertEqual(CrewWords.timeBriefly(61), brief.minutes(count: 1))
        XCTAssertEqual(CrewWords.timeBriefly(41 * 60), brief.minutes(count: 41))
        XCTAssertEqual(CrewWords.timeBriefly(3599), brief.hours(count: 1))
        let long = Copy.crews.time.hoursMinutes(hours: brief.hours(count: 1), minutes: brief.minutes(count: 12))
        XCTAssertEqual(CrewWords.timeBriefly(3600 + 12 * 60), long)
    }

    func test_toAScreenReader_aPuzzleIsAllOfItInOneBreath() {
        let said = words.all(tile(lead: .init(kind: "closer", by: [0], cell: 0)))
        let parts = ["Loose Change", day, "Maya Lindqvist and You", Copy.endgame.title.closer.name]
        for part in parts { XCTAssertTrue(said.contains(part), part) }
        XCTAssertTrue(said.hasSuffix(Copy.crews.laid.number(number: 1)), "its number is last, as on its back")
    }

    #if DEBUG
        func test_theLabsPuzzlesAreWhatAServerWouldSend() throws {
            let answer = FloorFixture.answer(25)
            let laid = FloorLaid(stones: answer.stones, tiles: answer.tiles)
            XCTAssertEqual(laid.puzzles.compactMap { $0 }.map(\.squares), FloorFixture.puzzles(25).map(\.squares))
            XCTAssertGreaterThan(laid.standing().count, 5)
        }
    #endif

    /// Turned past every puzzle there is, the card is one size.
    @MainActor
    func test_theCardIsOneSize_whateverTheTableIsTurnedTo() throws {
        let tiles = FloorFixture.answer(25).tiles
        let room = FloorWords.longest(tiles)
        var sizes: Set<[Int]> = []
        for shown in 0...25 {
            let said = shown == 25 ? FloorWords.table(25) : FloorWords.night(shown, of: 25, newest: tiles[shown])
            let card = FloorCard(said: said, room: room, isDark: false).padding(.leading, 16).padding(.trailing, 92).frame(width: 375)
            let image = try XCTUnwrap(ImageRenderer(content: card).cgImage)
            sizes.insert([image.width, image.height])
        }
        XCTAssertEqual(sizes.count, 1, "\(sizes)")
    }
}
