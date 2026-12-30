// The real board drawn to pixels with a picture on it (PROTOCOL.md section 12, "A picture on the board"): the
// bare squares show it, black ones included, and nothing that says something is any less than it was.

#if canImport(AppKit)
    import AppKit
    import CrossyDesign
    import CrossyProtocol
    import SwiftUI
    import XCTest

    @testable import CrossyUI

    private typealias RGBColor = CrossyDesign.RGBColor

    @MainActor
    final class PictureBoardTests: XCTestCase {
        private static let side: CGFloat = 540
        /// Friends on squares 40 and 100, you on the first row; the black squares are 64, 69 and on.
        private let friends = [
            GridSelection(cell: 40, isAcross: true), GridSelection(cell: 100, isAcross: false),
        ]

        /// One flat colour over everything, a square past the grid's edge on every side.
        private func art(
            _ colour: RGBColor, on board: SalienceBoard, _ ground: GridGround
        ) async throws -> BoardArt {
            let bytes = MadePicture.flat([colour])
            let pictures = BoardPictures { _ in bytes }
            let size = Double(board.puzzle.cols)
            pictures.lay(
                [
                    ArtLayer(
                        picture: String(repeating: "a", count: 64), alt: nil,
                        frame: ArtFrame(x: -1, y: -1, w: size + 2, h: size + 2))
                ], on: board.puzzle)
            await pictures.prepare(on: ground, isPlain: false, displayScale: 2)
            return try XCTUnwrap(pictures.art(on: ground))
        }

        private struct Drawn {
            let image: NSBitmapImageRep
            /// The colour at a place within a square, in module units.
            func colour(_ cell: Int, x: CGFloat, y: CGFloat) -> RGBColor {
                let unit = CGFloat(image.pixelsWide) / 15 / 36
                let px = Int((CGFloat(cell % 15) * 36 + x) * unit)
                let py = Int((CGFloat(cell / 15) * 36 + y) * unit)
                var raw = [Int](repeating: 0, count: 4)
                image.getPixel(&raw, atX: px, y: py)
                return RGBColor(red: UInt8(raw[0]), green: UInt8(raw[1]), blue: UInt8(raw[2]))
            }
            /// How many pixels of a square are this colour.
            func count(_ colour: RGBColor, in cell: Int) -> Int {
                var found = 0
                for x in stride(from: CGFloat(1), to: 35, by: 0.5) {
                    for y in stride(from: CGFloat(1), to: 35, by: 0.5) where self.colour(cell, x: x, y: y) == colour {
                        found += 1
                    }
                }
                return found
            }
        }

        private func draw(
            _ board: SalienceBoard, _ art: BoardArt?, _ ground: GridGround,
            style: BoardMarkStyle = .tint, flare: FlareBoard? = nil
        ) throws -> Drawn {
            let host = NSHostingView(
                rootView: CrossyGridView(
                    store: board.store, puzzle: board.puzzle, ground: ground,
                    selection: GridSelection(cell: 1, isAcross: true), markStyle: style, flare: flare
                ) { _ in }
                .pictured(art, words: nil))
            host.frame = CGRect(x: 0, y: 0, width: Self.side, height: Self.side)
            host.appearance = NSAppearance(named: .aqua)
            let image = try XCTUnwrap(
                NSBitmapImageRep(
                    bitmapDataPlanes: nil, pixelsWide: Int(Self.side) * 2, pixelsHigh: Int(Self.side) * 2,
                    bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                    colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)?
                    .retagging(with: .sRGB))
            image.size = host.bounds.size
            host.layoutSubtreeIfNeeded()
            host.cacheDisplay(in: host.bounds, to: image)
            return Drawn(image: image)
        }

        private func assertSame(
            _ a: RGBColor, _ b: RGBColor, _ what: String, line: UInt = #line
        ) {
            let apart = [(a.red, b.red), (a.green, b.green), (a.blue, b.blue)].map { abs(Int($0) - Int($1)) }
            XCTAssertLessThanOrEqual(apart.max()!, 3, "\(what): \(a.hexString), \(b.hexString)", line: line)
        }

        func test_theBareSquaresShowIt_blackOnesWhole_andALetterReadsOnTheOpenOnes_PROTOCOL12() async throws {
            let board = SalienceBoard(size: 15, friends: friends)
            for ground in [GridGround.studio, .observatory] {
                for colour in [MadePicture.night, MadePicture.red, RGBColor(0xFFF4C8)] {
                    let drawn = try draw(board, await art(colour, on: board, ground), ground)
                    assertSame(drawn.colour(64, x: 18, y: 18), colour, "\(ground): a black square")
                    // Square 38 is open and empty.
                    let open = drawn.colour(38, x: 18, y: 18)
                    XCTAssertNotEqual(open, ground.board.cell, "\(ground), \(colour.hexString): an open square")
                    XCTAssertGreaterThanOrEqual(
                        open.contrast(with: ground.tokens.ink), 4.5, "\(ground), \(colour.hexString)")
                }
            }
        }

        /// Your square and word, a friend's square, in both styles: as they are on the plain board.
        func test_aSquareWithSomethingOfItsOwnIsAsItWas_PROTOCOL12() async throws {
            let board = SalienceBoard(size: 15, friends: friends)
            for ground in [GridGround.studio, .observatory] {
                let art = try await art(MadePicture.red, on: board, ground)
                for style in BoardMarkStyle.allCases {
                    let plain = try draw(board, nil, ground, style: style)
                    let pictured = try draw(board, art, ground, style: style)
                    for cell in [1, 3, 8, 40, 100] {
                        for (x, y) in [(CGFloat(4), CGFloat(20)), (18, 5), (8, 32)] {
                            assertSame(
                                pictured.colour(cell, x: x, y: y), plain.colour(cell, x: x, y: y),
                                "\(ground), \(style), square \(cell)")
                        }
                    }
                }
            }
        }

        /// Fainter than ink by design, they have around them what they have on a plain square.
        func test_aNumberAndALetterStandOnARimOfTheSquaresColour_PROTOCOL12() async throws {
            let board = SalienceBoard(size: 15, friends: friends, numbers: [43: 2])
            let drawn = try draw(board, await art(MadePicture.night, on: board, .studio), .studio)
            let paper = GridGround.studio.board.cell
            XCTAssertGreaterThan(drawn.count(paper, in: 43), 40, "a number, and no letter")
            XCTAssertGreaterThan(drawn.count(paper, in: 31), 150, "a letter, and no number")
            XCTAssertEqual(drawn.count(paper, in: 38), 0, "neither")
        }

        /// A call's wash is thin, and is drawn to be read over paper.
        func test_aCalledWordLiesOnPaper_FLARE_F8() async throws {
            let board = SalienceBoard(size: 15, friends: friends)
            let flare = FlareBoard(
                marks: FlareMarks(
                    wash: [31, 32, 33], washColor: IdentityRoster.color(for: "bee"),
                    squares: [.init(cell: 31, identity: IdentityRoster.color(for: "bee"), initial: "B")]),
                fadeStart: .greatestFiniteMagnitude, fadeSeconds: 1)
            let plain = try draw(board, nil, .studio, flare: flare)
            let pictured = try draw(board, await art(MadePicture.night, on: board, .studio), .studio, flare: flare)
            assertSame(pictured.colour(33, x: 18, y: 18), plain.colour(33, x: 18, y: 18), "a called square")
        }

        func test_blackSquaresThatTouchHaveNoLineBetweenThem_overAPicture() async throws {
            let board = SalienceBoard(size: 15, friends: friends, blocks: [64, 65])
            let drawn = try draw(board, await art(MadePicture.red, on: board, .studio), .studio)
            assertSame(drawn.colour(65, x: 0, y: 18), MadePicture.red, "between two black squares")
            XCTAssertNotEqual(drawn.colour(64, x: 0, y: 18), MadePicture.red, "beside an open one")
        }

        /// The finished board has colours of its own, and leaves pictures out.
        func test_aFinishedBoardIsThePlainOne_pixelForPixel() async throws {
            let done = SalienceBoard(size: 15, friends: friends, completed: true)
            let art = try await art(MadePicture.red, on: done, .studio)
            XCTAssertEqual(
                try draw(done, art, .studio).image.tiffRepresentation,
                try draw(done, nil, .studio).image.tiffRepresentation)
        }
    }
#endif
