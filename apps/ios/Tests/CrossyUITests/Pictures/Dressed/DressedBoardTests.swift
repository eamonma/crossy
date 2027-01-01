#if canImport(AppKit)
    import AppKit
    import CrossyBoards
    import CrossyDesign
    import CrossyProtocol
    import SwiftUI
    import XCTest

    @testable import CrossyUI

    // The board people solve on, where its maker had it drawn (PROTOCOL.md section 12, "A strip of boards"): the real
    // board, drawn to pixels.

    @MainActor
    final class DressedBoardTests: XCTestCase {
        private static let side: CGFloat = 390
        private let grounds = [GridGround.studio, .observatory]

        private func pixels(
            _ room: DressedRoom, _ pictures: BoardPictures?, _ ground: GridGround, camera: GridCamera? = nil
        ) -> Pixels {
            Pixels(
                room.board(pictures, ground, selection: GridSelection(cell: 0, isAcross: true), camera: camera),
                CGSize(width: Self.side, height: Self.side), dark: ground.isDark)
        }

        func test_anEmptySquareIsATintThatALetterReadsOn_andABlackOneIsTheMakers_PROTOCOL12() async throws {
            for sample in [DressedSample.current, .windowBox, .lanterns, .quilt] {
                let room = DressedRoom(sample)
                for ground in grounds {
                    let drawn = pixels(room, await room.pictures(on: ground), ground)
                    let (square, unit) = (ground.board.cell, Self.side / 15)
                    var tinted = 0
                    // Away from your own word, and from the number in the corner.
                    for cell in room.empty where cell / 15 > 0 && cell != 94 {
                        for (x, y) in [(0.3, 0.75), (0.5, 0.5), (0.7, 0.75), (0.75, 0.3)] {
                            let seen = drawn.at(
                                (CGFloat(cell % 15) + x) * unit, (CGFloat(cell / 15) + y) * unit)
                            XCTAssertGreaterThanOrEqual(seen.contrast(with: ground.tokens.ink), 4.5, "\(sample), \(cell)")
                            // A speck may be a little more.
                            XCTAssertLessThanOrEqual(DrawnNeed.apart(seen, square), 0.055, "\(sample), \(ground), \(cell)")
                            if DrawnNeed.apart(seen, square) > 0.01 { tinted += 1 }
                        }
                    }
                    if sample == .quilt { XCTAssertGreaterThan(tinted, 40, "\(ground): the quilt is still there") }
                    let black = room.puzzle.blocks.filter { cell in
                        let seen = drawn.at((CGFloat(cell % 15) + 0.5) * unit, (CGFloat(cell / 15) + 0.5) * unit)
                        return DrawnNeed.apart(seen, ground.board.block) > 0.05
                    }
                    if sample != .quilt { XCTAssertGreaterThan(black.count, 20, "\(sample), \(ground)") }
                }
            }
        }

        /// Your square and word and a friend's square are as they are on the plain board.
        func test_whatSaysSomethingLiesOverTheDrawing_PROTOCOL12() async {
            let room = DressedRoom(.quilt)
            for ground in grounds {
                let (plain, dressed) = (pixels(room, nil, ground), pixels(room, await room.pictures(on: ground), ground))
                let unit = Self.side / 15
                for cell in [0, 1, 2, 94] {
                    let (x, y) = ((CGFloat(cell % 15) + 0.85) * unit, (CGFloat(cell / 15) + 0.5) * unit)
                    XCTAssertLessThan(DrawnNeed.apart(plain.at(x, y), dressed.at(x, y)), 0.01, "\(ground), \(cell)")
                }
            }
        }

        func test_aPuzzleWithNothingDrawn_andPlainGrid_areThePlainBoard() async {
            let room = DressedRoom(.moonrise)
            let none = await room.pictures(on: .studio)
            XCTAssertFalse(none.isPictured)
            XCTAssertNil(none.art(on: .studio))

            let dressed = DressedRoom(.lanterns)
            let pictures = await dressed.pictures(on: .studio)
            XCTAssertNotNil(pictures.art(on: .studio)?.sheets)
            XCTAssertNil(pictures.art(on: .observatory), "day's colors are never under night's letters")
            await pictures.prepare(on: .studio, isPlain: true, displayScale: 3)
            XCTAssertNil(pictures.art(on: .studio))
            XCTAssertTrue(pictures.isPictured, "the switch and the words stay")
            XCTAssertEqual(pictures.words, "A paper lantern in every black square")
        }

        /// A sheet for the whole board and one for the closest zoom, and never more than a large grid can hold.
        func test_theBoardIsAsSharpAsTheZoom_andWithinWhatAPhoneCanHold() async throws {
            for (sample, least) in [(DressedSample.lanterns, 216), (.large, 115)] {
                let room = DressedRoom(sample)
                let pictures = await room.pictures(on: .studio)
                let sheets = try XCTUnwrap(pictures.art(on: .studio)?.sheets)
                XCTAssertEqual(sheets.sheets.count, 2)
                let fine = try XCTUnwrap(sheets.sheet(for: 216))
                XCTAssertEqual(fine.points, sheets.sheets[1].points)
                XCTAssertGreaterThanOrEqual(fine.points, least)
                let rest = Self.side * 3 / CGFloat(room.puzzle.cols)
                XCTAssertEqual(sheets.sheet(for: rest)?.points, sheets.sheets[0].points, "the whole board at rest")
                let area = Double(sheets.frame.width * sheets.frame.height) / 1296 * Double(fine.points * fine.points)
                XCTAssertLessThanOrEqual(area * 4, 60_000_000, "bytes")
            }
        }

        /// A letter, a pan and a pinch draw the board again, all of it on the main thread. What a maker had drawn adds
        /// pictures to lay there, and none of its shapes.
        func test_drawingTheBoardAgainCostsTheMainThreadHardlyMore() async throws {
            for sample in [DressedSample.lanterns, .large] {
                let room = DressedRoom(sample)
                let pictures = await room.pictures(on: .studio)
                let frame = GridFrame(
                    store: room.store, puzzle: room.puzzle, selection: GridSelection(cell: 0, isAcross: true),
                    ground: .studio, crossReference: [], pencilOn: false)
                func cost(_ art: BoardArt?) -> Duration {
                    let art = art?.with(LetterRims(), frame: frame, ground: .studio)
                    final class Least { var found = Duration.seconds(9) }
                    let (least, clock) = (Least(), ContinuousClock())
                    _ = Pixels(
                        Canvas { context, size in
                            for _ in 0..<30 {
                                var again = context
                                let took = clock.measure {
                                    CrossyGridView.draw(
                                        frame: frame, camera: GridCamera(scale: 0.72, offset: .zero), ground: .studio,
                                        light: nil, flashes: FlashBook(), mosaic: nil, wash: nil, now: 0,
                                        markStyle: .tint, photos: [:], flare: nil, duck: BoardDuck(), ownForward: [],
                                        salience: nil, art: art, context: &again, viewport: size)
                                }
                                least.found = min(least.found, took)
                            }
                        }, CGSize(width: Self.side, height: Self.side))
                    return least.found
                }
                let (plain, dressed) = (cost(nil), cost(pictures.art(on: .studio)))
                print("SAY \(sample): a board on the main thread, plain \(plain), dressed \(dressed)")
                XCTAssertLessThan(dressed, plain * 2 + .milliseconds(1))
            }
        }

        func test_stills() async throws {
            guard Pixels.stills != nil else { throw XCTSkip("DRESSED_STILLS names no folder") }
            for sample in DressedSample.allCases where sample != .moonrise {
                let room = DressedRoom(sample, pencil: [47, 63, 64, 110])
                for ground in grounds {
                    let pictures = await room.pictures(on: ground)
                    let name = "solving-\(sample)-\(ground.isDark ? "night" : "day")"
                    try pixels(room, pictures, ground).write(name)
                    let near = GridCamera(scale: GridCamera.maxScale, offset: CGPoint(x: -330, y: -330))
                    try pixels(room, pictures, ground, camera: near).write("\(name)-near")
                }
            }
        }
    }
#endif
