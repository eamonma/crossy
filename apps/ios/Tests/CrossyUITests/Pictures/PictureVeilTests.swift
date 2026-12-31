import CrossyDesign
import XCTest

@testable import CrossyUI

// The veil over a picture (PROTOCOL.md section 12, "A picture on the board"), held to every ground of the app's
// own, by day and by night. The twin of apps/web/src/art/veil.test.ts.

private typealias RGBColor = CrossyDesign.RGBColor

final class PictureVeilTests: XCTestCase {
    private let dark = [RGBColor(red: 12, green: 12, blue: 16), RGBColor(red: 40, green: 30, blue: 30)]
    private let coloured = [
        RGBColor(red: 190, green: 20, blue: 30), RGBColor(red: 20, green: 120, blue: 60),
        RGBColor(red: 30, green: 60, blue: 200), RGBColor(red: 250, green: 210, blue: 40),
    ]
    private let bright = [RGBColor(red: 255, green: 255, blue: 255), RGBColor(red: 255, green: 244, blue: 200)]

    func test_aLetterKeeps4_5To1OverAnyPicture_onEveryGround_PROTOCOL12() {
        for ground in GridGround.allCases {
            let square = ground.board.cell
            let letter = ground.tokens.ink
            for colours in [dark, coloured, bright, dark + coloured + bright] {
                for veil in [PictureVeil.strength(over: colours, square: square, letter: letter), PictureVeil.full] {
                    for colour in colours {
                        XCTAssertGreaterThanOrEqual(
                            colour.mixed(toward: square, amount: veil).contrast(with: letter), 4.5,
                            "\(ground), \(colour.hexString), \(veil)")
                    }
                }
            }
        }
    }

    /// Before a picture is measured nothing is known of it, so the full veil has to do for all there are.
    func test_theFullVeilDoesForTheDarkestAndTheBrightestThereIs_onEveryGround_PROTOCOL12() {
        for ground in GridGround.allCases {
            for colour in [RGBColor(0x000000), RGBColor(0xFFFFFF)] {
                XCTAssertGreaterThanOrEqual(
                    colour.mixed(toward: ground.board.cell, amount: PictureVeil.full)
                        .contrast(with: ground.tokens.ink), 4.5, "\(ground), \(colour.hexString)")
            }
        }
    }

    private func veil(_ ground: GridGround, _ colours: [RGBColor]) -> Double {
        PictureVeil.strength(over: colours, square: ground.board.cell, letter: ground.tokens.ink)
    }

    func test_aBareSquare_aPaleTintByDay_andADimOneByNight_areNotVeiled() {
        XCTAssertEqual(veil(.studio, []), 0)
        XCTAssertEqual(veil(.studio, [GridGround.studio.board.cell, RGBColor(red: 225, green: 240, blue: 225)]), 0)
        XCTAssertEqual(
            veil(.observatory, [GridGround.observatory.board.cell, RGBColor(red: 40, green: 30, blue: 34)]), 0)
    }

    func test_onePictureCanNeedAVeilByDayAndNoneByNight() {
        XCTAssertGreaterThan(veil(.studio, dark), 0.3)
        XCTAssertEqual(veil(.observatory, dark), 0)
        XCTAssertGreaterThan(veil(.observatory, bright), 0.3)
        XCTAssertEqual(veil(.studio, bright), 0)
    }

    func test_nearColoursAreCountedOnce_andOnlyWhereTheyAreAskedFor() {
        let pixels: [UInt8] = [10, 10, 10, 255, 11, 12, 13, 255, 200, 10, 10, 255]
        XCTAssertEqual(PictureVeil.colours(of: pixels) { _ in true }.count, 2)
        XCTAssertEqual(
            PictureVeil.colours(of: pixels) { $0 == 2 }, [RGBColor(red: 200, green: 10, blue: 10)])
    }

    func test_aColourThatIsHardlyThereDoesNotCount_howeverBright() {
        func sky(stars: Int) -> [RGBColor] {
            var pixels = [UInt8](repeating: 20, count: 400)
            for at in 0..<(stars * 4) { pixels[at] = 255 }
            return PictureVeil.colours(of: pixels) { _ in true }
        }
        XCTAssertEqual(sky(stars: 2), [RGBColor(red: 20, green: 20, blue: 20)])
        XCTAssertEqual(sky(stars: 3).count, 2)
    }
}
