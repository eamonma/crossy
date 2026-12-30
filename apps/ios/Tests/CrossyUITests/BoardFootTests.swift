import CrossyDesign
import XCTest

@testable import CrossyUI

private typealias RGBColor = CrossyDesign.RGBColor

/// The board under the clue bar (BoardFoot; design/solve/UX.md L4): the clue reads over anything there.
final class BoardFootTests: XCTestCase {
    func test_theClueReadsOverAnythingUnderTheBar_onEveryGround_L4() {
        for ground in GridGround.allCases {
            let canvas = ground.tokens.canvas
            for under in [RGBColor(0x000000), RGBColor(0xFFFFFF), ground.board.block, ground.tokens.ink] {
                for isPictured in [false, true] {
                    let veil = BoardFoot.veil(isPictured: isPictured, reduceTransparency: false)
                    XCTAssertGreaterThanOrEqual(
                        under.mixed(toward: canvas, amount: veil).contrast(with: ground.tokens.ink), 7,
                        "\(ground), over \(under.hexString)")
                }
            }
        }
        XCTAssertGreaterThan(
            BoardFoot.veil(isPictured: true, reduceTransparency: false),
            BoardFoot.veil(isPictured: false, reduceTransparency: false))
        XCTAssertEqual(BoardFoot.veil(isPictured: false, reduceTransparency: true), 1)
    }
}
