// The reaction key's homes in the endgame, drawn (EndgameReactions.swift holds the rule and the
// gate, EndgameDock.swift the bar's geometry). One fan model, the room's own, so the room's
// dismissal seam, the check vote card and a change of the five still close it. Each home reports
// touches through a handle and the form that holds it names the square: the grammar stays
// ReactionFanModel's, the faces keep the verb row's (GlyphReplace, the ink coat and the 1.22 lift
// under the finger), and the fan rides the chrome spring. Nothing travels under Reduce Motion:
// the glass cuts and only the faces cross-fade.

import CrossyCopy
import CrossyDesign
import SwiftUI

/// The room's reaction fan as the endgame takes it: the room's one fan model, whether the key
/// takes a touch (not under the check vote card), the room's cursor as the last-resort target,
/// and the send path, handed an emoji and the square it lands on.
public struct EndgameReactionKey {
    let fan: Binding<ReactionFanModel>
    let isEnabled: Bool
    let cursor: Int
    let send: (_ emoji: String, _ cell: Int) -> Void

    public init(
        fan: Binding<ReactionFanModel>, isEnabled: Bool, cursor: Int,
        send: @escaping (_ emoji: String, _ cell: Int) -> Void
    ) {
        self.fan = fan
        self.isEnabled = isEnabled
        self.cursor = cursor
        self.send = send
    }
}

/// Drives the room's fan for a form: each call is the model call a home's gesture makes, under
/// the fan's animation, firing through the room's send path at the square `target` names at
/// that moment.
@MainActor
struct EndgameReactDriver {
    let key: EndgameReactionKey
    /// Nothing travels (Reduce Motion, the list's form there).
    let still: Bool
    let cols: Int
    let target: () -> Int

    var fan: ReactionFanModel { key.fan.wrappedValue }
    private var animation: Animation? { still ? nil : .crossyChrome }
    private var now: TimeInterval { Date().timeIntervalSinceReferenceDate }

    /// The target square, said: the endgame shows no cursor.
    var landsOn: String { ClueSpeech.reactLandsOn(cell: target(), cols: cols) }

    /// Touch-down on a key or a square: the fan opens with no latency, the hold is the open.
    func began() {
        let opening = !fan.isOpen
        withAnimation(animation) { key.fan.wrappedValue.holdBegan() }
        if opening { announce(landsOn) }
    }

    func moved(_ slot: Int?) {
        guard slot != fan.highlighted else { return }
        key.fan.wrappedValue.holdMoved(over: slot)
    }

    /// The finger lifts: over a key it fires, on the key it stands the fan open (or closes a
    /// standing one), anywhere else it cancels.
    func ended(_ slot: Int?, onKey: Bool) {
        let cell = target()
        var effect = ReactionFanModel.Effect.none
        withAnimation(animation) {
            effect = key.fan.wrappedValue.holdEnded(over: slot, onButton: onKey, at: now)
        }
        if case .fire(let emoji) = effect { key.send(emoji, cell) }
    }

    func tap(_ slot: Int) {
        let cell = target()
        var effect = ReactionFanModel.Effect.none
        withAnimation(animation) { effect = key.fan.wrappedValue.tapEmoji(at: slot) }
        if case .fire(let emoji) = effect { key.send(emoji, cell) }
    }

    /// VoiceOver's activation of the key: the tap fallback, so the five become buttons.
    func toggle() {
        began()
        ended(nil, onKey: true)
    }

    /// A touch elsewhere: a standing fan yields to it, and the touch still lands.
    func tapAway() {
        guard fan.phase == .tapOpen else { return }
        withAnimation(animation) { key.fan.wrappedValue.tapAway() }
    }

    /// Close the fan whatever its phase: a word opened or closed, or another home took it.
    func close() {
        guard fan.isOpen else { return }
        withAnimation(animation) { key.fan.wrappedValue.yield() }
    }

