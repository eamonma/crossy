// The remote in the endgame's bar (the Transport direction): with a TV paired, the bar the hand
// already holds drives the room's one replay. Nothing new is added to the screen.
//
//   following   the bar's own faces; the speed's slot is the TV's (RoomTVSlot), whose menu holds
//               Watching together and the speed
//   a mover     someone else's move takes the transport for a beat: their puck and a short line.
//               The beat never blocks a press: a tap on it ends it and lands on the face beneath
//   out         the transport divides in two, the reaction fan's grammar: Back to the room (with
//               where the TV is) and Play from here, for everyone
//   out of date one face, Play from here for everyone, with why
//   alone       Watching together is off: the bar's own faces, the TV slot quiet
//
// Every face changes in place on the chrome timing; Reduce Motion fades. Words come from
// copy/endgame.yaml (endgame.remote).

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import SwiftUI

// MARK: - The room's party, for the endgame

private struct RoomPartyKey: EnvironmentKey {
    static let defaultValue: RoomParty? = nil
}

extension EnvironmentValues {
    /// The room's party link and who this member is, set by the composition root on the room's
    /// screen and read by the endgame alone. Nil where no room is wired: the endgame stays alone.
    public var roomParty: RoomParty? {
        get { self[RoomPartyKey.self] }
        set { self[RoomPartyKey.self] = newValue }
    }
}

// MARK: - The transport

/// The bar's transport with a TV paired: the form's own faces, or the remote's.
struct RoomRemoteTransport<Faces: View>: View {
    let remote: RoomFollower
    let ground: GridGround
    let people: EndgamePeople
    let size: CGSize
    let still: Bool
    /// A tap through the mover's beat, in the transport's own space, for the face beneath.
    let pressAt: (CGPoint) -> Void
    @ViewBuilder let faces: () -> Faces

    private var ink: Color { Color(rgb: ground.tokens.ink) }
    private var change: Animation { still ? .easeOut(duration: 0.15) : .crossyChrome }

    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.clear
            switch remote.face {
            case .out:
                RoomOutFaces(remote: remote, ink: ink, size: size)
                    .transition(.opacity)
            case .outOfDate:
                RoomRemoteButton(
                    title: Copy.endgame.remote.playHereSpoken, line: Copy.endgame.remote.outOfDate,
                    spoken: Copy.endgame.remote.playHereSpoken, ink: ink,
                    size: size
                ) { remote.playFromHere() }
                .transition(.opacity)
            case .hidden, .alone, .following:
                faces()
                    .opacity(remote.mover == nil ? 1 : 0)
                    .allowsHitTesting(remote.mover == nil)
                    .accessibilityHidden(remote.mover != nil)
                if let mover = remote.mover {
                    RoomMoverFace(mover: mover, people: people, ground: ground, size: size)
                        .transition(.opacity)
                        .id(mover.serial)
                    // The beat never blocks a press: the tap ends it and lands beneath.
                    Color.clear
                        .frame(width: size.width, height: size.height)
                        .contentShape(Rectangle())
                        .onTapGesture(coordinateSpace: .local) { point in
                            remote.endBeat()
                            pressAt(point)
                        }
                        .accessibilityHidden(true)
                }
            }
        }
        .frame(width: size.width, height: size.height, alignment: .topLeading)
        .foregroundStyle(ink)
        .animation(change, value: remote.face)
        .animation(change, value: remote.mover?.serial)
    }
}

// MARK: - The TV's slot

/// The speed's place in the bar, the TV's while one is paired: its glyph opens the TV's menu,
/// the room's state at its head, then Watching together and, where the form plays, the speed.
struct RoomTVSlot: View {
    let remote: RoomFollower
    let ink: Color
    /// The speed, where the form plays; nil in the list, where nothing plays.
    var speed: EndgameSpeedReading? = nil
    var chooseSpeed: (Double) -> Void = { _ in }

    var body: some View {
        Menu {
            Section {
                Toggle(
                    isOn: Binding(get: { remote.watching }, set: { remote.setWatching($0) })
                ) {
                    Text(verbatim: Copy.endgame.remote.watching)
                }
                if let speed {
                    Picker(selection: Binding(get: { speed.chosen }, set: { chooseSpeed($0) })) {
                        ForEach(EndgameSpeed.steps.reversed(), id: \.self) { s in
                            Text(verbatim: EndgameSpeed.label(s)).tag(s)
                        }
                    } label: {
                        Text(verbatim: Copy.endgame.play.speed)
                        Text(verbatim: EndgameSpeed.label(speed.chosen))
                    }
                    .pickerStyle(.menu)
                }
            } header: {
                Text(verbatim: remote.stateLine)
            }
        } label: {
            RoomTVGlyph(ink: ink, quiet: !remote.watching)
                .frame(minWidth: 44, minHeight: 44)
                .contentShape(Rectangle())
        }
        .accessibilityLabel(Text(verbatim: Copy.endgame.remote.tv))
        .accessibilityValue(Text(verbatim: remote.stateLine))
    }
}

