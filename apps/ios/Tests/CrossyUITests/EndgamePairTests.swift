import CoreGraphics
import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

// Two captions at a time (ENDGAME-SURFACE.md section 7.1, owner ruling 2026-12-13: "b and a is
// good"). A caption due while one other is read appears beside it, on time: both rows lit, the
// board keeping pace. The caption room is two fixed halves and each caption keeps its half for
// its whole life. A third waits for the older of the two: the keystrokes between slow first, none
// past OPEN_STEP, the board holds at most HOLD_CAP, and the older read is cut by the rest.
// Synthetic rooms and the endgame fixtures only.

final class EndgamePairTests: XCTestCase {
    typealias Clock = EndgameClockTests
    static let n = EndgameClockNumbers.ios

    /// Two runs four keystrokes apart, a read of about four seconds each: a collision mid-play.
    static let pair = Clock.synthetic(372, spacing: 3, picksAt: [150, 154])
    /// Three runs two keystrokes apart: more than two at a time.
    static let three = Clock.synthetic(372, spacing: 3, picksAt: [150, 152, 154])
    /// A run two keystrokes before the last: the finish arrives while it is read.
    static let busyFinish = Clock.synthetic(372, spacing: 3, picksAt: [369])

    /// Each keystroke's play after the first, any hold inside it left out: how fast it moved.
    static func rises(_ tl: EndgameClock.Timeline, _ count: Int) -> [Double] {
        let lands = Clock.lands(tl, count)
        return zip(lands.dropFirst(), lands).map { b, a in
            let held = tl.holds.reduce(0.0) { $0 + max(0, min(b, $1.u1) - max(a, $1.u0)) }
            return b - a - held
        }
    }

    static func collision(_ tl: EndgameClock.Timeline, row: Int) -> EndgameClock.Collision? {
        tl.collisions.first { $0.row == row }
    }

    func test_numbers_holdCapIsHalfASecond() {
        XCTAssertEqual(Self.n.holdCap, 0.5)
    }

    // MARK: - Two at a time

    /// A caption due while one other is read appears with it, on time: the board keeps pace, both
    /// captions are up and both rows are lit.
    func test_pair_aSecondCaptionAppearsBesideTheFirst_onTime_bothLit_theBoardKeepsPace() {
        let b = Self.pair
        let tl = Clock.timeline(b)
        let runs = Clock.runs(b, tl)
        XCTAssertEqual(runs[1].at, tl.uFirst(runs[1].pos), accuracy: 1e-9)
        XCTAssertLessThan(runs[1].at, runs[0].at + runs[0].light, "due while the first is read")
        // No keystroke between them slows and nothing holds anywhere.
        let rises = Self.rises(tl, 156)
        for rise in rises[150..<154] { XCTAssertEqual(rise, tl.step, accuracy: 1e-9) }
        XCTAssertTrue(tl.holds.isEmpty)
        let u = runs[1].at + 0.5
        XCTAssertEqual(tl.caption(at: u)?.row, runs[1].row)
        XCTAssertEqual(tl.partner(at: u)?.row, runs[0].row)
        XCTAssertEqual(tl.partner(at: u)?.reading, true)
        XCTAssertEqual(Set(tl.litRows(at: u)), [runs[0].row, runs[1].row])
        let c = Self.collision(tl, row: runs[1].row)
        XCTAssertEqual(c?.paired, true)
        XCTAssertEqual(c.map { $0.held + $0.slowed + $0.cut } ?? -1, 0)
        XCTAssertEqual(c?.wanted ?? 0, runs[0].at + runs[0].light - runs[1].at, accuracy: 1e-9)
    }

    /// The partner goes as its own read ends, fading as any caption does; the newer stays.
    func test_pair_thePartnerFadesAtTheEndOfItsOwnRead() {
        let b = Self.pair
        let tl = Clock.timeline(b)
        let runs = Clock.runs(b, tl)
        let end = runs[0].at + runs[0].light
        XCTAssertEqual(tl.partner(at: end - 0.01)?.reading, true)
        let fading = tl.partner(at: end + Self.n.fade / 2)
        XCTAssertEqual(fading?.reading, false)
        XCTAssertEqual(fading?.opacity ?? 0, 0.5, accuracy: 1e-6)
        XCTAssertNil(tl.partner(at: end + Self.n.fade + 0.01))
        XCTAssertEqual(tl.litRows(at: end + 0.01), [runs[1].row])
        XCTAssertEqual(tl.lit(at: end + 0.01), runs[1].row)
    }

