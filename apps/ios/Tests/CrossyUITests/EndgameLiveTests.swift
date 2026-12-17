import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

// A moment told while it happens ("Called live", ENDGAME-SURFACE.md section 2.5, iOS): it opens
// where its stretch starts, its outline grows with the squares, its count ticks up, a silence is
// told while the board is quiet and a repair is traced back in. Pure, on hand-built logs.

final class EndgameLiveTests: XCTestCase {
    static let n = EndgameClockNumbers.ios

    /// A keystroke: its square, who typed it, whether it is right and whether it placed the square.
    struct Key {
        let cell: Int
        var user = "a"
        var value: String? = "A"
        var correct = true
        var first = true
        var gap = 3.0
    }

    /// Placements of squares 0 to 119, one every three solve seconds, with `edit` applied.
    static func log(_ edit: (inout [Key]) -> Void = { _ in }) -> EndgamePlayLog {
        var keys = (0..<120).map { Key(cell: $0) }
        edit(&keys)
        var t = 2.0
        var events: [EndgameKeystroke] = []
        for (i, k) in keys.enumerated() {
            if i > 0 { t += k.gap }
            events.append(
                EndgameKeystroke(
                    cell: k.cell, userId: k.user, value: k.value, atSeconds: t, correct: k.correct,
                    first: k.first))
        }
        return EndgamePlayLog(EndgameKeystrokes(durationSeconds: t, events: events, rows: []))
    }

    static func count(_ n: Int) -> EndgameJSON { .object(["count": .number(Double(n))]) }
    static func span(_ s: Double) -> EndgameJSON { .object(["duration": .number(s)]) }
    static let ana: EndgameJSON = .object(["user": .string("a")])

    /// A run of `cells`, placed by keystrokes of the same index.
    static func run(_ log: EndgamePlayLog, _ cells: [Int]) -> EndgamePick {
        let first = log.events[cells.first!].atSeconds
        let last = log.events[cells.last!].atSeconds
        return EndgamePick(
            slot: "run", kind: "run", atSeconds: last, playFromSeconds: first - 1, cells: cells,
            sentences: [
                EndgameSentence(
                    key: "run.placed",
                    args: ["user": ana, "count": count(cells.count), "span": span(last - first)])
            ])
    }

    static func args(_ pick: EndgamePick) -> [String: EndgameJSON] { pick.sentences[0].args }

    // MARK: - A run

    func test_live_aRunOpensOnItsFirstSquare_andClosesOnItsLast() {
        let log = Self.log()
        let pick = Self.run(log, Array(20...29))
        // Keystroke i lands at position i + 1.
        XCTAssertEqual(EndgameLive.span(pick, log: log), EndgameLive.Span(open: 21, close: 30))
    }

    func test_live_aRunsOutlineGrowsSquareBySquare_asTheyLand() {
        let log = Self.log()
        let pick = Self.run(log, Array(20...29))
        XCTAssertEqual(EndgameLive.cells(pick, log: log, at: 21), [20])
        XCTAssertEqual(EndgameLive.cells(pick, log: log, at: 23.5), [20, 21, 22])
        XCTAssertEqual(EndgameLive.cells(pick, log: log, at: 30), Array(20...29))
        XCTAssertEqual(EndgameLive.cells(pick, log: log, at: 40), Array(20...29))
    }

    func test_live_aRunsCountTicksUpAsTheSquaresLand_andItsSpanWithTheClock() {
        let log = Self.log()
        let pick = Self.run(log, Array(20...29))
        let early = EndgameLive.told(pick, log: log, at: 23)
        XCTAssertEqual(Self.args(early)["count"], Self.count(3))
        XCTAssertEqual(Self.args(early)["span"], Self.span(6), "two gaps of three seconds")
        XCTAssertEqual(Self.args(early)["user"], Self.ana)
        // Closed: the pick as it was sent.
        XCTAssertEqual(EndgameLive.told(pick, log: log, at: 30), pick)
        XCTAssertEqual(EndgameLive.told(pick, log: log, at: 55), pick)
    }

    // MARK: - A silence

    func test_live_aSilenceOpensWhenTheBoardGoesQuiet_andClosesOnTheLetterThatBreaksIt() {
        let log = Self.log { $0[40].gap = 600 }
        let at = log.events[40].atSeconds
        let pick = EndgamePick(
            slot: "stall", kind: "silence", atSeconds: at, playFromSeconds: at, cells: [40],
            sentences: [EndgameSentence(key: "silence.gap", args: ["span": Self.span(600)])])
        XCTAssertEqual(EndgameLive.span(pick, log: log), EndgameLive.Span(open: 40, close: 41))
        XCTAssertEqual(EndgameLive.cells(pick, log: log, at: 40.5), [40], "the square it breaks on")
        // Its span counts the quiet, ahead of the rest (EndgameReadingTests has its curve).
        XCTAssertEqual(Self.args(EndgameLive.told(pick, log: log, at: 40.25))["span"], Self.span(480))
        XCTAssertEqual(Self.args(EndgameLive.told(pick, log: log, at: 40.7))["span"], Self.span(600))
        XCTAssertEqual(EndgameLive.told(pick, log: log, at: 41), pick)
    }

