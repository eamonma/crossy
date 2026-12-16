import Foundation
import XCTest

@testable import CrossyUI

// The handle's hold and catch-up, for a follower (vectors/party/README.md, "The follower"): the
// two effects whose timing is the platform's. On iOS a pick's floor is its caption's read time,
// the board keeping pace under it, so:
//
//   hold(at:)      play goes on to the end of that pick's floor, then stands there, still
//                  playing, until released or moved; the board and the caption keep their place.
//   releaseHold()  play goes on from where it stood, with no jump.
//   catchUp(to:)   play finishes the pick's floor under way, then travels to the row and plays on;
//                  onto the end row it comes to rest there. With no floor under way it travels at once.
//
// Nothing here is a touch, and nothing changes the player alone: solo play never holds.

@MainActor
final class EndgameHandleHoldTests: XCTestCase {
    private final class Clock {
        var t = 0.0
    }

    private var clock = Clock()
    /// The play second play started from at t = 0.
    private var started = 0.0

    override func setUp() {
        clock = Clock()
        started = 0
    }

    private func player(_ key: String = "seven") -> EndgamePlayer {
        let b = EndgameClockTests.room(key)
        let c = clock
        let p = EndgamePlayer(log: b.log, rows: b.rows, clock: { c.t })
        p.layout(centres: b.centres)
        return p
    }

    private func picks(_ p: EndgamePlayer) -> [Int] { p.rows.indices.filter { p.rows[$0].isPick } }

    /// The first pick past the top whose caption has a read time.
    private func pick(_ p: EndgamePlayer) -> (row: Int, caption: EndgameClock.Caption) {
        let row = picks(p).first { r in r > 0 && p.timeline.captions.contains { $0.row == r } }!
        return (row, p.timeline.captions.first { $0.row == row }!)
    }

    /// Wall seconds until play second `u`, playing from where play started at t = 0.
    private func wall(_ p: EndgamePlayer, _ u: Double) -> Double { p.timeline.wall(u - started) }

    /// Play from row 0 at t = 0.
    private func playFromTheTop(_ p: EndgamePlayer) {
        p.land(on: 0)
        p.play(at: 0)
        started = p.frame(at: 0).playSecond
    }

    /// Run the frames from `from` to `to` as the view draws them.
    private func frames(_ p: EndgamePlayer, from: Double, to: Double) {
        var t = from
        while t <= to {
            clock.t = t
            p.report(at: t)
            if p.frame(at: t).finished { p.settle(at: t) }
            t += 1.0 / 60
        }
    }

    // MARK: - Hold

    func test_hold_standsAtTheEndOfThePicksFloor_stillPlaying() {
        let p = player()
        let (row, caption) = pick(p)
        let floorEnd = caption.at + caption.light
        playFromTheTop(p)
        let reached = wall(p, caption.at) + 0.01
        frames(p, from: 0, to: reached)
        p.handle.hold(at: row)
        let later = wall(p, floorEnd) + 5
        frames(p, from: reached, to: later)
        let f = p.frame(at: later)
        XCTAssertEqual(f.playSecond, floorEnd, accuracy: 1e-6, "play stands at the floor's end")
        XCTAssertTrue(f.playing)
        XCTAssertEqual(p.handle.state, .playing, "a held room is still playing")
        XCTAssertFalse(f.finished, "a hold is no motion running out")
    }

    func test_releaseHold_playsOnFromWhereItStood_withNoJump() {
        let p = player()
        let (row, caption) = pick(p)
        let floorEnd = caption.at + caption.light
        playFromTheTop(p)
        clock.t = wall(p, caption.at) + 0.01
        p.handle.hold(at: row)
        let t2 = wall(p, floorEnd) + 3
        clock.t = t2
        p.handle.releaseHold()
        XCTAssertEqual(p.frame(at: t2).playSecond, floorEnd, accuracy: 1e-6)
        XCTAssertEqual(
            p.frame(at: t2 + 0.5).playSecond, floorEnd + 0.5 * p.timeline.speed, accuracy: 1e-6)
    }

    func test_hold_whilePaused_doesNothing() {
        let p = player()
        let (row, _) = pick(p)
        p.land(on: row)
        p.handle.hold(at: row)
        XCTAssertEqual(p.motion, .still)
        clock.t = 0
        p.handle.play()
        XCTAssertEqual(
            p.frame(at: 30).playSecond, min(p.timeline.arrivals[row] + 30 * p.timeline.speed, p.timeline.total),
            accuracy: 1e-6, "a hold asked while paused is not kept")
    }

    func test_soloPlay_neverHolds() {
        let p = player()
        let (_, caption) = pick(p)
        playFromTheTop(p)
        let past = wall(p, caption.at + caption.light) + 1
        XCTAssertGreaterThan(p.frame(at: past).playSecond, caption.at + caption.light)
    }

    // MARK: - Catch-up

    func test_catchUp_finishesTheFloor_thenTravels_andPlaysOn() {
        let p = player()
        let (row, caption) = pick(p)
        let target = picks(p).first { $0 > row + 1 }!
        let floorEnd = caption.at + caption.light
        playFromTheTop(p)
        let mid = wall(p, caption.at + caption.light / 2)
        frames(p, from: 0, to: mid)
        p.handle.catchUp(to: target)
        // Still on the pick, reading, until its floor ends.
        let before = wall(p, floorEnd) - 0.05
        frames(p, from: mid, to: before)
        XCTAssertTrue(p.isPlaying)
        XCTAssertLessThan(p.frame(at: before).playSecond, floorEnd)
        // Then the travel, playing on once it lands.
        frames(p, from: before, to: before + 0.2)
        guard case .gliding(let g) = p.motion else { return XCTFail("it travels after the floor") }
        XCTAssertEqual(g.row, target)
        XCTAssertEqual(p.handle.state, .playing)
        frames(p, from: before + 0.2, to: before + 0.3 + EndgameTiming.glide)
        XCTAssertTrue(p.isPlaying, "it plays on from the row")
        XCTAssertGreaterThanOrEqual(p.handle.row, target)
    }

    func test_catchUp_withNoFloorUnderWay_travelsAtOnce() {
        let p = player()
        let (row, caption) = pick(p)
        let target = picks(p).first { $0 > row + 1 }!
        playFromTheTop(p)
        let after = wall(p, caption.at + caption.light) + 0.05
        clock.t = after
        XCTAssertFalse(p.timeline.caption(at: p.frame(at: after).playSecond)?.reading ?? false)
        p.handle.catchUp(to: target)
        guard case .gliding(let g) = p.motion else { return XCTFail("it travels at once") }
        XCTAssertEqual(g.row, target)
    }

    func test_catchUp_endsAHold_andTravelsAtOnce() {
        let p = player()
        let (row, caption) = pick(p)
        let target = picks(p).first { $0 > row + 1 }!
        playFromTheTop(p)
        clock.t = wall(p, caption.at) + 0.01
        p.handle.hold(at: row)
        clock.t = wall(p, caption.at + caption.light) + 2
        p.handle.catchUp(to: target)
        guard case .gliding(let g) = p.motion else { return XCTFail("the held floor is over") }
        XCTAssertEqual(g.row, target)
    }

    func test_catchUp_ontoTheEndRow_restsThere() {
        let p = player()
        playFromTheTop(p)
        clock.t = 1
        p.handle.catchUp(to: p.endRow)
        frames(p, from: 1, to: 15)
        XCTAssertEqual(p.handle.row, p.endRow)
        XCTAssertEqual(p.handle.state, .paused, "the end row is rest")
    }
}