    /// Never three: a caption due while two are read waits for the older, by A's rule. The
    /// keystrokes between slow first, none past OPEN_STEP; what is left holds, never past
    /// HOLD_CAP; past that the older read is cut short, and the third takes its place.
    func test_pair_aThirdWaitsForTheOlder_slowingFirst_holdingAtMostTheCap_neverThreeUp() {
        let b = Self.three
        let tl = Clock.timeline(b)
        let runs = Clock.runs(b, tl)
        XCTAssertEqual(runs.count, 3)
        XCTAssertEqual(runs[1].at, tl.uFirst(runs[1].pos), accuracy: 1e-9, "the second pairs")
        XCTAssertEqual(Self.collision(tl, row: runs[1].row)?.paired, true)
        guard let c = Self.collision(tl, row: runs[2].row) else { return XCTFail("no collision") }
        XCTAssertFalse(c.paired)
        XCTAssertGreaterThan(c.slowed, 0)
        XCTAssertLessThanOrEqual(c.held, Self.n.holdCap + 1e-9)
        XCTAssertEqual(c.slowed + c.held + c.cut, c.wanted, accuracy: 1e-9)
        XCTAssertEqual(runs[2].at, runs[0].at + runs[0].light - c.cut, accuracy: 1e-9)
        for rise in Self.rises(tl, 156) { XCTAssertLessThanOrEqual(rise, Self.n.openStep + 1e-9) }
        for hold in tl.holds { XCTAssertLessThanOrEqual(hold.u1 - hold.u0, Self.n.holdCap + 1e-9) }
        for u in stride(from: runs[0].at, to: runs[2].at + runs[2].light, by: 0.02) {
            XCTAssertLessThanOrEqual(tl.litRows(at: u).count, 2, "at \(u)")
        }
        // The older goes as the third arrives; the second stays beside it.
        let after = runs[2].at + 0.01
        XCTAssertEqual(tl.caption(at: after)?.row, runs[2].row)
        XCTAssertEqual(tl.partner(at: after)?.row, runs[1].row)
        XCTAssertFalse(tl.litRows(at: after).contains(runs[0].row))
    }

    /// A third the keystrokes can cover is no stop at all.
    func test_pair_aThirdTheKeystrokesCanCover_neverStops() {
        let b = Clock.synthetic(
            372, spacing: 3, picksAt: [150, 152, 162], text: "Ana placed twelve squares.")
        let tl = Clock.timeline(b)
        let runs = Clock.runs(b, tl)
        guard let c = Self.collision(tl, row: runs[2].row) else { return XCTFail("no collision") }
        XCTAssertFalse(c.paired)
        XCTAssertEqual(c.held, 0, accuracy: 1e-9)
        XCTAssertEqual(c.cut, 0, accuracy: 1e-9)
        XCTAssertEqual(c.slowed, c.wanted, accuracy: 1e-9)
        XCTAssertTrue(tl.holds.isEmpty)
        XCTAssertEqual(runs[2].at, runs[0].at + runs[0].light, accuracy: 1e-9)
    }

    /// The cap is in wall seconds: at 2x it is still half a second of looking at a still board.
    func test_pair_theCapIsWallSeconds() {
        for s in [0.5, 1, 2, 4] {
            let tl = Clock.timeline(Self.three, speed: s)
            XCTAssertFalse(tl.holds.isEmpty, "at \(s)x")
            for hold in tl.holds {
                XCTAssertLessThanOrEqual(tl.wall(hold.u1 - hold.u0), Self.n.holdCap + 1e-9, "at \(s)x")
            }
        }
    }

