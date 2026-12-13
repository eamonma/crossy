import CrossyCopy
import CrossyDesign
import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

// Story, iOS's word view (ENDGAME-SURFACE.md section 5): a word's keystrokes cut into goes, one
// person's back-to-back goes merged into a row, the Steady replay clock, the tape as that clock's
// time axis, the ring of words, and what the head and the playhead say.

final class EndgameWordStoryTests: XCTestCase {
    private func k(_ cell: Int, _ user: String, _ value: String?, _ at: Double, correct: Bool = false)
        -> EndgameKeystroke
    {
        EndgameKeystroke(
            cell: cell, userId: user, value: value, atSeconds: at, correct: correct, first: correct)
    }

    private let clue = EndgameClue(number: 7, direction: .across)

    private func story(_ events: [EndgameKeystroke], finishedAt: Double? = nil) -> EndgameWordStory {
        let log = EndgamePlayLog(EndgameKeystrokes(durationSeconds: 999, events: events, rows: []))
        return EndgameWordStory(
            replay: EndgameWordReplay(clue: clue, cells: [10, 11, 12], log: log), finishedAt: finishedAt)
    }

    // Squares 10, 11, 12 are the word; 40 is elsewhere.
    private lazy var mixed = story(
        [
            k(10, "a", "A", 1, correct: true),
            k(11, "a", "B", 1.3),
            k(40, "a", "Q", 1.4),
            k(12, "b", "X", 1.5),
            k(11, "a", nil, 30),
            k(11, "a", "C", 30.4, correct: true),
            k(12, "b", "D", 100, correct: true),
        ], finishedAt: 100)

    // MARK: The numbers

    func test_theWordNumbers_areTheSpecs() {
        XCTAssertEqual(EndgameStoryNumbers.goGap, 20)
        XCTAssertEqual(EndgameStoryNumbers.wordStep, 0.25)
        XCTAssertEqual(EndgameStoryNumbers.goBeat, 0.25)
        XCTAssertEqual(EndgameStoryNumbers.wordCap, 12)
        XCTAssertEqual(EndgameStoryNumbers.wordFloor, 0.08)
    }

    // MARK: Goes

    func test_aGoIsOnePersonsRun_inKeystrokeOrder_andCoversEveryKeystroke() {
        let s = mixed
        XCTAssertEqual(s.goes.map(\.userId), ["a", "b", "a", "b"])
        XCTAssertEqual(s.goes.map(\.range), [0..<2, 2..<3, 3..<5, 5..<6])
        XCTAssertEqual(s.goes.map(\.at), [1, 1.5, 30, 100])
        XCTAssertEqual(s.goes.flatMap { Array($0.range) }, Array(0..<s.keys.count))
    }

    func test_aGoEndsAfter20SecondsOfQuiet_evenForTheSamePerson() {
        let s = story([
            k(10, "a", "A", 1, correct: true), k(11, "a", "C", 2, correct: true),
            k(12, "a", "D", 21.9, correct: true), k(10, "a", "A", 42, correct: true),
        ])
        // 19.9 s of quiet keeps the go; 20.1 s ends it.
        XCTAssertEqual(s.goes.map(\.range), [0..<3, 3..<4])
        XCTAssertEqual(
            EndgameSteadyClock.goStarts(s.keys, goGap: 20), s.goes.map(\.range.lowerBound))
    }

    func test_theWordAfterEachGo() {
        let s = mixed
        XCTAssertEqual(s.after[0], [.typed("A", correct: true), .typed("B", correct: false), .empty])
        XCTAssertEqual(
            s.after[1],
            [
                .stands("A", correct: true, by: "a"), .stands("B", correct: false, by: "a"),
                .typed("X", correct: false),
            ])
        XCTAssertEqual(
            s.after[2],
            [
                .stands("A", correct: true, by: "a"), .typed("C", correct: true),
                .stands("X", correct: false, by: "b"),
            ])
        XCTAssertEqual(s.after[3][2], .typed("D", correct: true))
    }

