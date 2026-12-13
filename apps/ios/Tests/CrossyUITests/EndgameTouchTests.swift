import CoreGraphics
import CrossyCopy
import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

// What a touch on the record means (ENDGAME-SURFACE.md section 2.4) and how a screen reader reaches
// its rows (section 3). The record takes one gesture: a drag that starts anywhere scrolls, and only
// a clear tap opens a word or goes to a moment. Where a tap landed is read from where the rows are
// drawn, not from buttons on them: a button under the finger owns the touch, so on a phone a drag
// that began on a word's squares never scrolled.

final class EndgameTouchTests: XCTestCase {
    // MARK: - A clear tap, a drag (section 2.4)

    func test_section2_4_aClearTap_isUnder10ptOfTravel_liftedInsideAQuarterSecond() {
        XCTAssertTrue(EndgameTouch.isTap(distance: 0, duration: 0.05))
        XCTAssertTrue(EndgameTouch.isTap(distance: 9.9, duration: 0.249))
    }

    func test_section2_4_travelOrASlowPress_isNoTap() {
        XCTAssertFalse(EndgameTouch.isTap(distance: 10, duration: 0.05))
        XCTAssertFalse(EndgameTouch.isTap(distance: 40, duration: 0.05))
        // A slow press that never moves does nothing.
        XCTAssertFalse(EndgameTouch.isTap(distance: 0, duration: 0.25))
        XCTAssertFalse(EndgameTouch.isTap(distance: 0, duration: 1.2))
    }

    func test_section2_4_aTouchBecomesADragAt6pt_inAnyDirection() {
        XCTAssertFalse(EndgameTouch.isDrag(CGSize(width: 0, height: 5.9)))
        XCTAssertFalse(EndgameTouch.isDrag(CGSize(width: 4, height: 4)))
        XCTAssertTrue(EndgameTouch.isDrag(CGSize(width: 0, height: 6)))
        XCTAssertTrue(EndgameTouch.isDrag(CGSize(width: -6, height: 0)))
        XCTAssertTrue(EndgameTouch.isDrag(CGSize(width: 4.5, height: -4.5)))
    }

    // MARK: - The board in Paper (section 2.4, iOS)

    // One rule, play running or not: a clear tap opens the word under it. A tap never moves the
    // play on; it used to during play, and taps at the hold's edge went either way.

    func test_section2_4_aTapOnTheBoardDuringPlay_opensTheWord() {
        XCTAssertEqual(EndgameTouch.board(distance: 0, duration: 0.1, playing: true), .openWord)
        XCTAssertEqual(EndgameTouch.board(distance: 9.9, duration: 0.249, playing: true), .openWord)
    }

    func test_section2_4_aTapOnTheBoardAtRest_opensTheWord() {
        XCTAssertEqual(EndgameTouch.board(distance: 0, duration: 0.1, playing: false), .openWord)
        XCTAssertEqual(EndgameTouch.board(distance: 9.9, duration: 0.249, playing: false), .openWord)
    }

    func test_section2_4_aStillTouchBetweenTheTapAndTheHold_doesNothing() {
        for playing in [true, false] {
            for d in [0.25, 0.3, 0.349] {
                XCTAssertEqual(EndgameTouch.board(distance: 0, duration: d, playing: playing), .nothing)
            }
        }
        XCTAssertFalse(EndgameTouch.isHold(distance: 0, duration: 0.3), "no tick, no change of speed")
    }

    func test_section2_4_aStillTouchFrom350msDuringPlay_isTheHold_andItsLiftIsNoTap() {
        XCTAssertEqual(EndgameTouch.board(distance: 0, duration: 0.35, playing: true), .hold)
        XCTAssertEqual(EndgameTouch.board(distance: 0, duration: 0.4, playing: true), .hold)
        XCTAssertTrue(EndgameTouch.isHold(distance: 0, duration: 0.4))
        XCTAssertFalse(EndgameTouch.isTap(distance: 0, duration: 0.4))
        // At rest a long press is the reaction fan's (EndgameReactionPress), never a hold.
        XCTAssertEqual(EndgameTouch.board(distance: 0, duration: 0.4, playing: false), .nothing)
    }

    func test_section2_4_aTouchThatTravels12pt_isNothing() {
        for playing in [true, false] {
            for d in [0.1, 0.3, 0.4, 2] {
                XCTAssertEqual(EndgameTouch.board(distance: 12, duration: d, playing: playing), .nothing)
            }
        }
    }

    // MARK: - Where on the log (section 2.4)

    func test_section2_4_aTouchIsReadInTheLog_whereTheLogWasDrawnWhenTheFingerLanded() {
        // The line 120 down the record, the log drawn with its place 700 under it.
        let p = EndgameTouch.logPoint(CGPoint(x: 30, y: 150), lineY: 120, logY: 700)
        XCTAssertEqual(p, CGPoint(x: 30, y: 730))
    }

