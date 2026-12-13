import CrossyCopy
import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

// Story's row tap (owner's pick, 2026-12-12: "tap plays the go, Play continues"). A tap on a row
// jumps the board to its go's start, plays that go at Story's pace under ROW_CAP and pauses at
// its end with the playhead across the go's last bar. Play then continues to the word's end. The
// same row again while its go plays skips to its end; at rest on its end, plays it again. Under
// Reduce Motion and VoiceOver the tap lands on the go's end with nothing travelling.

final class EndgameStoryRowTapTests: XCTestCase {
    private func k(_ cell: Int, _ user: String, _ value: String?, _ at: Double, correct: Bool = false)
        -> EndgameKeystroke
    {
        EndgameKeystroke(
            cell: cell, userId: user, value: value, atSeconds: at, correct: correct, first: correct)
    }

    private let word = EndgameWord(clue: EndgameClue(number: 7, direction: .across), cells: [10, 11, 12])

    private func story(_ events: [EndgameKeystroke]) -> EndgameWordStory {
        let log = EndgamePlayLog(EndgameKeystrokes(durationSeconds: 999, events: events, rows: []))
        return EndgameWordStory(
            replay: EndgameWordReplay(clue: word.clue, cells: word.cells, log: log), finishedAt: nil)
    }

    // Four rows, one go each: a a | b | a a | b.
    private lazy var mixed = story([
        k(10, "a", "A", 1, correct: true),
        k(11, "a", "B", 1.3),
        k(12, "b", "X", 1.5),
        k(11, "a", nil, 30),
        k(11, "a", "C", 30.4, correct: true),
        k(12, "b", "D", 100, correct: true),
    ])

    private var rows: EndgameStoryRows { EndgameStoryRows(story: mixed) }
    private var clock: EndgameSteadyClock { EndgameSteadyClock(keys: mixed.keys) }
    private var count: Int { mixed.keys.count }

    private func plan(_ row: Int) -> EndgameRowReplay {
        EndgameRowReplay(row: rows.rows[row], clock: clock)
    }

    private func atRest() -> WordDetailState {
        var d = WordDetailState(opening: word, resumePlay: false, cell: nil, at: 0)
        d.rest(count: count)
        return d
    }

    func test_theFixtureHasFourRows_oneGoEach() {
        XCTAssertEqual(rows.rows.map(\.range), [0..<2, 2..<3, 3..<5, 5..<6])
    }

    // MARK: The plan

    func test_rowCap_isAboutTwoSeconds() {
        XCTAssertEqual(EndgameStoryNumbers.rowCap, 2)
    }

    func test_aRowsReplay_runsFromItsGosStart_toItsGosEnd() {
        let p = plan(2)
        XCTAssertEqual(p.row, 2)
        XCTAssertEqual(p.from, 3)
        XCTAssertEqual(p.to, 5)
    }

    func test_aShortRowsReplay_keepsStorysStep_aBeatIn_andAClosingStep() {
        let p = plan(2)
        XCTAssertEqual(p.clock.step, 0.25, accuracy: 1e-9)
        XCTAssertEqual(p.clock.beat, 0.25, accuracy: 1e-9)
        // A beat to open the go, two keystrokes, and the closing step across the last bar.
        XCTAssertEqual(p.duration, 0.25 + 2 * 0.25 + 0.25, accuracy: 1e-9)
        // The first row has no go before it: no beat.
        XCTAssertEqual(plan(0).duration, 3 * 0.25, accuracy: 1e-9)
    }

    func test_aRowsReplay_keepsStorysStep_evenWhenTheWordsReplayIsCompressed() {
        // 100 keystrokes by one person push the whole word's step under 0.25; a short row's
        // replay still steps at 0.25.
        let long = story(
            [k(10, "b", "Q", 0)] + (1...100).map { k(10 + $0 % 3, "a", "A", Double($0), correct: true) }
                + [k(12, "b", "Z", 500)])
        let wordClock = EndgameSteadyClock(keys: long.keys)
        XCTAssertLessThan(wordClock.step, 0.25)
        let last = EndgameStoryRows(story: long).rows.last!
        XCTAssertEqual(EndgameRowReplay(row: last, clock: wordClock).clock.step, 0.25, accuracy: 1e-9)
    }

