// The button that puts the letter keys away and brings them back, as the system's own keyboard has. The room draws it,
// where the layout says (WidePlaces.keysButton).

import CrossyCopy
import CrossyDesign
import SwiftUI

@MainActor
struct KeysButton: View {
    let place: CGRect
    let areShown: Bool
    let ground: GridGround
    let press: () -> Void

    var body: some View {
        // It acts as the finger lifts, where a letter acts as it lands: the button goes with the letters' room, and
        // would be gone from under the finger that is on it.
        Button(action: press) {
            Image(systemName: areShown ? "keyboard.chevron.compact.down" : "keyboard")
                .font(.system(size: 17, weight: .medium))
                .foregroundStyle(Color(rgb: ground.tokens.ink))
                .frame(width: place.width, height: place.height)
                .contentShape(DeckKeyShape.shape)
        }
        .buttonStyle(KeyButtonStyle(ground: ground))
        .accessibilityLabel(Text(verbatim: areShown ? Copy.solve.keys.hide : Copy.solve.keys.show))
        .position(x: place.midX, y: place.midY)
    }
}

/// A button that looks like the keys it is among.
private struct KeyButtonStyle: ButtonStyle {
    let ground: GridGround

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .modifier(KeySurface(ground: ground, pressed: configuration.isPressed))
            .scaleEffect(configuration.isPressed ? 0.93 : 1)
            .animation(
                .spring(
                    response: Motion.Springs.keyPressResponse, dampingFraction: Motion.Springs.chromeDampingFraction),
                value: configuration.isPressed)
    }
}

/// Glass that leaves thins away where it stands, whatever the view it is in does. Letters that go down out of a window
/// go down as they are.
struct LettersGoWhole: ViewModifier {
    let isOn: Bool

    @ViewBuilder func body(content: Content) -> some View {
        #if os(iOS)
            if isOn, #available(iOS 26.0, *) {
                content.glassEffectTransition(.identity)
            } else {
                content
            }
        #else
            content
        #endif
    }
}
