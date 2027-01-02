import CrossyProtocol
import XCTest

@testable import CrossyUI

// The line that says somebody asked: how long it stays whole, what makes it small, and when it goes
// (design/solve/ASKING.md A14, A25).

final class AskLineTests: XCTestCase {
    private let clue = AskSample.clues.across[1]
    private let other = AskSample.clues.down[2]
    private let greg = AskSample.member("greg", "Greg Olsen")
    private let ana = AskSample.member("ana", "Ana")
    private let away = GridSelection(cell: 8, isAcross: false)
    private let elsewhere = ClueName(number: 1, direction: .down)

    /// A line that is seen from the start.
    private func seen(_ clues: ClueEntry...) -> AskLine {
        var line = AskLine()
        line.see(true)
        for clue in clues { line.arrive(clue, by: [greg]) }
        return line
    }

    // MARK: - A25: whole

    func test_A25_staysWhole_forAsLongAsNobodyTouchesTheRoom() {
        let line = seen(clue)
        XCTAssertEqual(line.showing?.clue.id, "4A")
        XCTAssertTrue(line.isWhole)
        XCTAssertNil(line.ends, "nothing of it is over because time ran out")
    }

    /// The clue comes first (A27).
    func test_A25_A27_theFirstKey_makesItSmall() {
        var line = seen(clue)
        line.act(on: elsewhere)
        XCTAssertFalse(line.isWhole)
        XCTAssertEqual(line.showing?.clue.id, "4A", "small, and still there")
        line.act(on: elsewhere)
        XCTAssertEqual(line.showing?.clue.id, "4A")
    }

    func test_A25_A14_aCallGoesFirst_andTheLineIsBackAsItWas() {
        var line = AskLine()
        line.see(false)
        line.arrive(clue, by: [greg])
        XCTAssertFalse(line.isSeen)
        line.see(true)
        XCTAssertTrue(line.isWhole && line.isSeen, "however long it waited")
        line.act(on: elsewhere)
        line.see(false)
        line.see(true)
        XCTAssertFalse(line.isWhole, "small before the call, and small after")
    }

    /// Whoever goes on solving under a call does not have the next line over their clue.
    func test_A27_aKeyUnderACall_makesTheLineThatWaitsSmallToo() {
        var line = AskLine()
        line.arrive(clue, by: [greg])
        line.act(on: elsewhere)
        line.see(true)
        XCTAssertFalse(line.isWhole)
        XCTAssertNotNil(line.showing)
    }

    // MARK: - A25: opened again

    func test_A25_openedAgain_theNextKeyMakesItSmallAtOnce() {
        var line = seen(clue)
        line.act(on: elsewhere)
        line.open()
        XCTAssertTrue(line.isWhole)
        line.act(on: elsewhere)
        XCTAssertFalse(line.isWhole)
    }

    // MARK: - A25: several

    func test_A25_severalClues_areOneSmallThing_theLatestAndHowManyMore() {
        var line = seen(clue)
        line.act(on: elsewhere)
        line.arrive(other, by: [ana])
        XCTAssertEqual(line.showing?.clue.id, "3D")
        XCTAssertTrue(line.isWhole, "a new ask is a whole line of its own")
        line.act(on: elsewhere)
        XCTAssertEqual(line.more, 1)
        _ = line.dismiss(other.ref)
        XCTAssertEqual(line.showing?.clue.id, "4A")
        XCTAssertEqual(line.more, 0)
        XCTAssertFalse(line.isWhole, "the next takes its place, small")
    }

    func test_A25_theNextOneIsSmall_alsoWhenTheLatestWentWhole() {
        var line = seen(clue, other)
        _ = line.dismiss(other.ref)
        XCTAssertEqual(line.showing?.clue.id, "4A")
        XCTAssertFalse(line.isWhole)
    }

