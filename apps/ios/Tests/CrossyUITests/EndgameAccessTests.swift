import CrossyCopy
import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

// The endgame without motion and through a screen reader (ENDGAME-SURFACE.md section 3, ROADMAP
// 18.5.5): the list's model, the board read one word at a time, Story's rows read one go at a
// time, the speed a swipe can step, the order a screen reader reaches things in, and what the
// play says aloud.

final class EndgameAccessTests: XCTestCase {
    private func clue(_ n: Int, _ d: Direction) -> EndgameClue { EndgameClue(number: n, direction: d) }

    private func room(_ key: String = "four")
        -> (fixture: EndgameFixture, rows: [EndgameRow], picks: [RenderedPick])
    {
        let fixture = EndgameFixtures.room(key)
        let names = Dictionary(uniqueKeysWithValues: fixture.members.map { ($0.userId, $0.name) })
        let log = EndgamePlayLog(fixture.keystrokes)
        let picks = EndgameSentences.renderAll(fixture.picks) { names[$0] }
        let rows = EndgameRows.told(
            log: log, finished: fixture.keystrokes.rows, picks: fixture.picks, words: fixture.words
        ) { names[$0] }
        return (fixture, rows, picks)
    }

    // MARK: - The list (section 3)

    func test_section3_theListWithKeystrokes_isThePicksInTheLogsOrder_endingOnTheFinishedBoard() {
        let (fixture, rows, _) = room()
        let list = EndgameListModel(rows: rows, words: fixture.words)
        let expected = rows.indices.filter { !rows[$0].isWord }
        XCTAssertEqual(list.items.map(\.id), expected)
        XCTAssertNil(list.items.last?.pick)
        XCTAssertEqual(list.end, rows.count - 1)
        XCTAssertTrue(list.items.dropLast().allSatisfy { $0.pick != nil })
    }

    func test_section3_theListWithoutKeystrokes_isThePicksAsSent_thenTheFinishedBoard() {
        let (_, _, picks) = room()
        let list = EndgameListModel(picks: picks)
        XCTAssertEqual(list.items.count, picks.count + 1)
        XCTAssertEqual(list.items.dropLast().map { $0.pick }, picks.map { Optional($0) })
        XCTAssertNil(list.items.last?.pick)
        XCTAssertEqual(list.end, list.items.last?.id)
        // A person without the keystrokes has no word view: nothing opens from the list.
        XCTAssertTrue(list.items.allSatisfy(\.opens.isEmpty))
    }

    func test_section3_theListStartsOnTheFinishedBoard_andStepsAroundARing() {
        let (fixture, rows, _) = room()
        let list = EndgameListModel(rows: rows, words: fixture.words)
        let ids = list.items.map(\.id)
        XCTAssertEqual(list.step(from: nil, by: 1), ids[0])
        XCTAssertEqual(list.step(from: list.end, by: 1), ids[0])
        XCTAssertEqual(list.step(from: ids[0], by: -1), list.end)
        XCTAssertEqual(list.step(from: ids[0], by: 1), ids[1])
        // No picks: the finished board alone, which every step stays on.
        XCTAssertEqual(EndgameListModel(picks: []).step(from: nil, by: 1), 0)
    }

    func test_section3_aListRow_readsItsTimeAndSentence_andOpensTheWordsItNames() {
        let (fixture, rows, _) = room()
        let list = EndgameListModel(rows: rows, words: fixture.words)
        let known = Set(fixture.words.map(\.clue))
        for item in list.items {
            guard let pick = item.pick else {
                XCTAssertEqual(
                    item.spoken, "\(EndgameSentences.clockDigits(item.t)) \(Copy.endgame.log.finished)")
                continue
            }
            XCTAssertEqual(item.spoken, "\(EndgameSentences.clockDigits(item.t)) \(pick.text)")
            // Each word its sentences name, once, in order, as a named action.
            var seen = Set<EndgameClue>()
            XCTAssertEqual(item.opens, pick.clues.filter { known.contains($0) && seen.insert($0).inserted })
        }
        XCTAssertTrue(list.items.contains { !$0.opens.isEmpty }, "the fixture names a word somewhere")
        let named = list.items.first { !$0.opens.isEmpty }!
        XCTAssertEqual(
            named.actions.map(\.name),
            named.opens.map { Copy.endgame.log.openNamed(label: EndgameSentences.clueName($0)) })
    }

