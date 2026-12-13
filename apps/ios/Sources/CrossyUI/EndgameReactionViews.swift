// The reaction key's homes in the endgame, drawn (EndgameReactions.swift holds the rule, the gate
// and the geometry). One fan model, the room's own, so the room's dismissal seam, the check vote
// card and a change of the five still close it. Each home reports touches through a handle and
// the form that holds it names the square: the grammar stays ReactionFanModel's, the faces keep
// the verb row's (GlyphReplace, the ink coat and the 1.22 lift under the finger), and the fan
// rides the chrome spring. Nothing travels under Reduce Motion: the glass cuts and only the
// faces cross-fade.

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

// MARK: - B, the transport

/// The react segment leading the transport's one piece of glass. Opening it re-divides the glass:
/// the segment keeps its width and turns its face, and the rest divides into the five keys, each
/// a piece moving between its two frames on the chrome spring while the transport's faces leave
/// and the emoji arrive (GlyphReplace). Closed, the five ride fused inside the controls' glass
/// (one GlassEffectContainer), so the transport reads as one surface.
struct EndgameReactTransport<Controls: View>: View {
    let react: EndgameReactHandle
    let ground: GridGround
    let height: CGFloat
    let corner: CGFloat
    let still: Bool
    /// The controls' width until they are measured.
    let controlsEstimate: CGFloat
    @ViewBuilder let controls: () -> Controls

    @State private var measured: CGFloat?
    @State private var keyPressed = false

    private static var space: String { "endgame.reactTransport" }
    private var ink: Color { Color(rgb: ground.tokens.ink) }

    private var layout: EndgameReactTransportLayout {
        EndgameReactTransportLayout(
            controls: measured ?? controlsEstimate, height: height, count: react.emojis.count)
    }

    var body: some View {
        let t = layout
        let open = react.open
        ZStack(alignment: .topLeading) {
            EndgameReactGlassContainer(spacing: t.gap) {
                ZStack(alignment: .topLeading) {
                    Color.clear
                    glass(t.glassFrame(open: open))
                    ForEach(0..<t.count, id: \.self) { index in
                        emojiKey(index, t: t, open: open)
                    }
                }
                .frame(width: t.width, height: height)
            }

            // The transport's own faces, standing still while the glass divides under them.
            controls()
                .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { measured = $0 }
                .modifier(GlyphReplace(shown: !open, reduceMotion: still))
                .allowsHitTesting(!open)
                .accessibilityHidden(open)
                .position(x: t.controlsFrame.midX, y: t.controlsFrame.midY)

            // The seam between the react segment and the rest: the transport's own hairline.
            Rectangle().fill(ink.opacity(0.14)).frame(width: 1, height: 22)
                .position(x: t.segmentFrame(open: false).maxX, y: height / 2)
                .opacity(open ? 0 : 1)
                .accessibilityHidden(true)

            key(t)
                .frame(width: t.segment, height: height)
                .position(x: t.segmentFrame(open: open).midX, y: height / 2)
                // Read first, as it leads the glass.
                .accessibilitySortPriority(1)
        }
        .frame(width: t.width, height: height)
        .coordinateSpace(name: Self.space)
        .animation(still ? nil : .crossyChrome, value: open)
        .accessibilityElement(children: .contain)
    }

    private func glass(_ frame: CGRect) -> some View {
        Color.clear
            .frame(width: frame.width, height: frame.height)
            .modifier(EndgameReactGlass(corner: corner))
            .position(x: frame.midX, y: frame.midY)
            .allowsHitTesting(false)
    }

    private func emojiKey(_ index: Int, t: EndgameReactTransportLayout, open: Bool) -> some View {
        let frame = t.slotFrame(index, open: open)
        let rest = t.slotFrame(index, open: true)
        let radius = min(corner, frame.width / 2)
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

    private func key(_ t: EndgameReactTransportLayout) -> some View {
        EndgameReactFace(open: react.open, still: still)
            .font(.system(size: 20, weight: .medium))
            .foregroundStyle(ink)
            // Optically centred: the glass's rounded end takes room on the leading side.
            .offset(x: 2)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .contentShape(Rectangle())
            .scaleEffect(keyPressed ? 0.93 : 1)
            .animation(
                .spring(
                    response: Motion.Springs.keyPressResponse,
                    dampingFraction: Motion.Springs.chromeDampingFraction),
                value: keyPressed
            )
            .gesture(holdSlide(t))
            .allowsHitTesting(react.isEnabled)
            .modifier(EndgameReactKeyAccess(react: react))
    }

    /// HOLD-SLIDE-RELEASE on the segment: touch-down opens, the finger maps through the open
    /// geometry from the first touch, release fires, stands or cancels.
    private func holdSlide(_ t: EndgameReactTransportLayout) -> some Gesture {
        DragGesture(minimumDistance: 0, coordinateSpace: .named(Self.space))
            .onChanged { value in
                if !keyPressed {
                    keyPressed = true
                    KeyHaptics.shared.tick()
                    react.began()
                }
                react.moved(t.slot(at: value.location))
            }
            .onEnded { value in
                keyPressed = false
                let onKey = t.segmentFrame(open: true).union(t.segmentFrame(open: false))
                    .insetBy(dx: -8, dy: -8).contains(value.location)
                react.ended(t.slot(at: value.location), onKey)
            }
    }
}

// MARK: - B', Story's glass

/// The react segment leading Story's glass at the thumb. Opening it hands the row to the fan:
/// Back and the tape step out and five keys grow in across the space they leave, from the
/// segment's side.
struct EndgameStoryReactDeck<Content: View>: View {
    let react: EndgameReactHandle
    let ground: GridGround
    let bar: CGFloat
    let still: Bool
    @ViewBuilder let content: () -> Content

