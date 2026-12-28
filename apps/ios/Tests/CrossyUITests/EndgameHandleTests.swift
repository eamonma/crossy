import Foundation
import XCTest

@testable import CrossyUI

// The player's one door for code that drives it (EndgameHandle): seek, play and pause on the
// handle's own clock, the row and the state, and a stream of changes and of what the person
// touched. Code moving the player through the handle is never heard as the person: a follower
// moving it must not echo back as a touch.

@MainActor
final class EndgameHandleTests: XCTestCase {
    /// The handle's clock, set by each test.
    private final class Clock {
        var t = 0.0
    }

    private var clock = Clock()
    private var heard: [EndgameHandle.Event] = []
    private var cancel: (@MainActor () -> Void)?

    override func setUp() {
        clock = Clock()
        heard = []
        cancel = nil
    }

    private func player(_ key: String = "seven") -> EndgamePlayer {
        let b = EndgameClockTests.room(key)
        let c = clock
        let p = EndgamePlayer(log: b.log, rows: b.rows, clock: { c.t })
        p.layout(centres: b.centres)
        cancel = p.handle.subscribe { [unowned self] in heard.append($0) }
        return p
    }

    private var touches: [EndgameHandle.Touch] {
        heard.compactMap { if case .touch(let t) = $0 { t } else { nil } }
    }

    private var moves: [(row: Int, state: EndgameHandle.State)] {
        heard.compactMap { if case .moved(let r, let s) = $0 { (r, s) } else { nil } }
    }

    private func picks(_ p: EndgamePlayer) -> [Int] { p.rows.indices.filter { p.rows[$0].isPick } }

    /// Run the frames from `from` to `to` as the view draws them, committing each row passed and
    /// a motion that runs out.
    private func frames(_ p: EndgamePlayer, from: Double, to: Double) {
        var t = from
        while t <= to {
            clock.t = t
            p.report(at: t)
            if p.frame(at: t).finished { p.settle(at: t) }
            t += 1.0 / 60
        }
    }

    // MARK: - The handle moves the player

    func test_handle_rowIsTheCurrentRow_andStateFollowsPlay() {
        let p = player()
        XCTAssertEqual(p.handle.row, p.endRow, "a finished room opens on the end row")
        XCTAssertEqual(p.handle.state, .paused)
        p.land(on: 10)
        XCTAssertEqual(p.handle.row, 10)
        p.play(at: 0)
        XCTAssertEqual(p.handle.state, .playing)
        clock.t = 7
        XCTAssertEqual(p.handle.row, p.currentRow(at: 7))
    }

    func test_handleSeek_withoutGlide_landsAtOnce_andStaysPaused() {
        let p = player()
        p.handle.seek(12, glide: false)
        XCTAssertEqual(p.motion, .still)
        XCTAssertEqual(p.frame(at: 0).lit, 12)
        XCTAssertEqual(p.handle.row, 12)
        XCTAssertEqual(p.handle.state, .paused)
    }

    func test_handleSeek_withGlide_travelsAsAStepDoes_andLands() {
        let p = player()
        let target = picks(p)[1]
        p.handle.seek(target, glide: true)
        guard case .gliding(let g) = p.motion else { return XCTFail("a glide seek travels") }
        XCTAssertEqual(g.row, target)
        XCTAssertEqual(g.duration, EndgameTiming.glide, accuracy: 1e-9, "the step's own glide")
        XCTAssertEqual(p.handle.row, target, "the row a glide is headed for")
        let mid = p.frame(at: EndgameTiming.glide / 2)
        XCTAssertEqual(mid.pos, p.scrub(mid.y), accuracy: 1e-9, "the board read off the log")
        p.settle(at: EndgameTiming.glide)
        XCTAssertEqual(p.frame(at: 1).lit, target)
        XCTAssertEqual(p.handle.state, .paused)
    }

