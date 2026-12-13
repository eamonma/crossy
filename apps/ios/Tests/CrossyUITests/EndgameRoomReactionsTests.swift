import CoreGraphics
import CrossyProtocol
import XCTest

@testable import CrossyUI

// The reaction tray in the endgame room (ROADMAP 18.5.4). A finished room keeps the reaction
// key in the verb row and its fan (EXPERIENCE.md: the key keeps its frame in every room state);
// the endgame room keeps them too. The record takes the space above the verb row, and a
// sticker that lands while the stage holds the board is drawn over the stage, never under it.

@available(iOS 17.0, macOS 14.0, *)
final class EndgameRoomReactionsTests: XCTestCase {
    private let devices: [(CGSize, SolveSafeArea)] = [
        (CGSize(width: 375, height: 667), SolveSafeArea(top: 20, bottom: 0)),
        (CGSize(width: 393, height: 852), SolveSafeArea(top: 113, bottom: 34)),
        (CGSize(width: 440, height: 956), SolveSafeArea(top: 116, bottom: 34)),
    ]

    // MARK: Where the record sits

    // The record keeps the space the keyboard left above the verb row: from the clue slot's top
    // to the letter rows' floor. The reaction key and its fan keep the verb row, so no glass
    // stacks on glass (DESIGN.md section 4).
    func test_theRecordLeavesTheVerbRowToTheKey() {
        for (screen, safeArea) in devices {
            let layout = SolveLayout.make(screen: screen, safeArea: safeArea)
            let bay = EndgameRoomReactions.bay(in: layout)
            XCTAssertEqual(bay.minY, layout.clueSlot.minY, "\(screen)")
            XCTAssertEqual(bay.maxY, layout.letterDeck.maxY, "\(screen)")
            XCTAssertLessThanOrEqual(bay.maxY, layout.verbRow.minY, "\(screen)")
            XCTAssertFalse(bay.intersects(layout.reactionKey), "\(screen)")
            for slot in layout.fanSlots(count: 5) {
                XCTAssertFalse(bay.intersects(slot), "\(screen): the fan's slots stay clear")
            }
            // Only the floor moves: the record keeps the width it had over the whole bay.
            let whole = EndgameSurface.bay(in: layout)
            XCTAssertEqual(bay.minX, whole.minX, "\(screen)")
            XCTAssertEqual(bay.width, whole.width, "\(screen)")
            XCTAssertEqual(bay.minY, whole.minY, "\(screen)")
        }
    }

    // Story is measured from the bay, so the word view stops above the key's row too.
    func test_story_stopsAboveTheKeysRow() {
        for (screen, safeArea) in devices {
            let layout = SolveLayout.make(screen: screen, safeArea: safeArea)
            let story = EndgameStory.frame(
                viewport: layout.gridViewport, bay: EndgameRoomReactions.bay(in: layout))
            XCTAssertEqual(story.minY, layout.gridViewport.maxY, "\(screen)")
            XCTAssertLessThanOrEqual(story.maxY, layout.verbRow.minY, "\(screen)")
            XCTAssertFalse(story.intersects(layout.reactionKey), "\(screen)")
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