    /// What a home's view needs: the faces, whether the fan stands in this home, and the calls.
    func handle(open: Bool, before: @escaping () -> Void = {}) -> EndgameReactHandle {
        EndgameReactHandle(
            emojis: fan.emojis, highlighted: fan.highlighted, open: open, isEnabled: key.isEnabled,
            landsOn: landsOn,
            began: {
                before()
                began()
            },
            moved: moved, ended: ended, tap: tap,
            toggle: {
                before()
                toggle()
            })
    }
}

/// One home's view of the fan.
struct EndgameReactHandle {
    let emojis: [String]
    let highlighted: Int?
    /// The fan stands in this home.
    let open: Bool
    let isEnabled: Bool
    /// Where a reaction lands, said as the key's hint.
    let landsOn: String
    let began: () -> Void
    let moved: (Int?) -> Void
    let ended: (_ slot: Int?, _ onKey: Bool) -> Void
    let tap: (Int) -> Void
    let toggle: () -> Void
}

// MARK: - The room's bar

/// The endgame's one bar (EndgameDock): the react circle, and the transport's glass beside it.
/// The circle never moves. The transport's faces are the view's (Paper's, Story's or the list's)
/// and change in place in one cross-fade on the chrome timing (EndgameDock.facesChange): no face,
/// play included, slides across the bar. Opening the fan from
/// the circle divides the transport's glass into the five keys: each key rides fused inside the
/// transport's glass while closed (one GlassEffectContainer) and moves to its own place on the
/// chrome spring while the faces leave and the emoji arrive. Under Reduce Motion the glass cuts
/// and only the faces cross-fade.
struct EndgameDockView<Faces: View>: View {
    /// The bar, measured in the room's space.
    let dock: EndgameDock
    /// Nil where no room is wired: the circle's place stays empty.
    let react: EndgameReactHandle?
    let ground: GridGround
    let still: Bool
    /// What the transport holds, for the morph's one animation.
    let faces: EndgameDock.Faces
    /// The transport's glass divided in two (the remote's two ways back, RoomRemote.swift).
    var divided = false
    @ViewBuilder let content: () -> Faces

    @State private var keyPressed = false

    private static var space: String { "endgame.dock" }
    private var ink: Color { Color(rgb: ground.tokens.ink) }

    var body: some View {
        let d = dock.local
        let open = react?.open ?? false
        let count = react?.emojis.count ?? 0
        ZStack(alignment: .topLeading) {
            Color.clear.allowsHitTesting(false)
            // Blending reaches less than the keys' gap: the five fuse while they ride and in
            // transit, and stand apart once divided.
            EndgameReactGlassContainer(spacing: EndgameDock.blend) {
                ZStack(alignment: .topLeading) {
                    Color.clear
                    let whole = d.glass(open: open, count: max(1, count))
                    let split = divided && !open
                    // Divided, the transport's glass is two halves; whole, the second rides fused
                    // inside the first, as the fan's keys do.
                    glass(split ? d.halves.left : whole, hidden: open)
                    glass(split ? d.halves.right : whole, hidden: open || !split)
                    if let react {
                        ForEach(0..<count, id: \.self) { index in
                            emojiKey(index, react: react, d: d, open: open)
                        }
                    }
                }
                .frame(width: d.bar.width, height: d.bar.height)
            }

            // The transport's faces, standing still while the glass divides under them.
            content()
                .frame(width: d.transport.width, height: d.transport.height, alignment: .topLeading)
                .modifier(GlyphReplace(shown: !open, reduceMotion: still))
                .allowsHitTesting(!open)
                .accessibilityHidden(open)
                .offset(x: d.transport.minX, y: d.transport.minY)

            if let react {
                circle(react, d: d)
                    .frame(width: d.react.width, height: d.react.height)
                    .offset(x: d.react.minX, y: d.react.minY)
                    // Read first: the bar reads react, then the transport's controls.
                    .accessibilitySortPriority(1)
            }
        }
        .frame(width: d.bar.width, height: d.bar.height, alignment: .topLeading)
        .coordinateSpace(name: Self.space)
        .animation(still ? nil : .crossyChrome, value: open)
        .animation(still ? nil : .crossyChrome, value: divided)
        .animation(EndgameDock.facesChange(reduceMotion: still).animation, value: faces)
        .environment(\.colorScheme, ground.isDark ? .dark : .light)
        .accessibilityElement(children: .contain)
        .offset(x: dock.bar.minX, y: dock.bar.minY)
    }