    // MARK: - A repair

    /// Bo writes over squares 5, 6 and 7, which Ana had right, and Ana writes them back.
    static func repaired() -> (EndgamePlayLog, EndgamePick) {
        let log = Self.log { keys in
            for (k, cell) in [(50, 5), (51, 6), (52, 7)] {
                keys[k] = Key(cell: cell, user: "b", value: "Z", correct: false, first: false)
            }
            for (k, cell) in [(53, 5), (54, 6), (55, 7)] {
                keys[k] = Key(cell: cell, user: "a", correct: true, first: false)
            }
        }
        let pick = EndgamePick(
            slot: "clash", kind: "written-over", atSeconds: log.events[52].atSeconds,
            playFromSeconds: log.events[50].atSeconds - 1, cells: [5, 6, 7],
            sentences: [
                EndgameSentence(
                    key: "writtenOver.squares",
                    args: ["user": .object(["user": .string("b")]), "count": count(3)])
            ])
        return (log, pick)
    }

    func test_live_aRepairOpensOnTheFirstWriteOver_andClosesWhenEverySquareIsRightAgain() {
        let (log, pick) = Self.repaired()
        XCTAssertEqual(EndgameLive.span(pick, log: log), EndgameLive.Span(open: 51, close: 56))
    }

    func test_live_aRepairIsTracedBackIn_squareBySquare() {
        let (log, pick) = Self.repaired()
        // Written over: the outline follows the wipe.
        XCTAssertEqual(EndgameLive.cells(pick, log: log, at: 52), [5, 6])
        XCTAssertEqual(Self.args(EndgameLive.told(pick, log: log, at: 52))["count"], Self.count(2))
        // Written back: the outline traces each square back in as it is right again.
        XCTAssertEqual(EndgameLive.cells(pick, log: log, at: 54), [5])
        XCTAssertEqual(EndgameLive.cells(pick, log: log, at: 55), [5, 6])
        XCTAssertEqual(EndgameLive.cells(pick, log: log, at: 56), [5, 6, 7])
        XCTAssertEqual(Self.args(EndgameLive.told(pick, log: log, at: 54))["count"], Self.count(3))
    }

    // MARK: - An instant

    func test_live_aMomentAtAnInstantHasNoStretch_andLightsAllItsSquares() {
        let log = Self.log()
        let at = log.events[30].atSeconds
        let pick = EndgamePick(
            slot: "decision", kind: "check", atSeconds: at, playFromSeconds: at - 2.5,
            cells: [3, 4], sentences: [])
        XCTAssertNil(EndgameLive.span(pick, log: log))
        XCTAssertEqual(EndgameLive.cells(pick, log: log, at: 10), [3, 4])
        XCTAssertEqual(EndgameLive.told(pick, log: log, at: 10), pick)
    }

    // MARK: - A beat (ENDGAME.md section 5.8)

    static func beat(_ pick: EndgamePick) -> EndgamePick {
        EndgamePick(
            slot: pick.slot, kind: pick.kind, atSeconds: pick.atSeconds,
            playFromSeconds: pick.playFromSeconds, cells: pick.cells, sentences: pick.sentences,
            tier: .beat)
    }

    func test_beat_isAnInstantWhateverItsKind_andIsToldAsSent() {
        let log = Self.log()
        let pick = Self.beat(Self.run(log, Array(20...29)))
        XCTAssertNil(EndgameLive.span(pick, log: log))
        XCTAssertEqual(EndgameLive.cells(pick, log: log, at: 23), Array(20...29))
        XCTAssertEqual(EndgameLive.told(pick, log: log, at: 23), pick)
    }

    func test_beat_onTheClock_isToldAtItsOwnMoment_forItsLinesReadingTime() {
        let log = Self.log()
        let tl = EndgameClock.Timeline(
            rows: Self.rows(log, [Self.beat(Self.run(log, Array(20...29)))]), log: log,
            numbers: Self.n)
        let c = tl.captions[0]
        XCTAssertFalse(c.live)
        XCTAssertEqual(c.open, 30)
        XCTAssertEqual(c.at, tl.uFirst(30), accuracy: 1e-9)
        // "Ana did a thing worth telling.": six words, like any line of six.
        XCTAssertEqual(c.read, EndgameClock.readTime(words: 6, Self.n), accuracy: 1e-9)
    }

    func test_beat_aSilenceToldAsABeat_neverSlowsTheBoard() {
        let log = Self.log { $0[40].gap = 600 }
        let at = log.events[40].atSeconds
        let quiet = EndgamePick(
            slot: "stall", kind: "silence", atSeconds: at, playFromSeconds: at, cells: [40],
            sentences: [])
        func total(_ picks: [EndgamePick]) -> Double {
            EndgameClock.Timeline(rows: Self.rows(log, picks), log: log, numbers: Self.n).total
        }
        XCTAssertGreaterThan(total([quiet]), total([]), "a full silence rests the board")
        XCTAssertEqual(total([Self.beat(quiet)]), total([]), accuracy: 1e-9)
    }

    // MARK: - On the clock

