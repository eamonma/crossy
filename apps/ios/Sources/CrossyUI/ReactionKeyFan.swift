// The verb row and its fan (design/solve/UX.md, Home Row; owner ruling 2026-12-05,
// superseding the floating button of 2026-07-14). The reaction key sits at the system
// keyboard's emoji-key position and keeps its frame in every room state, deck or no
// deck. Opening it never puts anything over the board or the letters: the verb row
// itself becomes the fan.
//
// The row is ONE piece of the instrument that re-divides itself (17.1b). It is drawn
// here whole (the reaction key, previous, the direction bar, next) as `count` glass
// pieces in one GlassEffectContainer, so the fan is not three keys leaving and five
// arriving: previous and next narrow in place into the outer emoji keys (wider than a
// slot since 17.6), and the bar divides into the middle three, each piece moving between its two frames
// (SolveLayout.verbRowFrames) on the chrome spring while the glyphs replace inside the
// glass (GlyphReplace). Closing reverses the same walk; under Reduce Motion the glass
// cuts and the faces cross-fade where they stand. Hit-testing never waits for the motion:
// the hold-slide maps the finger through SolveLayout.fanSlot, the fan's final geometry,
// from the first touch.
//
// All grammar stays in ReactionFanModel, unchanged: HOLD-SLIDE-RELEASE on the key
// (touch-down opens, the finger's position maps through SolveLayout.fanSlot, release
// fires or cancels, release on the key stands the fan open) and TAP-TAP on the
// standing fan (a tap on an emoji fires, a tap away or ~3 s idle closes). Firing always
// dismisses. The room owns the model, so its one dismissal seam and the check vote
// card's arrival can close the fan.
//
// This view lives in the room's instrument layer, beside the letter rows (SolveScreen):
// every frame is the layout's, in the room's named coordinate space, and the hold-slide
// reads its locations there.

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
    /// The deck stands (an ongoing room, a seated player): previous, the direction bar
    /// and next are drawn in the row. Deck-less states keep the key and its fan only.
    var showsVerbKeys: Bool = false
    var isAcross: Bool = true
    /// Pencil mode (D33): the pencil key wears graphite while it is on.
    var isPencilOn: Bool = false
    var onVerb: (VerbKey) -> Void = { _ in }
    let onFire: (String) -> Void
    /// The call key at the row's end (design/solve/FLARE.md F1): nil when the person has no
    /// button (a spectator, a game no longer ongoing, F2). The room owns the call's grammar
    /// (FlareCall) and its timer; the row only reports touches.
    var call: FlareCallFace? = nil
    /// A finger came down on the call key: the standing fan's touch, or the hold-slide
    /// arriving on it.
    var onCallDown: () -> Void = {}
    /// That finger lifted, or the hold-slide left the key. `fromSlide` says it was the
    /// hold-slide's finger, whose early release only cancels (F3).
    var onCallUp: (_ fromSlide: Bool) -> Void = { _ in }
    /// Assistive activation of the call key (F3).
    var onCallActivate: () -> Void = {}

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var keyPressed = false
    /// The hold-slide's finger rests on the call key.
    @State private var callBySlide = false

    private var fanAnimation: Animation? { reduceMotion ? nil : .crossyChrome }

    var body: some View {
        container {
            ZStack(alignment: .topLeading) {
                Color.clear
                key
                    .frame(width: layout.reactionKey.width, height: layout.reactionKey.height)
                    .position(x: layout.reactionKey.midX, y: layout.reactionKey.midY)
                pieces
                pencil
                callKey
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

    /// One glass container for the whole row on iOS 26+, at the deck's tight spacing
    /// (SP-i1: wider spacing metaball-fuses neighbours), so the pieces divide as one
    /// material. Below 26 each piece wears the §4 blur fallback on its own.
    @ViewBuilder
    private func container<Content: View>(@ViewBuilder _ content: () -> Content) -> some View {
        #if os(iOS)
            if #available(iOS 26.0, *) {
                GlassEffectContainer(spacing: DeckLayout.keySpacing) { content() }
            } else {
                content()
            }
        #else
            content()
        #endif
    }

    // MARK: - The key

    private var key: some View {
        // The open face replaces the resting one with the row's own glyph grammar
        // (GlyphReplace): the outgoing face leaves on the quick spring, the incoming
        // grows in from 0.8, so the two never dissolve through a grey disc for a
        // third of a second (the old cross-fade's mid-frames).
        ZStack {
            Image(systemName: "face.smiling")
                .modifier(GlyphReplace(shown: !fan.isOpen, reduceMotion: reduceMotion))
            Image(systemName: "face.smiling.inverse")
                .modifier(GlyphReplace(shown: fan.isOpen, reduceMotion: reduceMotion))
        }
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
        .accessibilityLabel(Text(verbatim: ClueSpeech.reactKey))
        .accessibilityValue(Text(verbatim: ClueSpeech.reactKeyValue(open: fan.isOpen)))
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
                // The held finger on the call key holds the call (F3); sliding off cancels.
                let onCall = call != nil && fan.phase == .heldOpen
                    && layout.isOnCallKey(value.location)
                if onCall != callBySlide {
                    callBySlide = onCall
                    if onCall { onCallDown() } else { onCallUp(true) }
                }
                let slot = layout.fanSlot(
                    at: value.location, count: fan.emojis.count, withCall: call != nil)
                if slot != fan.highlighted {
                    fan.holdMoved(over: slot)
                }
            }
            .onEnded { value in
                keyPressed = false
                if callBySlide {
                    callBySlide = false
                    onCallUp(true)
                }
                let slot = layout.fanSlot(
                    at: value.location, count: fan.emojis.count, withCall: call != nil)
                var effect = ReactionFanModel.Effect.none
                withAnimation(fanAnimation) {
                    effect = fan.holdEnded(
                        over: slot, onButton: layout.isOnReactionKey(value.location),
                        at: Date().timeIntervalSinceReferenceDate)
                }
                if case .fire(let emoji) = effect { onFire(emoji) }
            }
    }

    // MARK: - The pencil key (D33)

    /// The verb row's trailing key, under backspace. On, it wears the graphite of the
    /// letters it will write, its pencil in the square's paper; off, it is glass like its
    /// neighbours. It steps aside while the fan stands, whose last slot runs over its
    /// place, and returns as the row re-gathers. The key never scales or fades as a
    /// whole: its face leaves from inside the glass (PencilKeyFace).
    @ViewBuilder
    private var pencil: some View {
        // While the fan stands with the call key, the call key takes the pencil's place.
        if showsVerbKeys && !(fan.isOpen && call != nil) {
            let frame = layout.pencilKey
            PencilKey(
                ground: ground, isOn: isPencilOn, steppedAside: fan.isOpen,
                reduceMotion: reduceMotion, size: frame.size,
                onPress: { onVerb(.pencil) }
            )
            .allowsHitTesting(!fan.isOpen)
            .accessibilityHidden(fan.isOpen)
            .position(x: frame.midX, y: frame.midY)
            .transition(.opacity)
        }
    }

    // MARK: - The call key (design/solve/FLARE.md F1)

    /// The round call key at the row's end, standing only while the fan does. It grows in at
    /// its own centre with the row's glyph grammar; under Reduce Motion it fades.
    @ViewBuilder
    private var callKey: some View {
        if fan.isOpen, let call {
            let frame = layout.callKey
            FlareCallKey(
                face: call, ground: ground, size: frame.width, reduceMotion: reduceMotion,
                onDown: onCallDown, onUp: { onCallUp(false) }, onActivate: onCallActivate
            )
            .position(x: frame.midX, y: frame.midY)
            .transition(
                reduceMotion
                    ? .opacity
                    : .scale(scale: 0.8, anchor: centre(of: frame)).combined(with: .opacity))
        }
    }

    // MARK: - The row's pieces

    @ViewBuilder
    private var pieces: some View {
        let count = fan.emojis.count
        let open = fan.isOpen
        let closed = layout.verbRowFrames(fanOpen: false, count: count).pieces
        let slots = layout.verbRowFrames(fanOpen: true, count: count, withCall: call != nil).pieces
        let frames = open ? slots : closed
        ZStack {
            ForEach(0..<count, id: \.self) { index in
                let role = SolveLayout.closedVerbKey(piece: index, count: count)
                if open || showsVerbKeys {
                    piece(
                        index, frame: frames[index], closedFrame: closed[index],
                        openFrame: slots[index], open: open, role: role)
                        // The verb keys leave with the deck (a terminal status, a
                        // seat change) on its quiet crossfade. Deck-less states have
                        // no verb keys to divide: there the fan's keys grow in place
                        // at their own centres (a plain fade under Reduce Motion).
                        .transition(
                            showsVerbKeys || reduceMotion
                                ? .opacity
                                : .scale(scale: 0.9, anchor: centre(of: frames[index]))
                                    .combined(with: .opacity))
                }
            }
        }
        // The row's one spring, whoever changed the fan (a gesture, the idle timer, the
        // room's dismissal seam, a set change). Under Reduce Motion each piece cuts its
        // frame and only the glyphs cross-fade (VerbRowPiece).
        .animation(.crossyChrome, value: open)
    }

    private func piece(
        _ index: Int, frame: CGRect, closedFrame: CGRect, openFrame: CGRect, open: Bool,
        role: VerbKey?
    ) -> some View {
        VerbRowPiece(
            ground: ground,
            frame: frame,
            closedFrame: closedFrame,
            openFrame: openFrame,
            open: open,
            // A rider has no face of its own while closed: it travels inside the bar
            // until the bar divides.
            riding: !open && role == nil,
            highlighted: fan.highlighted == index,
            reduceMotion: reduceMotion,
            verbFace: { verbFace(role) },
            emoji: fan.emojis[index],
            accessibilityName: accessibilityName(role: role, index: index, open: open),
            accessibilityHint: open ? nil : accessibilityHint(role),
            accessibilityValue: !open && role == .direction
                ? ClueSpeech.directionName(isAcross: isAcross) : nil,
            inputLabels: !open && role == .direction ? ClueSpeech.directionKeyInputLabels : [],
            onPress: {
                guard !open, let role else { return }
                onVerb(role)
            },
            onTap: {
                guard open else { return }
                var effect = ReactionFanModel.Effect.none
                withAnimation(fanAnimation) { effect = fan.tapEmoji(at: index) }
                if case .fire(let fired) = effect { onFire(fired) }
            }
        )
    }

    /// A piece's centre as a unit point of the screen-sized space it is positioned in:
    /// a scale transition on a positioned view anchors in that space, so a bare
    /// `.scale` would pull every key toward the screen's centre (the old fan's sweep
    /// over the letter rows).
    private func centre(of frame: CGRect) -> UnitPoint {
        UnitPoint(
            x: frame.midX / max(layout.screen.width, 1),
            y: frame.midY / max(layout.screen.height, 1))
    }

    @ViewBuilder
    private func verbFace(_ role: VerbKey?) -> some View {
        switch role {
        case .previousClue: verbGlyph("chevron.left")
        case .nextClue: verbGlyph("chevron.right")
        case .direction: directionFace
        case .react, .pencil, .none: EmptyView()
        }
    }

    private func verbGlyph(_ symbol: String) -> some View {
        Image(systemName: symbol)
            .font(.system(size: 17, weight: .semibold))
            .foregroundStyle(Color(rgb: ground.tokens.ink))
    }

    /// The direction bar's face: the axis as an arrow and a word. Achromatic, like all
    /// chrome (DESIGN.md §3). Since the pencil key took the bar's width (D33), a narrow
    /// phone's bar may not hold the word: the face then keeps the arrow alone. The word
    /// is measured at its widest (both axes' names stacked, one hidden), so the face
    /// never changes shape between Across and Down on the same phone.
    private var directionFace: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 5) {
                directionArrow
                ZStack {
                    Text(verbatim: ClueSpeech.directionName(isAcross: true)).hidden()
                    Text(verbatim: ClueSpeech.directionName(isAcross: false)).hidden()
                    Text(verbatim: ClueSpeech.directionName(isAcross: isAcross))
                }
                .font(.system(size: 15, weight: .medium))
            }
            .padding(.horizontal, 2)
            directionArrow
        }
        .foregroundStyle(Color(rgb: ground.tokens.ink))
        .frame(width: layout.directionBar.width)
    }

    private var directionArrow: some View {
        Image(systemName: isAcross ? "arrow.right" : "arrow.down")
            .font(.system(size: 14, weight: .semibold))
            .frame(width: 16)
    }

    /// The piece's name (ClueSpeech): the direction key keeps one stable name,
    /// "Direction", with the axis as its value (A7), so Voice Control answers to it.
    private func accessibilityName(role: VerbKey?, index: Int, open: Bool) -> String {
        if open { return ClueSpeech.reactWith(fan.emojis[index]) }
        switch role {
        case .previousClue: return ClueSpeech.previousClueKey
        case .nextClue: return ClueSpeech.nextClueKey
        case .direction: return ClueSpeech.directionKeyLabel
        case .react, .pencil, .none: return ""
        }
    }

    private func accessibilityHint(_ role: VerbKey?) -> String? {
        guard role == .direction else { return nil }
        return ClueSpeech.directionKeyHint(isAcross: isAcross)
    }
}

