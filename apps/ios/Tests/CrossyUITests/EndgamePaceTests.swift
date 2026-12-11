import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

// The play is one position: the board is read off where the log is drawn, by the function a scrub
// uses, so no smoothing can move one against the other (ENDGAME-SURFACE.md section 2.3). These
// hold that over every sampled frame of a whole play, over synthetic rooms and a log laid out like
// the phone's, and hold iOS's numbers to the requirements every platform's pacing must meet
// (section 2.2). The owner twice rejected a play where board and log were out of step.

final class EndgamePaceTests: XCTestCase {
    static let rooms = ["four", "seven", "big", "solo", "sittings"]
    static let step = 1.0 / 240
    static let numbers = EndgamePlayNumbers.ios
    static var h: Double { numbers.smooth / 2 }

    struct Sampled {
        let u: Double
        let d: EndgamePace.Drawn
    }

    struct Stage {
        let fixture: EndgameFixture
        let rows: [EndgameRow]
        let log: EndgamePlayLog
        let schedule: EndgamePace.Schedule
        let centres: [Double]
        let track: EndgamePace.Track
        let samples: [Sampled]

        func draw(_ u: Double) -> EndgamePace.Drawn {
            EndgamePace.drawn(schedule, log, track, centres, u: u)
        }
    }

    static func stage(
        _ key: String, rowSeconds: (EndgamePick) -> Double = EndgameRows.pickRowSeconds
    ) -> Stage {
        let fixture = EndgameFixtures.room(key)
        let names = Dictionary(uniqueKeysWithValues: fixture.members.map { ($0.userId, $0.name) })
        let log = EndgamePlayLog(fixture.keystrokes)
        let picks = EndgameSentences.renderAll(fixture.picks) { names[$0] }
        let rows = EndgameRows.rows(
            log: log, finished: fixture.keystrokes.rows, picks: picks,
            words: EndgameRows.index(fixture.words), rowSeconds: rowSeconds)
        let schedule = EndgamePace.schedule(rows, log, numbers)
        // A log like the phone's: word rows 48 pt tall, sentences 104.
        var centres: [Double] = []
        var top = 300.0
        for row in rows {
            let height = row.isPick ? 104.0 : 48.0
            centres.append(top + height / 2)
            top += height
        }
        let track = EndgamePace.Track(schedule, centres: centres, window: numbers.smooth)
        var samples: [Sampled] = []
        var u = -0.5
        while u <= schedule.total + 0.5 {
            samples.append(
                Sampled(u: u, d: EndgamePace.drawn(schedule, log, track, centres, u: u)))
            u += step
        }
        return Stage(
            fixture: fixture, rows: rows, log: log, schedule: schedule, centres: centres,
            track: track, samples: samples)
    }

    // Built once for the class: every room sampled at 240 Hz over its whole play.
    nonisolated(unsafe) static var cache: [String: Stage] = [:]
    static func room(_ key: String) -> Stage {
        if let hit = cache[key] { return hit }
        let built = stage(key)
        cache[key] = built
        return built
    }

    /// In motion the board is what a scrub shows at that place. The one exception is the instant
    /// the log starts to leave a pick it rested on, still on its centre, where the place alone
    /// cannot tell the board before the lead-in from the board after: there it is the pick's
    /// moment.
    func expectReadOffLog(_ st: Stage, _ d: EndgamePace.Drawn, file: StaticString = #filePath, line: UInt = #line) {
        if d.pos == EndgamePace.boardAt(st.schedule, st.log, st.centres, d.y) { return }
        let (row, f) = EndgamePace.locate(st.centres, d.y)
        XCTAssertEqual(f, 1, file: file, line: line)
        XCTAssertLessThan(abs(st.centres[row] - d.y), 1e-6, file: file, line: line)
        XCTAssertTrue(st.rows[row].isPick, file: file, line: line)
        XCTAssertEqual(d.pos, st.schedule.at[row], file: file, line: line)
    }

    func ownLeadIns(_ st: Stage) -> [Int] {
        st.rows.indices.filter { i in
            st.rows[i].isPick && st.schedule.legs[i].phases.contains { $0.kind == .real }
        }
    }