    @State private var row: CGFloat = 0
    @State private var keyPressed = false

    private static var space: String { "endgame.storyReact" }
    private var ink: Color { Color(rgb: ground.tokens.ink) }
    private var layout: EndgameStoryReactLayout {
        EndgameStoryReactLayout(row: row, bar: bar, count: react.emojis.count)
    }

    var body: some View {
        let open = react.open
        HStack(spacing: EndgameReactionMetrics.storySpacing) {
            key
            content()
                .opacity(open ? 0 : 1)
                .scaleEffect(open && !still ? 0.97 : 1, anchor: .leading)
                .allowsHitTesting(!open)
                .accessibilityHidden(open)
        }
        .overlay(alignment: .topLeading) {
            if open { fan }
        }
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { row = $0 }
        .coordinateSpace(name: Self.space)
        .animation(still ? .easeOut(duration: 0.15) : .crossyChrome, value: open)
    }

    private var fan: some View {
        let d = layout
        return EndgameReactGlassContainer(spacing: d.gap) {
            ZStack(alignment: .topLeading) {
                Color.clear
                ForEach(0..<d.count, id: \.self) { index in
                    let frame = d.slotFrame(index)
                    let lit = react.highlighted == index
                    ZStack {
                        EndgameReactCoat(shape: Capsule(), ground: ground, highlighted: lit, open: true, still: still)
                        EndgameReactEmoji(emoji: react.emojis[index], highlighted: lit, shown: true, still: still)
                    }
                    .frame(width: frame.width, height: frame.height)
                    .modifier(EndgameReactGlass(corner: bar / 2))
                    .contentShape(Capsule())
                    .onTapGesture { react.tap(index) }
                    .allowsHitTesting(react.isEnabled)
                    .accessibilityElement(children: .ignore)
                    .accessibilityAddTraits(.isButton)
                    .accessibilityLabel(Text(verbatim: ClueSpeech.reactWith(react.emojis[index])))
                    .accessibilityAction { react.tap(index) }
                    .position(x: frame.midX, y: frame.midY)
                    .transition(
                        still
                            ? .opacity
                            : .scale(scale: 0.9, anchor: .leading).combined(with: .opacity)
                                .combined(with: .offset(x: -CGFloat(index + 1) * 6)))
                }
            }
            .frame(width: d.row, height: bar)
        }
        .environment(\.colorScheme, ground.isDark ? .dark : .light)
    }

    private var key: some View {
        EndgameReactFace(open: react.open, still: still)
            .font(.system(size: 19, weight: .medium))
            .foregroundStyle(ink)
            .frame(width: EndgameReactionMetrics.segment, height: bar)
            .contentShape(Rectangle())
            .modifier(ChromeGlassSurface(cornerRadius: bar / 2))
            .environment(\.colorScheme, ground.isDark ? .dark : .light)
            .scaleEffect(keyPressed ? 0.93 : 1)
            .animation(
                .spring(
                    response: Motion.Springs.keyPressResponse,
                    dampingFraction: Motion.Springs.chromeDampingFraction),
                value: keyPressed
            )
            .gesture(holdSlide)
            .allowsHitTesting(react.isEnabled)
            .modifier(EndgameReactKeyAccess(react: react))
    }

    private var holdSlide: some Gesture {
        DragGesture(minimumDistance: 0, coordinateSpace: .named(Self.space))
            .onChanged { value in
                if !keyPressed {
                    keyPressed = true
                    KeyHaptics.shared.tick()
                    react.began()
                }
                react.moved(layout.slot(at: value.location))
            }
            .onEnded { value in
                keyPressed = false
                let onKey = layout.segmentFrame.insetBy(dx: -8, dy: -8).contains(value.location)
                react.ended(layout.slot(at: value.location), onKey)
            }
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
