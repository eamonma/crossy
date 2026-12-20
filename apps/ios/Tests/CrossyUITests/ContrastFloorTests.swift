import CrossyDesign
import XCTest

@testable import CrossyUI

// Contrast floors in every display mode (design/solve/ACCESSIBILITY.md A5, A10). The
// audit measured the deck at 15.5:1 at rest, 3.2:1 under Increase Contrast and 2.0:1
// under Reduce Transparency: the clear glass keys turn mid grey and charcoal under
// near-black ink. Under either setting the keys drop the glass for paper keys, and under
// Increase Contrast the quiet `number` ink (clue tags, cell numbers, list numbers) lifts
// to WCAG's 4.5:1 text floor. Both grounds, as token pairs.
//
// Math is WCAG 2.x relative luminance, restated here rather than borrowed from the
// production helper, so the tests do not grade their own homework.

/// QuickDraw also exports an `RGBColor` on the macOS test host.
private typealias RGBColor = CrossyDesign.RGBColor

final class ContrastFloorTests: XCTestCase {
    /// Every theme, light and dark (vectors/themes): each one's paper keys and lifted numbers
    /// clear the same floors.
    private let grounds: [GridGround] = GridGround.allCases

    // MARK: Paper keys (A5)

    func test_paperKeyLabels_clear7To1_atRestAndPressed_onBothGrounds_A5() {
        for ground in grounds {
            let paper = ground.keyPaper
            XCTAssertGreaterThanOrEqual(
                contrast(ground.tokens.ink, paper.fill), 7, "\(ground): label on key")
            let pressed = composite(ground.tokens.ink, over: paper.fill, opacity: paper.pressedInk)
            XCTAssertGreaterThanOrEqual(
                contrast(ground.tokens.ink, pressed), 7, "\(ground): label on a pressed key")
        }
    }

    func test_paperKeyEdges_clear3To1AgainstTheCanvas_onBothGrounds_A5() {
        // A key is a control: its boundary is a non-text indicator (WCAG 1.4.11), held
        // against the canvas the deck stands on.
        for ground in grounds {
            XCTAssertGreaterThanOrEqual(
                contrast(ground.keyPaper.rim, ground.tokens.canvas), 3,
                "\(ground): key edge on the canvas")
        }
    }

    func test_paperKeys_followTheGround_notTheContrastFlag() {
        for ground in grounds {
            XCTAssertEqual(ground.withIncreasedContrast(true).keyPaper, ground.keyPaper)
        }
    }

    // MARK: The key's material (A5)

    func test_keysWearPaper_underReduceTransparencyOrIncreaseContrast_glassOtherwise_A5() {
        func material(_ rt: Bool, _ ic: Bool, glass: Bool) -> KeyMaterial {
            KeyMaterial.resolve(
                reduceTransparency: rt, increasedContrast: ic, glassAvailable: glass)
        }
        XCTAssertEqual(material(false, false, glass: true), .glass)
        XCTAssertEqual(material(false, false, glass: false), .blur)
        XCTAssertEqual(material(true, false, glass: true), .paper)
        XCTAssertEqual(material(false, true, glass: true), .paper)
        XCTAssertEqual(material(true, true, glass: false), .paper)
    }

    func test_onlyGlassFuses_soThePiecesRidingInTheBarHideOnPaperAndBlur() {
        // The fan's pieces ride inside the direction bar while it is closed (17.1b). Glass
        // fuses them into one surface; opaque paper would paint over the bar's face.
        XCTAssertTrue(KeyMaterial.glass.fuses)
        XCTAssertFalse(KeyMaterial.paper.fuses)
        XCTAssertFalse(KeyMaterial.blur.fuses)
    }

    // MARK: The number ink under Increase Contrast (A5)

    func test_increasedContrastNumbers_clear4_5To1_onEveryPaperTheyMeet_A5() {
        for base in grounds {
            let ground = base.withIncreasedContrast(true)
            for (name, paper) in [
                ("canvas", ground.tokens.canvas), ("surface", ground.tokens.cell),
                ("board square", ground.board.cell),
            ] {
                XCTAssertGreaterThanOrEqual(
                    contrast(ground.tokens.number, paper), 4.5,
                    "\(base): number on the \(name)")
            }
            XCTAssertGreaterThanOrEqual(
                contrast(ground.board.number, ground.board.cell), 4.5,
                "\(base): clue number on the board square")
        }
    }

    func test_increasedContrast_movesOnlyTheNumberInk_theRestOfThePaperStands() {
        for base in grounds {
            let lifted = base.withIncreasedContrast(true)
            XCTAssertNotEqual(lifted.tokens.number, base.tokens.number)
            XCTAssertNotEqual(lifted.board.number, base.board.number)
            XCTAssertEqual(lifted.tokens.canvas, base.tokens.canvas)
            XCTAssertEqual(lifted.tokens.cell, base.tokens.cell)
            XCTAssertEqual(lifted.tokens.ink, base.tokens.ink)
            XCTAssertEqual(lifted.tokens.gridLine, base.tokens.gridLine)
            XCTAssertEqual(lifted.board.cell, base.board.cell)
            XCTAssertEqual(lifted.board.block, base.board.block)
            XCTAssertEqual(lifted.board.gridLine, base.board.gridLine)
            XCTAssertEqual(lifted.board.check, base.board.check)
            XCTAssertEqual(lifted.silhouette, base.silhouette)
            XCTAssertEqual(lifted.isDark, base.isDark)
            XCTAssertEqual(lifted.withIncreasedContrast(false), base)
        }
    }

    func test_theGroundsAreEachThemeLightAndDark_theContrastFlagIsNotAThird_ID6() {
        // One ground per mode a theme offers; Increase Contrast is a flag on one of them.
        XCTAssertEqual(
            GridGround.allCases.count, Theme.all.map(\.modes.count).reduce(0, +))
        XCTAssertEqual(Array(GridGround.allCases.prefix(2)), [.studio, .observatory])
        for theme in Theme.all {
            XCTAssertEqual(
                GridGround.allCases.filter { $0.theme == theme }.map(\.isDark),
                [false, true].filter(theme.offers(dark:)))
        }
        for ground in GridGround.allCases {
            XCTAssertFalse(ground.increasedContrast, "\(ground)")
        }
    }

    // MARK: WCAG math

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