    private func glass(_ frame: CGRect, hidden: Bool) -> some View {
        Color.clear
            .frame(width: frame.width, height: frame.height)
            .modifier(EndgameReactGlass(corner: min(dock.corner, frame.width / 2), hidden: hidden))
            .position(x: frame.midX, y: frame.midY)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }

    private func emojiKey(_ index: Int, react: EndgameReactHandle, d: EndgameDock, open: Bool) -> some View {
        let count = react.emojis.count
        let rest = d.slotFrame(index, open: true, count: count)
        // Closed, a key rides fused inside the transport's glass; divided, inside the half
        // nearer its own place, so the whole transport never shows through the gap.
        let halves = d.halves
        let closed = !divided ? d.transport : rest.midX < halves.right.minX ? halves.left : halves.right
        let frame = open ? rest : closed
        let radius = min(d.corner, frame.width / 2)
        let lit = react.highlighted == index && open
        return ZStack {
            EndgameReactCoat(
                shape: RoundedRectangle(cornerRadius: radius, style: .continuous), ground: ground,
                highlighted: lit, open: open, still: still)
            EndgameReactEmoji(emoji: react.emojis[index], highlighted: lit, shown: open, still: still)
                // Under Reduce Motion the glass cuts, so the face stays at its own place.
                .offset(x: still ? rest.midX - frame.midX : 0)
        }
        .frame(width: frame.width, height: frame.height)
        .modifier(EndgameReactGlass(corner: radius, hidden: !open))
        .contentShape(Rectangle())
        .onTapGesture { if open { react.tap(index) } }
        .allowsHitTesting(open && react.isEnabled)
        .accessibilityElement(children: .ignore)
        .accessibilityAddTraits(.isButton)
        .accessibilityLabel(Text(verbatim: ClueSpeech.reactWith(react.emojis[index])))
        .accessibilityAction { react.tap(index) }
        .accessibilityHidden(!open)
        .position(x: frame.midX, y: frame.midY)
    }

    /// The react circle: its own glass, the smile turned to its inverse while the fan stands.
    private func circle(_ react: EndgameReactHandle, d: EndgameDock) -> some View {
        EndgameReactFace(open: react.open, still: still)
            .font(.system(size: 20, weight: .medium))
            .foregroundStyle(ink)
            .frame(width: d.react.width, height: d.react.height)
            .contentShape(Circle())
            .modifier(EndgameReactGlass(corner: d.react.height / 2))
            .scaleEffect(keyPressed ? 0.93 : 1)
            .animation(
                .spring(
                    response: Motion.Springs.keyPressResponse,
                    dampingFraction: Motion.Springs.chromeDampingFraction),
                value: keyPressed
            )
            .gesture(holdSlide(d))
            .allowsHitTesting(react.isEnabled)
            .modifier(EndgameReactKeyAccess(react: react))
    }

    /// HOLD-SLIDE-RELEASE on the circle: touch-down opens, the finger maps through the open
    /// geometry from the first touch, release fires, stands or cancels.
    private func holdSlide(_ d: EndgameDock) -> some Gesture {
        DragGesture(minimumDistance: 0, coordinateSpace: .named(Self.space))
            .onChanged { value in
                guard let react else { return }
                if !keyPressed {
                    keyPressed = true
                    KeyHaptics.shared.tick()
                    react.began()
                }
                react.moved(d.slot(at: value.location, count: react.emojis.count))
            }
            .onEnded { value in
                guard let react else { return }
                keyPressed = false
                let onKey = d.react.insetBy(dx: -8, dy: -8).contains(value.location)
                react.ended(d.slot(at: value.location, count: react.emojis.count), onKey)
            }
    }
}

// MARK: - The bar while a word is up on the TV