// MARK: - One piece of the row

/// One glass piece of the verb row: a verb key while the fan is closed, an emoji key
/// while it is open, the same surface throughout so the glass moves instead of
/// swapping. Verb keys fire at touch-down with the deck's tick (DeckKeyCap's path); an
/// emoji key of the standing fan fires on a tap. Under a hold the key's own gesture owns
/// the finger, so a piece only renders the highlight.
@MainActor
private struct VerbRowPiece<VerbFace: View>: View {
    let ground: GridGround
    /// Where the piece is now, and its two resting frames.
    let frame: CGRect
    let closedFrame: CGRect
    let openFrame: CGRect
    let open: Bool
    let riding: Bool
    let highlighted: Bool
    let reduceMotion: Bool
    @ViewBuilder let verbFace: () -> VerbFace
    let emoji: String
    let accessibilityName: String
    let accessibilityHint: String?
    /// The direction key's axis; nil for the other pieces.
    let accessibilityValue: String?
    /// Names Voice Control answers to (the direction key's), empty for the rest.
    let inputLabels: [String]
    let onPress: () -> Void
    let onTap: () -> Void

    @State private var pressed = false

    /// Under Reduce Motion the glass cuts, so a glyph pinned to the piece's centre
    /// would jump (the riders' emoji to the bar's centre on close). There each face
    /// stays at its own resting centre while it fades; with motion it rides the glass.
    private func pinned(to rest: CGRect) -> CGFloat {
        reduceMotion ? rest.midX - frame.midX : 0
    }

