import CrossyDesign
import CrossyProtocol
import XCTest

@testable import CrossyUI

// The marks (design/solve/ASKING.md A11 to A15), and vectors/asks/filled.json, which says when one goes.

final class AskBookTests: XCTestCase {
    private func book(_ asks: ClueAsk...) -> AskBook {
        var book = AskBook()
        book.replace(with: asks)
        return book
    }

    private func marks(_ book: AskBook, filled: Set<Int> = [], roster: [RosterMember] = []) -> [String: AskMark] {
        book.marks(clues: AskSample.clues, filled: filled, roster: roster)
    }

    // MARK: - filled.json

    func test_A13_filledVectors_everyCase() throws {
        let file = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("vectors/asks/filled.json")
        let json = try JSONSerialization.jsonObject(with: Data(contentsOf: file)) as? [String: Any]
        let cases = try XCTUnwrap(json?["cases"] as? [[String: Any]])
        XCTAssertGreaterThan(cases.count, 4)
        for one in cases {
            let name = try XCTUnwrap(one["name"] as? String)
            let given = try XCTUnwrap(one["given"] as? [String: Any], name)
            let board = try XCTUnwrap(given["board"] as? [String: [String: Any]], name)
            let filled = Set(board.filter { $0.value["v"] is String }.compactMap { Int($0.key) })
            let clue = ClueEntry(number: 1, text: "", cells: given["cells"] as? [Int] ?? [], isAcross: true)
            let then = try XCTUnwrap(one["then"] as? [String: Any], name)
            XCTAssertEqual(ClueBrowserList.isFilled(clue, filled: filled), then["filled"] as? Bool, name)
        }
    }

    // MARK: - A12

    func test_A12_oneMarkForAClue_theLatestFirst_threeFacesAndThenANumber() {
        let all = book(
            AskSample.ask(4, .across, by: "a", name: "Ana", at: 1), AskSample.ask(4, .across, by: "b", name: "Ben", at: 4),
            AskSample.ask(4, .across, by: "c", name: "Cleo", at: 3), AskSample.ask(4, .across, by: "d", name: "Dev", at: 2))
        let mark = marks(all)["4A"]
        XCTAssertEqual(mark?.people.map(\.displayName), ["Ben", "Cleo", "Dev", "Ana"])
        XCTAssertEqual(mark?.shown.count, 3)
        XCTAssertEqual(mark?.more, 1)
        XCTAssertEqual(marks(all).count, 1)
    }

    func test_A12_askingTheSameAgain_movesToTheFront_andAddsNothing() {
        var all = book(
            AskSample.ask(4, .across, by: "a", name: "Ana", at: 1), AskSample.ask(4, .across, by: "b", name: "Ben", at: 2))
        let again = AskedNotice(
            by: "a", clue: ClueName(number: 4, direction: .across), askedAt: AskSample.time(5))
        all.add(AskBook.Ask(again, roster: [AskSample.member("a", "Ana")]))
        XCTAssertEqual(marks(all)["4A"]?.names, "Ana and Ben")
    }

    // MARK: - A13

    func test_A13_goesAsTheLastSquareIsFilled_andIsBackWhenOneIsCleared() {
        let one = book(AskSample.ask(4, .across, by: "a"))
        XCTAssertNotNil(marks(one, filled: [3, 4])["4A"])
        XCTAssertNil(marks(one, filled: [3, 4, 5])["4A"])
        XCTAssertNotNil(marks(one, filled: [3, 5])["4A"])
    }

    func test_A13_oneThatFoundTheClueFilledIn_staysFilledInOrNot_untilTheReaderHasBeenOnIt() {
        var all = book(
            AskSample.ask(4, .across, by: "a", name: "Ana", at: 1, wasFilled: true),
            AskSample.ask(4, .across, by: "b", name: "Ben", at: 2, wasFilled: true),
            AskSample.ask(4, .across, by: "c", name: "Cleo", at: 3), AskSample.ask(1, .across, by: "a", wasFilled: true))
        XCTAssertEqual(marks(all, filled: [3, 4, 5])["4A"]?.names, "Ben and Ana", "Cleo asked about an open clue")
        XCTAssertEqual(marks(all, filled: [3])["4A"]?.people.count, 3)
        XCTAssertEqual(all.visited(ClueName(number: 4, direction: .across)), AskSample.time(2), "the latest of them")
        XCTAssertNil(marks(all, filled: [3, 4, 5])["4A"])
        XCTAssertEqual(marks(all, filled: [3])["4A"]?.names, "Cleo")
        XCTAssertNotNil(marks(all)["1A"], "another clue's waits")
        XCTAssertNil(all.visited(ClueName(number: 4, direction: .across)))
    }

    // MARK: - A15

    func test_A15_theReadTakesThePlaceOfEverything_butOfWhatCameWhileItWasOut() {
        var all = book(AskSample.ask(1, .across, by: "a"))
        let since = AskBook.Ask(AskSample.ask(3, .down, by: "b", at: 9))
        all.replace(with: [AskSample.ask(4, .across, by: "a")], since: [since])
        XCTAssertEqual(Set(marks(all).keys), ["4A", "3D"])
    }

    func test_A15_aClueThePuzzleDoesNotHave_showsNothing_andSomebodyWithNoNameIsSomeone() {
        let all = book(AskSample.ask(99, .down, by: "a"), AskSample.ask(4, .across, by: "b", name: nil))
        XCTAssertEqual(marks(all).mapValues(\.names), ["4A": "Someone"])
    }

    func test_A11_whoeverIsInTheRoom_isDrawnAsTheRoomDrawsThem() {
        let all = book(AskSample.ask(4, .across, by: "a", name: "Old name"))
        let mark = marks(all, roster: [AskSample.member("a", "Ana", slot: 7)])["4A"]
        XCTAssertEqual(mark?.people.first?.displayName, "Ana")
        XCTAssertEqual(mark?.people.first?.wireColor, IdentityRoster.wire(slot: 7))
    }
}