    // MARK: - The board, read one word at a time (section 3)

    private let words = [
        EndgameWord(clue: EndgameClue(number: 4, direction: .down), cells: [3, 8]),
        EndgameWord(clue: EndgameClue(number: 1, direction: .across), cells: [0, 1, 2, 3]),
        EndgameWord(clue: EndgameClue(number: 1, direction: .down), cells: [0, 5]),
        EndgameWord(clue: EndgameClue(number: 5, direction: .across), cells: [5, 6, 7, 8]),
    ]

    func test_section3_theBoardReadsItsWordsInClueOrder_acrossThenDown() {
        let reading = EndgameBoardReading(words: words)
        XCTAssertEqual(
            reading.words.map(\.clue),
            [clue(1, .across), clue(5, .across), clue(1, .down), clue(4, .down)])
    }

    func test_section3_aWordOnTheBoard_readsItsNameAndTheLettersItHoldsThen_anEmptySquareBlank() {
        let reading = EndgameBoardReading(words: words)
        let letters: [Int: String] = [0: "E", 1: "C", 3: "O"]
        XCTAssertEqual(reading.value(at: 0) { letters[$0] }, "1 Across: E C blank O")
        XCTAssertEqual(
            reading.value(at: 0) { letters[$0] },
            Copy.endgame.board.word(
                label: "1 Across", letters: "E C \(Copy.endgame.board.blank) O"))
        XCTAssertEqual(reading.value(at: 1) { _ in nil }, "5 Across: blank blank blank blank")
        XCTAssertNil(reading.value(at: 9) { letters[$0] })
        XCTAssertNil(EndgameBoardReading(words: []).value(at: 0) { _ in nil })
    }

    func test_section3_aSwipeMovesOneWord_andStopsAtEitherEnd() {
        let reading = EndgameBoardReading(words: words)
        XCTAssertEqual(reading.adjusted(0, by: 1), 1)
        XCTAssertEqual(reading.adjusted(3, by: 1), 3)
        XCTAssertEqual(reading.adjusted(0, by: -1), 0)
        XCTAssertEqual(reading.adjusted(2, by: -1), 1)
    }

    func test_section3_theBoardsHint_saysAWordOpens_onlyWhereOneCan() {
        XCTAssertEqual(EndgameBoardReading.hint(canOpen: true), Copy.endgame.board.hint)
        XCTAssertEqual(EndgameBoardReading.hint(canOpen: false), Copy.endgame.board.hintRead)
    }

    func test_section3_theBoardsLabel_withoutTheKeystrokes_isTheFinishedBoard() {
        XCTAssertEqual(
            EndgameBoardReading.finishedLabel(cols: 15, rows: 15), "The finished board, 15 by 15")
    }

    // MARK: - Story's rows, one go at a time (section 3)

    func test_section3_aStoryRow_readsItsTime_thenWhatItLeft_rightWrongAndErased() {
        let marks: [EndgameWordStory.Mark] = [
            .typed("G", correct: true), .stands("A", correct: true, by: "u2"),
            .typed("X", correct: false), .erased("Q"), .empty, .typed("Y", correct: true),
        ]
        XCTAssertEqual(
            EndgameStorySpoken.row(time: "5:59 to 8:56", marks: marks),
            "5:59 to 8:56. Typed G Y. Wrong letter X. Erased Q.")
    }

    func test_section3_aStoryRow_saysOnlyWhatItHas() {
        XCTAssertEqual(
            EndgameStorySpoken.row(time: "0:42", marks: [.typed("A", correct: true)]),
            "0:42. Typed A.")
        XCTAssertEqual(
            EndgameStorySpoken.row(
                time: "1:10", marks: [.typed("X", correct: false), .typed("Z", correct: false)]),
            "1:10. Wrong letters X Z.")
        XCTAssertEqual(
            EndgameStorySpoken.row(
                time: "2:00", marks: [.erased("E"), .stands("B", correct: true, by: "u1")]),
            "2:00. Erased E.")
        XCTAssertEqual(
            EndgameStorySpoken.row(time: "3:00", marks: [.stands("B", correct: true, by: "u1"), .empty]),
            "3:00. \(Copy.endgame.word.rowSame)")
    }

