// The board under the clue bar (design/solve/UX.md L4). A zoomed board is drawn down to the keys, and the clue bar's
// glass lies over it. Two things keep that calm, both in the canvas's own colour, so that where no board is behind
// them nothing of them shows:
//
// - A veil the shape of the bar, under its glass, so that the clue reads over letters and over a bright picture.
// - The board goes into the canvas in the narrow gap between the bar and the keys. Cut off there it would look like
//   squares the keys had sliced.

import CrossyDesign
import SwiftUI

struct BoardFoot: View {
    let layout: SolveLayout
    let ground: GridGround
    /// A maker's picture is on the board, or past its edge.
    let isPictured: Bool
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency

    /// How strong the veil is. The clue's ink keeps 7 to 1 over anything at all, with nothing asked of the glass. A
    /// picture can be one bright colour from edge to edge, where squares are mostly paper, and asks for more.
    static func veil(isPictured: Bool, reduceTransparency: Bool) -> Double {
        reduceTransparency ? 1 : isPictured ? 0.97 : 0.9
    }

    /// The board begins to go beside the bar's lower half and has all but gone at its foot: the feet of letters
    /// in so narrow a gap would be specks along the keys.
    private var fade: CGRect {
        let top = layout.clueSlot.maxY - 1.6 * ChromeLayout.clueSlotCornerRadius
        return CGRect(x: 0, y: top, width: layout.screen.width, height: layout.boardDrawing.maxY - top)
    }
    private var foot: CGFloat { (layout.clueSlot.maxY - fade.minY) / fade.height }

    var body: some View {
        let canvas = Color(rgb: ground.tokens.canvas)
        ZStack {
            LinearGradient(
                stops: [
                    .init(color: canvas.opacity(0), location: 0), .init(color: canvas.opacity(0.9), location: foot),
                    .init(color: canvas, location: (1 + foot) / 2),
                ], startPoint: .top, endPoint: .bottom
            )
            .frame(width: fade.width, height: fade.height)
            .position(x: fade.midX, y: fade.midY)
            RoundedRectangle(cornerRadius: ChromeLayout.clueSlotCornerRadius, style: .continuous)
                .fill(canvas.opacity(Self.veil(isPictured: isPictured, reduceTransparency: reduceTransparency)))
                .frame(width: layout.clueSlot.width, height: layout.clueSlot.height)
                .position(x: layout.clueSlot.midX, y: layout.clueSlot.midY)
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

/// Where a finger on the board is the board's: its window. What is drawn past it, beside the clue bar and in the gap
/// above the keys, is there to be seen.
struct BoardTouches: Shape {
    /// How much of the board's foot is past the window.
    let below: CGFloat

    func path(in rect: CGRect) -> Path {
        Path(CGRect(x: rect.minX, y: rect.minY, width: rect.width, height: max(0, rect.height - below)))
    }
}