    /// A room with a silence told in its beat and a run told live, for the clock's own tests.
    static func silent() -> EndgameClockTests.Built {
        let log = Self.log { $0[40].gap = 600 }
        let at = log.events[40].atSeconds
        let quiet = EndgamePick(
            slot: "stall", kind: "silence", atSeconds: at, playFromSeconds: at, cells: [40],
            sentences: [])
        let rows = Self.rows(log, [Self.run(log, Array(20...29)), quiet])
        return EndgameClockTests.Built(
            key: "silent", log: log, rows: rows,
            centres: rows.indices.map { 22.0 + 44.0 * Double($0) })
    }

    static func rows(_ log: EndgamePlayLog, _ picks: [EndgamePick]) -> [EndgameRow] {
        let told = picks.map {
            RenderedPick(pick: $0, parts: [], text: "Ana did a thing worth telling.", clues: [])
        }
        return EndgameRows.rows(log: log, finished: [], picks: told, words: [:])
    }

    func test_live_onTheClock_aRunOpensAtItsFirstSquare_andStandsItsOwnPlayAndResolve() {
        let log = Self.log()
        let tl = EndgameClock.Timeline(
            rows: Self.rows(log, [Self.run(log, Array(20...29))]), log: log, numbers: Self.n)
        let c = tl.captions[0]
        XCTAssertTrue(c.live)
        XCTAssertEqual(c.open, 21)
        XCTAssertEqual(c.at, tl.uFirst(21), accuracy: 1e-9)
        // Its own play and RESOLVE, and never under its line's reading time.
        XCTAssertEqual(
            c.read,
            max(
                EndgameClock.readTime(words: 6, Self.n),
                tl.wall(tl.uFirst(30) - tl.uFirst(21)) + Self.n.resolve),
            accuracy: 1e-9)
        XCTAssertGreaterThanOrEqual(
            c.at + c.light, tl.uFirst(30) + Self.n.resolve - 1e-9, "RESOLVE past its event")
    }

    func test_live_onTheClock_aStretchTooLongToTell_isToldAtItsEnd() {
        let log = Self.log()
        let tl = EndgameClock.Timeline(
            rows: Self.rows(log, [Self.run(log, Array(10...39))]), log: log, numbers: Self.n)
        let c = tl.captions[0]
        XCTAssertFalse(c.live)
        XCTAssertEqual(c.at, tl.uFirst(40), accuracy: 1e-9)
        XCTAssertEqual(c.read, EndgameClock.readTime(words: 6, Self.n), accuracy: 1e-9)
    }

    /// A write-over spread too far to tell whole is told from its own moment, the last square
    /// written over, so the repair is still traced back in.
    func test_live_onTheClock_aLongWriteOverIsToldFromItsMoment_andItsRepairTraced() {
        let log = Self.log { keys in
            for (k, cell) in [(20, 5), (21, 6), (52, 7)] {
                keys[k] = Key(cell: cell, user: "b", value: "Z", correct: false, first: false)
            }
            for (k, cell) in [(53, 5), (54, 6), (55, 7)] {
                keys[k] = Key(cell: cell, user: "a", correct: true, first: false)
            }
        }
        let pick = EndgamePick(
            slot: "clash", kind: "written-over", atSeconds: log.events[52].atSeconds,
            playFromSeconds: log.events[20].atSeconds - 1, cells: [5, 6, 7], sentences: [])
        XCTAssertEqual(EndgameLive.span(pick, log: log), EndgameLive.Span(open: 21, close: 56))
        let tl = EndgameClock.Timeline(rows: Self.rows(log, [pick]), log: log, numbers: Self.n)
        let c = tl.captions[0]
        XCTAssertTrue(c.live)
        XCTAssertEqual(c.open, 53)
        XCTAssertEqual(c.at, tl.uFirst(53), accuracy: 1e-9)
        XCTAssertEqual(
            c.read,
            max(
                EndgameClock.readTime(words: 6, Self.n),
                tl.wall(tl.uFirst(56) - tl.uFirst(53)) + Self.n.resolve),
            accuracy: 1e-9)
    }

    func test_live_onTheClock_aSilenceIsToldInItsOwnBeat_unstamped() {
        let log = Self.log { $0[40].gap = 600 }
        let at = log.events[40].atSeconds
        let pick = EndgamePick(
            slot: "stall", kind: "silence", atSeconds: at, playFromSeconds: at, cells: [40],
            sentences: [])
        let tl = EndgameClock.Timeline(rows: Self.rows(log, [pick]), log: log, numbers: Self.n)
        let c = tl.captions[0]
        XCTAssertTrue(c.live)
        XCTAssertEqual(c.at, tl.uFirst(40), accuracy: 1e-9, "as the board goes quiet")
        XCTAssertEqual(tl.uFirst(41) - tl.uFirst(40), Self.n.quietBeat, accuracy: 1e-9)
        XCTAssertEqual(c.read, Self.n.quietBeat + Self.n.resolve, accuracy: 1e-9)
        // The sentence tells the quiet; no stamp says it again.
        XCTAssertNil(tl.stamp(at: tl.uFirst(40) + 0.5))
    }
}