    func test_handleSeek_duringPlay_keepsPlaying_fromTheRow() {
        let p = player()
        p.land(on: 0)
        p.play(at: 0)
        clock.t = 2
        p.handle.seek(10, glide: false)
        XCTAssertTrue(p.isPlaying)
        XCTAssertEqual(p.handle.state, .playing)
        XCTAssertEqual(p.frame(at: 2).playSecond, p.timeline.arrivals[10], accuracy: 1e-9)
    }

    func test_handleSeek_withGlide_duringPlay_travels_thenPlaysOn() {
        let p = player()
        p.land(on: 0)
        p.play(at: 0)
        clock.t = 2
        p.handle.seek(10, glide: true)
        guard case .gliding(let g) = p.motion else { return XCTFail("a glide seek travels") }
        XCTAssertEqual(g.row, 10)
        XCTAssertEqual(p.handle.state, .playing, "play is kept through the glide")
        let landed = 2 + EndgameTiming.glide + 0.001
        XCTAssertTrue(p.frame(at: landed).finished)
        p.settle(at: landed)
        XCTAssertTrue(p.isPlaying, "it plays on from the row it landed on")
        XCTAssertEqual(p.frame(at: landed).playSecond, p.timeline.arrivals[10], accuracy: 1e-9)
    }

    func test_handleSeek_toTheEndRow_duringPlay_stopsAtRest() {
        for glide in [false, true] {
            let p = player()
            p.land(on: 0)
            p.play(at: 0)
            clock.t = 2
            p.handle.seek(p.endRow, glide: glide)
            XCTAssertEqual(p.handle.state, .paused, "glide \(glide)")
            p.settle(at: 2 + EndgameTiming.glide + 0.001)
            XCTAssertFalse(p.isPlaying)
            XCTAssertTrue(p.atRestOnFinish(at: 3), "glide \(glide)")
        }
    }

    func test_handleSeek_outsideTheRows_doesNothing() {
        let p = player()
        p.handle.seek(-1, glide: false)
        p.handle.seek(p.rows.count, glide: true)
        XCTAssertEqual(p.motion, .still)
        XCTAssertEqual(p.handle.row, p.endRow)
        XCTAssertTrue(heard.isEmpty)
    }

    func test_handlePlayAndPause_drivePlay_andRepeatsChangeNothing() {
        let p = player()
        p.land(on: 10)
        clock.t = 1
        p.handle.play()
        XCTAssertTrue(p.isPlaying)
        XCTAssertEqual(p.frame(at: 1).playSecond, p.timeline.arrivals[10], accuracy: 1e-9)
        clock.t = 3
        let before = p.frame(at: 3)
        p.handle.play()
        XCTAssertEqual(p.frame(at: 3), before, "play while playing changes nothing")
        p.handle.pause()
        XCTAssertFalse(p.isPlaying)
        XCTAssertEqual(p.handle.state, .paused)
        p.settle(at: 3 + EndgameTiming.glide + 0.001)
        clock.t = 4
        let rest = p.frame(at: 4)
        p.handle.pause()
        XCTAssertEqual(p.frame(at: 4), rest, "pause while paused changes nothing")
    }

    func test_handlePause_duringAGlideThatPlaysOn_landsPaused() {
        let p = player()
        p.land(on: 0)
        p.play(at: 0)
        clock.t = 2
        p.handle.seek(10, glide: true)
        clock.t = 2.1
        p.handle.pause()
        XCTAssertEqual(p.handle.state, .paused)
        p.settle(at: 2 + EndgameTiming.glide + 0.001)
        XCTAssertFalse(p.isPlaying)
        XCTAssertEqual(p.frame(at: 3).lit, 10, "it lands where the seek was going")
    }

    // MARK: - Calls through the handle never emit touches

    func test_handleSeek_emitsNoTouch() {
        let p = player()
        p.handle.seek(10, glide: false)
        p.handle.seek(picks(p)[0], glide: true)
        p.settle(at: EndgameTiming.glide)
        p.land(on: 0)
        p.play(at: 0)
        clock.t = 1
        p.handle.seek(12, glide: false)
        p.handle.seek(p.endRow - 2, glide: true)
        frames(p, from: 1, to: 3)
        XCTAssertTrue(touches.isEmpty, "\(touches)")
        XCTAssertFalse(moves.isEmpty, "the moves are still heard")
    }

