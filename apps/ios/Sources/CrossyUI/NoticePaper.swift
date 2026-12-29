// The paper under a message that passes. A message is read once, over whatever is behind it, so it lies on
// solid paper: the ground a crew's bubble has, a hairline and a soft shadow, the same over a board, over the
// tabs and through the finish. Glass stays for the controls that stand (apps/ios/DESIGN.md section 4).

import CrossyDesign
import SwiftUI

extension GridGround {
    /// The paper itself: a step up from the page in either light.
    var noticeFill: CrossyDesign.RGBColor { crewBubbleTone }

    /// Its hairline. By day the paper is the tone of a white square, so this shows where the paper ends, on a
    /// white square and on a black one.
    var noticeEdge: CrossyDesign.RGBColor { noticeFill.mixed(toward: tokens.ink, amount: 0.3) }
}

private struct NoticeFontKey: EnvironmentKey {
    static let defaultValue = Font.subheadline.weight(.semibold)
}

extension EnvironmentValues {
    /// The room's line. A Mac's text style is smaller than a phone's and never grows, so a picture drawn on one
    /// says the phone's size.
    var noticeFont: Font {
        get { self[NoticeFontKey.self] }
        set { self[NoticeFontKey.self] = newValue }
    }
}

struct NoticePaper: ViewModifier {
    let ground: GridGround
    let cornerRadius: CGFloat

    func body(content: Content) -> some View {
        let shape = RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
        content.background {
            shape.fill(Color(rgb: ground.noticeFill))
                .overlay { shape.strokeBorder(Color(rgb: ground.noticeEdge), lineWidth: 1) }
                .shadow(color: .black.opacity(ground.isDark ? 0.4 : 0.14), radius: 12, y: 4)
        }
    }
}

/// The room's one short caption: what an action came to under the bar (RoomNotice), and a passed vote's
/// "Checking…" and "{n} to fix" above the clue. Every tap goes through to the board.
@available(iOS 17.0, macOS 14.0, *)
struct NoticeCapsule: View {
    let text: String
    let ground: GridGround
    @Environment(\.noticeFont) private var font

    var body: some View {
        Text(verbatim: text)
            .font(font)
            .monospacedDigit()
            .multilineTextAlignment(.center)
            .foregroundStyle(Color(rgb: ground.tokens.ink))
            // A long sentence takes another line, however little height is offered.
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 18)
            .padding(.vertical, 10)
            .frame(minHeight: 40)
            .modifier(NoticePaper(ground: ground, cornerRadius: 20))
            .allowsHitTesting(false)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Text(verbatim: text))
    }
}
