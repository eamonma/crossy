// The word a held square lifts is the word that stands on the board (design/solve/ASKING.md A1): the same
// pixels as the whole room's own screen. With ASK_PICTURES naming a folder it is drawn for a person as well.

#if canImport(AppKit)
    import AppKit
    import CrossyDesign
    import SwiftUI
    import XCTest

    @testable import CrossyUI

    @MainActor
    final class LiftedWordTests: XCTestCase {
        private func word(
            _ clue: ClueEntry, in rig: AskRoomRig, ground: GridGround, zoom: CGFloat = 1
        ) throws -> LiftedWord {
            let viewport = rig.layout.gridViewport.size
            let (rows, cols) = (rig.puzzle.rows, rig.puzzle.cols)
            let occlusion = rig.layout.gridOcclusion(rows: rows, cols: cols)
            var camera = GridCamera.initial(viewport: viewport, rows: rows, cols: cols, occlusion: occlusion)
                .clamped(viewport: viewport, rows: rows, cols: cols, occlusion: occlusion)
            if zoom != 1 {
                let middle = CGPoint(x: viewport.width / 2, y: viewport.height / 2)
                camera = camera.pinched(
                    by: zoom, startCentroid: middle, centroid: middle, viewport: viewport, rows: rows, cols: cols,
                    occlusion: occlusion)
            }
            let frame = GridFrame(
                store: rig.store, puzzle: rig.puzzle, selection: rig.selection.selection, ground: ground)
            return try XCTUnwrap(
                CrossyGridView.lifted(
                    clue.cells, camera: camera, viewport: viewport, occlusion: occlusion, cols: cols
                ) { context, camera, size in
                    CrossyGridView.draw(
                        frame: frame, camera: camera, ground: ground, light: nil, flashes: FlashBook(), mosaic: nil,
                        wash: nil, now: 0, markStyle: .tint, photos: [:], flare: nil, duck: BoardDuck(),
                        ownForward: [], salience: nil, context: &context, viewport: size)
                })
        }

        private func image(_ word: LiftedWord) throws -> NSBitmapImageRep {
            NSBitmapImageRep(cgImage: try XCTUnwrap(word.image(scale: 2)))
        }

        func test_A1_whatLiftsIsWhatStandsThere() async throws {
            let rig = await AskRoomRig().settled()
            let screen = rig.pixels()
            for clue in [rig.clues.across[0], rig.clues.across[3], rig.clues.down[1]] {
                let word = try word(clue, in: rig, ground: .studio)
                let lifted = try image(word)
                XCTAssertEqual(lifted.pixelsWide, Int((word.frame.width * 2).rounded()), accuracy: 1)
                let at = rig.layout.gridViewport.origin
                var worst = 0.0
                for x in stride(from: 6, to: lifted.pixelsWide - 6, by: 5) {
                    for y in stride(from: 6, to: lifted.pixelsHigh - 6, by: 5) {
                        let there = CGPoint(
                            x: (at.x + word.frame.minX) * 2 + CGFloat(x), y: (at.y + word.frame.minY) * 2 + CGFloat(y))
                        // An edge can fall a pixel to either side of itself.
                        let near = (-1...1).flatMap { dx in
                            (-1...1).map { dy in
                                Self.gap(lifted, x, y, screen, Int(there.x.rounded()) + dx, Int(there.y.rounded()) + dy)
                            }
                        }
                        worst = max(worst, near.min() ?? 1)
                    }
                }
                XCTAssertLessThan(worst, 0.25, clue.spokenName)
            }
        }

        private static func gap(
            _ a: NSBitmapImageRep, _ ax: Int, _ ay: Int, _ b: NSBitmapImageRep, _ bx: Int, _ by: Int
        ) -> Double {
            guard let p = a.colorAt(x: ax, y: ay)?.usingColorSpace(.deviceRGB),
                let q = b.colorAt(x: bx, y: by)?.usingColorSpace(.deviceRGB)
            else { return 1 }
            return max(
                abs(p.redComponent - q.redComponent), abs(p.greenComponent - q.greenComponent),
                abs(p.blueComponent - q.blueComponent))
        }

        // MARK: - For a person to look at

        func test_pictures() async throws {
            guard let folder = ProcessInfo.processInfo.environment["ASK_PICTURES"] else { throw XCTSkip("not asked") }
            let place = URL(fileURLWithPath: folder).appendingPathComponent("board")
            try FileManager.default.createDirectory(at: place, withIntermediateDirectories: true)
            func save(_ image: NSBitmapImageRep, _ name: String) throws {
                let png = try XCTUnwrap(image.representation(using: .png, properties: [:]))
                try png.write(to: place.appendingPathComponent("\(name).png"))
            }
            for (ground, light) in [(GridGround.studio, "light"), (.observatory, "dark")] {
                let rig = await AskRoomRig(ground: ground).settled()
                let words = [
                    ("across", rig.clues.across[3]), ("own-word", rig.clues.across[0]), ("down", rig.clues.down[1]),
                ]
                for (name, clue) in words {
                    let lifted = try word(clue, in: rig, ground: ground)
                    try save(image(lifted), "word-\(name)-\(light)")
                    try save(onTheBoard(lifted, rig), "on-the-board-\(name)-\(light)")
                }
                let middle = try XCTUnwrap(rig.clues.across.first { $0.cells.contains(110) })
                try save(image(word(middle, in: rig, ground: ground, zoom: 2.5)), "word-zoomed-\(light)")
            }
        }

        /// The word where it stands, a little larger and with a shadow over a dimmed screen. The dimming, the
        /// size and the shadow stand in for the system's, which only a phone draws.
        private func onTheBoard(_ word: LiftedWord, _ rig: AskRoomRig) throws -> NSBitmapImageRep {
            let size = rig.phone.size
            let at = rig.layout.gridViewport.origin
            let screen = try XCTUnwrap(rig.pixels().cgImage)
            let lifted = try XCTUnwrap(word.image(scale: 2))
            let view = ZStack(alignment: .topLeading) {
                Image(decorative: screen, scale: 2)
                Color.black.opacity(0.2)
                Image(decorative: lifted, scale: 2)
                    .clipShape(RoundedRectangle(cornerRadius: LiftedWord.corner))
                    .shadow(color: .black.opacity(0.35), radius: 14, y: 6)
                    .scaleEffect(1.06)
                    .offset(x: at.x + word.frame.minX, y: at.y + word.frame.minY)
            }
            .frame(width: size.width, height: size.height)
            let renderer = ImageRenderer(content: view)
            renderer.scale = 2
            return NSBitmapImageRep(cgImage: try XCTUnwrap(renderer.cgImage))
        }
    }
#endif
