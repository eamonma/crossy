import CoreGraphics
import CrossyDesign
import XCTest

@testable import CrossyUI

// The board's two mark grammars (owner ruling 2026-12-05, after #366 on device: "revert
// to the original, just with the accessibility mode as an optional setting"). Tint is the
// default and is the pre-#366 board exactly: your cursor a 0.32 coat, your word 0.14, a
// friend's square 0.12 in their color, no strokes anywhere. Outlined is #366 unchanged,
// on when the person asks for it or when iOS Increase Contrast is on. The draw pass asks
// the style for its coats and its rims, so these pins cover what lands on screen.

@MainActor
final class BoardMarkStyleTests: XCTestCase {
    private let mini = GridPuzzle(rows: 5, cols: 5, blocks: [4, 20])

    /// You ("ana") on 6 across; a friend ("bee") on 12 down.
    private func frame(_ ground: GridGround = .studio) -> GridFrame {
        GridFrame(
            puzzle: mini,
            values: [:],
            selection: GridSelection(cell: 6, isAcross: true),
            cursors: [.init(userId: "bee", cell: 12, isAcross: false)],
            participants: [
                .init(userId: "ana", displayName: "Ana", color: "#7F77DD", isSpectator: false),
                .init(userId: "bee", displayName: "Bee", color: "#2B9C8F", isSpectator: false),
            ],
            selfUserId: "ana",
            ground: ground)
    }

    // MARK: The effective mode

    func test_effectiveStyle_isTintUnlessAskedOrIncreaseContrast_rulingBoardMarks() {
        XCTAssertEqual(
            BoardMarkStyle.effective(prefersOutlined: false, systemIncreasedContrast: false),
            .tint)
        XCTAssertEqual(
            BoardMarkStyle.effective(prefersOutlined: true, systemIncreasedContrast: false),
            .outlined)
        XCTAssertEqual(
            BoardMarkStyle.effective(prefersOutlined: false, systemIncreasedContrast: true),
            .outlined)
        XCTAssertEqual(
            BoardMarkStyle.effective(prefersOutlined: true, systemIncreasedContrast: true),
            .outlined)
    }

    // MARK: Tint, the default: the pre-#366 grammar exactly

    func test_tintCoatsAreThePre366Board() {
        XCTAssertEqual(BoardMarkStyle.tint.cursorAlpha, 0.32)
        XCTAssertEqual(BoardMarkStyle.tint.wordAlpha, 0.14)
        XCTAssertEqual(BoardMarkStyle.tint.teammateAlpha, 0.12)
        XCTAssertEqual(BoardMarkStyle.tint.crossReferenceAlpha, 0.07)
    }

    func test_tintDrawsNoRims_onEitherGround_atAnyZoom() {
        for ground in GridGround.allCases {
            for scale: CGFloat in [0.5, 1, 2.5] {
                XCTAssertEqual(
                    BoardMarkStyle.tint.rims(frame(ground), scale: scale), [],
                    "\(ground) at \(scale)")
            }
        }
    }

    // MARK: Outlined, the optional mode: #366 unchanged

    func test_outlinedCoatsAreThe366Board() {
        XCTAssertEqual(BoardMarkStyle.outlined.cursorAlpha, 0.40)
        XCTAssertEqual(BoardMarkStyle.outlined.wordAlpha, 0.10)
        XCTAssertEqual(BoardMarkStyle.outlined.teammateAlpha, 0)
        XCTAssertEqual(BoardMarkStyle.outlined.crossReferenceAlpha, 0.07)
    }

    func test_outlinedDrawsFriendWordYourWordFriendRingYourRim_inThatOrder() throws {
        let frame = frame()
        let scale: CGFloat = 2
        let rims = BoardMarkStyle.outlined.rims(frame, scale: scale)
        let bee = try XCTUnwrap(frame.teammateWords.first)
        func width(_ points: CGFloat) -> CGFloat { BoardPaint.units(points: points, scale: scale) }
        XCTAssertEqual(
            rims.map(\.width),
            [
                width(BoardPaint.teammateWordRimPoints), width(BoardPaint.wordRimPoints),
                width(BoardPaint.teammateRimPoints), width(BoardPaint.cursorRimPoints),
            ])
        XCTAssertEqual(rims.map(\.color), [bee.rim, frame.cursorRim, bee.rim, frame.cursorRim])
        XCTAssertEqual(
            rims.map(\.rect),
            [
                GridOutline.rect(
                    around: bee.cells, rows: 5, cols: 5,
                    lineWidth: width(BoardPaint.teammateWordRimPoints)),
                GridOutline.rect(
                    around: frame.activeWord, rows: 5, cols: 5,
                    lineWidth: width(BoardPaint.wordRimPoints)),
                GridOutline.rect(
                    around: [12], rows: 5, cols: 5, lineWidth: width(BoardPaint.teammateRimPoints)),
                GridOutline.rect(
                    around: [6], rows: 5, cols: 5, lineWidth: width(BoardPaint.cursorRimPoints)),
            ])
    }

    /// A friend on your square rings inside your rim, so both read (#366's nesting).
    func test_outlinedFriendOnYourSquare_nestsInsideYourRim() {
        let shared = GridFrame(
            puzzle: mini, values: [:],
            selection: GridSelection(cell: 12, isAcross: true),
            cursors: [.init(userId: "bee", cell: 12, isAcross: false)],
            participants: [
                .init(userId: "ana", displayName: "Ana", color: "#7F77DD", isSpectator: false),
                .init(userId: "bee", displayName: "Bee", color: "#2B9C8F", isSpectator: false),
            ],
            selfUserId: "ana", ground: .studio)
        let rims = BoardMarkStyle.outlined.rims(shared, scale: 1)
        let ring = rims[2]
        let cursor = BoardPaint.units(points: BoardPaint.cursorRimPoints, scale: 1)
        XCTAssertEqual(
            ring.rect,
            GridOutline.rect(
                around: [12], rows: 5, cols: 5,
                lineWidth: BoardPaint.units(points: BoardPaint.teammateRimPoints, scale: 1),
                inset: cursor))
    }
}
