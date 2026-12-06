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
        func style(_ prefers: Bool, _ ic: Bool, _ dwc: Bool = false) -> BoardMarkStyle {
            BoardMarkStyle.effective(
                prefersOutlined: prefers, systemIncreasedContrast: ic,
                systemDifferentiatesWithoutColor: dwc)
        }
        XCTAssertEqual(style(false, false), .tint)
        XCTAssertEqual(style(true, false), .outlined)
        XCTAssertEqual(style(false, true), .outlined)
        XCTAssertEqual(style(true, true), .outlined)
    }

    func test_differentiateWithoutColour_holdsTheBoardOutlined_A10() {
        // Yours filled, theirs outlined: the distinction survives without hue
        // (design/solve/ACCESSIBILITY.md A10).
        XCTAssertEqual(
            BoardMarkStyle.effective(
                prefersOutlined: false, systemIncreasedContrast: false,
                systemDifferentiatesWithoutColor: true),
            .outlined)
    }

    // MARK: The Settings switch while the system holds it

    func test_outlineHold_increaseContrastWins_differentiateWithoutColourHoldsToo_A10() {
        XCTAssertEqual(
            OutlineHold.resolve(increasedContrast: false, differentiateWithoutColor: false),
            .none)
        XCTAssertEqual(
            OutlineHold.resolve(increasedContrast: true, differentiateWithoutColor: false),
            .increaseContrast)
        XCTAssertEqual(
            OutlineHold.resolve(increasedContrast: true, differentiateWithoutColor: true),
            .increaseContrast, "the setting with approved copy names the hold")
        XCTAssertEqual(
            OutlineHold.resolve(increasedContrast: false, differentiateWithoutColor: true),
            .differentiateWithoutColor)
        XCTAssertFalse(OutlineHold.none.isHeld)
        XCTAssertTrue(OutlineHold.increaseContrast.isHeld)
        XCTAssertTrue(OutlineHold.differentiateWithoutColor.isHeld)
    }

    func test_outlineHold_explanation_neverClaimsIncreaseContrastWhenItIsOff() {
        // The catalog has a held line for Increase Contrast only. Under Differentiate Without
        // Colour alone the switch is held with the plain "on" explanation, which is true,
        // until the owner approves a line of its own.
        XCTAssertEqual(
            OutlineHold.increaseContrast.explanation(on: true),
            ArrivalCopy.settingsOutlineMarksExplanation(on: true, heldBySystem: true))
        XCTAssertEqual(
            OutlineHold.differentiateWithoutColor.explanation(on: true),
            ArrivalCopy.settingsOutlineMarksExplanation(on: true, heldBySystem: false))
        XCTAssertEqual(
            OutlineHold.none.explanation(on: false),
            ArrivalCopy.settingsOutlineMarksExplanation(on: false, heldBySystem: false))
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