    func realPhases(_ leg: EndgamePace.Leg) -> [EndgamePace.Phase] {
        leg.phases.filter { $0.kind == .real }
    }

    // MARK: - The fixtures are the rooms the brief asks for

    func test_fixtures_a21by21WithAbout1900Keystrokes_aSoloGame_twoSittings_sevenMixedPicks() {
        let big = Self.room("big")
        XCTAssertEqual(big.fixture.puzzle.cols, 21)
        XCTAssertGreaterThan(big.log.count, 1500)
        XCTAssertLessThan(big.log.count, 2400)
        XCTAssertEqual(Self.room("solo").fixture.members.count, 1)
        XCTAssertTrue(Self.room("sittings").rows.contains { $0.rendered?.pick.kind == "break" })
        let seven = Self.room("seven").rows.compactMap(\.rendered)
        XCTAssertEqual(seven.count, 7)
        XCTAssertEqual(Set(seven.map(\.pick.kind)).count, 7)
    }

    func test_fixtures_everyPickIsOneThisBuildCanSay() {
        for key in Self.rooms {
            let st = Self.room(key)
            XCTAssertEqual(st.rows.filter(\.isPick).count, st.fixture.picks.count, key)
        }
    }

    // MARK: - The log's path

    func test_path_everyRowTakesTimeToArrive() {
        for key in Self.rooms {
            for leg in Self.room(key).schedule.legs { XCTAssertGreaterThan(leg.arrive, leg.start) }
        }
    }

    func test_path_neverRunsBackwards_neverSteps_andRestsExactlyOnAPicksRow() {
        for key in Self.rooms {
            let st = Self.room(key)
            let legs = st.schedule.legs
            var fastest = 0.0
            for (i, leg) in legs.enumerated() {
                let from = i == 0 ? st.centres[0] - EndgamePace.runUp : st.centres[i - 1]
                fastest = max(fastest, (st.centres[i] - from) / (leg.arrive - leg.start))
            }
            var least = Double.infinity
            var most = -Double.infinity
            for k in 1..<st.samples.count {
                let dy = st.samples[k].d.y - st.samples[k - 1].d.y
                least = min(least, dy)
                most = max(most, dy)
            }
            XCTAssertGreaterThanOrEqual(least, -1e-6, key)
            XCTAssertLessThanOrEqual(most, fastest * Self.step + 1e-6, key)
            for (i, leg) in legs.enumerated() where leg.depart - leg.arrive >= Self.numbers.smooth {
                for u in [leg.arrive + Self.h, (leg.arrive + leg.depart) / 2, leg.depart - Self.h] {
                    XCTAssertEqual(st.track.rest(u), i, key)
                    XCTAssertEqual(st.track.y(u), st.centres[i], accuracy: 1e-6, key)
                }
            }
            XCTAssertEqual(
                st.track.y(st.schedule.total + Self.h), st.centres[st.centres.count - 1],
                accuracy: 1e-6, key)
        }
    }

    func test_path_hasNoLag_atASteadySpeedItIsExactlyWhereTheScheduleIs() {
        let st = Self.room("big")
        let legs = st.schedule.legs
        var checked = 0
        for i in 2..<(legs.count - 1) {
            let gaps = [i - 1, i, i + 1].map { k in
                (
                    px: st.centres[k] - st.centres[k - 1], s: legs[k].arrive - legs[k].start,
                    still: legs[k].depart - legs[k].arrive
                )
            }
            let speed = gaps[1].px / gaps[1].s
            if gaps.contains(where: { $0.still > 0 || abs($0.px / $0.s - speed) > 1e-6 }) { continue }
            let u = (legs[i].start + legs[i].arrive) / 2
            XCTAssertEqual(st.track.y(u), (st.centres[i - 1] + st.centres[i]) / 2, accuracy: 1e-6)
            checked += 1
        }
        XCTAssertGreaterThan(checked, 20)
    }

    // MARK: - The board and the log are one position

