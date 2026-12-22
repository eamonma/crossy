// The real board drawn to pixels with the rule on and off (design/solve/SALIENCE.md Y4, Y5, Y12,
// Y15, Y18). The values are pinned by vectors/salience; this is that the view paints them, and
// paints nothing else.

#if canImport(AppKit)
    import AppKit
    import CrossyDesign
    import SwiftUI
    import XCTest

    @testable import CrossyUI

    @MainActor
    final class SalienceBoardTests: XCTestCase {
        private static let friends = [
            GridSelection(cell: 40, isAcross: true), GridSelection(cell: 100, isAcross: false),
        ]
        /// Long enough for the wait and the leg.
        private static let settled: TimeInterval = 0.9

        /// The board on your first row, with the entry on row 10 linked or not, after `delay`.
        private func pixels(
            _ board: SalienceBoard, _ ground: GridGround = .studio,
            _ style: BoardMarkStyle = .tint, linked: Bool = true, on: Bool,
            duck: BoardDuck = BoardDuck(), after delay: TimeInterval = settled
        ) throws -> Data {
            let host = NSHostingView(
                rootView: CrossyGridView(
                    store: board.store, puzzle: board.puzzle, ground: ground,
                    selection: GridSelection(cell: 1, isAcross: true),
                    crossReference: linked ? board.row(10) : [], reactions: board.reactions,
                    markStyle: style, duck: duck, makesRoom: on
                ) { _ in })
            host.frame = CGRect(x: 0, y: 0, width: 390, height: 390)
            let window = NSWindow(
                contentRect: host.frame, styleMask: [.borderless], backing: .buffered,
                defer: false)
            window.contentView = host
            let image = try XCTUnwrap(host.bitmapImageRepForCachingDisplay(in: host.bounds))
            func draw() {
                host.layoutSubtreeIfNeeded()
                host.cacheDisplay(in: host.bounds, to: image)
            }
            draw()
            RunLoop.main.run(until: Date().addingTimeInterval(delay))
            draw()
            return try XCTUnwrap(image.tiffRepresentation)
        }

        func test_Y5_withNoFriendTheBoardIsTheSamePixelForPixel_onALinkingClue() throws {
            let alone = SalienceBoard(size: 15, friends: [])
            for ground in [GridGround.studio, .observatory] {
                for style in BoardMarkStyle.allCases {
                    XCTAssertEqual(
                        try pixels(alone, ground, style, on: true),
                        try pixels(alone, ground, style, on: false), "\(ground) \(style)")
                }
            }
        }

        func test_Y2_Y4_withAFriendItMakesRoom_andOffItDoesNot() throws {
            let busy = SalienceBoard(size: 15, friends: Self.friends)
            for style in BoardMarkStyle.allCases {
                let rest = try pixels(busy, .studio, style, on: false)
                XCTAssertNotEqual(try pixels(busy, .studio, style, on: true), rest, "\(style)")
                XCTAssertEqual(
                    try pixels(busy, .studio, style, on: false, after: 0.05), rest,
                    "\(style): off, nothing moves")
            }
        }

        func test_Y2_aPlainClueLeavesABusyBoardAlone() throws {
            let busy = SalienceBoard(size: 15, friends: Self.friends)
            XCTAssertEqual(
                try pixels(busy, linked: false, on: true),
                try pixels(busy, linked: false, on: false))
        }

        func test_Y12_theBoardHoldsStillThroughTheWait() throws {
            let busy = SalienceBoard(size: 15, friends: Self.friends)
            XCTAssertEqual(
                try pixels(busy, on: true, after: 0.05), try pixels(busy, on: false, after: 0.05))
        }

        func test_Y3_aFinishedBoardIsWhole() throws {
            let done = SalienceBoard(size: 15, friends: Self.friends, completed: true)
            XCTAssertEqual(try pixels(done, on: true), try pixels(done, on: false))
        }

        func test_Y18_aCallWithNothingLinkedLooksAsItDid() throws {
            let busy = SalienceBoard(size: 15, friends: Self.friends)
            var duck = BoardDuck()
            duck.request(
                forward: busy.row(12), at: Date().timeIntervalSinceReferenceDate - 1,
                shape: BoardDuck.Shape(down: 0.15, hold: 60, back: 0.25))
            let called = try pixels(busy, linked: false, on: true, duck: duck)
            XCTAssertEqual(called, try pixels(busy, linked: false, on: false, duck: duck))
            XCTAssertNotEqual(
                called, try pixels(busy, linked: false, on: true), "the call was ducking")
        }
    }
#endif