    func test_anErasureLeftStandingShowsTheLetterThatWent() {
        let s = story([k(10, "a", "Z", 1), k(10, "b", nil, 5)])
        XCTAssertEqual(s.after[1][0], .erased("Z"))
    }

    func test_aStepKnowsItsGo() {
        let s = mixed
        XCTAssertNil(s.go(atStep: 0))
        XCTAssertEqual([1, 2, 3, 4, 5, 6].map { s.go(atStep: $0) }, [0, 0, 1, 2, 2, 3])
    }

    // MARK: Merging one person's back-to-back goes

    /// One person comes back with nothing wrong; another types a wrong letter and fixes it, then
    /// comes back twice more with nothing wrong.
    private lazy var mergeStory = story(
        [
            k(10, "a", "A", 1, correct: true),
            k(11, "a", "C", 40, correct: true),
            k(12, "b", "X", 50),
            k(12, "b", "D", 100, correct: true),
            k(10, "b", "A", 130, correct: true),
            k(11, "b", "C", 160, correct: true),
        ], finishedAt: 100)

    func test_backToBackGoesByOnePersonMerge_whenNoWrongLetterAppearedOrWasFixed() {
        let s = mergeStory
        XCTAssertEqual(s.goes.count, 6)
        let rows = EndgameStoryRows(story: s).rows
        XCTAssertEqual(rows.map(\.goes), [0..<2, 2..<3, 3..<4, 4..<6])
        XCTAssertEqual(rows.map(\.userId), ["a", "b", "b", "b"])
        XCTAssertEqual(rows[0].range, 0..<2)
        XCTAssertEqual(rows[0].at, 1)
        XCTAssertEqual(rows[0].last, 40)
        XCTAssertEqual(rows[3].at, 130)
        XCTAssertEqual(rows[3].last, 160)
    }

    func test_aRowRemainsWhereAWrongLetterAppeared_andWhereOneWasFixed() {
        let rows = EndgameStoryRows(story: mergeStory).rows
        XCTAssertEqual(rows[1].goes.count, 1)
        XCTAssertEqual(rows[2].goes.count, 1)
        XCTAssertEqual(rows[1].marks[2], .typed("X", correct: false))
        XCTAssertEqual(rows[2].marks[2], .typed("D", correct: true))
    }

    func test_aRowRemainsWhereTheWordChangedHands() {
        let s = story([
            k(10, "a", "A", 1, correct: true), k(11, "b", "C", 2, correct: true),
            k(12, "a", "D", 3, correct: true),
        ])
        XCTAssertEqual(EndgameStoryRows(story: s).rows.map(\.goes), [0..<1, 1..<2, 2..<3])
    }

    func test_aMergedRowIsTheWordAsItsLastGoLeftIt_withEveryLetterTheRowTyped() {
        let rows = EndgameStoryRows(story: mergeStory).rows
        XCTAssertEqual(rows[0].marks, [.typed("A", correct: true), .typed("C", correct: true), .empty])
        XCTAssertEqual(
            rows[3].marks,
            [.typed("A", correct: true), .typed("C", correct: true), .stands("D", correct: true, by: "b")])
    }

    func test_aStepKnowsItsRow() {
        let s = mergeStory
        let rows = EndgameStoryRows(story: s)
        XCTAssertNil(rows.row(atStep: 0, in: s))
        XCTAssertEqual((1...6).map { rows.row(atStep: $0, in: s) }, [0, 0, 1, 2, 3, 3])
    }

    func test_mergingKeepsEveryGoOnce_inOrder_onEveryFixtureWord() {
        for room in EndgameFixtures.all {
            let log = EndgamePlayLog(room.keystrokes)
            for word in room.words {
                let s = EndgameWordStory(
                    replay: EndgameWordReplay(clue: word.clue, cells: word.cells, log: log), finishedAt: nil)
                let rows = EndgameStoryRows(story: s).rows
                XCTAssertEqual(rows.flatMap { Array($0.goes) }, Array(s.goes.indices))
                for row in rows {
                    XCTAssertEqual(Set(s.goes[row.goes].map(\.userId)), [row.userId])
                    if row.goes.count > 1 {
                        XCTAssertTrue(row.goes.allSatisfy { !s.eventful($0) }, "only quiet goes merge")
                    }
                }
            }
        }
    }