    func test_onePosition_aWordsLastLetterLandsAsItsRowsCentreReachesTheLine() {
        for key in Self.rooms {
            let st = Self.room(key)
            var checked = 0
            for (i, row) in st.rows.enumerated() where row.isWord {
                let need = st.log.indexAt(st.schedule.at[i])
                var lo = -1.0
                var hi = st.schedule.total + 1
                for _ in 0..<60 {
                    let mid = (lo + hi) / 2
                    if st.track.y(mid) >= st.centres[i] { hi = mid } else { lo = mid }
                }
                XCTAssertLessThan(st.log.indexAt(st.draw(hi - 1e-4).pos), need, key)
                XCTAssertGreaterThanOrEqual(st.log.indexAt(st.draw(hi + 1e-4).pos), need, key)
                checked += 1
            }
            XCTAssertGreaterThan(checked, 5, key)
        }
    }

    func test_onePosition_aRowIsInFullInkOnTheFrameItsLastLetterLands_notBefore() {
        for key in Self.rooms {
            let st = Self.room(key)
            for sample in st.samples {
                let d = sample.d
                let inked = EndgamePace.rowCrossed(st.centres, d.y)
                if inked >= 0 && st.rows[inked].isWord {
                    XCTAssertGreaterThanOrEqual(
                        st.log.indexAt(d.pos), st.log.indexAt(st.schedule.at[inked]), key)
                }
                let next = inked + 1
                if next < st.rows.count && st.rows[next].isWord {
                    XCTAssertLessThan(
                        st.log.indexAt(d.pos), max(1, st.log.indexAt(st.schedule.at[next])), key)
                }
            }
        }
    }

    func test_onePosition_theFirstSquareIsOnTheBoardWhileItsSentenceRestsOnTheLine() {
        for key in Self.rooms {
            let st = Self.room(key)
            XCTAssertTrue(st.rows[0].isPick, key)
            let leg = st.schedule.legs[0]
            let need = st.log.indexAt(st.schedule.at[0])
            XCTAssertLessThan(st.log.indexAt(st.draw(leg.arrive).pos), need, key)
            XCTAssertEqual(st.log.indexAt(st.draw(leg.depart - Self.h).pos), need, key)
        }
    }

    func test_onePosition_inMotionTheBoardIsAFunctionOfTheDrawnLogAlone_atRestOfTheRowsOwnLeg() {
        var leadIns = 0
        for key in Self.rooms {
            let st = Self.room(key)
            let own = Set(ownLeadIns(st))
            leadIns += own.count
            var first: [Int: Double] = [:]
            var last: [Int: Double] = [:]
            var parted = 0
            for sample in st.samples {
                let d = sample.d
                // The schedule's own clock would not do: it parts from the drawn log at every
                // change of speed, which is what this rule is here to prevent.
                let byClock = EndgamePace.sample(st.schedule, st.log, sample.u).pos
                if st.log.indexAt(byClock) != st.log.indexAt(d.pos) { parted += 1 }
                if d.rest < 0 {
                    expectReadOffLog(st, d)
                    continue
                }
                let whole = st.schedule.at[d.rest]
                if !own.contains(d.rest) {
                    XCTAssertEqual(d.pos, whole, key)
                    XCTAssertEqual(
                        EndgamePace.boardAt(st.schedule, st.log, st.centres, d.y, snap: 1.5), whole, key)
                } else {
                    XCTAssertEqual(d.y, st.centres[d.rest], accuracy: 1e-6, key)
                    XCTAssertLessThanOrEqual(d.pos, whole, key)
                    XCTAssertGreaterThanOrEqual(d.pos, last[d.rest] ?? 0, key)
                    if first[d.rest] == nil { first[d.rest] = d.pos }
                    last[d.rest] = d.pos
                }
            }
            XCTAssertGreaterThan(parted, 0, key)
            for i in own {
                let leg = st.schedule.legs[i]
                let approach = st.draw(leg.arrive + Self.h - 1e-6).pos
                XCTAssertEqual(st.draw(leg.arrive + Self.h).pos, approach, accuracy: 1e-6, key)
                XCTAssertGreaterThanOrEqual(first[i]! - approach, 0, key)
                XCTAssertLessThan(first[i]! - approach, 0.5, key)
                XCTAssertEqual(last[i], st.schedule.at[i], key)
            }
        }
        XCTAssertGreaterThan(leadIns, 0)
    }