    /// A verb face holds its closed centre in every mode (17.6): since the arrows grew
    /// wider than a slot, riding the glass slid each chevron 13 pt inward as it faded
    /// out and back outward as it returned. The offset rides the frame's spring, so the
    /// glyph stands still while the glass narrows and widens under it. The bar's face
    /// is unaffected: its slot shares the bar's centre.
    private var verbFaceOffset: CGFloat { closedFrame.midX - frame.midX }

    /// VoiceOver's activation: an emoji key fires, a verb key acts with the deck's tick.
    private func activate() {
        if open {
            onTap()
        } else {
            KeyHaptics.shared.tick()
            onPress()
        }
    }

    var body: some View {
        ZStack {
            verbFace()
                .offset(x: verbFaceOffset)
                .modifier(GlyphReplace(shown: !open, reduceMotion: reduceMotion))
            // The highlight's curves are scoped to the highlight itself, so they never
            // retime the glyph's place in its moving frame.
            Text(verbatim: emoji)
                .font(.system(size: 25))
                .animation(reduceMotion ? nil : .snappy(duration: 0.18)) {
                    $0.scaleEffect(highlighted && !reduceMotion ? 1.22 : 1)
                }
                .offset(x: pinned(to: openFrame))
                .modifier(GlyphReplace(shown: open, reduceMotion: reduceMotion))
        }
        .frame(width: frame.width, height: frame.height)
        .background(
            DeckKeyShape.shape
                .fill(Color(rgb: ground.tokens.ink))
                // Off at once when the row closes (a fire or a cancel): a fading
                // tint would stretch across the bar as the piece re-gathers into it.
                .animation(reduceMotion || !open ? nil : .snappy(duration: 0.18)) {
                    $0.opacity(highlighted ? 0.10 : 0)
                }
        )
        .contentShape(DeckKeyShape.shape)
        .modifier(KeySurface(ground: ground, pressed: pressed || highlighted))
        // A rider is hidden inside the bar. On iOS 26 its glass stays: the container
        // fuses it with the bar's identical shape, so the bar divides and re-gathers
        // with no inner rectangle fading through it. The blur fallback cannot fuse
        // (three stacked materials would darken the bar), and paper keys would paint
        // over the bar's face, so on both it hides (KeyMaterial.fuses).
        .modifier(RidingPieceVisibility(riding: riding, ground: ground))
        .scaleEffect(pressed && !open ? 0.93 : 1)
        .animation(
            .spring(
                response: Motion.Springs.keyPressResponse,
                dampingFraction: Motion.Springs.chromeDampingFraction),
            value: pressed
        )
        .allowsHitTesting(!riding)
        .gesture(
            DragGesture(minimumDistance: 0)
                .onChanged { _ in
                    guard !pressed else { return }
                    pressed = true
                    if !open {
                        KeyHaptics.shared.tick()
                        onPress()
                    }
                }
                .onEnded { value in
                    pressed = false
                    // A tap, Button-style: the lift must land on the key it began on.
                    let bounds = CGRect(origin: .zero, size: frame.size)
                    if open, bounds.insetBy(dx: -8, dy: -8).contains(value.location) {
                        onTap()
                    }
                }
        )
        // The piece's accessibility is an explicit representation, apart from what it
        // draws: a plain button with the piece's name, value, hint and Voice Control
        // labels, and nothing at all for a rider. A rider is not a key until the bar
        // divides. `.accessibilityHidden(riding)` did not hold here: an in-app dump of
        // the UIKit accessibility tree (the elements VoiceOver reads) still found the
        // two riders as unnamed buttons at the bar's frame (17.10 a3).
        .accessibilityRepresentation {
            if !riding {
                // Sized to the piece: unsized, the representation took the room's whole
                // frame, and touch exploration would land on the wrong key.
                Button(action: activate) { Text(verbatim: accessibilityName) }
                    .frame(width: frame.width, height: frame.height)
                    .accessibilityHint(Text(verbatim: accessibilityHint ?? ""))
                    .accessibilityValue(Text(verbatim: accessibilityValue ?? ""))
                    .accessibilityInputLabels(inputLabels.map { Text(verbatim: $0) })
            }
        }
        .position(x: frame.midX, y: frame.midY)
        // Reduce Motion: the glass cuts to its new division (nothing travels) while
        // GlyphReplace, below this point, still cross-fades the faces on its own spring.
        .transaction { transaction in
            if reduceMotion { transaction.animation = nil }
        }
    }
}