    func test_aLongMergedRowsReplay_compressesToFitTheCap_keepingItsShape() {
        // b's one keystroke, then a's twenty in three goes, merged into one row.
        var events = [k(10, "b", "Q", 0, correct: true)]
        for i in 0..<20 { events.append(k(10 + i % 3, "a", "A", 1 + Double(i / 7) * 40 + Double(i % 7), correct: true)) }
        let long = story(events)
        let longRows = EndgameStoryRows(story: long)
        XCTAssertEqual(longRows.rows.count, 2)
        XCTAssertEqual(longRows.rows[1].goes.count, 3, "three goes merged")
        let p = EndgameRowReplay(row: longRows.rows[1], clock: EndgameSteadyClock(keys: long.keys))
        XCTAssertEqual(p.from, 1)
        XCTAssertEqual(p.to, 21)
        XCTAssertEqual(p.duration, EndgameStoryNumbers.rowCap, accuracy: 1e-9)
        XCTAssertLessThan(p.clock.step, 0.25)
        XCTAssertEqual(p.clock.beat / p.clock.step, 1, accuracy: 1e-9, "step and beat shrink together")
    }

    // MARK: The clock stops at the go's end

    func test_aRunToAStop_landsNothingPastIt_andClosesAcrossItsLastBar() {
        let c = clock
        let lands = c.lands(from: 3, to: 5)
        XCTAssertEqual(lands.count, 2)
        XCTAssertEqual(c.step(elapsed: 99, from: 3, to: 5), 5)
        XCTAssertEqual(c.duration(from: 3, to: 5), lands.last! + c.step, accuracy: 1e-9)
        XCTAssertEqual(c.position(elapsed: lands.last!, from: 3, to: 5), 5, accuracy: 1e-9)
        XCTAssertEqual(c.position(elapsed: 99, from: 3, to: 5), 6, accuracy: 1e-9)
    }

    // MARK: The tap

    func test_aTapAtRest_jumpsToTheGosStart_andPlaysIt() {
        var d = atRest()
        XCTAssertEqual(d.tap(plan(2), instant: false, at: 10), .play)
        XCTAssertTrue(d.running)
        XCTAssertEqual(d.replaying, 2)
        XCTAssertEqual(d.step(at: 10, clock: clock, count: count), 3, "the go's start")
        XCTAssertEqual(d.step(at: 10 + 0.5, clock: clock, count: count), 4)
        XCTAssertEqual(d.step(at: 10 + 0.75, clock: clock, count: count), 5)
        XCTAssertEqual(d.step(at: 10 + 5, clock: clock, count: count), 5, "nothing past the go")
    }

    func test_aRowsReplay_isDoneAtItsDuration_andPausesAtTheGosEnd() {
        var d = atRest()
        d.tap(plan(2), instant: false, at: 10)
        XCTAssertFalse(d.done(at: 10 + 0.99, clock: clock))
        XCTAssertTrue(d.done(at: 10 + 1.0, clock: clock))
        d.settle(count: count)
        XCTAssertFalse(d.running)
        XCTAssertNil(d.replaying)
        XCTAssertTrue(d.parked)
        XCTAssertEqual(d.step(at: 20, clock: clock, count: count), 5)
        // Parked across the go's last bar, not on its leading edge.
        XCTAssertEqual(d.position(at: 20, clock: clock, count: count), 6, accuracy: 1e-9)
        XCTAssertEqual(d.closesAt, 5)
        XCTAssertFalse(d.atRest(at: 20, clock: clock, count: count))
    }

    func test_aWholeReplaysEnd_stillRests_withTheWordWhole() {
        var d = WordDetailState(opening: word, resumePlay: false, cell: nil, at: 0)
        d.settle(count: count)
        XCTAssertFalse(d.parked)
        XCTAssertTrue(d.atRest(at: 99, clock: clock, count: count))
        XCTAssertNil(d.closesAt)
    }

    func test_theSameRowTappedWhileItsGoPlays_skipsToTheGosEnd() {
        var d = atRest()
        d.tap(plan(2), instant: false, at: 10)
        XCTAssertEqual(d.tap(plan(2), instant: false, at: 10.3), .skip)
        XCTAssertFalse(d.running)
        XCTAssertTrue(d.parked)
        XCTAssertEqual(d.step(at: 11, clock: clock, count: count), 5)
        XCTAssertEqual(d.closesAt, 5)
    }

    func test_theSameRowTappedAtRestOnItsEnd_playsTheGoAgain() {
        var d = atRest()
        d.tap(plan(2), instant: false, at: 10)
        d.settle(count: count)
        XCTAssertEqual(d.tap(plan(2), instant: false, at: 20), .play)
        XCTAssertTrue(d.running)
        XCTAssertEqual(d.step(at: 20, clock: clock, count: count), 3)
    }

