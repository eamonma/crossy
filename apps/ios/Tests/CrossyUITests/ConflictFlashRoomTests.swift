// A friend changes a letter, in the room as the app draws it (PROTOCOL.md section 8, D02): the square turns
// the friend's colour for a moment, which is the only sign that it changed. GridFlashTests hold how it fades.

#if canImport(AppKit)
    import AppKit
    import CrossyDesign
    import CrossyProtocol
    import XCTest

    @testable import CrossyUI

    @MainActor
    final class ConflictFlashRoomTests: XCTestCase {
        func test_aFriendsLetterOverYoursFlashesTheSquare_andYourOwnDoesNot_PROTOCOL8_D02() async throws {
            let rig = await AskRoomRig().settled()
            let square = try XCTUnwrap(
                (0..<rig.puzzle.cellCount).last { rig.store.renderValue($0) != nil }, "a letter away from the cursor")
            let paper = corner(of: square, in: rig)

            write(over: square, by: "me", in: rig)
            _ = await rig.settled()
            XCTAssertEqual(corner(of: square, in: rig), paper, "only the letter is another")

            // A flash is over in 300 ms, and a busy machine may not draw once in that time, so the friend goes on
            // changing the letter until one is drawn.
            for _ in 0..<200 {
                write(over: square, by: "leon", in: rig)
                for _ in 0..<4 {
                    await rig.frame()
                    if corner(of: square, in: rig) != paper { return }
                }
            }
            XCTFail("the square never flashed")
        }

        /// Another letter in the square than the one that is there.
        private func write(over square: Int, by writer: String, in rig: AskRoomRig) {
            let seq = rig.store.seq + 1
            rig.store.receive(
                .cellSet(
                    CellSetMessage(
                        seq: seq, cell: square, value: rig.store.renderValue(square) == "I" ? "L" : "I", by: writer,
                        commandId: "write-\(seq)", at: "2026-12-27T19:02:12Z")))
        }

        /// The colour of the square's lower left corner, which no letter or number reaches.
        private func corner(of square: Int, in rig: AskRoomRig) -> NSColor? {
            let (rows, cols) = (rig.puzzle.rows, rig.puzzle.cols)
            let viewport = rig.layout.gridViewport
            let occlusion = rig.layout.gridOcclusion(rows: rows, cols: cols)
            let camera = GridCamera.initial(
                viewport: viewport.size, rows: rows, cols: cols, occlusion: occlusion
            ).clamped(viewport: viewport.size, rows: rows, cols: cols, occlusion: occlusion)
            let origin = GridModule.cellOrigin(square, cols: cols)
            let x = viewport.minX + camera.offset.x + (origin.x + 4) * camera.scale
            let y = viewport.minY + camera.offset.y + (origin.y + GridModule.unit - 4) * camera.scale
            return rig.pixels(scale: 1).colorAt(x: Int(x), y: Int(y))
        }
    }
#endif