/// One glyph's half of a replace, the row's single glyph grammar (17.1b): the outgoing
/// glyph leaves on the quick spring (the key press's), shrinking to 0.8 as it fades,
/// and the incoming grows in from 0.8 on the chrome spring, so two faces overlap for a
/// few frames at most and never dissolve through each other. Reduce Motion keeps the
/// same timing as a plain cross-fade, no scale. The animation is scoped to the glyph's
/// own scale and opacity: where the glyph sits is the piece's business (its frame's
/// spring, or a cut under Reduce Motion), never this curve's.
struct GlyphReplace: ViewModifier {
    let shown: Bool
    let reduceMotion: Bool

    func body(content: Content) -> some View {
        content.animation(
            shown
                ? .crossyChrome
                : .spring(
                    response: Motion.Springs.keyPressResponse,
                    dampingFraction: Motion.Springs.chromeDampingFraction)
        ) { glyph in
            glyph
                .scaleEffect(shown || reduceMotion ? 1 : 0.8)
                .opacity(shown ? 1 : 0)
        }
    }
}

// MARK: - The pencil key

/// What the pencil key draws (D33), standing or stepped aside under the fan's last
/// slot. The row's GlassEffectContainer renders each glass key with its content and
/// does not honor an opacity applied outside the glass, so the face (the glyph, and the
/// graphite while pencil mode is on) must leave from inside it. Glass itself stays: it
/// fuses with the slot's glass over it, as the pieces riding inside the direction bar
/// do. Paper and the blur fallback do not fuse, and the key is drawn over the row's
/// pieces, so there the whole surface hides.
struct PencilKeyFace: Equatable, Sendable {
    let glyphShown: Bool
    let graphiteOpacity: Double
    let surfaceOpacity: Double

