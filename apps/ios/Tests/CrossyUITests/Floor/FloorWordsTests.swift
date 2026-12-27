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
        lead: CrewTile.Lead? = nil, people: [CrewTile.Painter] = [.init(userId: "maya", slot: 0), .init(userId: nil, slot: 4)]
    ) -> CrewTile {
        CrewTile(
            number: 1, stone: .init(x: 0, y: 12), face: Sample.face(), solve: CrewSolve(seconds: seconds, by: by, others: others),
            completedAt: "2026-12-22T12:00:00.000Z", open: open, people: people, squares: [0, 0, nil, 0, 0, 0, nil, 0, 0],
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

    func test_theBack_hasSixNamesAtMost_andCountsTheRest_andEverySquareThatHadALetter() {
        let many = (0..<9).map { Sample.person("p\($0)", "Person \($0)", slot: $0) }
        let back = FloorWords(people: many, you: "p0").pressed(into: tile(by: many.map(\.userId)))
        XCTAssertEqual(back.names.count, 6)
        XCTAssertEqual(back.names.first, Copy.crews.you)
        XCTAssertEqual(back.names.last, Copy.crews.more(count: 4))
        XCTAssertEqual(back.foot, Copy.crews.laid.all(count: 7))
    }

    func test_toAScreenReader_aPuzzleIsAllOfItInOneBreath() {
        let said = words.all(tile(lead: .init(kind: "closer", by: [0], cell: 0)))
        for part in ["Loose Change", day, "Maya Lindqvist", Copy.endgame.title.closer.name] { XCTAssertTrue(said.contains(part), part) }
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
