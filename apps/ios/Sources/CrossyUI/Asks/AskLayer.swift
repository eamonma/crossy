// An ask's line in the clue's place (design/solve/ASKING.md A14), and where a menu asked for by name opens (A5). What is
// left of the line once its reader goes on is a tile at the bar's end (InPlace/BarTile.swift).

import SwiftUI

struct AskLayer: View {
    let asking: RoomAsking
    /// Where what is said stands.
    let slot: CGRect
    let slotType: SlotTypeScale
    let ground: GridGround
    /// The clue bar's words are the ask's (ClueBarWords).
    let hasBar: Bool
    /// The clue itself, which a menu asked for by name comes out of.
    let clueSlot: CGRect
    let avatars: AvatarImageCache
    let onPress: () -> Void

    var body: some View {
        ZStack {
            if hasBar, let line = asking.line {
                AskLineView(
                    showing: line, leadsThere: asking.leadsThere, ground: ground, slotType: slotType, size: slot.size,
                    onPress: onPress, onDismiss: { asking.dismiss(line.clue) }
                )
                .position(x: slot.midX, y: slot.midY)
                .transition(.opacity)
                .accessibilitySortPriority(0.5)
            }
            #if os(iOS)
                AskMenuButton(request: asking.named, ground: ground, avatars: avatars, onChoose: asking.choose)
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
                    .frame(width: clueSlot.width, height: clueSlot.height)
                    .position(x: clueSlot.midX, y: clueSlot.midY)
            #endif
        }
        .animation(.easeOut(duration: FlareBook.reducedFadeSeconds), value: asking.standing)
    }
}