    /// A merged row reads like any other. Its time is the span of its goes, first to last
    /// (endgame.word.span), and it says no count; a row of one go keeps its one time.
    func test_aMergedRowsTimeIsItsSpan_andSaysNoCount() {
        let clock: (Double) -> String = { EndgameSentences.clockDigits($0) }
        var merged = 0
        for room in EndgameFixtures.all {
            let log = EndgamePlayLog(room.keystrokes)
            for word in room.words {
                let s = EndgameWordStory(
                    replay: EndgameWordReplay(clue: word.clue, cells: word.cells, log: log), finishedAt: nil)
                for row in EndgameStoryRows(story: s).rows {
                    let time = row.time(clock)
                    if row.goes.count > 1 {
                        merged += 1
                        XCTAssertEqual(time, Copy.endgame.word.span(first: clock(row.at), last: clock(row.last)))
                    } else {
                        XCTAssertEqual(time, clock(row.at))
                    }
                }
            }
        }
        XCTAssertGreaterThan(merged, 0, "the fixtures hold a merged row")
    }

    /// In the time column a span breaks onto two lines before its last time, so the column is a
    /// word wider for it and not a whole time wider. One go's time stays one line.
    func test_aSpanBreaksOntoTwoLines_soTheTimeColumnGrowsByAWord() {
        XCTAssertEqual(EndgameStoryRows.lines(ofTime: "15:14"), ["15:14"])
        let span = Copy.endgame.word.span(first: "29:23", last: "33:30")
        let lines = EndgameStoryRows.lines(ofTime: span)
        XCTAssertEqual(lines, ["29:23 to", "33:30"])
        let plain = EndgameStoryRows.timeWidth(longest: "29:23", size: 13)
        let column = EndgameStoryRows.timeWidth(times: ["8:24", "29:23", span], size: 13)
        XCTAssertGreaterThan(column, plain)
        XCTAssertLessThan(column, plain + 22, "a word wider, not a time wider")
        XCTAssertEqual(
            EndgameStoryRows.timeWidth(times: ["8:24", "15:14"], size: 13),
            EndgameStoryRows.timeWidth(longest: "15:14", size: 13))
    }

    // MARK: The Steady replay

    private func near(_ a: [Double], _ b: [Double], line: UInt = #line) {
        XCTAssertEqual(a.count, b.count, line: line)
        for (x, y) in zip(a, b) { XCTAssertEqual(x, y, accuracy: 1e-9, line: line) }
    }

    func test_steady_everyKeystrokeTakesOneStep_aChangeOfGoOneBeat_andNothingElsePauses() {
        // a a | b | a a | b, with 69.6 s of real time before the last: no other pause.
        let clock = EndgameSteadyClock(keys: mixed.keys)
        XCTAssertEqual(clock.step, 0.25)
        XCTAssertEqual(clock.beat, 0.25)
        // The first lands one step in.
        near(clock.lands(from: 0), [0.25, 0.5, 1.0, 1.5, 1.75, 2.25])
        XCTAssertEqual(clock.duration(from: 0), 2.5, accuracy: 1e-9, "a closing step to see it land")
    }

    func test_steady_aReplayPastTheCapTakesAShorterStepForAllOfIt_downToTheFloor() {
        func clock(_ n: Int) -> EndgameSteadyClock {
            EndgameSteadyClock(keys: story((0..<n).map { k(10 + $0 % 3, "a", "A", Double($0)) }).keys)
        }
        let hundred = clock(100)
        XCTAssertEqual(hundred.step, 0.12, accuracy: 1e-9)
        let lands = hundred.lands(from: 0)
        XCTAssertLessThanOrEqual(lands.last!, 12 + 1e-9)
        for i in 1..<lands.count { XCTAssertEqual(lands[i] - lands[i - 1], 0.12, accuracy: 1e-9) }
        XCTAssertEqual(clock(400).step, 0.08, accuracy: 1e-9, "the floor holds")
        XCTAssertEqual(clock(40).step, 0.25, accuracy: 1e-9, "a replay under the cap keeps its step")
    }

