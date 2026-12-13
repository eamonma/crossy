// The bay (design/post-game/ENDGAME-SURFACE.md section 3): the list's glass, in the space the
// keyboard left. The play is printed on Paper (EndgamePaper.swift); the list, for Reduce Motion and
// for a person without the keystrokes, keeps the bay until 18.5.5 moves it: its head (the steps,
// the clock, the squares in place) and the picks as a plain list.

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import SwiftUI

/// The bay's measures, in points.
enum BayMetrics {
    static let corner: CGFloat = 30
    static let padding: CGFloat = 16
    static let headHeight: CGFloat = 64
    static let timeColumn: CGFloat = 46
    static let trailing: CGFloat = 14
    static let rowMinimum: CGFloat = 44
    static let playSize: CGFloat = 48
    static let target: CGFloat = 44
    static let tick = CGSize(width: 9, height: 2)
    /// The row on the line is in full ink; the rest are this much of it.
    static let muted = 0.36
}

/// A person's colour on a ground: the roster's identity colour, by the wire colour the room holds
/// and the user id's own hash where the roster has no one. Equal when the roster and the ground
/// are, since every name and colour is read off those two.
struct EndgamePeople: Equatable {
    let members: [EndgameMember]
    let ground: GridGround
    private let names: [String: String]
    private let colors: [String: CrossyDesign.RGBColor]

    init(members: [EndgameMember], ground: GridGround) {
        self.members = members
        self.ground = ground
        var names: [String: String] = [:]
        var colors: [String: CrossyDesign.RGBColor] = [:]
        for m in members {
            let name = m.name.trimmingCharacters(in: .whitespaces)
            if !name.isEmpty { names[m.userId] = name }
            colors[m.userId] = ground.rosterColor(
                GridPresence.rosterColor(wireColor: m.wireColor, userId: m.userId))
        }
        self.names = names
        self.colors = colors
    }

    static func == (a: EndgamePeople, b: EndgamePeople) -> Bool {
        a.members == b.members && a.ground == b.ground
    }

    func name(_ userId: String) -> String? { names[userId] }

    func color(_ userId: String) -> CrossyDesign.RGBColor {
        colors[userId]
            ?? ground.rosterColor(GridPresence.rosterColor(wireColor: "", userId: userId))
    }
}

/// A pick's paragraph as one wrapping run of text, each name beside its colour dot.
struct PickCaption: View {
    let parts: [SentencePart]
    let people: EndgamePeople
    var font: Font = .system(.body, weight: .medium)

    var body: some View {
        parts.reduce(Text(verbatim: "")) { text, part in
            switch part {
            case .text(let t):
                return Text("\(text)\(Text(verbatim: t))")
            case .person(let id, let name):
                let dot = Text(Image(systemName: "circle.fill"))
                    .font(.system(size: 8))
                    .baselineOffset(2)
                    .foregroundStyle(Color(rgb: people.color(id)))
                return Text("\(text)\(dot)\u{2009}\(Text(verbatim: name))")
            }
        }
        .font(font)
        .fixedSize(horizontal: false, vertical: true)
    }
}

/// The log's head: the speed, play, the clock at the playhead, one line under it, the squares in
/// place, and the steps between picks either side of play.
struct BayHead: View {
    let ground: GridGround
    /// Nil in a form with no play (the list): the steps stand alone.
    let playing: Bool?
    let clock: String
    let line: String?
    let placed: String?
    /// Nil in a form with no play.
    var speed: EndgameSpeedReading? = nil
    var onSpeed: (Double) -> Void = { _ in }
    var onPlay: () -> Void = {}
    let onStep: (Int) -> Void
    let onStepHold: (Int, Bool) -> Void

    private var ink: Color { Color(rgb: ground.tokens.ink) }

    var body: some View {
        HStack(spacing: 4) {
            if let speed {
                EndgameSpeedControl(reading: speed, ink: ink, choose: onSpeed)
            }
            stepButton(-1)
            if let playing {
                Button(action: onPlay) {
                    ZStack {
                        Circle().fill(ink)
                        Image(systemName: playing ? "pause.fill" : "play.fill")
                            .font(.system(size: 18, weight: .bold))
                            .foregroundStyle(Color(rgb: ground.board.cell))
                            .offset(x: playing ? 0 : 1.5)
                            .contentTransition(.symbolEffect(.replace))
                    }
                    .frame(width: BayMetrics.playSize, height: BayMetrics.playSize)
                }
                .buttonStyle(PressScale())
                .accessibilityLabel(
                    Text(verbatim: playing ? Copy.endgame.play.pause : Copy.endgame.play.start))
                .keyboardShortcut(.space, modifiers: [])
            }
            stepButton(1)
            VStack(alignment: .leading, spacing: 1) {
                Text(verbatim: clock)
                    .font(.system(.title2, design: .default, weight: .semibold).monospacedDigit())
                    .foregroundStyle(ink)
                if let line {
                    Text(verbatim: line)
                        .font(.system(.footnote, weight: .medium).monospacedDigit())
                        .foregroundStyle(ink.opacity(0.5))
                }
            }
            .padding(.leading, 10)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
            .accessibilityElement(children: .combine)
            Spacer(minLength: 8)
            if let placed {
                Text(verbatim: placed)
                    .font(.system(.subheadline, weight: .medium).monospacedDigit())
                    .foregroundStyle(ink.opacity(0.55))
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
            }
        }
        .frame(minHeight: BayMetrics.headHeight)
    }