    func test_onePosition_aLogAHairPastAPicksCentreIsStillOnIt_itsLeadInIsNotSkipped() {
        for key in Self.rooms {
            let st = Self.room(key)
            for i in ownLeadIns(st) {
                let c = st.centres[i]
                let on = EndgamePace.boardAt(st.schedule, st.log, st.centres, c)
                XCTAssertLessThan(on, st.schedule.at[i], key)
                XCTAssertEqual(EndgamePace.boardAt(st.schedule, st.log, st.centres, c + 1e-9), on, key)
                XCTAssertGreaterThanOrEqual(
                    EndgamePace.boardAt(st.schedule, st.log, st.centres, c + 0.01), st.schedule.at[i],
                    key)
            }
        }
    }

    func test_onePosition_leavingAPick_theBoardIsNeverBehindThePicksMoment() {
        for key in Self.rooms {
            let st = Self.room(key)
            for i in ownLeadIns(st) {
                let leg = st.schedule.legs[i]
                let whole = st.schedule.at[i]
                for du in [-1e-6, 0, 1e-9, 1e-6, 1e-3, Self.h / 2, Self.h] {
                    XCTAssertGreaterThanOrEqual(st.draw(leg.depart - Self.h + du).pos, whole, key)
                }
                XCTAssertLessThan(st.draw(leg.arrive + Self.h / 2).pos, whole, key)
            }
        }
    }

    func test_onePosition_aPicksLeadInOnItsOwnLegStartsOnceTheRowIsAtRest() {
        for key in Self.rooms {
            let st = Self.room(key)
            for i in ownLeadIns(st) {
                let leg = st.schedule.legs[i]
                for p in realPhases(leg) {
                    XCTAssertGreaterThanOrEqual(p.u0, leg.arrive + Self.h - 1e-9, key)
                }
            }
        }
    }

    func test_onePosition_theBoardNeverRunsBackwardsThroughAPlay() {
        for key in Self.rooms {
            let st = Self.room(key)
            var before = -1.0
            for sample in st.samples {
                XCTAssertGreaterThanOrEqual(sample.d.pos, before - 1e-9, key)
                before = sample.d.pos
            }
            XCTAssertEqual(before, Double(st.log.count), key)
        }
    }

    func test_onePosition_aScrubNeverRunsTheBoardBackwards_andARowAtRestShowsItsMoment() {
        for key in ["four", "seven"] {
            let st = Self.room(key)
            var before = -1.0
            let end = st.centres[st.centres.count - 1]
            var y = st.centres[0] - EndgamePace.runUp
            while y <= end {
                let pos = EndgamePace.boardAt(st.schedule, st.log, st.centres, y, snap: 1.5)
                XCTAssertGreaterThanOrEqual(pos, before, key)
                before = pos
                y += 0.5
            }
            for (i, c) in st.centres.enumerated() {
                let located = EndgamePace.locate(st.centres, c)
                XCTAssertEqual(located.row, i)
                XCTAssertEqual(located.f, 1)
                XCTAssertEqual(
                    EndgamePace.boardAt(st.schedule, st.log, st.centres, c + 0.4, snap: 1.5),
                    st.schedule.at[i])
            }
        }
    }

    func test_onePosition_playStartsFromWhereTheLogSits_aRowAtRestFromItsArrival() {
        let st = Self.room("four")
        for (i, c) in st.centres.enumerated() {
            XCTAssertEqual(
                EndgamePace.playSecondAt(st.schedule, st.centres, c), st.schedule.legs[i].arrive)
        }
        let leg = st.schedule.legs[3]
        let mid = (st.centres[2] + st.centres[3]) / 2
        XCTAssertEqual(
            EndgamePace.playSecondAt(st.schedule, st.centres, mid), (leg.start + leg.arrive) / 2,
            accuracy: 1e-9)
    }

