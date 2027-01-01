import CoreGraphics
import XCTest

@testable import CrossyUI

final class EndingMotionTests: XCTestCase {
    private func motion(passes: Bool = true, wave: Bool = true, still: Bool = false, left: Double? = nil) -> EndingMotion {
        EndingMotion(
            shape: .init(length: 5000, passes: passes, goesInAWave: wave),
            play: .init(startedAt: 100, again: false, isStill: still), left: left)
    }

    func test_theBoardStepsBack_andIsAtItsPlaceAsTheFinishBegins() {
        let plays = motion()
        XCTAssertEqual(plays.stepped(at: 100), 0)
        XCTAssertEqual(plays.stepped(at: 102), 1)
        XCTAssertEqual(plays.stepped(at: 105.7), 0, accuracy: 1e-6)
        XCTAssertEqual(motion(passes: false).stepped(at: 102), 0)
        // Skipped on the way, it goes home from where it was.
        let skipped = motion(left: 102)
        XCTAssertEqual(skipped.stepped(at: 102), 1)
        XCTAssertEqual(skipped.stepped(at: 102.4), 0, accuracy: 1e-6)
    }

    func test_aStripGoesCornerToCorner_andAPictureFades() throws {
        let strip = motion(left: 105)
        XCTAssertEqual(strip.opacity(at: 106), 1)
        XCTAssertGreaterThan(try XCTUnwrap(strip.edge(at: 105 + strip.goes)).from, 1, "all of it has gone")
        XCTAssertLessThanOrEqual(try XCTUnwrap(strip.edge(at: 105)).to, 0, "none of it has")
        let picture = motion(wave: false, left: 105)
        XCTAssertNil(picture.edge(at: 105.1))
        XCTAssertEqual(picture.opacity(at: 105 + picture.goes), 0, accuracy: 1e-6)
    }

    /// The squares that woke in one that is skipped are gone before Crosstopher opens his eyes.
    func test_aShowGoesAsAStripDoes_andAtOnceWhenItIsSkipped() throws {
        func show(left: Double) -> EndingMotion {
            EndingMotion(
                shape: .init(length: 5000, passes: false, goesInAWave: true, isShow: true),
                play: .init(startedAt: 100, again: false, isStill: false), left: left)
        }
        XCTAssertNotNil(show(left: 105.01).edge(at: 105.1))
        XCTAssertNil(show(left: 103).edge(at: 103.1))
        XCTAssertEqual(show(left: 103).goes, 0.16)
        XCTAssertEqual(show(left: 103).opacity(at: 103.16), 0, accuracy: 1e-6)
    }

    func test_withLessMotionNothingMoves_PROTOCOL12() {
        let still = motion(still: true)
        XCTAssertEqual([100, 101, 104].map { still.stepped(at: $0) }, [1, 1, 1])
        XCTAssertEqual(still.opacity(at: 100.3), 0.5, accuracy: 0.01)
        XCTAssertEqual(still.opacity(at: 100.6), 1)
        XCTAssertNil(motion(still: true, left: 102).edge(at: 102.1), "it is taken away whole")
    }

    func test_steppedBackAllThatPassesTheGridIsInTheRoomThereIs() {
        let home = GridCamera(scale: 390 / 540, offset: CGPoint(x: 0, y: 100))
        let grid = CGSize(width: 540, height: 540)
        let reach = BoardReach(left: 0, top: 108, right: 0, bottom: 36)
        let room = CGRect(x: 0, y: 60, width: 390, height: 500)
        let away = EndingMotion.steppedBack(from: home, grid, reach, in: room)
        let all = CGRect(
            x: away.offset.x, y: away.offset.y - 108 * away.scale, width: 540 * away.scale, height: 684 * away.scale)
        XCTAssertTrue(room.contains(all), "\(all)")
        XCTAssertLessThanOrEqual(away.scale, home.scale)
        XCTAssertEqual(all.midX, 195, accuracy: 0.5)
    }
}
