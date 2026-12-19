import CrossyDesign
import XCTest

@testable import CrossyUI

// The room-card silhouette must read on both grounds (EXPERIENCE.md §3 Rooms: the pattern is
// the card's one strong object). It paints with its own tones, not the solving board's, so the
// dark ground can light the open squares without moving the board (ID-6: one identity, two
// grounds). Contrast is WCAG 2.x relative luminance; a terminal room's dim is composited over
// the card face in sRGB, the way SwiftUI's `.opacity` lands on screen.

/// QuickDraw also exports an `RGBColor` on the macOS test host.
private typealias RGBColor = CrossyDesign.RGBColor

final class SilhouetteContrastTests: XCTestCase {
    /// The card face both room cards fill with (RoomCard, FeaturedRoomCard).
    private func cardFace(_ ground: GridGround) -> RGBColor { ground.tokens.cell }

    func test_openSquaresStandOffBlocksAtLeast3To1_onEveryGround_ID6() {
        for ground in GridGround.allCases {
            let tones = ground.silhouette
            XCTAssertGreaterThanOrEqual(
                contrast(tones.open, tones.block), 3,
                "\(ground): open squares vs blocks")
        }
    }

    func test_darkOpenSquaresStandOffTheCardFace_ID6() {
        // Studio's open squares are the card's own white, framed by the lattice; that is the
        // light look and it stays. On a dark ground the open squares are the lit object, so
        // they must separate from the card they sit on, in every theme.
        for ground in GridGround.allCases where ground.isDark {
            XCTAssertGreaterThanOrEqual(
                contrast(ground.silhouette.open, cardFace(ground)), 3,
                "\(ground): open squares vs card face")
        }
    }

    func test_terminalSilhouetteIsQuieterButStillLegible_onEveryGround_ID6() {
        for ground in GridGround.allCases {
            let tones = ground.silhouette
            XCTAssertLessThan(tones.terminalOpacity, 1, "\(ground): a done room dims")
            let face = cardFace(ground)
            let open = composite(tones.open, over: face, opacity: tones.terminalOpacity)
            let block = composite(tones.block, over: face, opacity: tones.terminalOpacity)
            XCTAssertGreaterThanOrEqual(
                contrast(open, block), 2,
                "\(ground): a dimmed pattern must still read")
            XCTAssertLessThan(
                contrast(open, block), contrast(tones.open, tones.block),
                "\(ground): a done room reads quieter than a live one")
        }
    }

    func test_hairlinesStayTextureAgainstTheOpenSquares_onEveryGround_ID6() {
        // The lattice is a whisper over the open squares, never a second pattern.
        for ground in GridGround.allCases {
            let tones = ground.silhouette
            XCTAssertLessThanOrEqual(
                contrast(tones.open, tones.line), 1.6,
                "\(ground): grid line vs open square")
        }
    }

    func test_studioSilhouetteKeepsTodaysPaint_ID6() {
        // The light ground already passed (about 17:1); its silhouette stays pixel-identical.
        let tones = GridGround.studio.silhouette
        XCTAssertEqual(tones.open.rgb24, 0xFFFFFF)
        XCTAssertEqual(tones.block.rgb24, 0x1B1A17)
        XCTAssertEqual(tones.line.rgb24, 0xD9D6CD)
        XCTAssertEqual(tones.terminalOpacity, 0.45)
    }

    func test_observatorySilhouetteIsMoonlit_ID6() {
        // A cool moonlit tile on the void, not the warm bone that read sickly (apps/ios/DESIGN.md
        // §5). The web and Android silhouettes carry the same values.
        let tones = GridGround.observatory.silhouette
        XCTAssertEqual(tones.open.rgb24, 0x9DA5B3)
        XCTAssertEqual(tones.block.rgb24, 0x0A0910)
        XCTAssertEqual(tones.line.rgb24, 0x878E9A)
        XCTAssertEqual(tones.terminalOpacity, 0.5)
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