    // MARK: - What any platform's pacing must do (ENDGAME-SURFACE.md section 2.2)

    func test_requirement1_aLeadInPlaysAtTheSpeedItHappened_upToACap_pastItEvenly() {
        var capped = 0
        var plain = 0
        let n = Self.numbers
        for key in Self.rooms {
            let st = Self.room(key)
            for row in st.rows {
                guard let p = row.rendered?.pick else { continue }
                let live = st.schedule.legs.flatMap(realPhases).filter {
                    $0.a >= p.playFromSeconds - 1e-9 && $0.b <= p.atSeconds + 1e-9
                        && $0.b - $0.a <= n.deadAir
                }
                guard !live.isEmpty else { continue }
                let real = live.reduce(0) { $0 + ($1.b - $1.a) }
                let played = live.reduce(0) { $0 + ($1.u1 - $1.u0) }
                if real <= n.leadCap {
                    for q in live { XCTAssertEqual(q.u1 - q.u0, q.b - q.a, accuracy: 1e-9) }
                    plain += 1
                } else {
                    XCTAssertEqual(played, n.leadCap, accuracy: 1e-6)
                    let rate = played / real
                    for q in live where q.b > q.a {
                        XCTAssertEqual((q.u1 - q.u0) / (q.b - q.a), rate, accuracy: 1e-6)
                    }
                    capped += 1
                }
            }
        }
        XCTAssertGreaterThan(plain, 0)
        XCTAssertGreaterThan(capped, 0)
    }

    func test_requirement2_aPickHoldsLongEnoughToReadItsSentence_andNeverLessThanTheFloor() {
        let n = Self.numbers
        for key in Self.rooms {
            let st = Self.room(key)
            for (i, row) in st.rows.enumerated() {
                guard let rendered = row.rendered else { continue }
                let leg = st.schedule.legs[i]
                let hold = leg.depart - leg.arrive
                XCTAssertGreaterThanOrEqual(hold, n.minHold - 1e-9, key)
                XCTAssertGreaterThanOrEqual(
                    hold, Double(EndgamePace.wordsIn(rendered.text)) / n.readRate - 1e-9, key)
                let lead = realPhases(leg)
                let played = lead.last?.u1 ?? leg.arrive
                XCTAssertGreaterThanOrEqual(leg.depart - played, n.tail - 1e-9, key)
            }
        }
    }

    func test_requirement3_routineWordsPassQuickly_andTheirTotalIsBounded() {
        let n = Self.numbers
        for key in Self.rooms {
            let st = Self.room(key)
            var approaches: [Double] = []
            for (i, row) in st.rows.enumerated() where row.isWord {
                approaches += st.schedule.legs[i].phases.filter { $0.kind == .order }.map {
                    $0.u1 - $0.u0
                }
            }
            let routine = approaches.filter { $0 < n.quietRun - 1e-9 }
            for s in routine { XCTAssertLessThanOrEqual(s, n.wordDwell + 1e-9, key) }
            XCTAssertLessThanOrEqual(
                routine.reduce(0, +),
                max(n.routineBudget, n.dwellMin * Double(st.rows.filter(\.isWord).count)) + 1e-6,
                key)
        }
        let big = Self.room("big")
        XCTAssertGreaterThan(
            Double(big.rows.filter(\.isWord).count) * n.wordDwell, n.routineBudget)
    }

    func test_requirement3_lettersLandInTypingOrder() {
        let st = Self.room("four")
        var before = 0
        for sample in st.samples {
            let index = st.log.indexAt(sample.d.pos)
            XCTAssertGreaterThanOrEqual(index, before)
            before = index
        }
    }