    func test_anotherRowTapped_atRestOrMidReplay_startsThatRowsGo() {
        var d = atRest()
        d.tap(plan(2), instant: false, at: 10)
        XCTAssertEqual(d.tap(plan(1), instant: false, at: 10.3), .play)
        XCTAssertEqual(d.replaying, 1)
        XCTAssertEqual(d.step(at: 10.3, clock: clock, count: count), 2)
        d.settle(count: count)
        XCTAssertEqual(d.tap(plan(3), instant: false, at: 20), .play)
        XCTAssertEqual(d.replaying, 3)
        XCTAssertEqual(d.step(at: 20, clock: clock, count: count), 5)
    }

    func test_aRowTappedDuringTheWholeReplay_cutsToThatGo() {
        var d = WordDetailState(opening: word, resumePlay: false, cell: nil, at: 0)
        XCTAssertEqual(d.tap(plan(1), instant: false, at: 1.2), .play)
        XCTAssertEqual(d.replaying, 1)
        XCTAssertEqual(d.step(at: 1.2, clock: clock, count: count), 2)
        XCTAssertTrue(d.done(at: 1.2 + plan(1).duration, clock: clock))
    }

    func test_underReduceMotionOrVoiceOver_aTapLandsOnTheGosEnd_withNothingTravelling() {
        var d = atRest()
        XCTAssertEqual(d.tap(plan(2), instant: true, at: 10), .land)
        XCTAssertFalse(d.running)
        XCTAssertTrue(d.parked)
        XCTAssertEqual(d.step(at: 10, clock: clock, count: count), 5)
        // Again: it stays on the go's end.
        XCTAssertEqual(d.tap(plan(2), instant: true, at: 11), .land)
        XCTAssertFalse(d.running)
        XCTAssertEqual(d.step(at: 11, clock: clock, count: count), 5)
    }

    func test_scrubbingMidReplay_cancelsIt() {
        var d = atRest()
        d.tap(plan(2), instant: false, at: 10)
        d.hold(1, head: 12, underFinger: true)
        XCTAssertFalse(d.running)
        XCTAssertNil(d.replaying)
        XCTAssertFalse(d.parked)
        XCTAssertNil(d.closesAt)
        XCTAssertEqual(d.step(at: 11, clock: clock, count: count), 1)
    }

    func test_aChangeOfRate_keepsTheRowsReplay() {
        var d = atRest()
        d.tap(plan(2), instant: false, at: 10)
        d.retime(rate: 2, at: 10.25)
        XCTAssertEqual(d.replaying, 2)
        XCTAssertEqual(d.step(at: 99, clock: clock, count: count), 5, "still stops at the go's end")
    }

    // MARK: Play continues

    func test_playAfterTheGosPause_continuesFromThePlayheadToTheWordsEnd() {
        var d = atRest()
        d.tap(plan(1), instant: false, at: 10)
        d.settle(count: count)
        d.play(count: count, at: 20)
        XCTAssertTrue(d.running)
        XCTAssertNil(d.replaying, "the whole word's replay, not the row's")
        XCTAssertFalse(d.parked)
        XCTAssertEqual(d.step(at: 20, clock: clock, count: count), 3)
        XCTAssertEqual(d.leavesFrom, 3, "it sets off from the end of the go's last bar")
        XCTAssertTrue(d.done(at: 20 + clock.duration(from: 3), clock: clock))
        d.settle(count: count)
        XCTAssertTrue(d.atRest(at: 99, clock: clock, count: count))
    }

    func test_playAfterTheLastRowsPause_playsTheWordFromTheTop() {
        var d = atRest()
        d.tap(plan(3), instant: false, at: 10)
        d.settle(count: count)
        XCTAssertTrue(d.atRest(at: 20, clock: clock, count: count), "the last go's end is the word whole")
        d.play(count: count, at: 20)
        XCTAssertEqual(d.step(at: 20, clock: clock, count: count), 0)
        XCTAssertNil(d.leavesFrom)
    }

    /// The play button's spoken label: Pause while anything plays; mid-word, Play resumes from
    /// the playhead; at the top or with the word whole, Play replays the word.
    func test_thePlayButtonsLabel_saysResumeMidWord() {
        let label = "7 Across"
        XCTAssertEqual(
            EndgameStoryText.playLabel(running: true, step: 3, count: 6, label: label),
            Copy.endgame.word.pauseReplay)
        XCTAssertEqual(
            EndgameStoryText.playLabel(running: false, step: 3, count: 6, label: label),
            Copy.endgame.word.resumeReplay)
        XCTAssertEqual(
            EndgameStoryText.playLabel(running: false, step: 6, count: 6, label: label),
            Copy.endgame.word.replay(label: label))
        XCTAssertEqual(
            EndgameStoryText.playLabel(running: false, step: 0, count: 6, label: label),
            Copy.endgame.word.replay(label: label))
    }

