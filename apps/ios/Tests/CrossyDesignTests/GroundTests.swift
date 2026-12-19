import XCTest

@testable import CrossyDesign

// Pins the two ground token sets against the apps/ios/DESIGN.md §5 tables (ID-6:
// one app, two grounds, no third identity). The surface tokens dress the whole app
// (cards, settings, chrome); the board paints from its own tones, so a board retune
// never moves a surface and a surface retune never moves the board.

final class GroundTests: XCTestCase {
    func test_studioTokens_matchDesignTable_ID6() {
        XCTAssertEqual(Ground.studio.canvas.rgb24, 0xF2F1EC)
        XCTAssertEqual(Ground.studio.cell.rgb24, 0xFFFFFF)
        XCTAssertEqual(Ground.studio.ink.rgb24, 0x1D1B18)
        XCTAssertEqual(Ground.studio.gridLine.rgb24, 0xD9D6CD)
        XCTAssertEqual(Ground.studio.number.rgb24, 0x8B877D)
    }

    func test_observatoryTokens_matchDesignTable_ID6() {
        // Moonlight (owner, 2026-12-15): one cool family, the gold lamp the only warm thing.
        XCTAssertEqual(Ground.observatory.canvas.rgb24, 0x0E1017)
        XCTAssertEqual(Ground.observatory.cell.rgb24, 0x14171E)
        XCTAssertEqual(Ground.observatory.ink.rgb24, 0xE8EBF1)
        XCTAssertEqual(Ground.observatory.gridLine.rgb24, 0x21252D)
        XCTAssertEqual(Ground.observatory.number.rgb24, 0x70757E)
    }

    // The light board is the light surface set, pixel for pixel: the 2026-12-05
    // board retune was a dark-ground fix and Studio's board must not move.
    func test_studioBoard_isTodaysLightPaint_ID6() {
        let board = Ground.studioBoard
        XCTAssertEqual(board.cell.rgb24, 0xFFFFFF)
        XCTAssertEqual(board.block.rgb24, 0x1B1A17)
        XCTAssertEqual(board.gridLine.rgb24, 0xD9D6CD)
        XCTAssertEqual(board.number.rgb24, 0x8B877D)
        XCTAssertEqual(board.check.rgb24, 0xF5DAD6)
    }

    // Observatory's board, the Moonlight board (owner, 2026-12-15): slate squares lifted
    // off a blue-black room, blocks sunk to the void, cool bone letters.
    func test_observatoryBoard_matchesDesignTable_ID6() {
        let board = Ground.observatoryBoard
        XCTAssertEqual(board.cell.rgb24, 0x303640)
        XCTAssertEqual(board.block.rgb24, 0x040408)
        XCTAssertEqual(board.gridLine.rgb24, 0x474D59)
        XCTAssertEqual(board.number.rgb24, 0x9FA6B3)
        XCTAssertEqual(board.check.rgb24, 0x67333A)
    }

    // What hangs off the board tones follows them into the cool family: the Increase
    // Contrast number ink and the paper keys (design/solve/ACCESSIBILITY.md A5).
    func test_observatoryDerivedTones_followTheMoonlightBoard_A5() {
        XCTAssertEqual(Ground.observatoryNumberIncreased.rgb24, 0xACB2BC)
        XCTAssertEqual(Ground.observatoryBoardNumberIncreased.rgb24, 0xACB2BC)
        XCTAssertEqual(Ground.observatoryKeyPaper.fill, Ground.observatoryBoard.cell)
        XCTAssertEqual(Ground.observatoryKeyPaper.rim.rgb24, 0x6F747E)
    }

    // Pencil letters (D33): graphite, the ground's ink mixed toward the square, so a guess
    // is softer than ink and never faint. At least 3:1 against the open square and the
    // check coat on both grounds (a wrong pencil letter is marked like any other); the word
    // coat is pinned in CrossyUI, where its alpha lives. The cursor's coat may dip below
    // 3:1 (owner ruling 2026-12-15).
    func test_graphite_isInkMixedTowardTheSquare_D33() {
        XCTAssertEqual(Ground.studioBoard.graphite.rgb24, 0x777674)
        XCTAssertEqual(Ground.observatoryBoard.graphite.rgb24, 0x959AA1)
        XCTAssertEqual(
            Ground.studioBoard.graphite,
            Ground.studio.ink.mixed(toward: Ground.studioBoard.cell, amount: 0.40))
        XCTAssertEqual(
            Ground.observatoryBoard.graphite,
            Ground.observatory.ink.mixed(toward: Ground.observatoryBoard.cell, amount: 0.45))
    }

    func test_graphite_holds3To1OnTheSquareAndTheCheckCoat_andStaysSofterThanInk_D33() {
        for (board, ink) in Theme.all.flatMap({
            [($0.light.board, $0.light.ground.ink), ($0.dark.board, $0.dark.ground.ink)]
        }) {
            XCTAssertGreaterThanOrEqual(board.graphite.contrast(with: board.cell), 3)
            XCTAssertGreaterThanOrEqual(board.graphite.contrast(with: board.check), 3)
            XCTAssertLessThan(board.graphite.contrast(with: board.cell), ink.contrast(with: board.cell))
        }
    }

    func test_increaseContrast_keepsTheGraphite_D33() {
        XCTAssertEqual(
            Ground.studioBoard.with(number: Ground.studioBoardNumberIncreased).graphite,
            Ground.studioBoard.graphite)
    }

    func test_observatoryBoardDoesNotMoveTheDarkSurfaces_ID6() {
        XCTAssertNotEqual(Ground.observatoryBoard.cell, Ground.observatory.cell)
        XCTAssertNotEqual(Ground.observatoryBoard.gridLine, Ground.observatory.gridLine)
    }

    // DESIGN.md §5: Observatory recesses blocks darker than the canvas; Studio
    // raises cells lighter than the canvas. Pins the relationships the prose
    // promises, not just the raw values.
    func test_groundRelationships_ID6() {
        XCTAssertLessThan(
            Ground.observatoryBoard.block.rgb24, Ground.observatory.canvas.rgb24,
            "Observatory blocks must recess darker than the canvas"
        )
        XCTAssertGreaterThan(
            Ground.studio.cell.rgb24, Ground.studio.canvas.rgb24,
            "Studio cells sit lighter than the bone canvas"
        )
    }

    // The contrast math the board's rim derivation runs on (WCAG 2.x), checked against
    // the two reference points every implementation agrees on.
    func test_contrastMath_matchesWcagReferencePoints() {
        let black = RGBColor(0x000000)
        let white = RGBColor(0xFFFFFF)
        XCTAssertEqual(black.contrast(with: white), 21, accuracy: 0.001)
        XCTAssertEqual(white.contrast(with: white), 1, accuracy: 0.001)
        XCTAssertEqual(RGBColor(0x767676).contrast(with: white), 4.54, accuracy: 0.01)
    }

    func test_mixing_isLinearInSRGBAndClampsAtTheEnds() {
        let a = RGBColor(0x000000)
        let b = RGBColor(0xFF8040)
        XCTAssertEqual(a.mixed(toward: b, amount: 0), a)
        XCTAssertEqual(a.mixed(toward: b, amount: 1), b)
        XCTAssertEqual(a.mixed(toward: b, amount: 0.5), RGBColor(0x804020))
        XCTAssertEqual(a.mixed(toward: b, amount: 2), b)
    }
}