    func test_steady_theCapCountsTheBeats() {
        // 40 keystrokes in 20 goes: 40 × 0.25 + 19 × 0.25 = 14.75 s, past the cap.
        let keys = story((0..<40).map { k(10 + $0 % 3, $0 / 2 % 2 == 0 ? "a" : "b", "A", Double($0)) }).keys
        let clock = EndgameSteadyClock(keys: keys)
        XCTAssertEqual(clock.step, (12 - 19 * 0.25) / 40, accuracy: 1e-9)
        XCTAssertEqual(clock.lands(from: 0).last!, 12, accuracy: 1e-9)
    }

    func test_steady_aReplayResumedPartWayKeepsTheSameRate() {
        let clock = EndgameSteadyClock(keys: mixed.keys, step: 0.3, beat: 0.2, cap: 1.5)
        let whole = clock.lands(from: 0)
        let tail = clock.lands(from: 3)
        XCTAssertEqual(tail.count, 3)
        // Key 3 opens a go: the first landing is one step and one beat after the resume.
        XCTAssertEqual(tail[0], clock.step + clock.beat, accuracy: 1e-9)
        for i in 1..<tail.count {
            XCTAssertEqual(tail[i] - tail[i - 1], whole[3 + i] - whole[3 + i - 1], accuracy: 1e-9)
        }
        XCTAssertEqual(clock.step(elapsed: tail[0], from: 3), 4)
        XCTAssertEqual(clock.step(elapsed: 0, from: 3), 3)
        XCTAssertEqual(clock.step(elapsed: 99, from: 3), 6)
    }

    func test_steady_thePlayheadTravelsBetweenLandings() {
        let clock = EndgameSteadyClock(keys: mixed.keys)
        XCTAssertEqual(clock.position(elapsed: 0, from: 0), 0, accuracy: 1e-9)
        XCTAssertEqual(clock.position(elapsed: 0.125, from: 0), 0.5, accuracy: 1e-9)
        XCTAssertEqual(clock.position(elapsed: 0.25, from: 0), 1, accuracy: 1e-9)
        // Across a change of go the next keystroke is a step and a beat away.
        XCTAssertEqual(clock.position(elapsed: 0.75, from: 0), 2.5, accuracy: 1e-9)
        // The last landing puts it on six; the closing step carries it one further, across the
        // last bar, and it stays there.
        let landed = clock.lands(from: 0).last ?? 0
        XCTAssertEqual(clock.position(elapsed: landed, from: 0), 6, accuracy: 1e-9)
        XCTAssertEqual(clock.position(elapsed: 99, from: 0), 7, accuracy: 1e-9)
    }

    // MARK: The word view's replay

    private let word = EndgameWord(clue: EndgameClue(number: 7, direction: .across), cells: [10, 11, 12])

    func test_opening_runsTheReplayFromTheTop() {
        let clock = EndgameSteadyClock(keys: mixed.keys)
        let d = WordDetailState(opening: word, resumePlay: false, cell: 11, at: 100)
        XCTAssertTrue(d.running)
        XCTAssertEqual(d.step(at: 100, clock: clock, count: 6), 0)
        XCTAssertEqual(d.step(at: 100.25, clock: clock, count: 6), 1)
        XCTAssertFalse(d.done(at: 102.4, clock: clock))
        XCTAssertTrue(d.done(at: 102.5, clock: clock))
        XCTAssertEqual(d.cell, 11)
    }

    func test_play_runsFromTheHeldStep_orFromTheTopWhenTheWordStandsWhole() {
        let clock = EndgameSteadyClock(keys: mixed.keys)
        var d = WordDetailState(opening: word, resumePlay: false, cell: nil, at: 0)
        d.hold(4)
        XCTAssertFalse(d.running)
        XCTAssertEqual(d.step(at: 50, clock: clock, count: 6), 4)
        d.play(count: 6, at: 50)
        XCTAssertEqual(d.step(at: 50, clock: clock, count: 6), 4)
        XCTAssertEqual(d.step(at: 50.25, clock: clock, count: 6), 5)
        d.rest(count: 6)
        XCTAssertEqual(d.step(at: 60, clock: clock, count: 6), 6)
        d.play(count: 6, at: 60)
        XCTAssertEqual(d.step(at: 60, clock: clock, count: 6), 0, "whole: from the top")
    }

