import CrossyDesign
import XCTest

@testable import CrossyUI

// The solving board must read by shape and by tone on both grounds (owner direction
// 2026-12-05, "cursor by shape, dark board contrast"; the tint default restored the same
// day). Three parts:
//
// 1. The paper. Open squares separate from blocks, grid lines read as lines, glyph ink
//    stays crisp, and every highlight coat still reads on the lifted dark cell.
// 2. The rim, in the outlined mode only (the optional setting, and the board under iOS
//    Increase Contrast). Your cursor and word, and a friend's cursor, are drawn as
//    strokes in an identity color. A stroke is a non-text indicator, so its floor is
//    WCAG 1.4.11's 3:1, held against the paper it actually meets: the plain cell, and
//    the active word's tinted paper (your cursor always sits inside your word). Held for
//    all twelve roster colors on both grounds, so the weakest slot (gold on bone) is
//    covered by the same rule as the strongest.
// 3. The coats, in both modes. Letters sit on them, so ink keeps WCAG's 4.5:1 text
//    floor on every coat either mode paints, for all twelve roster colors on both
//    grounds.
//
// Math is WCAG 2.x relative luminance, restated here rather than borrowed from the
// production helper, so the tests do not grade their own homework. Coats are
// composited over the cell in sRGB, the way SwiftUI's `.opacity` lands on screen.

/// QuickDraw also exports an `RGBColor` on the macOS test host.
private typealias RGBColor = CrossyDesign.RGBColor

final class BoardContrastTests: XCTestCase {
    // MARK: The paper

    func test_openSquaresSeparateFromBlocks_onEveryGround_ID6() {
        for ground in GridGround.allCases {
            XCTAssertGreaterThanOrEqual(
                contrast(ground.board.cell, ground.board.block), 1.6,
                "\(ground): open square vs block")
        }
    }

    func test_glyphInkStaysAbove10To1OnTheCell_onEveryGround_ID6() {
        for ground in GridGround.allCases {
            XCTAssertGreaterThan(
                contrast(ground.tokens.ink, ground.board.cell), 10,
                "\(ground): ink vs open square")
        }
    }

    func test_gridLinesReadAsLinesNotAPattern_onEveryGround_ID6() {
        // Studio's lattice sits at 1.4:1 on white. The dark lattice matches it: low
        // enough to stay a hairline, high enough to draw the grid.
        for ground in GridGround.allCases {
            let ratio = contrast(ground.board.gridLine, ground.board.cell)
            XCTAssertGreaterThanOrEqual(ratio, 1.35, "\(ground): grid line vs cell")
            XCTAssertLessThanOrEqual(ratio, 1.8, "\(ground): grid line vs cell")
        }
    }

    func test_clueNumbersHoldTheirLegibility_onEveryGround_ID6() {
        for ground in GridGround.allCases {
            XCTAssertGreaterThanOrEqual(
                contrast(ground.board.number, ground.board.cell), 3.5,
                "\(ground): clue number vs cell")
        }
    }

    func test_checkCoatStillReadsOnTheCellAndUnderInk_onEveryGround_PROTOCOL10() {
        for ground in GridGround.allCases {
            let board = ground.board
            XCTAssertGreaterThanOrEqual(
                contrast(board.check, board.cell), 1.15, "\(ground): check coat vs cell")
            XCTAssertGreaterThanOrEqual(
                contrast(ground.tokens.ink, board.check), 7, "\(ground): ink vs check coat")
        }
    }

    // MARK: The rim (outlined mode)

    func test_outlinedCursorRimClears3To1AgainstCellAndWord_everyRosterColor_everyGround() {
        for ground in GridGround.allCases {
            let cell = ground.board.cell
            for identity in IdentityRoster.colors {
                let tint = ground.rosterColor(identity)
                let rim = ground.rim(tint)
                let word = composite(
                    tint, over: cell, opacity: BoardMarkStyle.outlined.wordAlpha)
                XCTAssertGreaterThanOrEqual(
                    contrast(rim, cell), 3, "\(ground) \(identity.name): rim vs cell")
                XCTAssertGreaterThanOrEqual(
                    contrast(rim, word), 3, "\(ground) \(identity.name): rim vs word paper")
            }
        }
    }

