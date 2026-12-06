// The reaction key and its fan, in the deck's verb row (design/solve/UX.md, Home Row;
// owner ruling 2026-12-05, superseding the floating button of 2026-07-14). The key sits
// at the system keyboard's emoji-key position and keeps its frame in every room state,
// deck or no deck. Opening it never puts anything over the board or the letters: the
// verb row itself becomes the fan, the emoji keys standing in place of previous, the
// direction bar and next (the deck hides those while the fan is open).
//
// All grammar stays in ReactionFanModel, unchanged: HOLD-SLIDE-RELEASE on the key
// (touch-down opens, the finger's position maps through SolveLayout.fanSlot, the same
// geometry the emoji keys render from, release fires or cancels, release on the key
// stands the fan open) and TAP-TAP on the standing fan (a tap on an emoji fires, a tap
// away or ~3 s idle closes). Firing always dismisses. The room owns the model, so its
// one dismissal seam and the check vote card's arrival can close the fan.
//
// This view lives in the room's screen-space ZStack: every frame is the layout's, in
// the room's named coordinate space, and the hold-slide reads its locations there.

import CrossyDesign
import SwiftUI

@MainActor
struct ReactionKeyFan: View {
    @Binding var fan: ReactionFanModel
    let ground: GridGround
    let layout: SolveLayout
    /// False while a surface owns the stage (the check vote card): the key stands but
    /// takes no touch, and the room has already closed the fan.
    let isEnabled: Bool
    let onFire: (String) -> Void

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var keyPressed = false

    private var fanAnimation: Animation? { reduceMotion ? nil : .crossyChrome }

    var body: some View {
        ZStack(alignment: .topLeading) {
            key
                .frame(width: layout.reactionKey.width, height: layout.reactionKey.height)
                .position(x: layout.reactionKey.midX, y: layout.reactionKey.midY)

            if fan.isOpen {
                let slots = layout.fanSlots(count: fan.emojis.count)
                ForEach(Array(zip(fan.emojis.indices, slots)), id: \.0) { index, slot in
                    emojiKey(index: index)
                        .frame(width: slot.width, height: slot.height)
                        .position(x: slot.midX, y: slot.midY)
                        .transition(
                            reduceMotion
                                ? .opacity
                                : .scale(scale: 0.8, anchor: .leading).combined(with: .opacity))
                }
            }
        }
        .allowsHitTesting(isEnabled)
        // The standing fan's idle life (~3 s): the timer sleeps against the opening it
        // saw; the model validates, so a stale timer is a no-op.
        .task(id: fan.openedAt) {
            guard fan.openedAt != nil else { return }
            try? await Task.sleep(for: .seconds(ReactionFanModel.tapOpenIdleSeconds))
            guard !Task.isCancelled else { return }
            withAnimation(fanAnimation) {
                fan.idleExpired(at: Date().timeIntervalSinceReferenceDate)
            }
        }
    }

    // MARK: - The key

    private var key: some View {
        Image(systemName: fan.isOpen ? "face.smiling.inverse" : "face.smiling")
            .font(.system(size: 19, weight: .medium))
            .foregroundStyle(Color(rgb: ground.tokens.ink))
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .contentShape(DeckKeyShape.shape)
            .modifier(KeySurface(ground: ground, pressed: keyPressed))
            .scaleEffect(keyPressed ? 0.93 : 1)
            .animation(
                .spring(
                    response: Motion.Springs.keyPressResponse,
                    dampingFraction: Motion.Springs.chromeDampingFraction),
                value: keyPressed
            )
            .gesture(holdSlide)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Text(verbatim: "React"))
            .accessibilityValue(Text(verbatim: fan.isOpen ? "Open" : ""))
            .accessibilityAddTraits(.isButton)
            // VoiceOver: the activation is the tap fallback, standing the fan open (or
            // closing a standing one), so the emoji keys become reachable buttons.
            .accessibilityAction {
                withAnimation(fanAnimation) {
                    fan.holdBegan()
                    _ = fan.holdEnded(
                        over: nil, onButton: true, at: Date().timeIntervalSinceReferenceDate)
                }
            }
    }

    /// The one gesture: minimumDistance 0, so touch-down opens with no latency (the
    /// deck's press path, with its tick). Locations are in the room's space, the
    /// layout's own coordinates, so the slot under the finger is SolveLayout.fanSlot.
    private var holdSlide: some Gesture {
        DragGesture(minimumDistance: 0, coordinateSpace: .named(ChromeLayout.roomSpace))
            .onChanged { value in
                if !keyPressed {
                    keyPressed = true
                    KeyHaptics.shared.tick()
                }
                if fan.phase != .heldOpen {
                    withAnimation(fanAnimation) { fan.holdBegan() }
                }
                let slot = layout.fanSlot(at: value.location, count: fan.emojis.count)
                if slot != fan.highlighted {
                    fan.holdMoved(over: slot)
                }
            }
            .onEnded { value in
                keyPressed = false
                let slot = layout.fanSlot(at: value.location, count: fan.emojis.count)
                var effect = ReactionFanModel.Effect.none
                withAnimation(fanAnimation) {
                    effect = fan.holdEnded(
                        over: slot, onButton: layout.isOnReactionKey(value.location),
                        at: Date().timeIntervalSinceReferenceDate)
                }
                if case .fire(let emoji) = effect { onFire(emoji) }
            }
    }

    // MARK: - The emoji keys

    /// One emoji key of the open fan: a real Button for the standing fan (tap-tap keeps
    /// every accessibility trait); under a hold it only renders the highlight.
    private func emojiKey(index: Int) -> some View {
        let highlighted = fan.highlighted == index
        return Button {
            var effect = ReactionFanModel.Effect.none
            withAnimation(fanAnimation) { effect = fan.tapEmoji(at: index) }
            if case .fire(let fired) = effect { onFire(fired) }
        } label: {
            Text(verbatim: fan.emojis[index])
                .font(.system(size: 25))
                .scaleEffect(highlighted && !reduceMotion ? 1.22 : 1)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(
                    DeckKeyShape.shape
                        .fill(Color(rgb: ground.tokens.ink))
                        .opacity(highlighted ? 0.10 : 0))
                .contentShape(DeckKeyShape.shape)
                .modifier(KeySurface(ground: ground, pressed: highlighted))
                .animation(reduceMotion ? nil : .snappy(duration: 0.18), value: highlighted)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text(verbatim: "React with \(fan.emojis[index])"))
    }
}