    func test_aChangeOfRate_keepsThePlayheadWhereItStands() {
        let clock = EndgameSteadyClock(keys: mixed.keys)
        var d = WordDetailState(opening: word, resumePlay: false, cell: nil, at: 0)
        let before = d.position(at: 0.6, clock: clock, count: 6)
        d.retime(rate: 2, at: 0.6)
        XCTAssertEqual(d.position(at: 0.6, clock: clock, count: 6), before, accuracy: 1e-9)
        // Twice the speed: what took a step now takes half of one.
        let later = d.position(at: 0.6 + 0.125, clock: clock, count: 6)
        let atOne = EndgameSteadyClock(keys: mixed.keys)
        var plain = WordDetailState(opening: word, resumePlay: false, cell: nil, at: 0)
        plain.retime(rate: 1, at: 0.6)
        XCTAssertEqual(later, plain.position(at: 0.6 + 0.25, clock: atOne, count: 6), accuracy: 1e-9)
    }

    // MARK: The tape

    func test_aTickLightsWhenThePlayheadReachesItsLeadingEdge() {
        let clock = EndgameSteadyClock(keys: mixed.keys)
        let layout = EndgameTapeLayout(story: mixed, fit: 200, beat: clock.beatRatio)
        for (i, tick) in layout.ticks.enumerated() {
            XCTAssertGreaterThan(tick.width, 2)
            XCTAssertTrue(layout.played(i, head: tick.x), "tick \(i) lights on arrival")
            XCTAssertFalse(layout.played(i, head: tick.x - 0.01), "tick \(i) is dark just before")
            XCTAssertEqual(layout.step(at: tick.x), i + 1)
            XCTAssertEqual(layout.step(at: tick.x - 0.01), i)
        }
    }

    func test_scrubbingBack_aTickGoesDarkWhereItLit() {
        let layout = EndgameTapeLayout(story: mixed, fit: 200, beat: 1)
        var last = Int.max
        for x in stride(from: layout.width + 6, through: -6, by: -0.25) {
            let step = layout.step(at: x)
            XCTAssertLessThanOrEqual(step, last)
            last = step
            XCTAssertEqual(step, layout.ticks.indices.filter { layout.played($0, head: x) }.count)
        }
        XCTAssertEqual(last, 0)
    }

    func test_theTapeIsTheReplaysTimeAxis_soThePlayheadKeepsOneSpeed() {
        let s = mixed
        let clock = EndgameSteadyClock(keys: s.keys)
        let layout = EndgameTapeLayout(story: s, fit: 200, beat: clock.beatRatio)
        let lands = clock.lands(from: 0)
        let speed = (layout.ticks[1].x - layout.ticks[0].x) / CGFloat(lands[1] - lands[0])
        for i in 1..<lands.count {
            let v = (layout.ticks[i].x - layout.ticks[i - 1].x) / CGFloat(lands[i] - lands[i - 1])
            XCTAssertEqual(v, speed, accuracy: 1e-6, "tick \(i)")
        }
        // The paced playhead lights exactly the keystrokes landed, at every point between two.
        for tenth in 0...(s.keys.count * 100) {
            let position = Double(tenth) / 100
            XCTAssertEqual(
                layout.step(at: layout.x(at: position)), min(s.keys.count, Int(position)), "at \(position)")
        }
    }

    // MARK: The playhead at the end

    // The last bar's trailing edge: where the tape ends.
    private func lastBarEnd(_ layout: EndgameTapeLayout) -> CGFloat {
        layout.ticks.last.map { $0.x + $0.width } ?? 0
    }