    /// Three on one keystroke: the second pairs, the third holds just after it, at most the cap.
    func test_pair_threeOnOneKeystroke_theThirdHoldsJustAfterIt() {
        let b = Clock.synthetic(372, spacing: 3, picksAt: [150, 150, 150])
        let tl = Clock.timeline(b)
        let runs = Clock.runs(b, tl)
        XCTAssertEqual(runs[0].at, runs[1].at, accuracy: 1e-9)
        XCTAssertEqual(tl.holds.count, 1)
        XCTAssertEqual(tl.pos(tl.holds[0].u0), 151, accuracy: 1e-9)
        XCTAssertEqual(tl.pos(tl.holds[0].u1), 151, accuracy: 1e-9)
        XCTAssertEqual(tl.holds[0].u1 - tl.holds[0].u0, Self.n.holdCap, accuracy: 1e-9)
        guard let c = Self.collision(tl, row: runs[2].row) else { return XCTFail("no collision") }
        XCTAssertEqual(runs[2].at, runs[0].at + runs[0].light - c.cut, accuracy: 1e-9)
    }

    // MARK: - The finish arriving mid-read

    /// The finish due while a caption is read appears beside it with the last letter, both lit.
    /// The finished board then holds until both have been read, the older faded out, and never
    /// less than END_MIN; play ends on the finish alone.
    func test_finish_arrivingMidRead_pairs_andTheEndHoldsUntilBothHaveBeenRead() {
        let b = Self.busyFinish
        let tl = Clock.timeline(b)
        let run = Clock.runs(b, tl)[0]
        let finish = tl.captions.last!
        XCTAssertEqual(finish.at, tl.landed, accuracy: 1e-9, "the finish lands with the last letter")
        XCTAssertLessThan(finish.at, run.at + run.light, "due while the run is read")
        XCTAssertEqual(Self.collision(tl, row: finish.row)?.paired, true)
        XCTAssertTrue(tl.holds.isEmpty)
        let u = finish.at + 0.1
        XCTAssertEqual(tl.caption(at: u)?.row, finish.row)
        XCTAssertEqual(tl.partner(at: u)?.row, run.row)
        XCTAssertEqual(Set(tl.litRows(at: u)), [run.row, finish.row])
        let end = max(
            finish.at + finish.light, run.at + run.light + Self.n.fade * tl.speed,
            tl.landed + Self.n.endMin * tl.speed)
        XCTAssertGreaterThan(run.at + run.light, finish.at + finish.light, "the run reads longer")
        XCTAssertEqual(tl.total, end, accuracy: 1e-9)
        XCTAssertLessThan(tl.partner(at: tl.total)?.opacity ?? 0, 1e-6, "the older has gone")
        XCTAssertEqual(tl.caption(at: tl.total)?.row, finish.row)
        for v in stride(from: tl.landed, to: tl.total, by: 0.05) {
            XCTAssertEqual(tl.pos(v), 372, accuracy: 1e-9)
        }
    }

    // MARK: - Two fixed halves

    /// The page's caption room is two fixed halves, SLOT_GAP between them. Every caption is set
    /// in one for its whole life, alone or not, so no caption changes size mid-read.
    func test_slots_theCaptionRoomIsTwoFixedHalves() {
        let gap = EndgamePaperPage.slotGap
        XCTAssertEqual(gap, 10)
        let half = 60 - gap / 2
        XCTAssertEqual(
            EndgamePaperPage.captionSlot(0, room: 120), EndgamePaperPage.CaptionSlot(y: 0, height: half))
        XCTAssertEqual(
            EndgamePaperPage.captionSlot(1, room: 120),
            EndgamePaperPage.CaptionSlot(y: 60 + gap / 2, height: half))
    }

    /// Each caption keeps the slot it appeared in: the top, unless the one before it is still up,
    /// then the other one. Whatever is up at once is in different slots.
    func test_slots_aCaptionKeepsItsSlot_takingTheOneItsPartnerLeft() {
        let tl = Clock.timeline(Self.three)
        XCTAssertEqual(tl.slots.count, tl.captions.count)
        for i in tl.captions.indices {
            let before = i > 0 ? tl.captions[i - 1] : nil
            let up =
                before.map { tl.captions[i].at < $0.at + $0.light + Self.n.fade * tl.speed - 1e-9 }
                ?? false
            XCTAssertEqual(tl.slots[i], up ? 1 - tl.slots[i - 1] : 0, "caption \(i)")
        }
        let runs = Clock.runs(Self.three, tl)
        let r = runs.map { run in tl.captions.firstIndex { $0.row == run.row }! }
        XCTAssertNotEqual(tl.slots[r[0]], tl.slots[r[1]], "a pair never shares a slot")
        XCTAssertNotEqual(tl.slots[r[1]], tl.slots[r[2]], "a pair never shares a slot")
        for u in stride(from: 0, to: tl.total, by: 0.05) {
            if let c = tl.caption(at: u), let p = tl.partner(at: u) {
                XCTAssertNotEqual(c.slot, p.slot, "at \(u)")
                XCTAssertEqual(c.slot, tl.slots[c.index], "at \(u)")
                XCTAssertEqual(p.slot, tl.slots[p.index], "at \(u)")
            }
        }
    }