    func test_requirement4_silenceIsRunThrough_neverWaitedOut() {
        let n = Self.numbers
        for key in ["four", "sittings"] {
            let st = Self.room(key)
            let longestHold = st.schedule.legs.map { $0.depart - $0.arrive }.max() ?? 0
            for leg in st.schedule.legs {
                for p in leg.phases where p.kind != .hold {
                    XCTAssertLessThanOrEqual(p.u1 - p.u0, max(n.leadCap, longestHold) + 1e-9, key)
                    if p.kind == .real && p.b - p.a > 60 {
                        XCTAssertLessThanOrEqual(p.u1 - p.u0, n.quietRun + 1e-9, key)
                    }
                }
            }
        }
        let quiet = Self.room("four")
        let gap = quiet.rows.indices.first { i in
            i > 0 && quiet.rows[i].t - quiet.rows[i - 1].t >= n.quiet
        }
        let index = try! XCTUnwrap(gap)
        let leg = quiet.schedule.legs[index]
        XCTAssertLessThanOrEqual(leg.arrive - leg.start, n.quietRun + n.leadCap + 1e-9)
    }

    func test_requirement5_whatIsLitBelongsToTheRowUnderTheLine() {
        for key in Self.rooms {
            let st = Self.room(key)
            var litFrames = 0
            for sample in st.samples {
                let d = sample.d
                let lit = EndgamePace.litCells(d.rest < 0 ? nil : st.rows[d.rest])
                if d.rest < 0 {
                    XCTAssertEqual(lit, [], key)
                    continue
                }
                let row = st.rows[d.rest]
                // Only a pick or the end row ever rests during play; a word row passes.
                XCTAssertFalse(row.isWord, key)
                if let p = row.rendered {
                    XCTAssertEqual(lit, p.pick.cells, key)
                    // Never lit while another row is on the line.
                    XCTAssertEqual(d.y, st.centres[d.rest], accuracy: 1e-6, key)
                    litFrames += 1
                } else {
                    XCTAssertEqual(lit, [], key)
                }
            }
            XCTAssertGreaterThan(litFrames, 0, key)
            for (i, row) in st.rows.enumerated() where row.isPick {
                let leg = st.schedule.legs[i]
                XCTAssertEqual(st.track.rest(leg.arrive + Self.h), i, key)
                XCTAssertEqual(st.track.rest(leg.depart - Self.h), i, key)
                XCTAssertEqual(st.track.rest(leg.arrive + Self.h - 1e-6), -1, key)
                XCTAssertNotEqual(st.track.rest(leg.depart - Self.h + 1e-6), i, key)
                for p in realPhases(leg) {
                    XCTAssertEqual(st.track.rest(p.u0), i, key)
                    XCTAssertEqual(st.track.rest((p.u0 + p.u1) / 2), i, key)
                    XCTAssertEqual(st.track.rest(p.u1), i, key)
                }
            }
        }
    }

    func test_requirement5_underAFingerTheSameFunctionLightsTheRowAtRest() {
        let st = Self.room("seven")
        guard case .word(_, _, let words)? = st.rows.first(where: \.isWord) else {
            return XCTFail("no word row")
        }
        XCTAssertEqual(
            EndgamePace.litCells(st.rows.first(where: \.isWord)), words.flatMap(\.cells))
        XCTAssertEqual(EndgamePace.litCells(st.rows.last), [])
        XCTAssertEqual(EndgamePace.litCells(nil), [])
        let rendered = st.rows.compactMap(\.rendered)[0]
        let vote = EndgamePick(
            slot: "decision", kind: "vote", atSeconds: rendered.pick.atSeconds,
            playFromSeconds: rendered.pick.playFromSeconds, cells: [],
            sentences: rendered.pick.sentences)
        let voteRow = EndgameRow.pick(
            t: 0,
            pick: RenderedPick(pick: vote, parts: rendered.parts, text: rendered.text, clues: []))
        XCTAssertEqual(EndgamePace.litCells(voteRow), [])
    }

    func test_requirement6_aWholePlayLandsAroundAMinute() {
        for key in Self.rooms { XCTAssertLessThan(Self.room(key).schedule.total, 100, key) }
        for key in ["four", "seven", "sittings"] {
            XCTAssertGreaterThan(Self.room(key).schedule.total, 30, key)
            XCTAssertLessThan(Self.room(key).schedule.total, 90, key)
        }
    }

