// What a zoomed board draws at its foot (design/solve/UX.md L4): squares on past the window as far as the drawing
// goes, and nothing at all past that, stickers included.

#if canImport(AppKit)
    import AppKit
    import CrossyDesign
    import SwiftUI
    import XCTest

    @testable import CrossyUI

    @MainActor
    final class BoardEdgesTests: XCTestCase {
        /// The board's own drawing, and what is under it on the screen.
        private let drawing = CGSize(width: 400, height: 500)
        private let keys: CGFloat = 150
        private let hidden = GridOcclusion(top: 60, bottom: 90)
        /// Close up, with the grid's first row at the window's top.
        private let close = GridCamera(scale: 2, offset: CGPoint(x: 0, y: 60))

        private func draw(_ board: SalienceBoard, stickers: Bool) throws -> NSBitmapImageRep {
            let view = VStack(spacing: 0) {
                CrossyGridView(
                    store: board.store, puzzle: board.puzzle, ground: .studio, selection: nil, initialCamera: close,
                    reactions: stickers ? board.reactions : nil, occlusion: hidden
                ) { _ in }
                .frame(width: drawing.width, height: drawing.height)
                Color(rgb: MadePicture.blue).frame(width: drawing.width, height: keys)
                    .zIndex(-1)
            }
            let host = NSHostingView(rootView: view)
            host.frame = CGRect(x: 0, y: 0, width: drawing.width, height: drawing.height + keys)
            host.appearance = NSAppearance(named: .aqua)
            let window = NSWindow(
                contentRect: host.frame, styleMask: [.borderless], backing: .buffered, defer: false)
            window.contentView = host
            host.layoutSubtreeIfNeeded()
            RunLoop.main.run(until: Date().addingTimeInterval(0.1))
            let image = try XCTUnwrap(host.bitmapImageRepForCachingDisplay(in: host.bounds))
            host.cacheDisplay(in: host.bounds, to: image)
            window.contentView = nil
            return image
        }

        private func colours(_ image: NSBitmapImageRep, y: ClosedRange<CGFloat>) -> Set<[Int]> {
            let unit = CGFloat(image.pixelsWide) / drawing.width
            var found: Set<[Int]> = []
            for y in stride(from: y.lowerBound, through: y.upperBound, by: 1) {
                for x in stride(from: CGFloat(1), to: drawing.width, by: 1) {
                    var raw = [Int](repeating: 0, count: 4)
                    image.getPixel(&raw, atX: Int(x * unit), y: Int(y * unit))
                    found.insert(raw)
                }
            }
            return found
        }

        func test_squaresAreDrawnOnUnderWhatCoversTheFoot_L4() throws {
            let board = SalienceBoard(size: 15, friends: [])
            let past = try colours(draw(board, stickers: false), y: 415...495)
            XCTAssertGreaterThan(past.count, 10, "letters and lines, where the canvas alone was")
        }

        /// Row 5 ends just above the drawing's foot, row 6 lies across the foot, and row 7 is past it.
        func test_aStickerEndsWhereTheBoardEnds() throws {
            let across = [76, 78, 90, 91, 92, 93, 94, 105, 106, 107]
            let board = SalienceBoard(size: 15, friends: [], stickers: across)
            let below = drawing.height...(drawing.height + keys - 1)
            let (with, without) = (try draw(board, stickers: true), try draw(board, stickers: false))
            XCTAssertEqual(colours(with, y: below), colours(without, y: below))
            XCTAssertNotEqual(
                colours(with, y: 420...499), colours(without, y: 420...499), "they are there above it")
        }
    }
#endif