    func test_section2_4_aRowIsTheOneWhoseSpanHoldsTheTap_edgesIncluded() {
        // Rows 44 tall from 0, then a 100-tall sentence, then the end row.
        let spans: [ClosedRange<CGFloat>] = [0...44, 44...88, 88...188, 188...232]
        XCTAssertEqual(EndgameTouch.row(at: 0, spans: spans), 0)
        XCTAssertEqual(EndgameTouch.row(at: 43.9, spans: spans), 0)
        XCTAssertEqual(EndgameTouch.row(at: 60, spans: spans), 1)
        XCTAssertEqual(EndgameTouch.row(at: 150, spans: spans), 2)
        XCTAssertEqual(EndgameTouch.row(at: 232, spans: spans), 3)
    }

    func test_section2_4_aTapPastEitherEndOfTheLog_isNoRow() {
        let spans: [ClosedRange<CGFloat>] = [0...44, 44...88]
        XCTAssertNil(EndgameTouch.row(at: -1, spans: spans))
        XCTAssertNil(EndgameTouch.row(at: 89, spans: spans))
        XCTAssertNil(EndgameTouch.row(at: 10, spans: []))
    }

    // MARK: - Which word (section 2.4)

    /// Two words side by side, as a row draws them past a 56 pt time column: a tag and three chips,
    /// a 14 pt gap, a tag and four chips.
    private let sideBySide = [
        CGRect(x: 56, y: 0, width: 102, height: 44), CGRect(x: 172, y: 0, width: 124, height: 44),
    ]

    func test_section2_4_aTapOpensTheNearestWordOnTheLine_onItOrInTheGapBetween() {
        XCTAssertEqual(EndgameTouch.word(at: CGPoint(x: 100, y: 20), frames: sideBySide), 0)
        XCTAssertEqual(EndgameTouch.word(at: CGPoint(x: 250, y: 20), frames: sideBySide), 1)
        XCTAssertEqual(EndgameTouch.word(at: CGPoint(x: 164, y: 20), frames: sideBySide), 0)
        XCTAssertEqual(EndgameTouch.word(at: CGPoint(x: 166, y: 20), frames: sideBySide), 1)
    }

    func test_section2_4_theTimeAndTrailingSpaceArePartOfTheRow_theNearestWordOpens() {
        // The time column is nearest the first word; the row's trailing space the last.
        XCTAssertEqual(EndgameTouch.word(at: CGPoint(x: 12, y: 20), frames: sideBySide), 0)
        XCTAssertEqual(EndgameTouch.word(at: CGPoint(x: 340, y: 20), frames: sideBySide), 1)
    }

    func test_section2_4_stackedWords_theTappedLineDecidesBeforeTheNearestWord() {
        // One over the other: a long first word and a short second, so a tap low and right is
        // nearer the first word's column and still opens the second.
        let stacked = [
            CGRect(x: 56, y: 0, width: 260, height: 44), CGRect(x: 56, y: 44, width: 90, height: 44),
        ]
        XCTAssertEqual(EndgameTouch.word(at: CGPoint(x: 300, y: 10), frames: stacked), 0)
        XCTAssertEqual(EndgameTouch.word(at: CGPoint(x: 300, y: 70), frames: stacked), 1)
        XCTAssertEqual(EndgameTouch.word(at: CGPoint(x: 12, y: 80), frames: stacked), 1)
        // Above the first line or below the last, the nearer line.
        XCTAssertEqual(EndgameTouch.word(at: CGPoint(x: 100, y: -4), frames: stacked), 0)
        XCTAssertEqual(EndgameTouch.word(at: CGPoint(x: 100, y: 95), frames: stacked), 1)
    }

    func test_section2_4_aRowWithNoWordsDrawn_hasNoWord() {
        XCTAssertNil(EndgameTouch.word(at: .zero, frames: []))
    }

    // MARK: - What a tap means (section 2.4)

    private var drawn: [EndgameTouch.DrawnRow] {
        [
            // A word row, two words side by side.
            .init(span: 0...44, words: sideBySide),
            // A sentence.
            .init(span: 44...148, words: nil),
            // A word row, two words stacked, in log space.
            .init(
                span: 148...236,
                words: [
                    CGRect(x: 56, y: 148, width: 260, height: 44),
                    CGRect(x: 56, y: 192, width: 90, height: 44),
                ]),
            // The end row.
            .init(span: 236...280, words: nil),
        ]
    }

    func test_section2_4_aTapAnywhereOnAWordRow_opensAWordInIt() {
        XCTAssertEqual(EndgameTouch.target(at: CGPoint(x: 12, y: 30), rows: drawn), .word(row: 0, word: 0))
        XCTAssertEqual(EndgameTouch.target(at: CGPoint(x: 200, y: 2), rows: drawn), .word(row: 0, word: 1))
        XCTAssertEqual(EndgameTouch.target(at: CGPoint(x: 12, y: 160), rows: drawn), .word(row: 2, word: 0))
        XCTAssertEqual(EndgameTouch.target(at: CGPoint(x: 300, y: 230), rows: drawn), .word(row: 2, word: 1))
    }

