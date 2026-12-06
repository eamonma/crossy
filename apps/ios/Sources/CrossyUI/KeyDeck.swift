// The key deck (ID-4, hardware-confirmed): clear interactive glass pucks in a
// GlassEffectContainer at the tight spacing SP-i1 verified (wider spacing metaball-
// fuses adjacent keys into wavy rows). Below iOS 26 the glass APIs do not exist, so
// every key renders the DESIGN.md §4 fallback: the same geometry on the system's
// regular blur material, one fallback for all chrome. The deck always sits over solid
// canvas, never over the grid (ID-4).
//
// Home Row (design/solve/UX.md, owner ruling 2026-12-05): four rows. Three letter rows
// at the system keyboard's height, and the verb row in its space-bar position:
// previous clue, the direction bar, next clue. The verb row's first slot is the
// reaction key, which is NOT drawn here: it keeps its frame in every room state, deck
// or no deck, so the room draws it (ReactionKeyFan) at the layout's frame and the deck
// leaves its slot empty. While the fan is open the three verb keys give way to the
// emoji keys in place (`verbKeysHidden`). Heights come from the device class
// (SolveClassMetrics); widths from DeckLayout.
//
// Latency: a press mutates state synchronously at touch-down (DragGesture minimum
// distance 0, first onChanged), the SP-i2 rig's exact path, so press-to-glyph stays
// in the rig's measured class (8 to 11 ms software share to the next frame). Verb keys
// fire the same way. VoiceOver activation fires every key through its default action.

import CrossyDesign
import SwiftUI

#if canImport(UIKit)
    import UIKit
#endif

@MainActor
public struct KeyDeck: View {
    private let ground: GridGround
    private let metrics: SolveClassMetrics
    private let isRebusActive: Bool
    private let isAcross: Bool
    private let verbKeysHidden: Bool
    private let onPress: (DeckKey) -> Void
    private let onVerb: (VerbKey) -> Void

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    public init(
        ground: GridGround, metrics: SolveClassMetrics, isRebusActive: Bool = false,
        isAcross: Bool = true, verbKeysHidden: Bool = false,
        onPress: @escaping (DeckKey) -> Void,
        onVerb: @escaping (VerbKey) -> Void = { _ in }
    ) {
        self.ground = ground
        self.metrics = metrics
        self.isRebusActive = isRebusActive
        self.isAcross = isAcross
        self.verbKeysHidden = verbKeysHidden
        self.onPress = onPress
        self.onVerb = onVerb
    }