    private func stepButton(_ direction: Int) -> some View {
        Image(systemName: direction < 0 ? "chevron.left" : "chevron.right")
            .font(.system(size: 17, weight: .semibold))
            .foregroundStyle(ink.opacity(0.8))
            .frame(width: BayMetrics.target, height: BayMetrics.target)
            .contentShape(Rectangle())
            .onTapGesture { onStep(direction) }
            .onLongPressGesture(
                minimumDuration: EndgameTiming.stepRepeat.first, maximumDistance: 20,
                perform: {},
                onPressingChanged: { pressing in onStepHold(direction, pressing) })
            .accessibilityElement()
            .accessibilityAddTraits(.isButton)
            .accessibilityLabel(
                Text(verbatim: direction < 0 ? Copy.endgame.step.previous : Copy.endgame.step.next))
            .accessibilityAction { onStep(direction) }
    }
}

/// A press that answers under the thumb: a small, quick scale, no overshoot.
struct PressScale: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.92 : 1)
            .animation(
                .spring(response: Motion.Springs.keyPressResponse, dampingFraction: 1),
                value: configuration.isPressed)
    }
}

/// The picks as a plain list (section 3): each pick a time and its sentence, in order, ending with
/// the finished board. Reduce Motion, a person without the keystrokes, and a screen reader's way
/// through all read this.
struct MomentsList: View {
    struct Item: Identifiable, Equatable {
        /// The row it stands for in the log, or the pick's index where there is no log.
        let id: Int
        let t: Double
        let pick: RenderedPick?
    }

    let items: [Item]
    let chosen: Int?
    let people: EndgamePeople
    let ground: GridGround
    let onChoose: (Int) -> Void
    @ScaledMetric(relativeTo: .footnote) private var timeColumn = BayMetrics.timeColumn

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView {
                VStack(alignment: .leading, spacing: 2) {
                    ForEach(items) { item in
                        Button {
                            onChoose(item.id)
                        } label: {
                            HStack(alignment: .firstTextBaseline, spacing: 10) {
                                Text(verbatim: EndgameSentences.clockDigits(item.t))
                                    .font(.system(.footnote, weight: .medium).monospacedDigit())
                                    .lineLimit(1).minimumScaleFactor(0.5).frame(width: timeColumn, alignment: .leading)
                                Group {
                                    if let pick = item.pick {
                                        PickCaption(parts: pick.parts, people: people)
                                    } else {
                                        Text(verbatim: Copy.endgame.log.finished)
                                            .font(.system(.body, weight: .medium))
                                    }
                                }
                                .frame(maxWidth: .infinity, alignment: .leading)
                            }
                            .padding(.vertical, 10)
                            .padding(.trailing, BayMetrics.trailing)
                            .frame(minHeight: BayMetrics.rowMinimum)
                            .contentShape(Rectangle())
                            .foregroundStyle(Color(rgb: ground.tokens.ink))
                            .opacity(chosen == nil || chosen == item.id ? 1 : BayMetrics.muted)
                        }
                        .buttonStyle(.plain)
                        .id(item.id)
                        .accessibilityElement(children: .ignore)
                        .accessibilityLabel(
                            Text(
                                verbatim:
                                    "\(EndgameSentences.clockDigits(item.t)) \(item.pick?.text ?? Copy.endgame.log.finished)"
                            ))
                        .accessibilityAddTraits(chosen == item.id ? [.isButton, .isSelected] : .isButton)
                    }
                }
                .padding(.vertical, 6)
            }
            .scrollIndicators(.hidden)
            .mask {
                LinearGradient(
                    stops: [
                        .init(color: .clear, location: 0), .init(color: .black, location: 0.08),
                        .init(color: .black, location: 0.92), .init(color: .clear, location: 1),
                    ], startPoint: .top, endPoint: .bottom)
            }
            .onChange(of: chosen) { _, next in
                guard let next else { return }
                withAnimation(.crossyChrome) { proxy.scrollTo(next, anchor: .center) }
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel(Text(verbatim: Copy.endgame.moments.name))
    }
}
