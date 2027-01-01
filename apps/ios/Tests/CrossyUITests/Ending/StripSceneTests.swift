#if canImport(AppKit)
    import AppKit
    import CrossyBoards
    import CrossyDesign
    import CrossyProtocol
    import SwiftUI
    import XCTest

    @testable import CrossyUI

    // A strip as it is drawn over the solved board (PROTOCOL.md section 12, "Playing one"), to pixels.

    @MainActor
    final class StripSceneTests: XCTestCase {
        private func part(_ sample: DressedSample) throws -> StripPart {
            let strip = try XCTUnwrap(EndingAnswer(sample.ending).strip)
            return StripPart(
                strip, pictures: [:], letters: sample.solution, on: DressedRoom(sample).puzzle, points: 78)
        }

        /// At its place on a phone's board, the real way: on a SwiftUI canvas.
        private func pixels(_ scene: StripScene, _ ms: Double, _ ground: GridGround, top: CGFloat = 0) -> Pixels {
            let puzzle = scene.board.puzzle
            let scale = 390 / (CGFloat(puzzle.cols) * GridModule.unit)
            return Pixels(
                Canvas { context, _ in
                    context.translateBy(x: 0, y: top)
                    context.scaleBy(x: scale, y: scale)
                    context.withCGContext { scene.draw($0, at: ms) }
                }.background(Color(rgb: ground.tokens.canvas)),
                CGSize(width: 390, height: 390 + top), dark: ground.isDark)
        }

        /// What never moves is drawn into a picture first, and looks as it would without.
        func test_theFirstMomentIsTheBoardThatWasSolved_andTheLastHasItsLettersLit() throws {
            let scene = try part(.lanterns).scene(on: .studio)
            let unit: CGFloat = 26
            func at(_ pixels: Pixels, _ cell: Int, _ x: CGFloat, _ y: CGFloat) -> CrossyDesign.RGBColor {
                pixels.at((CGFloat(cell % 15) + x) * unit, (CGFloat(cell / 15) + y) * unit)
            }
            let (first, last) = (pixels(scene, 0, .studio), pixels(scene, scene.strip.length, .studio))
            XCTAssertLessThan(DrawnNeed.apart(at(first, 0, 0.9, 0.5), GridGround.studio.board.cell), 0.01)
            // Square 23 shines, and square 0's letter has left it in the dark.
            XCTAssertGreaterThan(at(last, 23, 0.15, 0.9).relativeLuminance, 0.4)
            XCTAssertLessThan(at(last, 0, 0.5, 0.65).relativeLuminance, 0.1)
        }

        /// At every moment, on every square whose letter is there to be read.
        func test_aLetterHas4_5To1AtEveryMoment_PROTOCOL12() throws {
            for sample in [DressedSample.current, .windowBox, .quilt] {
                for ground in [GridGround.studio, .observatory] {
                    let scene = try part(sample).scene(on: ground)
                    let ink = ground.tokens.ink
                    for step in 0...6 {
                        let ms = scene.strip.length * Double(step) / 6
                        let drawn = pixels(scene, ms, ground)
                        // Off the letter, under its feet and beside it.
                        let wrong = (0..<225).filter { cell in
                            guard !scene.board.puzzle.blocks.contains(cell) else { return false }
                            return [(0.5, 0.95), (0.14, 0.6), (0.86, 0.6)].contains { x, y in
                                let seen = drawn.at((CGFloat(cell % 15) + x) * 26, (CGFloat(cell / 15) + y) * 26)
                                // A hair less, for how a canvas rounds.
                                return seen.contrast(with: ink) < 4.4
                            }
                        }
                        XCTAssertEqual(wrong, [], "\(sample), \(ground), \(ms) ms")
                    }
                }
            }
        }

        /// How long a strip takes to be made ready and a frame of it to be drawn by the processor alone, said in the log.
        func test_aStripIsReadyBeforeTheFinishHasWaitedLong() throws {
            let clock = ContinuousClock()
            for sample in [DressedSample.current, .windowBox, .lanterns, .quilt, .large] {
                let part = try part(sample)
                let ready = clock.measure { _ = part.scene(on: .observatory) }
                let scene = part.scene(on: .observatory)
                let canvas = try XCTUnwrap(DrawnCanvas.make(
                    CGRect(origin: .zero, size: GridCamera.boardSize(
                        rows: scene.board.puzzle.rows, cols: scene.board.puzzle.cols)), points: 78))
                let frames = (1..<20).map { i in
                    clock.measure { scene.draw(canvas, at: scene.strip.length * Double(i) / 20) }
                }
                print("SAY \(sample): ready in \(ready), a frame \(frames.reduce(.zero, +) / 19), at most \(frames.max()!)")
                XCTAssertLessThan(ready, .seconds(5), "on a slow machine, with nothing optimized")
            }
        }

        func test_stills() throws {
            guard Pixels.stills != nil else { throw XCTSkip("DRESSED_STILLS names no folder") }
            for sample in [DressedSample.current, .windowBox, .lanterns, .quilt] {
                for ground in [GridGround.studio, .observatory] {
                    let scene = try part(sample).scene(on: ground)
                    for step in 0..<6 {
                        let ms = scene.strip.length * [0, 0.15, 0.35, 0.55, 0.75, 1][step]
                        try pixels(scene, ms, ground, top: 90).write(
                            "ending-\(sample)-\(ground.isDark ? "night" : "day")-\(step)")
                    }
                }
            }
        }
    }
#endif
