import CoreGraphics
import XCTest

@testable import CrossyUI

// The finished page as one length under the system's scroll view (EndgamePageScroll): the log and what follows
// it with no seam between them, where a page let go comes to rest, and the page moved without a finger.

final class EndgamePageTrackTests: XCTestCase {
    private let tail = EndgameTail(line: 150, clear: 48, row: 44, hang: 27, end: 53, tail: 260, floor: 296)
    private var track: EndgamePageTrack { EndgamePageTrack(centres: [22, 66, 110, 180, 260], tail: tail) }

    /// The last row's place down the page.
    private let last: CGFloat = 238

    func test_thePageIsOneLength_andAPlaceOnItIsOnePlaceInTheLogOrPastIt() {
        XCTAssertEqual(track.length, last + tail.most)
        var before: CGFloat = -61
        for offset in stride(from: -60, through: track.length + 80, by: 1) {
            let place = track.place(at: offset)
            let back = track.offset(y: place.y, past: place.past ?? 0)
            XCTAssertEqual(back, offset, accuracy: 1e-6)
            XCTAssertEqual(back - before, 1, accuracy: 1e-6, "no step and no seam at \(offset)")
            before = back
        }
    }

    func test_pastTheLastRowTheLogStandsStill() {
        XCTAssertEqual(track.place(at: last - 1), .init(y: 259, past: nil))
        XCTAssertEqual(track.place(at: last), .init(y: 260, past: 0))
        XCTAssertEqual(track.place(at: last + 70), .init(y: 260, past: 70))
        XCTAssertEqual(track.place(at: track.length + 30).past, tail.most + 30, "stretched past the end")
    }

    func test_inTheLogThePageRestsOnTheNearestRow() {
        XCTAssertEqual(track.rest(near: -300), .init(offset: 0, row: 0))
        XCTAssertEqual(track.rest(near: 60), .init(offset: 44, row: 1))
        XCTAssertEqual(track.rest(near: 130), .init(offset: 158, row: 3))
    }

    /// Nearly there is there: Finished board one row down from the top, and what follows under it.
    func test_onTheLastRowThePageRestsAtHome_andPastThatWhereverItWasGoing() {
        let home = last + tail.home
        for near in [last - 10, last, last + 5, home] {
            XCTAssertEqual(track.rest(near: near), .init(offset: home, row: 4), "\(near)")
        }
        XCTAssertEqual(track.rest(near: home + 61.5), .init(offset: home + 61.5, row: 4))
        XCTAssertEqual(track.rest(near: 9000), .init(offset: track.length, row: 4))
    }

    /// A page beside the board is tall, and its line is far down it (design/solve/UX.md, "A wide window"). Drawn up to
    /// its top, Finished board was a long way from the log: a slow drag of 220 points, on an iPad on its side, sprang
    /// back.
    func test_aFingerLeavesTheEndOfATallPageAsItLeavesAPhones() {
        let centres = [22, 66, 110, 180, 260] as [Double]
        for length in [200, 320, 700, 1400] as [CGFloat] {
            let tail = EndgameTail(
                line: 345, clear: 0, row: 44, hang: 27, end: 53, tail: length, floor: 690, isTall: true)
            let track = EndgamePageTrack(centres: centres, tail: tail)
            let home = last + tail.home
            XCTAssertEqual(track.rest(near: home).offset, home, "\(length)")
            for drag in [60, 90, 200] as [CGFloat] {
                XCTAssertLessThan(track.rest(near: home - drag).offset, home - drag / 2, "\(length) \(drag)")
            }
        }
    }

    func test_withNothingAfterFinishedBoardThePageEndsOnIt() {
        let bare = EndgamePageTrack(centres: [22, 66], tail: .none)
        XCTAssertEqual(bare.length, 44)
        XCTAssertEqual(bare.rest(near: 400), .init(offset: 44, row: 1))
    }
}

@MainActor
final class EndgamePageScrollTests: XCTestCase {
    private func speed(_ page: EndgamePageScroll, _ t: Double) -> CGFloat { (page.at(t + 1e-4) - page.at(t)) / 1e-4 }

    func test_whatMovesByItselfGoesOnAtTheSpeedItHas_whenItIsSentSomewhereElse() {
        let page = EndgamePageScroll()
        page.go(to: 300, at: 10)
        let (at, speed) = (page.at(10.08), speed(page, 10.08))
        XCTAssertGreaterThan(speed, 100)
        page.go(to: 420, at: 10.08)
        XCTAssertEqual(page.at(10.08), at, accuracy: 1e-6)
        XCTAssertEqual(self.speed(page, 10.08), speed, accuracy: 5)
        XCTAssertEqual(page.at(11), 420, accuracy: 0.5)
    }

    func test_aFingerTakesItWhereItIs() {
        let page = EndgamePageScroll()
        page.go(to: 300, at: 10)
        let at = page.at(10.1)
        page.take()
        page.stand(at: at)
        XCTAssertNil(page.spring)
        XCTAssertTrue(page.isHeld)
        XCTAssertEqual(page.at(99), at)
        page.go(to: 0, at: 99)
        XCTAssertFalse(page.isHeld, "whatever sends it somewhere has taken it from the finger")
    }

    func test_goingWhereItStandsIsNoMove() {
        let page = EndgamePageScroll()
        page.stand(at: 40)
        page.go(to: 40, at: 1)
        XCTAssertNil(page.spring)
        page.go(to: 40.4, at: 1)
        XCTAssertNil(page.spring, "nor is a step too small to see, which nothing would ever end")
        XCTAssertEqual(page.at(1), 40.4)
    }

    func test_aFingerAcrossThePageStepsByHowFarItIsCarried() {
        XCTAssertEqual(EndgameTouch.step(across: -40, speed: 0), 1)
        XCTAssertEqual(EndgameTouch.step(across: 40, speed: 0), -1)
        XCTAssertEqual(EndgameTouch.step(across: -20, speed: -400), 1)
        XCTAssertNil(EndgameTouch.step(across: 20, speed: 100))
    }
}
