// The bay (design/post-game/ENDGAME-SURFACE.md section 6): the record in the space the keyboard
// left. Its head (play, the clock at the playhead, one line under it, the squares in place) and
// its rows (a word row, a pick row, the end row), drawn here as plain values; the surface owns the
// clock and hands each frame in.
//
// The bay is one piece of the deck's own glass, so the record reads as the instrument the room
// was solved on, turned over. Rows are paper-quiet type on it: the row on the line in full ink,
// the rest muted, and the people's colours only on name dots and letter chips.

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

/// A finished word's letters, each in a small chip washed in its square's owner's colour, the
/// stage's own grammar. A word row names nobody.
struct WordChips: View {
    let word: EndgameRowWord
    let people: EndgamePeople
    let ground: GridGround
    @ScaledMetric(relativeTo: .footnote) private var chip: CGFloat = 19

    var body: some View {
        HStack(spacing: 2) {
            ForEach(Array(word.chips.enumerated()), id: \.offset) { _, c in
                Text(verbatim: c.letter.isEmpty ? " " : c.letter)
                    .font(.system(size: chip * 0.6, weight: .semibold))
                    .lineLimit(1)
                    .minimumScaleFactor(0.4)
                    .frame(minWidth: 7, idealWidth: chip * 0.86, maxWidth: chip * 0.86, minHeight: chip, maxHeight: chip)
                    .background {
                        RoundedRectangle(cornerRadius: 3, style: .continuous)
                            .fill(Color(rgb: ground.board.cell))
                        if let owner = c.owner {
                            RoundedRectangle(cornerRadius: 3, style: .continuous)
                                .fill(Color(rgb: people.color(owner)).opacity(StageModule.washAlpha))
                        }
                    }
            }
        }
        .foregroundStyle(Color(rgb: ground.tokens.ink))
    }
}

/// Where the log's rows and words are drawn, in the log's own space (`LogSpace`), gathered in one
/// layout pass. The record's one gesture reads a tap from these (EndgameTouch); no row carries a
/// button, so no row can swallow a drag.
enum LogSpace {
    static let name = "crossy.endgame.log"

    /// A word's place: its row in the log and its place in the row.
    struct WordKey: Hashable {
        let row: Int
        let word: Int
    }

    struct RowFrames: PreferenceKey {
        static let defaultValue: [Int: CGRect] = [:]
        static func reduce(value: inout [Int: CGRect], nextValue: () -> [Int: CGRect]) {
            value.merge(nextValue()) { $1 }
        }
    }

    struct WordFrames: PreferenceKey {
        static let defaultValue: [WordKey: CGRect] = [:]
        static func reduce(value: inout [WordKey: CGRect], nextValue: () -> [WordKey: CGRect]) {
            value.merge(nextValue()) { $1 }
        }
    }
}

/// One row of the log. Three columns: the time in tabular digits, the content, a trailing space.
/// Drawn only: the record's one gesture reads where a tap landed, and the record's spoken rows
/// (EndgameSpokenRow) stand in for it with a screen reader.
struct LogRowView: View, Equatable {
    /// The row's place in the log, for the frames it reports.
    let index: Int
    let row: EndgameRow
    let inked: Bool
    let people: EndgamePeople
    let ground: GridGround
    /// The time column grows with the text; a time never wraps.
    @ScaledMetric(relativeTo: .footnote) private var timeColumn = BayMetrics.timeColumn

    /// Everything the row draws is compared: a word row's chips take their colours from the
    /// people, so the welcome's roster redraws it.
    nonisolated static func == (a: LogRowView, b: LogRowView) -> Bool {
        a.index == b.index && a.row == b.row && a.inked == b.inked && a.ground == b.ground
            && a.people == b.people
    }