/// The TV, in the bar's control weight; at the quiet register while Watching together is off.
/// The register is in the colour, not an opacity: a Menu's label is drawn again by the system,
/// which keeps a foreground colour and can drop an opacity.
struct RoomTVGlyph: View {
    let ink: Color
    var quiet = false

    var body: some View {
        Image(systemName: "tv")
            .font(.system(size: 17, weight: .semibold))
            .foregroundStyle(ink.opacity(quiet ? EndgameType.quiet : 1))
            .accessibilityHidden(true)
    }
}

// MARK: - A mover's beat

/// Someone else moved the room: their puck and the line, the name giving way before the verb.
struct RoomMoverFace: View {
    let mover: RoomMover
    let people: EndgamePeople
    let ground: GridGround
    let size: CGSize

    var body: some View {
        HStack(spacing: 10) {
            ZStack {
                Circle().fill(Color(rgb: people.color(mover.userId)))
                Text(verbatim: PersonName.initial(of: mover.name))
                    .font(.system(size: 11, weight: .bold))
                    .foregroundStyle(Color(rgb: ground.initialInk(on: people.color(mover.userId))))
            }
            .frame(width: 24, height: 24)
            line
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 16)
        .frame(width: size.width, height: size.height)
        .accessibilityHidden(true)
    }

    /// The line split at the name, so a long name truncates and the verb never does.
    @ViewBuilder private var line: some View {
        let text = mover.line
        if let range = text.range(of: mover.name) {
            HStack(spacing: 0) {
                Text(verbatim: String(text[..<range.lowerBound])).fixedSize()
                Text(verbatim: mover.name).lineLimit(1).truncationMode(.tail)
                Text(verbatim: String(text[range.upperBound...])).fixedSize()
            }
            .font(.system(size: EndgameType.control, weight: .semibold))
        } else {
            Text(verbatim: text)
                .font(.system(size: EndgameType.control, weight: .semibold))
                .lineLimit(1)
                .minimumScaleFactor(0.8)
        }
    }
}

// MARK: - Out

/// Stepped out: the transport divided into the two ways back, each a half of the glass.
struct RoomOutFaces: View {
    let remote: RoomFollower
    let ink: Color
    let size: CGSize

    var body: some View {
        let half = CGSize(width: max(0, (size.width - EndgameDock.keyGap) / 2), height: size.height)
        HStack(spacing: EndgameDock.keyGap) {
            RoomRemoteButton(
                title: Copy.endgame.remote.back,
                line: remote.roomTime.map { Copy.endgame.remote.tvAt(time: $0) } ?? "",
                spoken: Copy.endgame.remote.back, ink: ink, size: half
            ) { remote.back() }
            RoomRemoteButton(
                title: Copy.endgame.remote.playHere, line: Copy.endgame.remote.forEveryone,
                spoken: Copy.endgame.remote.playHereSpoken, ink: ink, size: half
            ) { remote.playFromHere() }
        }
    }
}

/// A face of two lines: what it does, and a quiet line under it.
struct RoomRemoteButton: View {
    let title: String
    let line: String
    let spoken: String
    let ink: Color
    let size: CGSize
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(spacing: 1) {
                Text(verbatim: title)
                    .font(.system(size: EndgameType.control, weight: .semibold))
                if !line.isEmpty {
                    Text(verbatim: line)
                        .font(.system(size: EndgameType.note, weight: .medium))
                        .foregroundStyle(ink.opacity(EndgameType.quiet))
                        .monospacedDigit()
                }
            }
            .lineLimit(1)
            .minimumScaleFactor(0.8)
            .padding(.horizontal, 10)
            .frame(width: size.width, height: size.height)
            .contentShape(Rectangle())
        }
        .buttonStyle(RoomPress())
        .accessibilityLabel(Text(verbatim: spoken))
        .accessibilityValue(Text(verbatim: line))
        .accessibilityShowsLargeContentViewer {
            Text(verbatim: spoken)
        }
    }
}

/// A pressed face's give: the bar's own.
struct RoomPress: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.96 : 1)
            .animation(.spring(response: 0.2, dampingFraction: 1), value: configuration.isPressed)
    }
}

// MARK: - A word up on the TV

/// The line over the bar while a word is up on the room's TV: the shower's puck, and "Sena is
/// showing 17 Across" (or "You're showing 17 Across"). It stands until the word comes down, a
/// small glass capsule floating over the page as the system's own accessories do; a tap opens
/// that word's view on this phone only. It names a word, never a pause.
struct RoomShownLine: View {
    static let height: CGFloat = 40
    /// The clear space between the line and the bar under it.
    static let gap: CGFloat = 10