/// The room's bar while the open word is up on the TV (RoomFollower.folds,
/// apps/web/src/party/remote/WORD-ON-TV.md): the room's play key alone, one glass circle in the
/// bar's middle (EndgameDock.foldKey), with no react, steps, speed or tape. It plays the room on,
/// which takes the word down, so it always reads as play.
struct EndgameFoldBar: View {
    /// The bar, measured in the room's space.
    let dock: EndgameDock
    let ground: GridGround
    let play: () -> Void

    var body: some View {
        let key = dock.foldKey
        let spoken = Copy.endgame.play.start
        Button(action: play) {
            EndgamePlayGlyph(playing: false)
                .foregroundStyle(Color(rgb: ground.tokens.ink))
                .frame(width: key.width, height: key.height)
                .contentShape(Circle())
                .modifier(EndgameReactGlass(corner: key.height / 2))
        }
        .buttonStyle(RoomPress())
        .accessibilityLabel(Text(verbatim: spoken))
        .accessibilityShowsLargeContentViewer {
            Image(systemName: "play.fill")
            Text(verbatim: spoken)
        }
        .environment(\.colorScheme, ground.isDark ? .dark : .light)
        .frame(width: key.width, height: key.height)
        .offset(x: key.minX, y: key.minY)
    }
}

// MARK: - D, the fan over a pressed square

/// The floating fan over a pressed square: one glass capsule of ReactionFanLayout's slots, drawn
/// in the room's space. Under the hold the board's own gesture owns the finger; a standing fan's
/// keys take taps.
struct EndgameReactCapsule: View {
    let react: EndgameReactHandle
    let ground: GridGround
    let capsule: CGRect
    /// The pressed square, which the capsule grows from.
    let square: CGRect
    let still: Bool

    var body: some View {
        let count = react.emojis.count
        ZStack(alignment: .topLeading) {
            Color.clear
            ForEach(0..<count, id: \.self) { index in
                let frame = EndgameReactionPress.slotFrame(index, count: count)
                let lit = react.highlighted == index
                ZStack {
                    EndgameReactCoat(shape: Circle(), ground: ground, highlighted: lit, open: true, still: still)
                    EndgameReactEmoji(emoji: react.emojis[index], highlighted: lit, shown: true, still: still)
                }
                .frame(width: frame.width, height: frame.height)
                .contentShape(Circle())
                .onTapGesture { react.tap(index) }
                .accessibilityElement(children: .ignore)
                .accessibilityAddTraits(.isButton)
                .accessibilityLabel(Text(verbatim: ClueSpeech.reactWith(react.emojis[index])))
                .accessibilityAction { react.tap(index) }
                .position(x: frame.midX, y: frame.midY)
            }
        }
        .frame(width: capsule.width, height: capsule.height)
        .modifier(EndgameReactGlass(corner: capsule.height / 2))
        .environment(\.colorScheme, ground.isDark ? .dark : .light)
        .allowsHitTesting(react.isEnabled)
        .transition(still ? .opacity : .scale(scale: 0.9, anchor: anchor).combined(with: .opacity))
        .position(x: capsule.midX, y: capsule.midY)
    }

    /// The pressed square's place as a unit point of the capsule.
    private var anchor: UnitPoint {
        UnitPoint(
            x: (square.midX - capsule.minX) / max(capsule.width, 1), y: square.midY < capsule.minY ? 0 : 1)
    }
}

/// The square a reaction will land on, ringed while the fan is open: the answer to where, in a
/// room with no cursor. Said by the key's hint and as the fan opens, so hidden here.
struct EndgameReactRing: View {
    let frame: CGRect
    let ground: GridGround

    var body: some View {
        RoundedRectangle(cornerRadius: EndgameReactionMetrics.ringCorner, style: .continuous)
            .strokeBorder(Color(rgb: ground.tokens.ink), lineWidth: EndgameReactionMetrics.ring)
            .frame(width: frame.width + 2, height: frame.height + 2)
            .position(x: frame.midX, y: frame.midY)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
            .transition(.opacity)
    }
}

// MARK: - Parts

/// The react key's face: the smile, turned to its inverse while the fan stands.
struct EndgameReactFace: View {
    let open: Bool
    let still: Bool

