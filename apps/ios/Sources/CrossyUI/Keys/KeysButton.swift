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
        DeckKeyCap(
            ground: ground, width: place.width, height: place.height,
            accessibilityName: areShown ? Copy.solve.keys.hide : Copy.solve.keys.show, action: press
        ) {
            Image(systemName: areShown ? "keyboard.chevron.compact.down" : "keyboard")
                .font(.system(size: 17, weight: .medium))
                .foregroundStyle(Color(rgb: ground.tokens.ink))
        }
        .position(x: place.midX, y: place.midY)
    }
}
