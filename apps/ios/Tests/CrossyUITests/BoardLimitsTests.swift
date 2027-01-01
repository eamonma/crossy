import CoreGraphics
import CrossyDesign
import XCTest

@testable import CrossyUI

// How far a board zooms and pans (BoardLimits). With no picture past its grid it is GridCamera's own rules to the
// last digit. With one, the whole picture can be brought into the window (design/solve/UX.md L4; PROTOCOL.md section
// 12, "A picture on the board").

final class BoardLimitsTests: XCTestCase {
    private static let phones: [(size: CGSize, safe: SolveSafeArea)] = [
        (CGSize(width: 375, height: 667), SolveSafeArea(top: 64, bottom: 0)),
        (CGSize(width: 390, height: 844), SolveSafeArea(top: 101, bottom: 34)),
        (CGSize(width: 393, height: 852), SolveSafeArea(top: 113, bottom: 34)),
        (CGSize(width: 440, height: 956), SolveSafeArea(top: 116, bottom: 34)),
    ]
    private static let sizes = [2, 5, 15, 21, 25]
    private let unit = GridModule.unit
    /// Four squares and more past the grid, more on some sides than on others.
    private var far: BoardReach { BoardReach(left: 4 * unit, top: 4.5 * unit, right: 5 * unit, bottom: 4 * unit) }
    private var near: BoardReach { BoardReach(left: 0.3 * unit, top: 0.35 * unit, right: 0.2 * unit, bottom: 0.3 * unit) }

    private func each(_ check: (SolveLayout, Int, CGSize, GridOcclusion) -> Void) {
        for phone in Self.phones {
            let layout = SolveLayout.make(screen: phone.size, safeArea: phone.safe)
            for size in Self.sizes {
                let drawing = layout.boardDrawing
                check(layout, size, drawing.size, layout.gridOcclusion(rows: size, cols: size, in: drawing))
            }
        }
    }

    private func limits(_ size: Int, _ viewport: CGSize, _ hidden: GridOcclusion, _ reach: BoardReach) -> BoardLimits {
        BoardLimits(viewport: viewport, rows: size, cols: size, occlusion: hidden, reach: reach)
    }

    private func same(_ a: GridCamera?, _ b: GridCamera?, _ what: String, line: UInt = #line) {
        guard let a, let b else { return XCTAssertEqual(a, b, what, line: line) }
        XCTAssertEqual(a.scale, b.scale, accuracy: 1e-9, what, line: line)
        XCTAssertEqual(a.offset.x, b.offset.x, accuracy: 1e-6, what, line: line)
        XCTAssertEqual(a.offset.y, b.offset.y, accuracy: 1e-6, what, line: line)
    }

    /// The board is drawn as far as the keys and is otherwise where it was: opened, pinched, panned and followed,
    /// against the window that ended with the board's band.
    func test_aBoardWithNoPictureIsUnchangedInEveryNumber_L4() {
        each { layout, size, viewport, hidden in
            let was = (viewport: layout.gridViewport.size, hidden: layout.gridOcclusion(rows: size, cols: size))
            let now = limits(size, viewport, hidden, .none)
            let what = "\(layout.screen) \(size)"
            let opened = GridCamera.initial(viewport: was.viewport, rows: size, cols: size, occlusion: was.hidden)
            same(now.opening, opened, what)
            XCTAssertEqual(
                now.minScale,
                GridCamera.minScale(viewport: was.viewport, rows: size, cols: size, occlusion: was.hidden),
                accuracy: 1e-9, what)
            for by in [0.2, 0.9, 1.7, 9] as [CGFloat] {
                let (start, live) = (CGPoint(x: 90, y: 300), CGPoint(x: 130, y: 260))
                let pinched = opened.pinched(
                    by: by, startCentroid: start, centroid: live, viewport: was.viewport, rows: size, cols: size,
                    occlusion: was.hidden)
                same(now.pinched(opened, by: by, from: start, to: live), pinched, what)
                for drag in [CGSize(width: 500, height: 700), CGSize(width: -900, height: -900)] {
                    let panned = pinched.panned(
                        by: drag, viewport: was.viewport, rows: size, cols: size, occlusion: was.hidden)
                    same(now.panned(pinched, by: drag), panned, what)
                    for cell in [0, size * size / 2, size * size - 1] {
                        same(
                            now.following(panned, word: [cell], cursor: cell, keepClear: hidden),
                            panned.following(
                                word: [cell], cursor: cell, viewport: was.viewport, rows: size, cols: size,
                                occlusion: was.hidden, keepClear: was.hidden
                            ).flatMap { far($0, from: panned) ? $0 : nil }, what)
                    }
                }
            }
        }
    }