    init(isOn: Bool, fanOpen: Bool, material: KeyMaterial) {
        glyphShown = !fanOpen
        graphiteOpacity = isOn && !fanOpen ? 1 : 0
        surfaceOpacity = fanOpen && !material.fuses ? 0 : 1
    }
}

/// The pencil toggle (D33): a pencil glyph on the deck's glass, pressed at touch-down with
/// the deck's tick. On, the face fills with graphite and the glyph turns to the square's
/// paper, so the key shows the style the next letter takes. VoiceOver reads it as a
/// toggle, on or off.
@MainActor
private struct PencilKey: View {
    let ground: GridGround
    let isOn: Bool
    /// The fan stands over the key's place: its face leaves (PencilKeyFace).
    let steppedAside: Bool
    let reduceMotion: Bool
    let size: CGSize
    let onPress: () -> Void

    @State private var pressed = false
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
    @Environment(\.colorSchemeContrast) private var colorSchemeContrast

    private var face: PencilKeyFace {
        PencilKeyFace(
            isOn: isOn, fanOpen: steppedAside,
            material: KeyMaterial.resolve(
                reduceTransparency: reduceTransparency,
                increasedContrast: colorSchemeContrast == .increased || ground.increasedContrast,
                glassAvailable: KeySurface.fusesGlass))
    }