    func test_section2_4_aTapOnASentenceOrTheEndRow_goesToThatMoment() {
        XCTAssertEqual(EndgameTouch.target(at: CGPoint(x: 12, y: 50), rows: drawn), .moment(row: 1))
        XCTAssertEqual(EndgameTouch.target(at: CGPoint(x: 300, y: 140), rows: drawn), .moment(row: 1))
        XCTAssertEqual(EndgameTouch.target(at: CGPoint(x: 200, y: 260), rows: drawn), .moment(row: 3))
    }

    func test_section2_4_aTapPastTheLog_meansNothing() {
        XCTAssertNil(EndgameTouch.target(at: CGPoint(x: 100, y: -10), rows: drawn))
        XCTAssertNil(EndgameTouch.target(at: CGPoint(x: 100, y: 300), rows: drawn))
    }

    func test_section2_4_aWordRowNotYetMeasured_opensItsFirstWord() {
        let rows: [EndgameTouch.DrawnRow] = [.init(span: 0...44, words: [])]
        XCTAssertEqual(EndgameTouch.target(at: CGPoint(x: 200, y: 20), rows: rows), .word(row: 0, word: 0))
    }

    // MARK: - The record, spoken (section 3)

    private func word(_ number: Int, _ direction: Direction) -> EndgameRowWord {
        EndgameRowWord(
            clue: EndgameClue(number: number, direction: direction), cells: [0, 1, 2],
            chips: [
                EndgameChip(letter: "A", owner: "u1"), EndgameChip(letter: "B", owner: "u2"),
                EndgameChip(letter: "C", owner: nil),
            ])
    }

    private func spokenRoom() -> (rows: [EndgameRow], pick: Int) {
        let fixture = EndgameFixtures.room("four")
        let names = Dictionary(uniqueKeysWithValues: fixture.members.map { ($0.userId, $0.name) })
        let log = EndgamePlayLog(fixture.keystrokes)
        let picks = EndgameSentences.renderAll(fixture.picks) { names[$0] }
        let rows = EndgameRows.rows(
            log: log, finished: fixture.keystrokes.rows, picks: picks,
            words: EndgameRows.index(fixture.words))
        return (rows, rows.firstIndex(where: \.isPick)!)
    }

    func test_section3_everyRowIsOneElement_inTheLogsOrder() {
        let (rows, _) = spokenRoom()
        let spoken = EndgameSpokenRow.rows(rows)
        XCTAssertEqual(spoken.map(\.row), Array(rows.indices))
        XCTAssertTrue(rows.contains(where: \.isWord))
    }

    func test_section3_aWordRow_isAButtonNamingItsWord_thatOpensIt() {
        let spoken = EndgameSpokenRow.rows([.word(t: 12, event: 3, words: [word(17, .across)])])
        XCTAssertEqual(spoken.count, 1)
        XCTAssertEqual(spoken[0].kind, .word)
        XCTAssertEqual(spoken[0].label, Copy.endgame.log.openWord(label: "17 Across"))
        XCTAssertEqual(spoken[0].actions, [])
        XCTAssertEqual(spoken[0].label, "17 Across. Open word detail")
    }

    func test_section3_aRowOfSeveralWords_namesThemAll_opensTheFirst_eachOtherIsANamedAction() {
        let row = EndgameRow.word(
            t: 40, event: 9, words: [word(17, .across), word(4, .down), word(21, .down)])
        let spoken = EndgameSpokenRow.rows([row])[0]
        XCTAssertEqual(spoken.label, "17 Across, 4 Down, 21 Down. Open word detail")
        XCTAssertEqual(
            spoken.actions,
            [
                .init(name: Copy.endgame.log.openNamed(label: "4 Down"), word: 1),
                .init(name: Copy.endgame.log.openNamed(label: "21 Down"), word: 2),
            ])
        XCTAssertEqual(spoken.actions.first?.name, "Open 4 Down")
    }

    func test_section3_aWordRow_namesNobody() {
        let (rows, _) = spokenRoom()
        let names = EndgameFixtures.room("four").members.map(\.name).filter { !$0.isEmpty }
        for s in EndgameSpokenRow.rows(rows) where s.kind == .word {
            for name in names {
                XCTAssertFalse(s.label.contains(name), "\(s.label) names \(name)")
            }
        }
    }

    func test_section3_aSentenceRow_readsItsTimeAndSentence_andGoesThere() {
        let (rows, i) = spokenRoom()
        let spoken = EndgameSpokenRow.rows(rows)[i]
        XCTAssertEqual(spoken.kind, .moment)
        XCTAssertEqual(
            spoken.label, "\(EndgameSentences.clockDigits(rows[i].t)) \(rows[i].rendered!.text)")
        XCTAssertEqual(spoken.actions, [])
    }

    func test_section3_theEndRow_readsItsTimeAndFinishedBoard() {
        let spoken = EndgameSpokenRow.rows([.end(t: 125)])[0]
        XCTAssertEqual(spoken.kind, .moment)
        XCTAssertEqual(spoken.label, "2:05 \(Copy.endgame.log.finished)")
    }
}