    func test_outlinedRimIsTheFullIdentityColorWhereverItAlreadyClears() {
        // The rim is the person's color. It deepens only as far as the floor needs,
        // and only for the slot that needs it, never as a blanket darkening.
        // Every theme's light paper is near white, so the same few slots deepen on each.
        var deepened: [String] = []
        for ground in GridGround.allCases {
            for identity in IdentityRoster.colors {
                let tint = ground.rosterColor(identity)
                let rim = ground.rim(tint)
                if rim != tint {
                    XCTAssertFalse(ground.isDark, "\(ground) \(identity.name): no dark rim deepens")
                    deepened.append(identity.name)
                    // Still recognizably that color: no channel moves more than 10%.
                    for (a, b) in [(rim.red, tint.red), (rim.green, tint.green), (rim.blue, tint.blue)] {
                        XCTAssertLessThanOrEqual(
                            abs(Int(a) - Int(b)), 26, "\(ground) \(identity.name) moved too far")
                    }
                }
            }
        }
        XCTAssertTrue(
            Set(deepened).isSubset(of: ["orange", "pink", "gold", "green", "sky"]), "unexpected deepening: \(deepened)")
    }

    func test_outlinedIsFilledForYouAndOutlinedForThem_paintOrdering() {
        // A friend's square carries no coat in the outlined mode; rims order by weight.
        XCTAssertEqual(BoardMarkStyle.outlined.teammateAlpha, 0)
        XCTAssertGreaterThan(BoardPaint.cursorRimPoints, BoardPaint.wordRimPoints)
        XCTAssertGreaterThan(BoardPaint.teammateRimPoints, BoardPaint.teammateWordRimPoints)
    }

    // MARK: The initial on a person's colour

    func test_anInitialReadsOnItsPersonsColour_everyRosterColor_everyGround() {
        // 3:1 by day, where white is kept wherever it holds, and 4.5:1 by night.
        for ground in GridGround.allCases {
            var dark: [String] = []
            for identity in IdentityRoster.colors {
                let color = ground.rosterColor(identity)
                let ink = ground.initialInk(on: color)
                XCTAssertGreaterThanOrEqual(
                    contrast(ink, color), ground.isDark ? 4.5 : 3, "\(ground) \(identity.name): initial")
                if ink != ground.tokens.cell { dark.append(identity.name) }
            }
            XCTAssertEqual(dark, ground.isDark ? [] : ["orange", "gold", "sky"], "\(ground)")
        }
    }

    // MARK: The coats (both modes)

    func test_inkStaysLegibleOnEveryCoat_bothModes_everyRosterColor_everyGround() {
        // The letter you are typing sits on the cursor coat; letters in your word and on
        // a friend's square sit on theirs. AA for text holds on every one.
        for style in BoardMarkStyle.allCases {
            for ground in GridGround.allCases {
                for identity in IdentityRoster.colors {
                    let color = ground.rosterColor(identity)
                    let coats = [
                        ("cursor", style.cursorAlpha), ("word", style.wordAlpha),
                        ("friend", style.teammateAlpha),
                        ("cross-reference", style.crossReferenceAlpha),
                    ]
                    for (name, alpha) in coats {
                        let coat = composite(color, over: ground.board.cell, opacity: alpha)
                        XCTAssertGreaterThanOrEqual(
                            contrast(ground.tokens.ink, coat), 4.5,
                            "\(style) \(ground) \(identity.name): ink vs \(name) coat")
                    }
                }
            }
        }
    }

    func test_coatsOrderCursorOverWordOverCrossReference_bothModes() {
        for style in BoardMarkStyle.allCases {
            XCTAssertGreaterThan(style.cursorAlpha, style.wordAlpha, "\(style)")
            XCTAssertGreaterThan(style.wordAlpha, style.crossReferenceAlpha, "\(style)")
        }
    }

    // MARK: - WCAG 2.x

    private func linear(_ component: UInt8) -> Double {
        let c = Double(component) / 255
        return c <= 0.03928 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4)
    }

    private func luminance(_ color: RGBColor) -> Double {
        0.2126 * linear(color.red) + 0.7152 * linear(color.green) + 0.0722 * linear(color.blue)
    }

    private func contrast(_ a: RGBColor, _ b: RGBColor) -> Double {
        let (la, lb) = (luminance(a), luminance(b))
        return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)
    }

    private func composite(_ top: RGBColor, over base: RGBColor, opacity: Double) -> RGBColor {
        func mix(_ t: UInt8, _ b: UInt8) -> UInt8 {
            UInt8((Double(t) * opacity + Double(b) * (1 - opacity)).rounded())
        }
        return RGBColor(
            red: mix(top.red, base.red), green: mix(top.green, base.green),
            blue: mix(top.blue, base.blue))
    }
}