    func test_theTapeEnds_atTheLastBarsTrailingEdge() {
        let layout = EndgameTapeLayout(story: mixed, fit: 200, beat: 1)
        XCTAssertEqual(layout.width, lastBarEnd(layout), accuracy: 1e-9)
    }

    // The run's closing step carries the playhead across the last bar, at the tape's own speed,
    // so the replay ends with it on the bar's trailing edge.
    func test_theReplaysEnd_leavesThePlayheadAtTheEndOfTheLastBar() {
        let s = mixed
        let clock = EndgameSteadyClock(keys: s.keys)
        let layout = EndgameTapeLayout(story: s, fit: 200, beat: clock.beatRatio)
        let end = clock.duration(from: 0)
        let landed = clock.lands(from: 0).last ?? 0
        XCTAssertEqual(clock.position(elapsed: end, from: 0), Double(s.keys.count + 1), accuracy: 1e-9)
        XCTAssertEqual(layout.x(at: clock.position(elapsed: end, from: 0)), lastBarEnd(layout), accuracy: 1e-6)
        // On the way: past the last bar's leading edge, short of its end, and still the last step.
        let midway = clock.position(elapsed: (landed + end) / 2, from: 0)
        let x = layout.x(at: midway)
        XCTAssertGreaterThan(x, layout.ticks.last!.x)
        XCTAssertLessThan(x, lastBarEnd(layout))
        XCTAssertEqual(layout.step(at: x), s.keys.count)
        XCTAssertEqual(clock.step(elapsed: (landed + end) / 2, from: 0), s.keys.count)
        // At rest, once the replay has run out, it stays there.
        XCTAssertEqual(
            layout.head(position: Double(s.keys.count), thumb: nil, atRest: true), lastBarEnd(layout),
            accuracy: 1e-9)
    }

    func test_scrubbingToTheEnd_leavesThePlayheadAtTheEndOfTheLastBar() {
        let layout = EndgameTapeLayout(story: mixed, fit: 200, beat: 1)
        for thumb in [lastBarEnd(layout), lastBarEnd(layout) + 3, lastBarEnd(layout) + 6, 400] {
            XCTAssertEqual(
                layout.head(position: 0, thumb: thumb, atRest: true), lastBarEnd(layout), accuracy: 1e-9,
                "thumb at \(thumb)")
        }
        // Short of the end the playhead stays under the thumb, inside the last bar too.
        let inside = layout.ticks.last!.x + 1
        XCTAssertEqual(layout.head(position: 0, thumb: inside, atRest: true), inside)
        XCTAssertEqual(layout.head(position: 0, thumb: 20, atRest: false), 20)
    }

    func test_aRunningReplay_putsThePlayheadWhereItsPositionIs() {
        let layout = EndgameTapeLayout(story: mixed, fit: 200, beat: 1)
        XCTAssertEqual(layout.head(position: 2.5, thumb: nil, atRest: false), layout.x(at: 2.5))
    }

    // MARK: The playhead's label

    /// The label over the playhead stays inside the tape: its place is clamped, and so is its
    /// width, so a long name is cut and never runs off the right edge.
    func test_thePlayheadLabel_staysInsideTheTape_whateverItsLength() {
        let within: CGFloat = 180
        for width in [CGFloat(40), 120, 180, 400] {
            let shown = EndgameStoryRiding.width(width, within: within)
            XCTAssertLessThanOrEqual(shown, within)
            XCTAssertEqual(shown, min(width, within))
            for x in stride(from: CGFloat(-20), through: 220, by: 5) {
                let left = EndgameStoryRiding.offset(x: x, width: shown, within: within)
                XCTAssertGreaterThanOrEqual(left, 0, "x \(x), width \(width)")
                XCTAssertLessThanOrEqual(left + shown, within + 1e-9, "x \(x), width \(width)")
            }
        }
        // Centred over the playhead where there is room.
        XCTAssertEqual(EndgameStoryRiding.offset(x: 90, width: 40, within: 180), 70)
    }

    // MARK: A row is the values it is handed