    // MARK: - A play built again mid-pair

    /// A change of speed mid-pair keeps both captions' ages in wall seconds and their slots: no
    /// read is cut short or started over, and neither caption jumps half.
    func test_resume_midPair_keepsBothAges_andBothSlots() {
        let b = Self.pair
        let one = Clock.timeline(b)
        let runs = Clock.runs(b, one)
        let u = runs[1].at + 0.7
        let state = one.state(at: u)
        let up = one.caption(at: u)!
        let beside = one.partner(at: u)!
        XCTAssertEqual(state.partner?.index, beside.index)
        XCTAssertEqual(state.partner?.age ?? 0, beside.age, accuracy: 1e-9)
        for s in [0.5, 2, 4] {
            let next = EndgameClock.Timeline(
                rows: b.rows, log: b.log, numbers: Self.n, speed: s, resume: state)
            let v = next.resumedAt
            XCTAssertEqual(next.caption(at: v)?.row, up.row, "at \(s)x")
            XCTAssertEqual(next.caption(at: v)?.age ?? 0, up.age, accuracy: 1e-9, "at \(s)x")
            XCTAssertEqual(next.caption(at: v)?.slot, up.slot, "at \(s)x")
            XCTAssertEqual(next.partner(at: v)?.row, beside.row, "at \(s)x")
            XCTAssertEqual(next.partner(at: v)?.age ?? 0, beside.age, accuracy: 1e-9, "at \(s)x")
            XCTAssertEqual(next.partner(at: v)?.slot, beside.slot, "at \(s)x")
            // The partner's read ends at the same wall second it would have.
            let left = runs[0].read - beside.age
            XCTAssertEqual(next.partner(at: v + (left - 0.01) * s)?.reading, true, "at \(s)x")
            XCTAssertEqual(next.partner(at: v + (left + 0.01) * s)?.reading, false, "at \(s)x")
        }
    }

    /// A partner that has gone stays gone on a play built again.
    func test_resume_aPartnerThatHasGone_staysGone() {
        let b = Self.pair
        let tl = Clock.timeline(b)
        let runs = Clock.runs(b, tl)
        let u = runs[0].at + runs[0].light + Self.n.fade + 0.1
        XCTAssertLessThan(u, runs[1].at + runs[1].light, "the newer still reads")
        let state = tl.state(at: u)
        XCTAssertEqual(state.partner?.gone, true)
        var slower = Self.n
        slower.readRate /= 4
        let next = EndgameClock.Timeline(
            rows: b.rows, log: b.log, numbers: slower, speed: 1, resume: state)
        XCTAssertNil(next.partner(at: next.resumedAt))
        XCTAssertEqual(next.caption(at: next.resumedAt)?.row, runs[1].row)
    }

    /// Built again mid-hold, at the same speed, the play goes on exactly as it would: the board
    /// holds only what is left of HOLD_CAP, never a fresh cap.
    func test_resume_midHold_holdsOnlyWhatIsLeftOfTheCap() {
        let b = Self.three
        let tl = Clock.timeline(b)
        guard let hold = tl.holds.first else { return XCTFail("no hold") }
        let u = (hold.u0 + hold.u1) / 2
        for s in [1.0, 2.0] {
            let next = EndgameClock.Timeline(
                rows: b.rows, log: b.log, numbers: Self.n, speed: s, resume: tl.state(at: u))
            let rest = next.holds.filter { $0.u1 > next.resumedAt + 1e-9 }
            let left = rest.reduce(0.0) { $0 + next.wall($1.u1 - max($1.u0, next.resumedAt)) }
            XCTAssertEqual(left, tl.wall(hold.u1 - u), accuracy: 1e-9, "at \(s)x")
            if s == 1 {
                XCTAssertEqual(next.total - next.resumedAt, tl.total - u, accuracy: 1e-6)
            }
        }
    }