    var body: some View {
        ZStack {
            Image(systemName: "face.smiling")
                .modifier(GlyphReplace(shown: !open, reduceMotion: still))
            Image(systemName: "face.smiling.inverse")
                .modifier(GlyphReplace(shown: open, reduceMotion: still))
        }
    }
}

/// The react key as a screen reader meets it: React, its state, and where a reaction lands. The
/// activation stands the fan open, so the five become buttons.
private struct EndgameReactKeyAccess: ViewModifier {
    let react: EndgameReactHandle

    func body(content: Content) -> some View {
        content
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Text(verbatim: ClueSpeech.reactKey))
            .accessibilityValue(Text(verbatim: ClueSpeech.reactKeyValue(open: react.open)))
            .accessibilityHint(Text(verbatim: react.landsOn))
            .accessibilityAddTraits(.isButton)
            .accessibilityAction { react.toggle() }
            .accessibilityShowsLargeContentViewer {
                Image(systemName: "face.smiling")
                Text(verbatim: ClueSpeech.reactKey)
            }
    }
}

/// One emoji of an open fan: the lift under the finger, the face's replace in and out.
private struct EndgameReactEmoji: View {
    let emoji: String
    let highlighted: Bool
    let shown: Bool
    let still: Bool

    var body: some View {
        Text(verbatim: emoji)
            .font(.system(size: 25))
            .animation(still ? nil : .snappy(duration: 0.18)) {
                $0.scaleEffect(highlighted && !still ? 1.22 : 1)
            }
            .modifier(GlyphReplace(shown: shown, reduceMotion: still))
    }
}

/// The ink coat under a held key, off at once when the fan closes.
private struct EndgameReactCoat<S: Shape>: View {
    let shape: S
    let ground: GridGround
    let highlighted: Bool
    let open: Bool
    let still: Bool

    var body: some View {
        shape.fill(Color(rgb: ground.tokens.ink))
            .animation(open && !still ? .snappy(duration: 0.18) : nil) {
                $0.opacity(highlighted ? 0.10 : 0)
            }
    }
}

/// A piece of the transport's glass: the chrome's own register (regular glass, clear where the
/// chrome is clarified) on iOS 26, the regular material below it. `hidden` drops the material,
/// which cannot fuse, while a piece rides inside another.
private struct EndgameReactGlass: ViewModifier {
    let corner: CGFloat
    var hidden = false
    @Environment(\.chromeClarified) private var clarified

    func body(content: Content) -> some View {
        let shape = RoundedRectangle(cornerRadius: corner, style: .continuous)
        #if os(iOS)
            if #available(iOS 26.0, *) {
                content.glassEffect(clarified ? .clear : .regular, in: shape)
            } else {
                content.background(shape.fill(.regularMaterial).opacity(hidden ? 0 : 1))
            }
        #else
            content.background(shape.fill(.regularMaterial).opacity(hidden ? 0 : 1))
        #endif
    }
}

/// Touching glass fuses (iOS 26), so the pieces divide as one material.
private struct EndgameReactGlassContainer<Content: View>: View {
    let spacing: CGFloat
    @ViewBuilder let content: () -> Content

    var body: some View {
        #if os(iOS)
            if #available(iOS 26.0, *) {
                GlassEffectContainer(spacing: spacing) { content() }
            } else {
                content()
            }
        #else
            content()
        #endif
    }
}

extension GridCamera {
    /// A square's frame in the board viewport's own points, through this camera.
    func frame(of cell: Int, cols: Int) -> CGRect {
        let side = GridModule.unit * scale
        let width = max(1, cols)
        return CGRect(
            x: CGFloat(cell % width) * side + offset.x, y: CGFloat(cell / width) * side + offset.y,
            width: side, height: side)
    }
}

extension EndgameDock.FacesChange {
    /// The change as SwiftUI plays it: the faces' opacity transitions run on it.
    var animation: Animation {
        switch fade {
        case .chrome: return .crossyChrome
        case .plain(let seconds): return .easeOut(duration: seconds)
        }
    }
}
