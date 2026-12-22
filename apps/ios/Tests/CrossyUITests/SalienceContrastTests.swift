// The floors of a board that has stepped back (design/solve/SALIENCE.md Y9 to Y11), on every
// ground a person can choose and for every pair of roster colours, in both mark styles.
//
// The metrics are restated here, as ThemeVectorTests does, so the tests do not grade production
// helpers: WCAG 2.x contrast, and OKLab distance times 100, as the rule measures. Coats composite
// over the paper in sRGB, as `.opacity` lands.

import CrossyDesign
import XCTest

@testable import CrossyUI

private typealias RGBColor = CrossyDesign.RGBColor

final class SalienceContrastTests: XCTestCase {
    /// The share of a square a friend's largest puck and their arrow cover.
    private let puckShare =
        (Double.pi * pow(Double(GridModule.photoRadius), 2)) / pow(Double(GridModule.unit), 2)
    private let arrowShare =
        pow(Double(GridModule.arrowSize), 2) / 2 / pow(Double(GridModule.unit), 2)

    private struct Board {
        let ground: GridGround
        let style: BoardMarkStyle
        let you: IdentityColor
        var paper: RGBColor { ground.board.cell }
        func coat(_ identity: IdentityColor, _ alpha: Double) -> RGBColor {
            composite(ground.rosterColor(identity), over: paper, opacity: alpha)
        }
        var linked: RGBColor { coat(you, SaliencePaint.linkedAlpha) }
        var name: String { "\(ground) \(style) \(you.name)" }
    }

    private func everyBoard(_ body: (Board) -> Void) {
        for ground in GridGround.allCases {
            for style in BoardMarkStyle.allCases {
                for you in IdentityRoster.colors {
                    body(Board(ground: ground, style: style, you: you))
                }
            }
        }
    }

    /// A friend's square's weight when it gives up `share`: its ground outside their marks, and
    /// the marks taken as solid.
    private func weight(_ friend: IdentityColor, on board: Board, givingUp share: Double) -> Double {
        let ground = board.coat(friend, board.style.teammateAlpha * (1 - share))
        let mark = composite(
            board.ground.rosterColor(friend), over: ground, opacity: 1 - share)
        let marks = puckShare + arrowShare
        return (1 - marks) * distance(ground, board.paper) + marks * distance(mark, board.paper)
    }

    func test_theMeasureIsTheRules() {
        XCTAssertEqual(puckShare, 0.119, accuracy: 0.0005)
        XCTAssertEqual(arrowShare, 0.019, accuracy: 0.0005)
        XCTAssertEqual(Salience.stepBack, 0.5, "Y9")
    }

    func test_Y11_1_aLinkedSquareWeighsAtLeastAsMuchAsAnyFriendsThatSteppedBack() {
        var ratios: [Double] = []
        var before: [Double] = []
        everyBoard { board in
            let heaviest = IdentityRoster.colors.map {
                weight($0, on: board, givingUp: Salience.stepBack)
            }.max()!
            let ratio = distance(board.linked, board.paper) / heaviest
            XCTAssertGreaterThanOrEqual(ratio, 1, board.name)
            ratios.append(ratio)
            let atRest = IdentityRoster.colors.map { weight($0, on: board, givingUp: 0) }.max()!
            before.append(
                distance(board.coat(board.you, board.style.crossReferenceAlpha), board.paper)
                    / atRest)
        }
        // Why stepping back alone is not enough: at rest it never outweighed one (Y7).
        XCTAssertLessThan(before.max()!, 0.6)
        print(
            "Y11.1 ratio before \(before.min()!) to \(before.max()!), after \(ratios.min()!) to \(ratios.max()!)")
    }

    func test_Y11_2_aLinkedSquareIsNeverMistakenForYourWord() {
        var least = Double.infinity
        everyBoard { board in
            let apart = distance(board.linked, board.coat(board.you, board.style.wordAlpha))
            XCTAssertGreaterThanOrEqual(apart, 2, board.name)
            least = min(least, apart)
        }
        print("Y11.2 least \(least)")
    }

    func test_Y11_3_yourSquareIsStillTheStrongest_andApartFromALinkedOne() {
        everyBoard { board in
            let yours = board.coat(board.you, board.style.cursorAlpha)
            XCTAssertGreaterThanOrEqual(distance(board.linked, yours), 2, board.name)
            XCTAssertLessThan(
                distance(board.linked, board.paper), distance(yours, board.paper), board.name)
        }
    }