    // MARK: - The player draws both

    /// A frame during a pair carries both captions and lights both rows; a change of speed keeps
    /// them.
    @MainActor
    func test_player_aPairsFrameCarriesBothCaptions_andLightsBothRows() {
        let b = Self.pair
        let p = EndgamePlayer(log: b.log, rows: b.rows)
        p.layout(centres: b.centres)
        let runs = Clock.runs(b, p.timeline)
        p.play(at: 0)
        let t = runs[1].at + 0.5
        let f = p.frame(at: t)
        XCTAssertEqual(f.caption?.row, runs[1].row)
        XCTAssertEqual(f.partner?.row, runs[0].row)
        XCTAssertEqual(f.litAlso, runs[0].row)
        XCTAssertEqual(f.lit, runs[1].row)
        p.choose(speed: 2, at: t)
        let g = p.frame(at: t)
        XCTAssertEqual(g.partner?.row, runs[0].row)
        XCTAssertEqual(g.partner?.age ?? 0, f.partner?.age ?? -1, accuracy: 1e-9)
        XCTAssertEqual(g.partner?.slot, f.partner?.slot)
        XCTAssertEqual(g.caption?.slot, f.caption?.slot)
        // Past the partner's read, its squares go out.
        let h = p.frame(at: t + (runs[0].read - (f.partner?.age ?? 0)) + 0.05)
        XCTAssertEqual(h.litAlso, -1)
    }

    /// One at a time, a frame has no partner and lights one row.
    @MainActor
    func test_player_aloneAFrameHasNoPartner() {
        let b = Clock.synthetic(372, spacing: 3, picksAt: [150])
        let p = EndgamePlayer(log: b.log, rows: b.rows)
        p.layout(centres: b.centres)
        let run = Clock.runs(b, p.timeline)[0]
        p.play(at: 0)
        let f = p.frame(at: run.at + 0.5)
        XCTAssertEqual(f.caption?.row, run.row)
        XCTAssertNil(f.partner)
        XCTAssertEqual(f.litAlso, -1)
        XCTAssertEqual(f.caption?.slot, 0, "alone, the top half")
    }

    /// Play ending on a busy finish hands the finish to rest in the half it was read in.
    @MainActor
    func test_player_aBusyFinishRestsInItsOwnHalf() {
        let b = Self.busyFinish
        let p = EndgamePlayer(log: b.log, rows: b.rows)
        p.layout(centres: b.centres)
        let finish = p.timeline.captions.last!
        let slot = p.timeline.slots.last!
        XCTAssertEqual(slot, 1, "beside the run, the other half")
        p.play(at: 0)
        let end = p.timeline.total
        p.settle(at: end + 0.01)
        let rest = p.frame(at: end + 1)
        XCTAssertEqual(rest.caption?.row, finish.row)
        XCTAssertEqual(rest.caption?.slot, slot)
        XCTAssertNil(rest.partner)
    }

    // MARK: - The fixtures show it

    /// The demo and the lab play the fixture rooms: between them a collision, met as a pair, and
    /// a finish that arrives mid-read. (A third that waits is the synthetic rooms' above.)
    func test_fixtures_showACollision_andABusyFinish() {
        var paired: [String] = []
        var busy: [String] = []
        for fixture in EndgameFixtures.all {
            let b = Clock.told(fixture.key)
            let tl = Clock.timeline(b)
            let finish = tl.captions.last!
            if tl.collisions.contains(where: { $0.paired && $0.row != finish.row }) {
                paired.append(fixture.key)
            }
            if Self.collision(tl, row: finish.row)?.paired == true { busy.append(fixture.key) }
        }
        XCTAssertFalse(paired.isEmpty, "no fixture pairs two captions mid-play")
        XCTAssertFalse(busy.isEmpty, "no fixture's finish arrives mid-read")
    }
}
