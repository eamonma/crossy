// A call's line in the clue's place (design/solve/FLARE.md F11), which covers no square and no key and moves nothing.
// What is left of it once its reader goes on is a tile at the bar's end (InPlace/BarTile.swift).

import SwiftUI

struct FlareLayer: View {
    let flare: RoomFlare
    /// Where what is said stands.
    let slot: CGRect
    let slotType: SlotTypeScale
    let labelColumn: CGFloat
    let ground: GridGround
    /// The clue bar's words are the call's (ClueBarWords).
    let hasBar: Bool
    let onPress: () -> Void

    var body: some View {
        // It comes with a short fade and no travel: the board's own marks carry the moment.
        ZStack {
            if hasBar, let line = flare.whole {
                FlareLineView(
                    line: line, ground: ground, slotType: slotType, labelColumn: labelColumn, size: slot.size,
                    onAction: onPress, onDismiss: flare.dismiss
                )
                .opacity(flare.isLeaving ? 0 : 1)
                .animation(flare.fade, value: flare.isLeaving)
                .position(x: slot.midX, y: slot.midY)
                .transition(.opacity)
                // VoiceOver reaches it right after the clue (F18).
                .accessibilitySortPriority(0.5)
            }
        }
    }
}