    func test_Y11_4_everyLetterOnALinkedSquareKeepsItsFloor_atEveryStepOfTheLegs() {
        var deepest = 0.0
        everyBoard { board in
            let ink = board.ground.tokens.ink
            let graphite = board.ground.board.graphite
            for step in 0...4 {
                let alpha = SaliencePaint.linkedAlpha(board.style, level: Double(step) / 4)
                let square = board.coat(board.you, alpha)
                XCTAssertGreaterThanOrEqual(contrast(ink, square), 4.5, "\(board.name) ink")
                let pencil = SaliencePaint.pencil(
                    tint: board.ground.rosterColor(board.you), alpha: alpha, ground: board.ground)
                XCTAssertGreaterThanOrEqual(
                    contrast(pencil, square), 4.5, "\(board.name) pencil at \(alpha)")
                deepest = max(deepest, 4.5 / contrast(graphite, square))
            }
            // And it is still pencil: nearer graphite than ink is.
            let pencil = SaliencePaint.pencil(
                tint: board.ground.rosterColor(board.you), alpha: SaliencePaint.linkedAlpha,
                ground: board.ground)
            XCTAssertLessThan(
                contrast(pencil, graphite), contrast(ink, graphite), "\(board.name): still pencil")
        }
        print("Y11.4 graphite undeepened would fall to \(4.5 / deepest)")
    }

    func test_Y11_4_Y17_aLetterKeepsItsFloorWhereACallCrossesALinkedEntry() {
        everyBoard { board in
            for caller in IdentityRoster.colors {
                let wash = board.ground.rosterColor(caller)
                let square = composite(wash, over: board.linked, opacity: FlarePaint.washAlpha)
                XCTAssertGreaterThanOrEqual(
                    contrast(board.ground.tokens.ink, square), 4.5,
                    "\(board.name), called by \(caller.name): ink")
                let pencil = SaliencePaint.pencil(
                    tint: board.ground.rosterColor(board.you), alpha: SaliencePaint.linkedAlpha,
                    wash: wash, ground: board.ground)
                XCTAssertGreaterThanOrEqual(
                    contrast(pencil, square), 4.5,
                    "\(board.name), called by \(caller.name): pencil")
            }
        }
    }

    func test_Y11_4_aLetterOnAFriendsSquareOnlyGainsContrastAsItStepsBack() {
        everyBoard { board in
            let full = board.coat(board.you, board.style.teammateAlpha)
            let back = board.coat(
                board.you,
                BoardDuck.ducked(board.style.teammateAlpha, by: Salience.stepBack))
            for letter in [board.ground.tokens.ink, board.ground.board.graphite] {
                XCTAssertGreaterThanOrEqual(
                    contrast(letter, back) + 1e-9, contrast(letter, full), board.name)
            }
        }
    }

    func test_Y10_aFriendsPuckAtHalfStrengthIsStillPlainToSee() {
        var least = Double.infinity
        everyBoard { board in
            let puck = board.coat(board.you, 1 - Salience.stepBack)
            XCTAssertGreaterThanOrEqual(distance(puck, board.paper), 15, board.name)
            least = min(least, distance(puck, board.paper))
        }
        // Several friends on one square share a badge in the number's grey.
        for ground in GridGround.allCases {
            let badge = composite(
                ground.board.number, over: ground.board.cell, opacity: 1 - Salience.stepBack)
            XCTAssertGreaterThanOrEqual(distance(badge, ground.board.cell), 15, "\(ground) count")
        }
        print("Y10 least \(least)")
    }

    // MARK: - Metrics

    private func linear(_ component: UInt8) -> Double {
        let c = Double(component) / 255
        return c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4)
    }

    private func contrast(_ a: RGBColor, _ b: RGBColor) -> Double {
        func luminance(_ color: RGBColor) -> Double {
            0.2126 * linear(color.red) + 0.7152 * linear(color.green)
                + 0.0722 * linear(color.blue)
        }
        let (la, lb) = (luminance(a), luminance(b))
        return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)
    }

    private func distance(_ a: RGBColor, _ b: RGBColor) -> Double {
        func lab(_ color: RGBColor) -> (Double, Double, Double) {
            let (r, g, b) = (linear(color.red), linear(color.green), linear(color.blue))
            let l = cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
            let m = cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
            let s = cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
            return (
                0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
                1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
                0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
            )
        }
        let (x, y) = (lab(a), lab(b))
        return 100
            * (pow(x.0 - y.0, 2) + pow(x.1 - y.1, 2) + pow(x.2 - y.2, 2)).squareRoot()
    }
}

private func composite(_ top: RGBColor, over base: RGBColor, opacity: Double) -> RGBColor {
    func mix(_ t: UInt8, _ b: UInt8) -> UInt8 {
        UInt8((Double(t) * opacity + Double(b) * (1 - opacity)).rounded())
    }
    return RGBColor(
        red: mix(top.red, base.red), green: mix(top.green, base.green),
        blue: mix(top.blue, base.blue))
}