    func test_handlePlay_emitsNoTouch() {
        let p = player()
        p.land(on: 10)
        heard = []
        p.handle.play()
        frames(p, from: 0, to: 2)
        XCTAssertTrue(touches.isEmpty, "\(touches)")
        XCTAssertEqual(moves.first?.state, .playing)
    }

    func test_handlePause_emitsNoTouch() {
        let p = player()
        p.land(on: 10)
        p.play(at: 0)
        clock.t = 2
        p.handle.pause()
        frames(p, from: 2, to: 3)
        XCTAssertTrue(touches.isEmpty, "\(touches)")
        XCTAssertTrue(moves.contains { $0.state == .paused })
    }

    // MARK: - Changes

    func test_subscribe_hearsEachRowPlayPasses_onceEach_notEveryFrame() {
        let p = player()
        p.land(on: 0)
        heard = []
        p.play(at: 0)
        var rows = [p.currentRow(at: 0)]
        var t = 0.0
        while t <= 20 {
            clock.t = t
            p.report(at: t)
            let row = p.currentRow(at: t)
            if row != rows.last { rows.append(row) }
            t += 1.0 / 60
        }
        XCTAssertGreaterThan(rows.count, 3, "play passes rows in twenty seconds")
        XCTAssertEqual(moves.map(\.row), rows, "one change a row, not a frame")
        XCTAssertTrue(moves.allSatisfy { $0.state == .playing })
    }

    func test_subscribe_hearsPlayEnding_atRestOnTheEndRow() {
        let p = player()
        p.land(on: p.endRow - 3)
        p.play(at: 0)
        frames(p, from: 0, to: p.length + 0.1)
        XCTAssertEqual(moves.last?.row, p.endRow)
        XCTAssertEqual(moves.last?.state, .paused)
    }

    func test_subscribe_theCancelStopsListening() {
        let p = player()
        cancel?()
        p.handle.seek(10, glide: false)
        p.toggle(at: 0)
        XCTAssertTrue(heard.isEmpty)
    }

    // MARK: - What the person touched: one touch a gesture

    func test_touch_playAndPause_areEachOnePress() {
        let p = player()
        p.land(on: 10)
        heard = []
        p.toggle(at: 0)
        XCTAssertEqual(touches, [.press(row: p.currentRow(at: 0), state: .playing)])
        heard = []
        p.toggle(at: 5)
        XCTAssertEqual(touches.count, 1)
        guard case .press(let row, let state) = touches.first else { return XCTFail() }
        XCTAssertEqual(state, .paused)
        XCTAssertEqual(row, p.currentRow(at: 5), "where the pause is headed")
    }

    func test_touch_aStep_buttonSwipeOrKey_isOnePress() {
        let p = player()
        let picks = picks(p)
        heard = []
        p.step(1, at: 0)
        XCTAssertEqual(touches, [.press(row: picks[0], state: .paused)], "a button or a swipe")
        heard = []
        p.step(1, at: 0.05, travel: false)
        XCTAssertEqual(touches, [.press(row: picks[1], state: .paused)], "a key")
        heard = []
        p.step(to: picks[picks.count - 1], at: 0.1, travel: false)
        XCTAssertEqual(touches, [.press(row: picks[picks.count - 1], state: .paused)], "the list's own ring")
    }

    func test_touch_aStepDuringPlay_isOnePress_andStopsPlay() {
        let p = player()
        p.land(on: 0)
        p.play(at: 0)
        heard = []
        let row = p.step(1, at: 3)
        XCTAssertEqual(touches, [.press(row: row, state: .paused)])
    }