    /// A pan by the last digit of a sum is none.
    private func far(_ a: GridCamera, from b: GridCamera) -> Bool {
        max(abs(a.offset.x - b.offset.x), abs(a.offset.y - b.offset.y)) > 1e-6
    }

    private func window(_ viewport: CGSize, _ hidden: GridOcclusion) -> CGRect {
        CGRect(x: 0, y: hidden.top, width: viewport.width, height: hidden.windowHeight(of: viewport))
    }

    /// Where the whole picture lies.
    private func picture(_ camera: GridCamera, _ size: Int, _ reach: BoardReach) -> CGRect {
        let grid = camera.frame(rows: size, cols: size)
        let s = camera.scale
        return CGRect(
            x: grid.minX - reach.left * s, y: grid.minY - reach.top * s,
            width: grid.width + (reach.left + reach.right) * s, height: grid.height + (reach.top + reach.bottom) * s)
    }

    func test_aPictureThatPassesByALittleIsWholeAsTheBoardOpens_PROTOCOL12() {
        each { layout, size, viewport, hidden in
            guard size == 15 else { return }
            let now = limits(size, viewport, hidden, near)
            let plain = limits(size, viewport, hidden, .none).opening
            XCTAssertGreaterThanOrEqual(now.opening.scale, plain.scale * 0.95)
            XCTAssertLessThan(now.opening.scale, plain.scale)
            XCTAssertTrue(
                window(viewport, hidden).insetBy(dx: -0.01, dy: -0.01).contains(picture(now.opening, size, near)))
            XCTAssertEqual(now.minScale, now.opening.scale, "nothing is left to pinch out to")
        }
    }

    func test_aPictureThatPassesByMoreOpensFittedToTheGrid_andPinchingOutBringsAllOfIt_PROTOCOL12() {
        each { layout, size, viewport, hidden in
            guard size > 2 else { return }
            let now = limits(size, viewport, hidden, far)
            same(now.opening, limits(size, viewport, hidden, .none).opening, "\(layout.screen) \(size)")
            let out = now.pinched(now.opening, by: 0.1, from: CGPoint(x: 40, y: 200), to: CGPoint(x: 40, y: 200))
            XCTAssertLessThan(out.scale, now.opening.scale)
            let all = picture(out, size, far)
            let room = window(viewport, hidden)
            XCTAssertTrue(room.insetBy(dx: -0.01, dy: -0.01).contains(all), "\(layout.screen) \(size) \(all) \(room)")
            // It fills the window one way or the other, so there is no farther out to go.
            XCTAssertTrue(abs(all.width - room.width) < 0.01 || abs(all.height - room.height) < 0.01)
        }
    }

    func test_panningReachesThePicturesEdges_andNoFarther_PROTOCOL12() {
        each { layout, size, viewport, hidden in
            guard size == 15 else { return }
            let now = limits(size, viewport, hidden, far)
            let close = now.pinched(now.opening, by: 2, from: .zero, to: .zero)
            let room = window(viewport, hidden)
            let start = picture(now.panned(close, by: CGSize(width: 9_999, height: 9_999)), size, far)
            XCTAssertEqual(start.minX, room.minX, accuracy: 0.01)
            XCTAssertEqual(start.minY, room.minY, accuracy: 0.01)
            let end = picture(now.panned(close, by: CGSize(width: -9_999, height: -9_999)), size, far)
            XCTAssertEqual(end.maxX, room.maxX, accuracy: 0.01)
            XCTAssertEqual(end.maxY, room.maxY, accuracy: 0.01)
        }
    }

    /// The board that fits stays put under a drag, which turns the page as on any board, and under the cursor.
    func test_theBoardAsItOpenedHoldsStill_forASwipeAndForTheCursor() {
        each { layout, size, viewport, hidden in
            guard size == 15 else { return }
            for reach in [near, far] {
                let now = limits(size, viewport, hidden, reach)
                same(now.panned(now.opening, by: CGSize(width: -60, height: 20)), now.opening, "a swipe")
                for cell in 0..<(size * size) {
                    XCTAssertNil(now.following(now.opening, word: [cell], cursor: cell, keepClear: hidden), "\(cell)")
                }
            }
            // Out, where the whole grid is on the screen, the cursor moves nothing either.
            let now = limits(size, viewport, hidden, far)
            let out = now.pinched(now.opening, by: 0.1, from: .zero, to: .zero)
            for cell in [0, 14, 210, 224] {
                XCTAssertNil(now.following(out, word: [cell], cursor: cell, keepClear: hidden))
            }
        }
    }