    private var ink: Color { Color(rgb: ground.tokens.ink) }

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 10) {
            Text(verbatim: EndgameSentences.clockDigits(row.t))
                .font(.system(.footnote, weight: .medium).monospacedDigit())
                .lineLimit(1).minimumScaleFactor(0.5).frame(width: timeColumn, alignment: .leading)
                .frame(minHeight: BayMetrics.rowMinimum)
            content
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.trailing, BayMetrics.trailing)
        .frame(minHeight: BayMetrics.rowMinimum)
        .foregroundStyle(ink)
        .opacity(inked ? 1 : BayMetrics.muted)
    }

    private func wordViews(_ words: [EndgameRowWord]) -> some View {
        ForEach(Array(words.enumerated()), id: \.element.clue) { w, word in
            HStack(spacing: 6) {
                Text(
                    verbatim: Copy.solve.clueTag(
                        number: word.clue.number, direction: word.clue.direction.rawValue)
                )
                .font(.system(.caption, weight: .semibold).monospacedDigit())
                .fixedSize()
                WordChips(word: word, people: people, ground: ground)
            }
            .frame(minHeight: BayMetrics.rowMinimum)
            .background {
                GeometryReader { g in
                    Color.clear.preference(
                        key: LogSpace.WordFrames.self,
                        value: [
                            LogSpace.WordKey(row: index, word: w): g.frame(in: .named(LogSpace.name))
                        ])
                }
            }
        }
    }

    @ViewBuilder private var content: some View {
        switch row {
        case .word(_, _, let words):
            // Two words side by side when they fit, one over the other when they do not: a row
            // never runs past the bay.
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 14) { wordViews(words) }
                VStack(alignment: .leading, spacing: 0) { wordViews(words) }
            }
        case .pick(_, let p):
            PickCaption(parts: p.parts, people: people)
                .padding(.vertical, 9)
        case .end:
            Text(verbatim: Copy.endgame.log.finished)
                .font(.system(.body, weight: .medium))
        }
    }
}

/// What the speed control reads: the chosen speed, and whether a finger holds it doubled.
struct EndgameSpeedReading: Equatable {
    let chosen: Double
    let held: Bool
}

/// The speed (section 2.6), in the transport's own type with no chip around it. A tap steps up
/// one, round to 0.5x after 2x; a long press lists the steps. Quiet at 1x, full ink at any other
/// speed or while a finger holds; its slot is as wide as its widest step, so nothing beside it
/// moves. A plain control: Paper (18.5.2) restyles it.
struct EndgameSpeedControl: View {
    let reading: EndgameSpeedReading
    let ink: Color
    let choose: (Double) -> Void

    var body: some View {
        let shown = EndgameSpeed.reading(chosen: reading.chosen, held: reading.held)
        Menu {
            ForEach(EndgameSpeed.steps.reversed(), id: \.self) { s in
                Button {
                    choose(s)
                } label: {
                    if abs(s - reading.chosen) < 1e-9 {
                        Label(EndgameSpeed.label(s), systemImage: "checkmark")
                    } else {
                        Text(verbatim: EndgameSpeed.label(s))
                    }
                }
            }
        } label: {
            ZStack {
                Text(verbatim: EndgameSpeed.widest()).hidden()
                Text(verbatim: EndgameSpeed.label(shown.speed))
                    .foregroundStyle(ink.opacity(shown.quiet ? 0.55 : 1))
                    .contentTransition(.numericText(value: shown.speed))
            }
            .font(.system(size: 15, weight: .semibold).monospacedDigit())
            .lineLimit(1)
            .frame(minWidth: BayMetrics.target, minHeight: BayMetrics.target)
            .contentShape(Rectangle())
            .animation(.snappy(duration: 0.18), value: shown.speed)
        } primaryAction: {
            choose(EndgameSpeed.next(after: reading.chosen))
        }
        .accessibilityLabel(
            Text(verbatim: EndgameSpeed.spoken(chosen: reading.chosen, held: reading.held)))
        .accessibilityShowsLargeContentViewer {
            Text(verbatim: EndgameSpeed.label(shown.speed))
        }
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

/// The line: two short ticks at the log's edges, where the row being read sits. It never moves.
struct LogLine: View {
    let ground: GridGround

    var body: some View {
        HStack {
            Capsule().frame(width: BayMetrics.tick.width, height: BayMetrics.tick.height)
            Spacer()
            Capsule().frame(width: BayMetrics.tick.width, height: BayMetrics.tick.height)
        }
        .foregroundStyle(Color(rgb: ground.tokens.ink).opacity(0.55))
        .allowsHitTesting(false)
        .accessibilityHidden(true)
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