    func test_section3_storyRowsNameNobody_onEveryFixtureWord() {
        for key in ["four", "seven", "sittings"] {
            let fixture = EndgameFixtures.room(key)
            let log = EndgamePlayLog(fixture.keystrokes)
            let names = fixture.members.map(\.name).filter { !$0.isEmpty }
            for word in fixture.words {
                let replay = EndgameWordReplay(clue: word.clue, cells: word.cells, log: log)
                let story = EndgameWordStory(replay: replay, finishedAt: nil)
                for row in EndgameStoryRows(story: story).rows {
                    let spoken = EndgameStorySpoken.row(
                        time: row.time(EndgameSentences.clockDigits), marks: row.marks)
                    for name in names {
                        XCTAssertFalse(spoken.contains(name), "\(spoken) names \(name)")
                    }
                }
            }
        }
    }

    // MARK: - The speed, by a swipe (section 2.6 and 3)

    func test_section3_theSpeedReadsPlaybackSpeed_thenItsValue_orThePlayingSpeedWhileHeld() {
        let en = Locale(identifier: "en_US")
        let unheld = EndgameSpeed.spoken(chosen: 1.5, held: false, locale: en)
        XCTAssertEqual(unheld.label, "Playback speed")
        XCTAssertEqual(unheld.value, "1.5×")
        XCTAssertEqual(EndgameSpeed.spoken(chosen: 1, held: true, locale: en).value, "Playing at 2×")
    }

    func test_section2_6_aSwipeUpOrDown_stepsTheSpeed_andStopsAtEitherEnd() {
        // The hold's way for a screen reader: a swipe up reaches 2x, which a hold of 1x plays at.
        XCTAssertEqual(EndgameSpeed.adjusted(1, by: 1), 1.5)
        XCTAssertEqual(EndgameSpeed.adjusted(1.5, by: 1), 2)
        XCTAssertEqual(EndgameSpeed.adjusted(2, by: 1), 2)
        XCTAssertEqual(EndgameSpeed.adjusted(1, by: -1), 0.75)
        XCTAssertEqual(EndgameSpeed.adjusted(0.5, by: -1), 0.5)
        XCTAssertEqual(EndgameSpeed.adjusted(1.2, by: 1), 1.5, "off the steps: the next one up")
        XCTAssertEqual(EndgameSpeed.adjusted(1.2, by: -1), 1, "off the steps: the next one down")
    }

    // MARK: - The order a screen reader reaches things in

    func test_section3_theBoardFirst_thenTheHead_theFinish_theControls_andTheRecord() {
        let order = EndgameReadingOrder.parts
        XCTAssertEqual(order, [.board, .head, .finish, .transport, .record])
        let priorities = order.map(EndgameReadingOrder.priority)
        XCTAssertEqual(priorities, priorities.sorted(by: >), "earlier reads first: a higher priority")
        XCTAssertEqual(Set(priorities).count, priorities.count)
    }

    // MARK: - What the play says (section 3)

    func test_section3_whilePlayRunsNothingIsAnnounced_aStepSaysItsMomentPolitely() throws {
        let (_, rows, _) = room()
        let pick = try XCTUnwrap(rows.first { $0.isPick })
        let end = try XCTUnwrap(rows.last)
        let sentence = try XCTUnwrap(pick.rendered).text
        // A screen reader hears the transport while play runs, not a stream of sentences.
        XCTAssertNil(EndgamePlayVoice.step(onto: pick, playing: true))
        XCTAssertNil(EndgamePlayVoice.step(onto: end, playing: true))
        // A step stops play and says the moment it lands on: its time and its sentence.
        XCTAssertEqual(
            EndgamePlayVoice.step(onto: pick, playing: false),
            "\(EndgameSentences.clockDigits(pick.t)) \(sentence)")
        XCTAssertEqual(
            EndgamePlayVoice.step(onto: end, playing: false),
            "\(EndgameSentences.clockDigits(end.t)) \(Copy.endgame.log.finished)")
    }
}