    func test_aRigsScript_tapsAStoryRow() {
        XCTAssertEqual(EndgameCommand.scripted("go:2"), .tapRow(row: 2))
        XCTAssertEqual(EndgameCommand.scripted("row:2"), .land(row: 2), "row: stays the list's moment")
        XCTAssertEqual(EndgameCommand.scripted("replay"), .toggleWord, "Story's own play button")
        XCTAssertEqual(EndgameCommand.scripted("play"), .toggle, "play stays the board's")
    }

    // MARK: The marked row

    func test_whileARowsGoPlays_theMarkedRowIsTheTappedRow_fromItsFirstStep() {
        let s = mixed
        // Step 3 is the boundary: by the tick rule it sits in row 1, the go before.
        XCTAssertEqual(rows.row(atStep: 3, in: s), 1)
        XCTAssertEqual(rows.marked(step: 3, replaying: 2, atRest: false, in: s), 2)
        XCTAssertEqual(rows.marked(step: 0, replaying: 0, atRest: false, in: s), 0)
        XCTAssertEqual(rows.marked(step: 3, replaying: nil, atRest: false, in: s), 1)
        XCTAssertNil(rows.marked(step: 6, replaying: nil, atRest: true, in: s))
    }

    // MARK: The playhead on the tape

    private func barEnd(_ layout: EndgameTapeLayout, _ step: Int) -> CGFloat {
        layout.ticks[step - 1].x + layout.ticks[step - 1].width
    }

    func test_aRowsReplay_endsWithThePlayheadAtTheEndOfTheGosLastBar() {
        let layout = EndgameTapeLayout(story: mixed, fit: 200, beat: clock.beatRatio)
        let p = plan(2)
        let end = p.clock.position(elapsed: p.duration, from: p.from, to: p.to)
        let x = layout.head(position: end, thumb: nil, atRest: false, closesAt: 5)
        XCTAssertEqual(x, barEnd(layout, 5), accuracy: 1e-6)
        XCTAssertEqual(layout.step(at: x), 5, "the next go's tick stays dark")
        // On the way across the last bar.
        let landed = p.clock.lands(from: p.from, to: p.to).last!
        let mid = p.clock.position(elapsed: (landed + p.duration) / 2, from: p.from, to: p.to)
        let midX = layout.head(position: mid, thumb: nil, atRest: false, closesAt: 5)
        XCTAssertGreaterThan(midX, layout.ticks[4].x)
        XCTAssertLessThan(midX, barEnd(layout, 5))
    }

    func test_parkedAtAGosEnd_thePlayheadStaysAtTheEndOfItsLastBar() {
        let layout = EndgameTapeLayout(story: mixed, fit: 200, beat: clock.beatRatio)
        var d = atRest()
        d.tap(plan(1), instant: true, at: 10)
        let x = layout.head(
            position: d.position(at: 11, clock: clock, count: count), thumb: nil, atRest: false,
            closesAt: d.closesAt)
        XCTAssertEqual(x, barEnd(layout, 3), accuracy: 1e-6)
    }

    func test_playFromAGosEnd_setsOffFromTheEndOfItsBar_withoutAJumpBack() {
        let layout = EndgameTapeLayout(story: mixed, fit: 200, beat: clock.beatRatio)
        let start = layout.head(position: 3, thumb: nil, atRest: false, leavesFrom: 3)
        XCTAssertEqual(start, barEnd(layout, 3), accuracy: 1e-6)
        var last = start
        for hundredth in 0...100 {
            let x = layout.head(
                position: 3 + Double(hundredth) / 100, thumb: nil, atRest: false, leavesFrom: 3)
            XCTAssertGreaterThanOrEqual(x, last - 1e-9)
            last = x
        }
        // It arrives where the whole replay would: the next keystroke's tick.
        XCTAssertEqual(layout.head(position: 4, thumb: nil, atRest: false, leavesFrom: 3), layout.ticks[3].x)
        XCTAssertEqual(layout.step(at: layout.head(position: 3.99, thumb: nil, atRest: false, leavesFrom: 3)), 3)
    }
}