    var body: some View {
        let face = face
        Image(systemName: "pencil")
            .font(.system(size: 18, weight: .medium))
            .foregroundStyle(Color(rgb: isOn ? ground.board.cell : ground.tokens.ink))
            // The row's glyph grammar, inside the glass, so the glyph leaves in place
            // with the other faces (the emoji grows in where the slot stands).
            .modifier(GlyphReplace(shown: face.glyphShown, reduceMotion: reduceMotion))
            .frame(width: size.width, height: size.height)
            .background(
                DeckKeyShape.shape
                    .fill(Color(rgb: ground.board.graphite))
                    .opacity(face.graphiteOpacity)
            )
            .contentShape(DeckKeyShape.shape)
            .modifier(KeySurface(ground: ground, pressed: pressed))
            .opacity(face.surfaceOpacity)
            .scaleEffect(pressed ? 0.93 : 1)
            .animation(
                .spring(
                    response: Motion.Springs.keyPressResponse,
                    dampingFraction: Motion.Springs.chromeDampingFraction),
                value: pressed
            )
            .animation(.snappy(duration: 0.18), value: isOn)
            .gesture(
                DragGesture(minimumDistance: 0)
                    .onChanged { _ in
                        guard !pressed else { return }
                        pressed = true
                        KeyHaptics.shared.tick()
                        onPress()
                    }
                    .onEnded { _ in pressed = false }
            )
            .accessibilityRepresentation {
                Toggle(
                    isOn: Binding(get: { isOn }, set: { _ in onPress() })
                ) { Text(verbatim: ClueSpeech.pencilKeyLabel) }
                    .accessibilityHint(Text(verbatim: ClueSpeech.pencilKeyHint))
            }
    }
}
