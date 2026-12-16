import Foundation
import XCTest

@testable import CrossyUI

// Watch replay on a recently solved card opens the room and plays its replay from the top. The
// card names the opening, the room's chrome hands it to the endgame once, and the endgame presses
// play as the person would, so a room following a TV hears the press too.

@MainActor
final class RoomOpeningTests: XCTestCase {
    private var heard: [EndgameHandle.Event] = []
    private var cancel: (@MainActor () -> Void)?

    override func setUp() {
        heard = []
        cancel = nil
    }

    private func player(_ key: String = "seven") -> EndgamePlayer {
        let b = EndgameClockTests.room(key)
        let p = EndgamePlayer(log: b.log, rows: b.rows, clock: { 100 })
        p.layout(centres: b.centres)
        cancel = p.handle.subscribe { [unowned self] in heard.append($0) }
        return p
    }

    private var touches: [EndgameHandle.Touch] {
        heard.compactMap { if case .touch(let t) = $0 { t } else { nil } }
    }

    func test_watchReplayPlaysTheFinishedRoomFromTheTop() {
        let p = player()
        XCTAssertTrue(p.atRestOnFinish(at: 100), "a finished room opens at rest")
        XCTAssertTrue(p.arrive(.replay, at: 100))
        XCTAssertTrue(p.isPlaying)
        XCTAssertEqual(p.frame(at: 100).pos, p.timeline.pos(0), accuracy: 1e-9, "from the top")
        XCTAssertFalse(p.atRestOnFinish(at: 100))
    }

    func test_watchReplayIsThePersonsPress() {
        let p = player()
        p.arrive(.replay, at: 100)
        XCTAssertEqual(touches.count, 1, "heard once, as a press")
        guard case .press(_, let state)? = touches.first else {
            return XCTFail("not a press: \(touches)")
        }
        XCTAssertEqual(state, .playing)
    }

    func test_openingTheRoomLeavesItAtRest() {
        let p = player()
        XCTAssertFalse(p.arrive(.room, at: 100))
        XCTAssertFalse(p.isPlaying)
        XCTAssertTrue(p.atRestOnFinish(at: 100))
        XCTAssertTrue(touches.isEmpty)
    }

    func test_aReplayAlreadyPlayingKeepsPlaying() {
        // A room a TV already plays: a press would pause it.
        let p = player()
        p.play(at: 90)
        XCTAssertFalse(p.arrive(.replay, at: 100))
        XCTAssertTrue(p.isPlaying)
        XCTAssertTrue(touches.isEmpty)
    }

    func test_theChromeHandsTheOpeningOverOnce() {
        let chrome = RoomChromeModel()
        XCTAssertEqual(chrome.takeOpening(), .room, "a room opens as it stands by default")
        chrome.opening = .replay
        XCTAssertEqual(chrome.takeOpening(), .replay)
        XCTAssertEqual(
            chrome.takeOpening(), .room, "a second look (Reduce Motion, a rebuild) replays nothing")
    }
}