    let shown: RoomShownWord
    let people: EndgamePeople
    let ground: GridGround
    let open: () -> Void

    private var ink: Color { Color(rgb: ground.tokens.ink) }

    var body: some View {
        Button(action: open) {
            HStack(spacing: 9) {
                ZStack {
                    Circle().fill(Color(rgb: people.color(shown.by)))
                    Image(systemName: "tv.fill")
                        .font(.system(size: 10, weight: .bold))
                        .foregroundStyle(Color(rgb: ground.initialInk(on: people.color(shown.by))))
                }
                .frame(width: 24, height: 24)
                Text(verbatim: shown.line)
                    .font(.system(size: EndgameType.control, weight: .semibold))
                    .lineLimit(1)
                    .truncationMode(.middle)
                Image(systemName: "chevron.right")
                    .font(.system(size: 11, weight: .bold))
                    .foregroundStyle(ink.opacity(EndgameType.quiet))
            }
            .foregroundStyle(ink)
            .padding(.leading, 8)
            .padding(.trailing, 14)
            .frame(height: Self.height)
            .modifier(ChromeGlassSurface(cornerRadius: Self.height / 2))
            .contentShape(Capsule())
        }
        .buttonStyle(RoomPress())
        .accessibilityLabel(Text(verbatim: shown.line))
        .accessibilityHint(Text(verbatim: Copy.endgame.remote.openShown))
        .accessibilityShowsLargeContentViewer {
            Image(systemName: "tv.fill")
            Text(verbatim: shown.line)
        }
    }
}

/// Show on TV, at the top of a word's view, and while that word is up, Show again and Close; under
/// the board at rest on a moment, the same for the word the moment names (EndgameLift). Offered
/// only where the fold would send (RoomFollower.wordControl). Showing is a quiet tinted capsule;
/// a word on the TV turns Close solid ink, on air, so it reads as the TV's and not the view's own
/// x, and Show again sits before it as a quiet round key, its glyph alone (the head's line has
/// room for one worded key beside the pager), to play the word's tries on the TV again.
struct RoomWordTVButton: View {
    let remote: RoomFollower
    let clue: EndgameClue
    let ground: GridGround
    /// The head's quiet type size.
    let size: CGFloat
    /// At the accessibility text sizes the glyph stands alone.
    var compact = false
    /// Name the word on the face: a moment's word, lifted from under the board, where nothing
    /// beside it says which word it is.
    var named = false

    private var ink: Color { Color(rgb: ground.tokens.ink) }

    var body: some View {
        if let control = remote.wordControl(for: clue) {
            HStack(spacing: 6) {
                ForEach(control.keys, id: \.self) { key in
                    face(key)
                }
            }
            .animation(.crossyChrome, value: control)
        }
    }

    private func face(_ key: RoomWordKey) -> some View {
        let label = EndgameSentences.clueName(clue)
        let onAir = key == .close
        let glyphOnly = compact || key == .again
        let symbol: String
        let title: String
        let spoken: String
        switch key {
        case .show:
            symbol = "tv"
            title = named ? Copy.endgame.remote.liftOnTv(label: label) : Copy.endgame.remote.showOnTv
            spoken = Copy.endgame.remote.showOnTvSpoken(label: label)
        case .again:
            symbol = "arrow.counterclockwise"
            title = Copy.remote.word.again
            spoken = Copy.remote.word.againLabel(label: label)
        case .close:
            symbol = "tv.fill"
            title = Copy.endgame.remote.closeOnTv
            spoken = Copy.endgame.remote.closeOnTvSpoken(label: label)
        }
        return Button {
            if key == .close { remote.closeShown() } else { remote.show(clue) }
        } label: {
            HStack(spacing: 6) {
                Image(systemName: symbol)
                    .font(.system(size: min(size, 17) * 0.9, weight: .semibold))
                if !glyphOnly {
                    Text(verbatim: title)
                        .font(.system(size: min(size, 17), weight: .semibold))
                        .lineLimit(1)
                        .fixedSize()
                }
            }
            .foregroundStyle(onAir ? Color(rgb: ground.tokens.canvas) : ink)
            .padding(.horizontal, glyphOnly ? 9 : 12)
            .frame(height: 32)
            .background(Capsule().fill(onAir ? ink : ink.opacity(0.08)))
            .frame(minHeight: StoryMetrics.line)
            .contentShape(Rectangle())
        }
        .buttonStyle(RoomPress())
        .accessibilityLabel(Text(verbatim: spoken))
        .accessibilityShowsLargeContentViewer {
            Image(systemName: symbol)
            Text(verbatim: spoken)
        }
    }
}