    /// A row is skipped when it equals the row it replaces, so everything it draws is in what is
    /// compared: a name the roster brings late, a colour the welcome corrects or a ground that
    /// turns makes a different row, drawn again, and nothing goes stale.
    @MainActor
    func test_aRowIsADifferentRow_whenItsNameItsColourOrItsGroundChanges() {
        func row(
            name: String?, color: CrossyDesign.RGBColor = .init(0x7F77DD), ground: GridGround = .studio
        ) -> StoryRow {
            StoryRow(
                time: "4:12", name: name, color: color, cells: [], side: 26, timeWidth: 36,
                above: false, stacked: false, small: 13, state: .rest, ground: ground)
        }
        XCTAssertEqual(row(name: "Mara"), row(name: "Mara"))
        XCTAssertNotEqual(row(name: nil), row(name: "Mara"))
        XCTAssertNotEqual(row(name: "Mara"), row(name: "Mara R."))
        XCTAssertNotEqual(row(name: "Mara"), row(name: "Mara", color: .init(0x1D9E75)))
        XCTAssertNotEqual(row(name: "Mara"), row(name: "Mara", ground: .observatory))
    }

    // MARK: What the head and the playhead say

    func test_theWordsTimes_firstLetterFinished_andLastChangeOnlyWhenTouchedAfter() {
        let clock: (Double) -> String = { EndgameSentences.clockDigits($0) }
        XCTAssertEqual(
            EndgameStoryText.times(of: mergeStory, clock: clock),
            "\(Copy.endgame.word.firstLetter(time: "0:01")) \u{00B7} "
                + "\(Copy.endgame.word.finishedAt(time: "1:40")) \u{00B7} "
                + Copy.endgame.word.lastChange(time: "2:40"))
        let untouched = story([k(10, "a", "A", 1, correct: true)], finishedAt: 1)
        XCTAssertEqual(
            EndgameStoryText.times(of: untouched, clock: clock),
            "\(Copy.endgame.word.firstLetter(time: "0:01")) \u{00B7} "
                + Copy.endgame.word.finishedAt(time: "0:01"))
        XCTAssertEqual(Copy.endgame.word.firstLetter(time: "0:42"), "First letter 0:42")
    }

    func test_theGosStamp_isItsTimeAndWho_andTheTimeAloneWithoutAName() {
        XCTAssertEqual(EndgameStoryText.stamp(time: "6:10", name: "Bo"), "6:10 \u{00B7} Bo")
        XCTAssertEqual(EndgameStoryText.stamp(time: "6:10", name: nil), "6:10")
        XCTAssertEqual(EndgameStoryText.stamp(time: "6:10", name: "   "), "6:10")
    }

    func test_theHeadingSpoken_isTheLabelThenTheClue() {
        XCTAssertEqual(EndgameStoryText.heading(label: "4 Across", clue: "Clue text."), "4 Across. Clue text.")
        XCTAssertEqual(EndgameStoryText.heading(label: "4 Across", clue: nil), "4 Across")
        XCTAssertEqual(EndgameStoryText.heading(label: "4 Across", clue: ""), "4 Across")
    }

    func test_theTapesSpokenValue() {
        XCTAssertEqual(
            Copy.endgame.word.scrubValue(landed: 3, total: 12, time: "4:05"), "3 of 12 keystrokes, at 4:05")
        XCTAssertEqual(Copy.endgame.word.scrubValue(landed: 1, total: 1, time: "0:05"), "1 of 1 keystroke, at 0:05")
    }

    // MARK: Previous and next word

    func test_previousAndNextWalkTheLogsOrder_asARing() {
        let order = [3, 1, 9].map { EndgameClue(number: $0, direction: .down) }
        let mid = EndgameWordRing(order: order, at: order[1])
        XCTAssertEqual(mid?.previous, order[0])
        XCTAssertEqual(mid?.next, order[2])
        XCTAssertEqual(EndgameWordRing(order: order, at: order[0])?.previous, order[2])
        XCTAssertEqual(EndgameWordRing(order: order, at: order[2])?.next, order[0])
        XCTAssertNil(EndgameWordRing(order: order, at: EndgameClue(number: 4, direction: .across)))
    }
}
