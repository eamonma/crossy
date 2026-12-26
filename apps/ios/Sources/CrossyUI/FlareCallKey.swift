// The call key (design/solve/FLARE.md F1, F3, F5): at the end of the reaction row, past a
// wider gap, a round key whose face is the caller's own puck, their initial on their
// colour, so it reads as "me". It is round where the emoji keys are square, so it never
// reads as a sixth reaction. Holding it fills the disc with your colour from the foot up,
// tracking the hold; at full it calls the room. After a call it rests about 8 seconds: the
// puck goes hollow, a ring of your colour with your initial in it, until it is ready again.
//
// The key only draws and reports: FlareCall decides (the room owns it, with the hold's
// timer), so the hold-slide from the reaction key and a finger on the standing fan's key
// run one grammar. VoiceOver, Switch Control and Voice Control activate it directly (F3).

import CrossyCopy
import CrossyDesign
import SwiftUI

/// What the call key shows: whose it is, and whether a hold or a rest is under way.
public struct FlareCallFace: Equatable, Sendable {
    /// The caller's roster colour, resolved for the ground.
    public let color: CrossyDesign.RGBColor
    public let initial: String
    public let holding: Bool
    public let resting: Bool
    /// Evidence only: the fill held at a fraction (RoomChromeModel.callFillOverride).
    public let fillOverride: Double?

    public init(
        color: CrossyDesign.RGBColor, initial: String, holding: Bool, resting: Bool,
        fillOverride: Double? = nil
    ) {
        self.color = color
        self.initial = initial
        self.holding = holding
        self.resting = resting
        self.fillOverride = fillOverride
    }
}

@MainActor
struct FlareCallKey: View {
    let face: FlareCallFace
    let ground: GridGround
    let size: CGFloat
    let reduceMotion: Bool
    /// A finger came down on the key (the standing fan's touch; the hold-slide reports its own).
    let onDown: () -> Void
    /// That finger lifted.
    let onUp: () -> Void
    /// Assistive activation: calls at once (F3).
    let onActivate: () -> Void

    @State private var fill: CGFloat = 0
    @State private var touching = false

    private var puckDiameter: CGFloat { (size * 0.56).rounded() }

    var body: some View {
        let shownFill = face.fillOverride.map { CGFloat($0) } ?? fill
        ZStack {
            // The hold's fill: your colour rising from the foot of the disc.
            Circle()
                .fill(Color(rgb: face.color).opacity(0.9))
                .mask(alignment: .bottom) {
                    Rectangle().frame(height: size * shownFill)
                }
            puck
                .opacity(face.resting ? 0.55 : 1)
        }
        .frame(width: size, height: size)
        .contentShape(Circle())
        .modifier(CallKeySurface(ground: ground, pressed: touching))
        .scaleEffect(touching ? 0.95 : 1)
        .animation(
            .spring(
                response: Motion.Springs.keyPressResponse,
                dampingFraction: Motion.Springs.chromeDampingFraction),
            value: touching
        )
        .animation(reduceMotion ? nil : .snappy(duration: 0.2), value: face.resting)
        .onChange(of: face.holding) { _, holding in
            if holding {
                withAnimation(.linear(duration: FlareCall.holdSeconds)) { fill = 1 }
            } else {
                withAnimation(.easeOut(duration: 0.15)) { fill = 0 }
            }
        }
        .gesture(
            DragGesture(minimumDistance: 0)
                .onChanged { _ in
                    guard !touching else { return }
                    touching = true
                    KeyHaptics.shared.tick()
                    onDown()
                }
                .onEnded { _ in
                    touching = false
                    onUp()
                }
        )
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: Copy.room.flare.button))
        .accessibilityValue(Text(verbatim: face.resting ? Copy.room.flare.resting : ""))
        .accessibilityAddTraits(.isButton)
        .accessibilityAction { onActivate() }
    }

    /// The caller's puck: their initial on their colour, as their avatar puck shows it. At
    /// rest after a call it goes hollow, so the key reads spent without a word.
    private var puck: some View {
        ZStack {
            if face.resting {
                Circle().strokeBorder(Color(rgb: face.color), lineWidth: 1.5)
            } else {
                Circle().fill(Color(rgb: face.color))
            }
            Text(verbatim: face.initial)
                .font(.system(size: puckDiameter * 0.5, weight: .bold))
                .foregroundStyle(
                    Color(rgb: face.resting ? face.color : ground.initialInk(on: face.color)))
        }
        .frame(width: puckDiameter, height: puckDiameter)
    }
}

/// The deck's key material on a round key: clear glass on iOS 26 (fusing with the row's
/// other glass), the blur fallback below it, paper keys under Reduce Transparency or
/// Increase Contrast (KeyMaterial).
private struct CallKeySurface: ViewModifier {
    let ground: GridGround
    let pressed: Bool

    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
    @Environment(\.colorSchemeContrast) private var colorSchemeContrast

    private var material: KeyMaterial {
        KeyMaterial.resolve(
            reduceTransparency: reduceTransparency,
            increasedContrast: colorSchemeContrast == .increased || ground.increasedContrast,
            glassAvailable: KeySurface.fusesGlass)
    }

    @ViewBuilder
    func body(content: Content) -> some View {
        if material == .paper {
            let tokens = ground.keyPaper
            content.background(
                Circle().fill(Color(rgb: tokens.fill))
                    .overlay(
                        Circle().fill(
                            Color(rgb: ground.tokens.ink).opacity(pressed ? tokens.pressedInk : 0)))
                    .overlay(Circle().strokeBorder(Color(rgb: tokens.rim), lineWidth: 1)))
        } else {
            #if os(iOS)
                if #available(iOS 26.0, *) {
                    content.glassEffect(.clear.interactive(), in: Circle())
                } else {
                    content.background(Circle().fill(.regularMaterial))
                }
            #else
                content.background(Circle().fill(.regularMaterial))
            #endif
        }
    }
}