    public var body: some View {
        GeometryReader { geo in
            let width = geo.size.width
            #if os(iOS)
                if #available(iOS 26.0, *) {
                    GlassEffectContainer(spacing: DeckLayout.keySpacing) {
                        rows(width: width)
                    }
                } else {
                    rows(width: width)
                }
            #else
                rows(width: width)
            #endif
        }
        .frame(height: DeckLayout.deckHeight(metrics))
        .onAppear { KeyHaptics.shared.prepare() }
    }

    private func rows(width: CGFloat) -> some View {
        VStack(spacing: metrics.rowPitch - metrics.keyHeight) {
            ForEach(0..<DeckLayout.letterRows.count, id: \.self) { row in
                HStack(spacing: DeckLayout.keySpacing) {
                    ForEach(DeckLayout.keys(row: row), id: \.self) { key in
                        DeckKeyCap(
                            ground: ground, width: keyWidth(key, deckWidth: width),
                            height: metrics.keyHeight,
                            accessibilityName: accessibilityName(key),
                            action: { onPress(key) }
                        ) {
                            label(key)
                        }
                    }
                }
                .frame(maxWidth: .infinity)
            }
            verbRow(width: width)
        }
    }

    // MARK: - The verb row

    private func verbRow(width: CGFloat) -> some View {
        let special = DeckLayout.verbKeyWidth(deckWidth: width)
        let bar = DeckLayout.directionBarWidth(deckWidth: width)
        return HStack(spacing: DeckLayout.keySpacing) {
            // The reaction key's slot: drawn by the room at the layout's frame.
            Color.clear.frame(width: special, height: metrics.keyHeight)
            if verbKeysHidden {
                Color.clear.frame(
                    width: special * 2 + bar + DeckLayout.keySpacing * 2,
                    height: metrics.keyHeight)
            } else {
                Group {
                    DeckKeyCap(
                        ground: ground, width: special, height: metrics.keyHeight,
                        accessibilityName: "Previous clue",
                        action: { onVerb(.previousClue) }
                    ) {
                        verbGlyph("chevron.left")
                    }
                    DeckKeyCap(
                        ground: ground, width: bar, height: metrics.keyHeight,
                        accessibilityName: isAcross ? "Across" : "Down",
                        accessibilityHint: isAcross ? "Switches to Down" : "Switches to Across",
                        action: { onVerb(.direction) }
                    ) {
                        directionFace
                    }
                    DeckKeyCap(
                        ground: ground, width: special, height: metrics.keyHeight,
                        accessibilityName: "Next clue",
                        action: { onVerb(.nextClue) }
                    ) {
                        verbGlyph("chevron.right")
                    }
                }
                .transition(.opacity)
            }
        }
        .animation(reduceMotion ? nil : .crossyChrome, value: verbKeysHidden)
    }

    private func verbGlyph(_ symbol: String) -> some View {
        Image(systemName: symbol)
            .font(.system(size: 17, weight: .semibold))
            .foregroundStyle(Color(rgb: ground.tokens.ink))
    }

    /// The direction bar's face: the axis as an arrow and a word. Achromatic, like all
    /// chrome (DESIGN.md §3).
    private var directionFace: some View {
        HStack(spacing: 7) {
            Image(systemName: isAcross ? "arrow.right" : "arrow.down")
                .font(.system(size: 14, weight: .semibold))
                .frame(width: 16)
            Text(verbatim: isAcross ? "Across" : "Down")
                .font(.system(size: 15, weight: .medium))
        }
        .foregroundStyle(Color(rgb: ground.tokens.ink))
    }

    // MARK: - Letters

    private func keyWidth(_ key: DeckKey, deckWidth: CGFloat) -> CGFloat {
        switch key {
        case .letter: return DeckLayout.keyWidth(deckWidth: deckWidth)
        case .backspace, .rebus: return DeckLayout.specialKeyWidth(deckWidth: deckWidth)
        }
    }

    @ViewBuilder
    private func label(_ key: DeckKey) -> some View {
        switch key {
        case .letter(let character):
            Text(String(character))
                .font(.system(size: 21, weight: Font.Weight(cssAxis: ground.glyphWeight)))
                .foregroundStyle(Color(rgb: ground.tokens.ink))
        case .backspace:
            Image(systemName: "delete.left")
                .font(.system(size: 18, weight: .medium))
                .foregroundStyle(Color(rgb: ground.tokens.ink))
        case .rebus:
            if isRebusActive {
                Image(systemName: "checkmark")
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(Color(rgb: ground.tokens.ink))
            } else {
                // An uppercase label takes a touch of tracking (DESIGN.md §6).
                Text(verbatim: "REBUS")
                    .font(.system(size: 11, weight: .semibold))
                    .tracking(0.8)
                    .foregroundStyle(Color(rgb: ground.tokens.ink))
            }
        }
    }

    private func accessibilityName(_ key: DeckKey) -> String {
        switch key {
        case .letter(let character): return String(character)
        case .backspace: return "Delete"
        case .rebus: return isRebusActive ? "Commit rebus" : "Rebus"
        }
    }
}

// MARK: - One key