    func test_aHiddenSquareIsBroughtIn_onAZoomedBoardWithAPicture() throws {
        let layout = SolveLayout.make(screen: Self.phones[3].size, safeArea: Self.phones[3].safe)
        let hidden = layout.gridOcclusion(rows: 15, cols: 15, in: layout.boardDrawing)
        let now = limits(15, layout.boardDrawing.size, hidden, far)
        let close = now.pinched(now.opening, by: 2, from: .zero, to: .zero)
        let moved = try XCTUnwrap(now.following(close, word: [224], cursor: 224, keepClear: hidden))
        let square = RebusLensLayer.squareRect(224, puzzle: GridPuzzle(rows: 15, cols: 15, blocks: []), camera: moved)
        XCTAssertTrue(window(layout.boardDrawing.size, hidden).contains(square))
    }

    /// Below the legibility floor a square is too small to press.
    func test_aTapOnSquaresTooSmallToPressComesBackIn_andNoOtherDoes() throws {
        let layout = SolveLayout.make(screen: Self.phones[0].size, safeArea: Self.phones[0].safe)
        for size in Self.sizes {
            let hidden = layout.gridOcclusion(rows: size, cols: size, in: layout.boardDrawing)
            let point = CGPoint(x: 100, y: 200)
            for reach in [BoardReach.none, near, far] {
                let now = limits(size, layout.boardDrawing.size, hidden, reach)
                XCTAssertNil(now.comingIn(from: now.opening, at: point), "\(size)")
                let out = now.pinched(now.opening, by: 0.1, from: .zero, to: .zero)
                let isTooSmall = out.scale < GridCamera.legibilityFloorScale - 1e-9
                let back = now.comingIn(from: out, at: point)
                XCTAssertEqual(back != nil, isTooSmall, "\(size)")
                if let back { XCTAssertGreaterThanOrEqual(back.scale, GridCamera.legibilityFloorScale - 1e-9) }
            }
        }
        let hidden = layout.gridOcclusion(rows: 21, cols: 21, in: layout.boardDrawing)
        let now = limits(21, layout.boardDrawing.size, hidden, far)
        let out = now.pinched(now.opening, by: 0.1, from: .zero, to: .zero)
        XCTAssertNotNil(now.comingIn(from: out, at: point(in: layout)), "a large grid with a picture does")
    }

    private func point(in layout: SolveLayout) -> CGPoint { CGPoint(x: layout.boardBand.midX, y: layout.boardBand.midY) }

    /// Plain grid, a finish, or a picture that never came: the limits are today's again.
    func test_withoutItsPictureTheBoardLandsWhereItWouldHaveOpened_orStaysWhereItIs() {
        each { layout, size, viewport, hidden in
            guard size == 15 else { return }
            let plain = limits(size, viewport, hidden, .none)
            for reach in [near, far] {
                let now = limits(size, viewport, hidden, reach)
                let out = now.pinched(now.opening, by: 0.1, from: .zero, to: .zero)
                same(now.landing(now.opening, in: plain), plain.opening, "at rest")
                same(now.landing(out, in: plain), plain.opening, "far out")
                same(plain.landing(plain.opening, in: now), now.opening, "and back")
                let close = plain.panned(
                    plain.pinched(plain.opening, by: 2, from: .zero, to: .zero), by: CGSize(width: -50, height: -60))
                same(now.landing(close, in: plain), close, "close up it does not move")
            }
        }
    }

    // MARK: - A window of another size

    private func boardWindow(_ width: CGFloat, _ height: CGFloat) -> BoardWindow {
        let layout = SolveLayout.make(
            screen: CGSize(width: width, height: height), safeArea: SolveSafeArea(top: 74, bottom: 20))
        let drawing = layout.boardDrawing
        return BoardWindow(viewport: drawing.size, occlusion: layout.gridOcclusion(rows: 15, cols: 15, in: drawing))
    }