    func test_touch_aDrag_isOneScrubARowChange_thenOneRelease() {
        let p = player()
        p.land(on: 12)
        heard = []
        p.beginDrag(at: 0)
        XCTAssertTrue(touches.isEmpty, "taking hold moves no row")
        var rows = [12]
        let from = p.y
        for dy in stride(from: 0.0, through: 260, by: 3) {
            p.drag(to: from - dy)
            let row = p.currentRow(at: 0)
            if row != rows.last { rows.append(row) }
        }
        XCTAssertGreaterThan(rows.count, 2)
        XCTAssertEqual(touches, rows.dropFirst().map { .scrub(row: $0) })
        heard = []
        let row = rows.last! - 1
        p.letGo(onto: row, at: 1)
        XCTAssertEqual(touches, [.release(row: row, state: .paused)], "the row it comes to rest on")
        for dy in stride(from: 260.0, through: 300, by: 3) { p.drag(to: from - dy) }
        XCTAssertEqual(p.currentRow(at: 1.5), row)
        p.landed(at: 2)
        XCTAssertEqual(p.frame(at: 2).lit, row)
        XCTAssertEqual(touches.count, 1, "the snap landing is no touch")
    }

    func test_touch_aDragTakingHoldDuringPlay_scrubsOnlyWhenTheRowChanges() {
        let p = player()
        p.land(on: 0)
        p.play(at: 0)
        let t = p.timeline.total * 0.4
        let before = p.currentRow(at: t)
        heard = []
        p.beginDrag(at: t)
        let held = p.currentRow(at: t)
        XCTAssertEqual(touches, held == before ? [] : [.scrub(row: held)])
        XCTAssertEqual(moves.last?.state, .paused, "the hold stops play")
    }

    func test_touch_aRowTapped_orUpAndDown_isOneBrowse() {
        let p = player()
        heard = []
        p.browse(to: 5, at: 0, travel: true)
        XCTAssertEqual(touches, [.browse(row: 5)], "a tap on a sentence or the end glides")
        p.settle(at: 1)
        XCTAssertEqual(p.frame(at: 1).lit, 5)
        heard = []
        p.browse(to: 6, at: 1, travel: false)
        XCTAssertEqual(touches, [.browse(row: 6)], "Down lands at once")
        XCTAssertEqual(p.frame(at: 1).lit, 6)
    }

    func test_touch_aWordsViewOpeningAndClosing_isOnePeekEach() {
        let p = player()
        p.land(on: 10)
        p.play(at: 0)
        heard = []
        p.pause(at: 1)
        p.peek(open: true)
        XCTAssertEqual(touches, [.peekOpen])
        heard = []
        p.play(at: 2)
        p.peek(open: false)
        XCTAssertEqual(touches, [.peekClose])
    }

    func test_touch_speedAndTheHold_areNoTouch() {
        let p = player()
        p.play(at: 0)
        heard = []
        p.choose(speed: 2, at: 1)
        p.boost(true, at: 2)
        p.boost(false, at: 3)
        XCTAssertTrue(touches.isEmpty)
    }

    /// A touch says where the player is once it has acted: the change is heard first.
    func test_touch_comesAfterTheChangeItMade() {
        let p = player()
        p.land(on: 10)
        heard = []
        p.toggle(at: 0)
        let row = p.currentRow(at: 0)
        XCTAssertEqual(
            heard, [.moved(row: row, state: .playing), .touch(.press(row: row, state: .playing))])
    }

    // MARK: - A player built again

    /// The surface builds its model again when the roster or the ground changes. The handle goes
    /// with the place: whoever holds it drives the new player, and its listeners keep hearing.
    func test_resume_theNewPlayerTakesTheHandle() {
        let old = player()
        old.land(on: 10)
        let door = old.handle
        let b = EndgameClockTests.room("seven")
        let new = EndgamePlayer(log: b.log, rows: b.rows)
        new.resume(from: old, at: 0)
        XCTAssertTrue(new.handle === door)
        heard = []
        door.seek(12, glide: false)
        XCTAssertEqual(new.frame(at: 0).lit, 12, "the door drives the new player")
        XCTAssertEqual(old.frame(at: 0).lit, 10, "and no longer the old one")
        new.toggle(at: 0)
        XCTAssertEqual(touches, [.press(row: new.currentRow(at: 0), state: .playing)])
        heard = []
        old.toggle(at: 0)
        XCTAssertTrue(heard.isEmpty, "the old player is no longer heard")
    }
}
