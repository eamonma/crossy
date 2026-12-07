// The key deck (ID-4, hardware-confirmed): clear interactive glass pucks in a
// GlassEffectContainer at the tight spacing SP-i1 verified (wider spacing metaball-
// fuses adjacent keys into wavy rows). Below iOS 26 the glass APIs do not exist, so
// every key renders the DESIGN.md §4 fallback: the same geometry on the system's
// regular blur material, one fallback for all chrome. The deck always sits over solid
// canvas, never over the grid (ID-4).
//
// Home Row (design/solve/UX.md, owner ruling 2026-12-05): four rows. This view draws the
// three letter rows at the system keyboard's height. The fourth, the verb row in the
// space bar's position (the reaction key, previous clue, the direction bar, next clue),
// is drawn by the room's instrument layer beside it (ReactionKeyFan, 17.1b): the
// reaction key keeps its frame in every room state, deck or no deck, and the fan
// re-divides the verb keys' own glass, so the whole row is one view. The room composes
// both into one instrument that arrives and leaves as one object. Heights come from
// the device class (SolveClassMetrics); widths from DeckLayout.
//
// Latency: a press mutates state synchronously at touch-down (DragGesture minimum
// distance 0, first onChanged), the SP-i2 rig's exact path, so press-to-glyph stays
// in the rig's measured class (8 to 11 ms software share to the next frame). The verb
// keys (ReactionKeyFan's pieces) fire the same way. VoiceOver activation fires every key through its default action.
//
// Held Backspace (17.6): the deck reports each key's release as well as its press, so
// the room can run the repeat (KeyRepeat); no other key repeats.

import CrossyCopy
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
    private let onPress: (DeckKey) -> Void
    private let onRelease: (DeckKey) -> Void

    /// `onPress` fires at touch-down; `onRelease` when that finger lifts or the system
    /// cancels the touch (the held Backspace's stop, 17.6).
    public init(
        ground: GridGround, metrics: SolveClassMetrics, isRebusActive: Bool = false,
        onPress: @escaping (DeckKey) -> Void,
        onRelease: @escaping (DeckKey) -> Void = { _ in }
    ) {
        self.ground = ground
        self.metrics = metrics
        self.isRebusActive = isRebusActive
        self.onPress = onPress
        self.onRelease = onRelease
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
        .frame(height: DeckLayout.letterRowsHeight(metrics))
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
                            action: { onPress(key) },
                            release: { onRelease(key) }
                        ) {
                            label(key)
                        }
                    }
                }
                .frame(maxWidth: .infinity)
                // Each row a container, so Switch Control scans rows before keys
                // (design/solve/ACCESSIBILITY.md, the VoiceOver model).
                .accessibilityElement(children: .contain)
            }
        }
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
                // An uppercase label takes a touch of tracking (DESIGN.md §6). The catalog
                // writes the legend in sentence case; the capitals are styling.
                Text(verbatim: Copy.solve.rebus.legend)
                    .textCase(.uppercase)
                    .font(.system(size: 11, weight: .semibold))
                    .tracking(0.8)
                    .foregroundStyle(Color(rgb: ground.tokens.ink))
            }
        }
    }

    private func accessibilityName(_ key: DeckKey) -> String {
        ClueSpeech.deckKeyLabel(key, rebusOpen: isRebusActive)
    }
}

// MARK: - One key

/// One deck key: the glass cap, the press pop, the haptic tick and the action, all at
/// touch-down. The letter rows' key; the verb row's pieces (ReactionKeyFan) follow the
/// same press path and the same material, so every key in the deck feels like one
/// instrument.
@MainActor
struct DeckKeyCap<Label: View>: View {
    let ground: GridGround
    let width: CGFloat
    let height: CGFloat
    let accessibilityName: String
    var accessibilityHint: String?
    let action: () -> Void
    var release: () -> Void = {}
    @ViewBuilder let label: () -> Label

    @State private var pressed = false
    /// True while a finger is on the key. Gesture state resets on a lift AND on a
    /// system cancel (where onEnded never runs), so the release can never be missed.
    @GestureState private var touching = false

    init(
        ground: GridGround, width: CGFloat, height: CGFloat, accessibilityName: String,
        accessibilityHint: String? = nil, action: @escaping () -> Void,
        release: @escaping () -> Void = {},
        @ViewBuilder label: @escaping () -> Label
    ) {
        self.ground = ground
        self.width = width
        self.height = height
        self.accessibilityName = accessibilityName
        self.accessibilityHint = accessibilityHint
        self.action = action
        self.release = release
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
                    .updating($touching) { _, touching, _ in touching = true }
                    .onChanged { _ in
                        if !pressed {
                            pressed = true
                            KeyHaptics.shared.tick()
                            action()
                        }
                    }
                    .onEnded { _ in pressed = false }
            )
            .onChange(of: touching) { _, touching in
                guard !touching else { return }
                pressed = false
                release()
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Text(verbatim: accessibilityName))
            .accessibilityHint(Text(verbatim: accessibilityHint ?? ""))
            // A keyboard key, as the system keyboard's are, so VoiceOver's own typing
            // style applies (standard, or touch typing: slide, lift to type).
            .accessibilityAddTraits(.isKeyboardKey)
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

    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
    @Environment(\.colorSchemeContrast) private var colorSchemeContrast

    private var shape: RoundedRectangle { DeckKeyShape.shape }

    /// Glass, the blur fallback, or paper keys under Reduce Transparency or Increase
    /// Contrast (KeyMaterial, design/solve/ACCESSIBILITY.md A5).
    private var material: KeyMaterial {
        KeyMaterial.resolve(
            reduceTransparency: reduceTransparency,
            increasedContrast: colorSchemeContrast == .increased || ground.increasedContrast,
            glassAvailable: Self.fusesGlass)
    }

    /// Whether keys wear real glass, which a GlassEffectContainer fuses where shapes
    /// meet (iOS 26+); the blur fallback stacks instead.
    static var fusesGlass: Bool {
        #if os(iOS)
            if #available(iOS 26.0, *) { return true }
        #endif
        return false
    }

    @ViewBuilder
    func body(content: Content) -> some View {
        if material == .paper {
            paper(content)
        } else {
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
    }

    /// Paper keys: the ground's key paper, a 1 pt edge, the same quiet ink wash pressed.
    private func paper(_ content: Content) -> some View {
        let tokens = ground.keyPaper
        return content.background(
            shape.fill(Color(rgb: tokens.fill))
                .overlay(
                    shape.fill(
                        Color(rgb: ground.tokens.ink).opacity(pressed ? tokens.pressedInk : 0)))
                .overlay(shape.strokeBorder(Color(rgb: tokens.rim), lineWidth: 1))
        )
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
        /// The held Backspace's step (17.6): the soft style, under the press's light.
        private let repeatGenerator = UIImpactFeedbackGenerator(style: .soft)

        func prepare() {
            generator.prepare()
            repeatGenerator.prepare()
        }

        func tick() {
            generator.impactOccurred()
            generator.prepare()
        }

        func repeatTick() {
            repeatGenerator.impactOccurred(intensity: Self.repeatTickIntensity)
            repeatGenerator.prepare()
        }
    #else
        func prepare() {}
        func tick() {}
        func repeatTick() {}
    #endif

    /// The repeat tick's strength: twelve a second must read as a texture, not a
    /// drum roll. A starting value for the device pass.
    static let repeatTickIntensity: CGFloat = 0.5
}