    func test_requirement7_playStopsAtRestOnTheFinishedBoard() {
        for key in Self.rooms {
            let st = Self.room(key)
            let end = st.draw(st.schedule.total + Self.h)
            XCTAssertEqual(end.pos, Double(st.log.count), key)
            XCTAssertEqual(end.y, st.centres[st.centres.count - 1], accuracy: 1e-6, key)
            XCTAssertEqual(
                st.log.placed[st.log.count], st.fixture.letters.count, key)
        }
    }

    // MARK: - Where a pick's row sits is one function, and pacing does not depend on it

    func test_rowPlacement_todayAPicksRowSitsAtItsMoment() {
        for key in Self.rooms {
            for row in Self.room(key).rows {
                if let p = row.rendered { XCTAssertEqual(row.t, p.pick.atSeconds) }
            }
        }
    }

    func test_rowPlacement_satAtItsLeadInsStart_theWholeLeadInPlaysUnderTheRestingSentence() {
        var moved = 0
        var withLeadIn = 0
        for key in Self.rooms {
            let st = Self.stage(key, rowSeconds: { $0.playFromSeconds })
            let today = Self.room(key)
            XCTAssertEqual(st.rows.count, today.rows.count)
            if zip(st.rows, today.rows).contains(where: { $0.t != $1.t || $0.isPick != $1.isPick }) {
                moved += 1
            }
            var lastMoment = 0.0
            for (i, row) in st.rows.enumerated() {
                guard let p = row.rendered?.pick else { continue }
                let leg = st.schedule.legs[i]
                XCTAssertEqual(row.t, p.playFromSeconds)
                let from = max(lastMoment, p.playFromSeconds)
                lastMoment = p.atSeconds
                let arriving = st.log.indexAt(st.draw(leg.arrive + Self.h - 1e-6).pos)
                XCTAssertLessThanOrEqual(arriving, st.log.landedBy(from), key)
                XCTAssertEqual(st.draw(leg.depart - Self.h).pos, st.schedule.at[i], key)
                XCTAssertEqual(st.log.indexAt(st.schedule.at[i]), st.log.landedBy(p.atSeconds), key)
                let own = realPhases(leg)
                if p.atSeconds > from {
                    withLeadIn += 1
                    XCTAssertEqual(own.first!.a, from, accuracy: 1e-9, key)
                    XCTAssertEqual(own.last!.b, p.atSeconds, accuracy: 1e-9, key)
                    for q in own {
                        XCTAssertEqual(st.track.rest(q.u0), i, key)
                        XCTAssertEqual(st.track.rest(q.u1), i, key)
                    }
                }
                for k in 0..<i {
                    for q in realPhases(st.schedule.legs[k]) {
                        XCTAssertLessThanOrEqual(q.b, from + 1e-9, key)
                    }
                }
            }
        }
        XCTAssertGreaterThan(moved, 0)
        XCTAssertGreaterThan(withLeadIn, 0)
    }

    func test_rowPlacement_satThere_thePlayIsStillOnePosition_runsForward_andEndsOnTheFinishedBoard() {
        for key in Self.rooms {
            let st = Self.stage(key, rowSeconds: { $0.playFromSeconds })
            for leg in st.schedule.legs { XCTAssertGreaterThan(leg.arrive, leg.start) }
            var before = -1.0
            for sample in st.samples {
                XCTAssertGreaterThanOrEqual(sample.d.pos, before - 1e-9, key)
                before = sample.d.pos
                if sample.d.rest < 0 { expectReadOffLog(st, sample.d) } else {
                    XCTAssertFalse(st.rows[sample.d.rest].isWord, key)
                }
            }
            XCTAssertEqual(before, Double(st.log.count), key)
            for (i, row) in st.rows.enumerated() {
                guard let p = row.rendered else { continue }
                let leg = st.schedule.legs[i]
                XCTAssertGreaterThanOrEqual(leg.depart - leg.arrive, Self.numbers.minHold - 1e-9)
                let restRow = st.track.rest(leg.arrive + Self.h)
                XCTAssertEqual(EndgamePace.litCells(st.rows[restRow]), p.pick.cells)
            }
        }
    }

