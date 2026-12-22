// The parts of the board's salience no vector reaches (design/solve/SALIENCE.md): the shape of the
// legs, what the board keeps between renders, and a call's duck beside it. Time arrives as data.

import XCTest

@testable import CrossyUI

final class SalienceTests: XCTestCase {
    private func facts(
        linked: Set<Int> = [20, 21], hasFriends: Bool = true, isLive: Bool = true
    ) -> SalienceFacts {
        SalienceFacts(
            isLive: isLive, cell: 0, word: [0, 1, 2], linked: linked, hasFriends: hasFriends)
    }

    private func standing() -> SalienceState {
        var state = SalienceState()
        state.tell(facts(), at: 0)
        return state
    }

    func test_Y13_theLegsRunOneWay_downEasingOut_upEasingInAndOut() {
        var clock = SalienceClock()
        clock.tell(SalienceAsk(applies: true, wants: true), at: 0)
        clock.tell(SalienceAsk(applies: true, wants: false), at: 1)
        func level(_ now: TimeInterval) -> Double { clock.level(at: now, reduceMotion: false) }
        var down = SalienceClock()
        down.tell(SalienceAsk(applies: true, wants: true), at: 0)
        XCTAssertGreaterThan(down.level(at: 0.4, reduceMotion: false), 0.8, "most of it early")
        XCTAssertEqual(level(1.425), 0.5, accuracy: 1e-6, "even at its middle")
        var last = 1.0
        for step in 0...25 {
            let now = level(1.3 + Double(step) / 100)
            XCTAssertLessThanOrEqual(now, last + 1e-9)
            last = now
        }
        XCTAssertLessThanOrEqual(SalienceClock.stepping, SalienceClock.wait)
        XCTAssertLessThanOrEqual(SalienceClock.returning, SalienceClock.wait)
    }

    func test_Y12_theBoardIsAtRestUntilTheWaitEnds() {
        let state = standing()
        XCTAssertNil(state.salience(facts(), at: 0.29, reduceMotion: false))
        XCTAssertNotNil(state.salience(facts(), at: 0.31, reduceMotion: false))
    }

    func test_Y14_theFrameTheCursorLeaves_theOldEntryIsStillForward_toldOrNot() {
        var state = standing()
        let left = facts(linked: [])
        // The render before the clock hears of the move.
        XCTAssertEqual(state.salience(left, at: 1, reduceMotion: false)?.place(20), .kept)
        state.tell(left, at: 1)
        XCTAssertEqual(state.salience(left, at: 1.2, reduceMotion: false)?.place(20), .kept)
        XCTAssertEqual(
            state.salience(left, at: 1.4, reduceMotion: false)?.place(20), .kept,
            "and all the way up")
        XCTAssertNil(state.salience(left, at: 1.6, reduceMotion: false))
    }

    func test_Y14_theNextEntryComesForwardInTheSameFrame_andTheOldOneLetsGo() {
        let next = standing().salience(facts(linked: [30, 31]), at: 1, reduceMotion: false)
        XCTAssertEqual(next?.place(30), .asks)
        XCTAssertEqual(next?.place(20), .rest)
    }

    func test_Y15_aFinishedGameIsWholeInTheSameFrame_toldOrNot() {
        XCTAssertNil(standing().salience(facts(isLive: false), at: 1, reduceMotion: false))
    }

    func test_Y15_turnedOffInSettings_anOpenBoardIsWholeInTheSameFrame() {
        var off = facts()
        off.isOn = false
        XCTAssertNil(standing().salience(off, at: 1, reduceMotion: false))
    }

    func test_Y19_theLastFriendLeavingWaitsLikeAnyOtherChange() {
        var state = standing()
        let alone = facts(hasFriends: false)
        state.tell(alone, at: 1)
        XCTAssertNotNil(state.salience(alone, at: 1.2, reduceMotion: false))
        XCTAssertNil(state.salience(alone, at: 1.6, reduceMotion: false))
    }

    func test_Y17_aCallGoesDeeperThanAClue() {
        XCTAssertGreaterThan(BoardDuck.depth, Salience.stepBack)
    }

    func test_Y6_onlyLayersThatStepBackEverGiveAnythingUp() {
        let salience = Salience.decide(facts())!
        let frame = SalienceFrame(salience: salience, level: 1)
        for layer in BoardLayer.allCases {
            XCTAssertEqual(
                frame.yield(layer, at: 99), layer.tier == .back ? 0.5 : 0, layer.rawValue)
            XCTAssertEqual(frame.yield(layer, at: 20), 0, "\(layer) on a linked square")
        }
    }
}