/// One deck key: the glass cap, the press pop, the haptic tick and the action, all at
/// touch-down. Shared by letters, the verb keys, the reaction key and the fan's emoji
/// keys, so every key in the deck feels like one instrument.
@MainActor
struct DeckKeyCap<Label: View>: View {
    let ground: GridGround
    let width: CGFloat
    let height: CGFloat
    let accessibilityName: String
    var accessibilityHint: String?
    let action: () -> Void
    @ViewBuilder let label: () -> Label

    @State private var pressed = false

    init(
        ground: GridGround, width: CGFloat, height: CGFloat, accessibilityName: String,
        accessibilityHint: String? = nil, action: @escaping () -> Void,
        @ViewBuilder label: @escaping () -> Label
    ) {
        self.ground = ground
        self.width = width
        self.height = height
        self.accessibilityName = accessibilityName
        self.accessibilityHint = accessibilityHint
        self.action = action
        self.label = label
    }

    var body: some View {
        label()
            .frame(width: width, height: height)
            .contentShape(DeckKeyShape.shape)
            .modifier(KeySurface(ground: ground, pressed: pressed))
            .scaleEffect(pressed ? 0.93 : 1)
            // No-overshoot press pop per the motion grammar (DESIGN.md §7); the
            // response is the SP-i2 constant so sixty presses a minute read.
            .animation(
                .spring(
                    response: Motion.Springs.keyPressResponse,
                    dampingFraction: Motion.Springs.chromeDampingFraction),
                value: pressed
            )
            .gesture(
                DragGesture(minimumDistance: 0)
                    .onChanged { _ in
                        if !pressed {
                            pressed = true
                            KeyHaptics.shared.tick()
                            action()
                        }
                    }
                    .onEnded { _ in pressed = false }
            )
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Text(verbatim: accessibilityName))
            .accessibilityHint(Text(verbatim: accessibilityHint ?? ""))
            .accessibilityAddTraits(.isButton)
            // VoiceOver's double tap never drives a DragGesture: fire the key through
            // its default action instead (design/solve/UX.md, every key).
            .accessibilityAction {
                KeyHaptics.shared.tick()
                action()
            }
    }
}

enum DeckKeyShape {
    static var shape: RoundedRectangle {
        RoundedRectangle(cornerRadius: DeckLayout.keyCornerRadius, style: .continuous)
    }
}

// MARK: - The material

/// Clear interactive glass on iOS 26+; below, the DESIGN.md §4 fallback: the same
/// shape on the system's regular blur material, with a quiet pressed tint standing
/// in for the glass's own touch response. One fallback, both grounds, no second
/// design system.
struct KeySurface: ViewModifier {
    let ground: GridGround
    let pressed: Bool

    private var shape: RoundedRectangle { DeckKeyShape.shape }

    func body(content: Content) -> some View {
        #if os(iOS)
            if #available(iOS 26.0, *) {
                content.glassEffect(.clear.interactive(), in: shape)
            } else {
                fallback(content)
            }
        #else
            fallback(content)
        #endif
    }

    private func fallback(_ content: Content) -> some View {
        content.background(
            shape.fill(.regularMaterial)
                .overlay(
                    shape.fill(
                        Color(rgb: ground.tokens.ink).opacity(pressed ? 0.08 : 0)))
        )
    }
}

// MARK: - Haptics

/// The press tick (DESIGN.md §7: specular pop plus haptic tick per press), fired at
/// touch-down alongside the visual press, the SP-i2 rig's order. Kept prepared so
/// sixty presses a minute never miss. Haptics are CrossyUI's business per the AD-2
/// module table; the macOS test build compiles the no-op.
@MainActor
final class KeyHaptics {
    static let shared = KeyHaptics()

    #if canImport(UIKit)
        private let generator = UIImpactFeedbackGenerator(style: .light)

        func prepare() { generator.prepare() }

        func tick() {
            generator.impactOccurred()
            generator.prepare()
        }
    #else
        func prepare() {}
        func tick() {}
    #endif
}