    func test_rowPlacement_onlyWhatLandsAtAPicksVeryMomentWaitsForItsArrival() {
        let st = Self.room("seven")
        let opening = st.schedule.legs[0]
        XCTAssertEqual(realPhases(opening).count, 0)
        XCTAssertLessThan(
            st.log.indexAt(opening.phases[0].b), st.log.indexAt(st.schedule.at[0]))
        // A pick at no keystroke (a vote closes between two) holds nothing back.
        let i = st.rows.indices.first { st.rows[$0].isPick && st.rows[$0].t > 0 }!
        let rendered = st.rows[i].rendered!
        let between = rendered.pick.atSeconds - 1e-3
        let vote = EndgamePick(
            slot: rendered.pick.slot, kind: rendered.pick.kind, atSeconds: between,
            playFromSeconds: between, cells: [], sentences: rendered.pick.sentences)
        var rows = st.rows
        rows[i] = .pick(
            t: between,
            pick: RenderedPick(pick: vote, parts: rendered.parts, text: rendered.text, clues: []))
        let schedule = EndgamePace.schedule(rows, st.log, Self.numbers)
        let approach = schedule.legs[i].phases[0]
        XCTAssertEqual(approach.kind, .order)
        XCTAssertEqual(st.log.indexAt(approach.b), st.log.indexAt(schedule.at[i]))
    }

    // MARK: - Controls

    func test_controls_aTapDuringPlayEndsTheHold_orJumpsToTheNextPicksArrival() {
        let st = Self.room("seven")
        let picks = st.rows.indices.filter { st.rows[$0].isPick }
        let second = st.schedule.legs[picks[1]]
        XCTAssertEqual(
            EndgamePace.skipAhead(st.schedule, st.rows, (second.arrive + second.depart) / 2),
            second.depart)
        let third = st.schedule.legs[picks[2]]
        XCTAssertEqual(
            EndgamePace.skipAhead(st.schedule, st.rows, second.depart + 0.01), third.arrive)
        let lastPick = st.schedule.legs[picks[picks.count - 1]]
        XCTAssertEqual(
            EndgamePace.skipAhead(st.schedule, st.rows, lastPick.depart + 1e-6),
            st.schedule.total)
        var u = 0.0
        while u < st.schedule.total {
            XCTAssertGreaterThan(EndgamePace.skipAhead(st.schedule, st.rows, u), u)
            u += 0.37
        }
    }

    func test_controls_stepsFormARingThroughThePicksAndTheEndRow() {
        let st = Self.room("seven")
        let picks = st.rows.indices.filter { st.rows[$0].isPick }
        let end = st.rows.count - 1
        XCTAssertEqual(EndgamePace.stepRow(st.rows, from: end, direction: 1), picks[0])
        XCTAssertEqual(EndgamePace.stepRow(st.rows, from: end, direction: -1), picks.last)
        var at = end
        var seen: [Int] = []
        for _ in 0...picks.count {
            at = EndgamePace.stepRow(st.rows, from: at, direction: 1)
            seen.append(at)
        }
        XCTAssertEqual(seen, picks + [end])
        let between = picks[1] + 1
        XCTAssertTrue(st.rows[between].isWord)
        XCTAssertEqual(EndgamePace.stepRow(st.rows, from: between, direction: 1), picks[2])
        XCTAssertEqual(EndgamePace.stepRow(st.rows, from: between, direction: -1), picks[1])
        XCTAssertEqual(EndgamePace.stepRow(st.rows, from: picks[0], direction: -1), end)
    }

    func test_controls_theRowInFullInk_nearestAtRest_lastCrossedInPlay() {
        let centres = [100.0, 144, 236]
        XCTAssertEqual(EndgamePace.rowNearest(centres, 120), 0)
        XCTAssertEqual(EndgamePace.rowNearest(centres, 123), 1)
        XCTAssertEqual(EndgamePace.rowCrossed(centres, 99), -1)
        XCTAssertEqual(EndgamePace.rowCrossed(centres, 143.9), 0)
        XCTAssertEqual(EndgamePace.rowCrossed(centres, 144), 1)
    }
}
