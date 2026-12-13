import CoreGraphics
import CrossyProtocol
import XCTest

@testable import CrossyUI

// The endgame room's stickers (ROADMAP 18.5.4): a sticker that lands while the stage holds the
// board is drawn over the stage, never under it. The reaction key lives in the endgame's glass
// (EndgameDockTests), so nothing keeps the verb row.

@available(iOS 17.0, macOS 14.0, *)
final class EndgameRoomReactionsTests: XCTestCase {
    private let devices: [(CGSize, SolveSafeArea)] = [
        (CGSize(width: 375, height: 667), SolveSafeArea(top: 20, bottom: 0)),
        (CGSize(width: 393, height: 852), SolveSafeArea(top: 113, bottom: 34)),
        (CGSize(width: 440, height: 956), SolveSafeArea(top: 116, bottom: 34)),
    ]

    // MARK: Where the record sits

    // The reaction key leads the endgame's own bar, so nothing keeps the verb row: Story rises
    // from the board's floor and stops above the bar, which belongs to the room.
    func test_story_runsFromTheBoardsFloorToAboveTheBar() {
        for (screen, safeArea) in devices {
            let layout = SolveLayout.make(screen: screen, safeArea: safeArea)
            let dock = EndgameDock(page: EndgameSurface.page(in: layout))
            let story = EndgameStory.frame(viewport: layout.gridViewport, dock: dock)
            XCTAssertEqual(story.minY, layout.gridViewport.maxY, "\(screen)")
            XCTAssertEqual(story.maxY, dock.bar.minY - EndgameDock.clear, "\(screen)")
        }
    }

    // MARK: Who draws a sticker

    private let pick = EndgamePick(
        slot: "headline", kind: "run", atSeconds: 10, playFromSeconds: 5, cells: [1],
        sentences: [])
    private let log = EndgameKeystrokes(durationSeconds: 1, events: [], rows: [])

    // While the stage holds the board (both answers in, the room's own finish settled), a
    // sticker is drawn over the stage, since the stage covers the room's board.
    func test_stickersRideTheStage_whileItHoldsTheBoard() {
        XCTAssertTrue(EndgameRoomReactions.stageHoldsBoard(data: .play(log, [pick]), takesBoard: true))
        XCTAssertTrue(EndgameRoomReactions.stageHoldsBoard(data: .play(log, []), takesBoard: true))
        XCTAssertTrue(EndgameRoomReactions.stageHoldsBoard(data: .list([pick]), takesBoard: true))
    }

    // Otherwise the room's own board is showing, and its own sticker layer draws them: before the
    // answers land, with nothing to show, and while a live finish blooms.
    func test_stickersStayOnTheRoomsBoard_otherwise() {
        XCTAssertFalse(EndgameRoomReactions.stageHoldsBoard(data: .loading, takesBoard: true))
        XCTAssertFalse(EndgameRoomReactions.stageHoldsBoard(data: .rest, takesBoard: true))
        XCTAssertFalse(EndgameRoomReactions.stageHoldsBoard(data: .list([]), takesBoard: true))
        XCTAssertFalse(EndgameRoomReactions.stageHoldsBoard(data: .play(log, [pick]), takesBoard: false))
    }

    // The stage's camera is the solve board's opening fit, so a sticker lands on the square it
    // names on the stage.
    func test_theStickersCamera_isTheStagesFit() {
        let layout = SolveLayout.make(screen: devices[1].0, safeArea: devices[1].1)
        let occlusion = layout.gridOcclusion(rows: 15, cols: 15)
        let viewport = layout.gridViewport.size
        let expected = GridCamera.initial(
            viewport: viewport, rows: 15, cols: 15, occlusion: occlusion
        ).clamped(viewport: viewport, rows: 15, cols: 15, occlusion: occlusion)
        let camera = EndgameRoomReactions.stageCamera(layout: layout, rows: 15, cols: 15)
        XCTAssertEqual(camera.scale, expected.scale)
        XCTAssertEqual(camera.offset, expected.offset)
    }
}
