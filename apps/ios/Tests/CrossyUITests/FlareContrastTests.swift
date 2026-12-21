// The flare's paint never costs a letter its legibility (design/solve/FLARE.md F8, F9;
// design/solve/ACCESSIBILITY.md). A letter in the called word keeps 4.5:1 against the wash,
// a letter on a called square keeps it against the square's solid colour, and while the
// board steps back every letter keeps the same floor on whatever coat it sits on. Held for
// all twelve roster colours on every ground a person can choose, light, dark and tinted.
//
// The WCAG math is restated here, as BoardContrastTests does, so the tests do not grade the
// production helper's homework. Coats composite over the paper in sRGB, as `.opacity` lands.

import CrossyDesign
import XCTest

@testable import CrossyUI

private typealias RGBColor = CrossyDesign.RGBColor

final class FlareContrastTests: XCTestCase {
    func test_inkAndPencilStayLegibleOnTheWash_everyRosterColour_everyGround_F8() {
        for ground in GridGround.allCases {
            for identity in IdentityRoster.colors {
                let wash = composite(
                    ground.rosterColor(identity), over: ground.board.cell,
                    opacity: FlarePaint.washAlpha)
                XCTAssertGreaterThanOrEqual(
                    contrast(ground.tokens.ink, wash), 4.5, "\(ground) \(identity.name): ink")
                // Pencil is a lighter grey by design (D33), so on the wash it deepens just as
                // far as the floor needs and keeps its lighter weight.
                let pencil = FlarePaint.pencil(onWash: wash, ground: ground)
                XCTAssertGreaterThanOrEqual(
                    contrast(pencil, wash), 4.5, "\(ground) \(identity.name): pencil")
                XCTAssertLessThan(
                    contrast(pencil, ground.board.graphite),
                    contrast(ground.tokens.ink, ground.board.graphite),
                    "\(ground) \(identity.name): pencil stays nearer graphite than ink")
            }
        }
    }

    func test_aLetterOnACalledSquareStaysLegible_everyRosterColour_everyGround_F8() {
        for ground in GridGround.allCases {
            for identity in IdentityRoster.colors {
                let solid = FlarePaint.solid(ground.rosterColor(identity), on: ground)
                let glyph = FlarePaint.glyph(on: solid, ground: ground)
                XCTAssertGreaterThanOrEqual(
                    contrast(glyph, solid), 4.5, "\(ground) \(identity.name): letter on square")
            }
        }
    }

    func test_theCalledSquareStillWearsTheCallersColour_F8() {
        // It may deepen or lift only as far as the letter's floor needs, never to another hue.
        for ground in GridGround.allCases {
            for identity in IdentityRoster.colors {
                let color = ground.rosterColor(identity)
                let solid = FlarePaint.solid(color, on: ground)
                for (a, b) in [
                    (solid.red, color.red), (solid.green, color.green), (solid.blue, color.blue),
                ] {
                    XCTAssertLessThanOrEqual(
                        abs(Int(a) - Int(b)), 64, "\(ground) \(identity.name) moved too far")
                }
            }
        }
    }

    func test_everyLetterKeepsItsFloorWhileTheBoardStepsBack_F9() {
        // The duck fades the rest of the board's coats back toward the plain square, at most
        // by its depth. A letter on any coat therefore reads at least as well ducked as at rest:
        // ink keeps 4.5:1 throughout, and no letter, pencil included, loses a step.
        for style in BoardMarkStyle.allCases {
            for ground in GridGround.allCases {
                let cell = ground.board.cell
                var coats: [(String, RGBColor, Double)] = [("check", ground.board.check, 1)]
                for identity in IdentityRoster.colors {
                    let color = ground.rosterColor(identity)
                    for (name, alpha) in [
                        ("cursor", style.cursorAlpha), ("word", style.wordAlpha),
                        ("friend", style.teammateAlpha),
                        ("cross-reference", style.crossReferenceAlpha),
                    ] {
                        coats.append(("\(identity.name) \(name)", color, alpha))
                    }
                }
                for (name, color, alpha) in coats {
                    let rest = composite(color, over: cell, opacity: alpha)
                    for step in 0...4 {
                        let dimming = BoardDuck.depth * Double(step) / 4
                        let ducked = composite(
                            color, over: cell, opacity: BoardDuck.ducked(alpha, by: dimming))
                        XCTAssertGreaterThanOrEqual(
                            contrast(ground.tokens.ink, ducked), 4.5,
                            "\(style) \(ground) \(name): ink")
                        for glyph in [ground.tokens.ink, ground.board.graphite] {
                            XCTAssertGreaterThanOrEqual(
                                contrast(glyph, ducked) + 1e-9, contrast(glyph, rest),
                                "\(style) \(ground) \(name): a letter lost contrast")
                        }
                    }
                }
            }
        }
    }

    func test_theWashReadsAboveTheViewersOwnWord_F8() {
        XCTAssertGreaterThan(FlarePaint.washAlpha, BoardMarkStyle.tint.wordAlpha)
        XCTAssertGreaterThan(FlarePaint.washAlpha, BoardMarkStyle.outlined.wordAlpha)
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