    func test_A12_twoPeopleAskingTheSame_areOneLine_wholeAgain() {
        var line = seen(clue)
        line.act(on: elsewhere)
        line.arrive(clue, by: [ana, greg])
        XCTAssertEqual(line.showing?.people.map(\.userId), ["ana", "greg"])
        XCTAssertEqual(line.more, 0)
        XCTAssertTrue(line.isWhole)
    }

    func test_A14_longNamesGiveWay_andNeverTheClue() {
        XCTAssertEqual(AskWords.cut("Ana", to: 4), "Ana")
        XCTAssertEqual(AskWords.cut("Mara Lindqvist-Hughes and Greg Olsen", to: 5), "Mara\u{2026}")
    }

    // MARK: - A14: go, and back

    func test_A14_aPressGoesToTheFirstEmptySquare_andOffersTheWayBack() {
        var line = seen(clue)
        let there = GridSelection(cell: 4, isAcross: true)
        XCTAssertEqual(line.action(selection: away, filled: [3], at: 1), .go(there))
        XCTAssertEqual(line.press(selection: away, filled: [3], at: 4), there)
        line.stand(on: clue.ref)
        XCTAssertEqual(line.action(selection: there, filled: [3], at: 5), .back(away))
        XCTAssertFalse(line.isWhole, "whoever goes to a clue goes to read it (A27)")
        XCTAssertEqual(line.ends, 8)
        line.expire(at: 7.9)
        XCTAssertNotNil(line.showing, "the way back stands four seconds")
        XCTAssertEqual(line.press(selection: there, filled: [3], at: 7.9), away)
        XCTAssertNil(line.showing)
    }

    func test_A14_A25_aKeyAtTheClue_endsTheWayBack() {
        var line = seen(clue)
        _ = line.press(selection: away, filled: [], at: 1)
        line.act(on: clue.ref)
        XCTAssertNil(line.showing)
    }

    func test_A14_offersNoWayToTheClueTheReaderIsOn() {
        let line = seen(clue)
        XCTAssertEqual(line.action(selection: GridSelection(cell: 5, isAcross: true), filled: [], at: 1), .none)
    }

    // MARK: - A25: gone

    func test_A25_goneOnceTheReaderHasGoneToTheClue_byThemselves() {
        var line = seen(other, clue)
        line.stand(on: clue.ref)
        XCTAssertEqual(line.showing?.clue.id, "3D")
        line.stand(on: other.ref)
        XCTAssertNil(line.showing)
    }

    /// Asked about the clue they are on: the line is read there, and leaves the mark behind.
    func test_A25_onTheClueAlready_isGoneWithTheKeyThatWouldMakeItSmall() {
        var line = seen(clue)
        XCTAssertTrue(line.isWhole)
        line.act(on: clue.ref)
        XCTAssertNil(line.showing)
    }

    func test_A25_goneWithTheAsk_andTheFacesAreThoseThatStillWait() {
        var line = seen(clue, other)
        line.keep([clue.id: AskMark(people: [ana])])
        XCTAssertEqual(line.showing?.clue.id, "4A")
        XCTAssertEqual(line.showing?.people.map(\.userId), ["ana"])
        XCTAssertFalse(line.isWhole)
        line.keep([:])
        XCTAssertNil(line.showing)
    }

    // MARK: - A26: Undo

    func test_A26_undoneIsAsItWas() {
        var line = seen(clue, other)
        let whole = line
        let gone = line.dismiss(other.ref)
        line.restore(gone)
        XCTAssertEqual(line.showing, whole.showing)
        XCTAssertTrue(line.isWhole)
        XCTAssertEqual(line.more, 1)
        line.act(on: elsewhere)
        let small = line.dismiss(clue.ref)
        line.restore(small)
        XCTAssertEqual(line.more, 1)
        XCTAssertFalse(line.isWhole)
        line.restore(line.dismiss(elsewhere))
        XCTAssertEqual(line.more, 1, "a clue with no line has none to bring back")
    }
}