    private func limits(_ window: BoardWindow, _ reach: BoardReach) -> BoardLimits {
        limits(15, window.viewport, window.occlusion, reach)
    }

    private func refitted(
        _ camera: GridCamera, from was: BoardWindow, in next: BoardWindow, reach: BoardReach = .none,
        isHeld: Bool = false
    ) -> GridCamera {
        next.refitted(camera, from: was, rows: 15, cols: 15, reach: reach, isHeld: isHeld)
    }

    /// Turned on its side and back, or dragged wide and narrow: the whole board is in the window each time.
    func test_aBoardAtRestIsAtRestInAWindowOfAnotherSize_andWhenItTurnsBack() {
        let sizes: [(CGFloat, CGFloat)] = [(834, 1210), (1210, 834), (1376, 1032), (605, 834), (390, 844)]
        for reach in [BoardReach.none, near, far] {
            for a in sizes {
                for b in sizes where a != b {
                    let (first, second) = (boardWindow(a.0, a.1), boardWindow(b.0, b.1))
                    let there = refitted(limits(first, reach).opening, from: first, in: second, reach: reach)
                    same(there, limits(second, reach).opening, "\(a) to \(b)")
                    same(refitted(there, from: second, in: first, reach: reach), limits(first, reach).opening, "and back")
                }
            }
        }
    }

    func test_aBoardCloseUpKeepsItsZoomInAWindowOfAnotherSize_andLeavesNoGap() {
        let (up, side) = (boardWindow(834, 1210), boardWindow(1210, 834))
        let close = limits(up, .none).pinched(limits(up, .none).opening, by: 2, from: .zero, to: .zero)
        let there = refitted(close, from: up, in: side)
        XCTAssertEqual(there.scale, close.scale, accuracy: 1e-9)
        same(there, limits(side, .none).clamped(there), "held to the new window")
    }

    func test_whatStandsOverTheBoardMovesNoBoardUnderAFinger_andAnotherSizeDoes() {
        let was = boardWindow(390, 844)
        let covered = BoardWindow(
            viewport: was.viewport,
            occlusion: GridOcclusion(top: was.occlusion.top + 40, bottom: was.occlusion.bottom))
        let camera = limits(was, .none).opening
        same(refitted(camera, from: was, in: covered, isHeld: true), camera, "held")
        same(refitted(camera, from: was, in: covered), limits(covered, .none).opening, "let go")
        let side = boardWindow(844, 390)
        same(refitted(camera, from: was, in: side, isHeld: true), limits(side, .none).opening, "another size")
    }

    func test_theDrawingEndsWithTheKeys_andWhatAFingerMayPressWithTheWindow_L4() {
        each { layout, size, viewport, hidden in
            XCTAssertEqual(layout.boardDrawing.minY, 0)
            XCTAssertEqual(layout.boardDrawing.maxY, layout.letterRows[0].minY, "never under a key")
            XCTAssertEqual(viewport.height - hidden.bottom, layout.gridViewport.maxY, accuracy: 1e-9)
            let touch = BoardTouches(below: hidden.bottom).path(in: CGRect(origin: .zero, size: viewport))
            XCTAssertTrue(touch.contains(CGPoint(x: 40, y: layout.gridViewport.maxY - 1)))
            XCTAssertFalse(touch.contains(CGPoint(x: 5, y: layout.clueSlot.midY)), "beside the clue bar")
            XCTAssertFalse(touch.contains(CGPoint(x: 40, y: layout.letterRows[0].minY - 2)), "above the keys")
        }
    }

    /// What its maker had drawn past the grid is there where there is room for most of it, and else not at all.
    func test_whatPassesTheGridShowsOnlyWhereMostOfItIsInTheWindow_PROTOCOL12() {
        let limits = BoardLimits(
            viewport: CGSize(width: 390, height: 480), rows: 15, cols: 15, occlusion: GridOcclusion(top: 90, bottom: 0),
            reach: BoardReach(top: 180))
        XCTAssertEqual(limits.pastSeen(limits.opening), PastSeen(top: 0))
        let whole = limits.clamped(GridCamera(scale: limits.minScale, offset: .zero))
        XCTAssertEqual(limits.pastSeen(whole), .all)
        // Close up, and panned to the flowers.
        let near = limits.clamped(GridCamera(scale: 1, offset: CGPoint(x: -60, y: 400)))
        XCTAssertEqual(limits.pastSeen(near).top, 1)
    }
}
