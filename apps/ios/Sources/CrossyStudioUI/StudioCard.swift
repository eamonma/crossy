// The one card under the grid: everything said in words about the work. Two lines in every step: the
// first names what is in hand, the second holds what can be done with it. What is said takes the place
// of words and never of a button: it stands in the first line, which gives it two short lines of text,
// and leaves with the next press. So nothing is pushed down, covered or taken away.
// The card is the room's clue slot: the same glass, corner and place.

#if os(iOS)
import CrossyCopy
import CrossyStudio
import CrossyStudioAccount
import CrossyStudioDesk
import CrossyUI
import SwiftUI
import UIKit

/// A button on the card: a capsule, filled for the one thing to do next and washed for the rest.
struct StudioCapsule: ButtonStyle {
    var filled = false
    var height: CGFloat = 34
    /// It would only say why not.
    var off = false
    @Environment(\.studioPaint) private var paint
    @Environment(\.isEnabled) private var enabled
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.system(size: 15, weight: .semibold))
            .lineLimit(1)
            .padding(.horizontal, 13)
            .frame(height: height)
            .foregroundStyle(filled ? paint.canvas : paint.ink)
            .background(filled ? paint.ink : paint.ink.opacity(0.08), in: .capsule)
            .opacity(enabled && !off ? (configuration.isPressed ? 0.55 : 1) : 0.35)
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
            .contentShape(Rectangle().inset(by: -5))
    }
}

/// One of the desk's commands as a button. The desk names it and says whether it can run. One that cannot
/// is faint, and a press says why. Nothing is drawn for a command that does not belong where the maker is.
struct StudioDo: View {
    let model: StudioModel
    let id: String
    var filled = false
    var height: CGFloat = 34
    var body: some View {
        if let command = model.desk.commands[id] {
            Button(command.short) { model.run(id) }
                .buttonStyle(StudioCapsule(filled: filled, height: height, off: command.reason != nil))
                .accessibilityLabel(command.title)
                .accessibilityHint(command.reason ?? command.preview ?? "")
                .accessibilityIdentifier(id)
        }
    }
}

struct StudioCard: View {
    @Bindable var model: StudioModel
    let height: CGFloat
    /// On a keyboard, with a third line.
    let tall: Bool
    let onWords: () -> Void
    @Environment(\.studioPaint) private var paint
    @Environment(\.accessibilityReduceMotion) private var still

    /// The card's own air over its first line and under its second: as much as from the card to
    /// the keys, and half that where the card has only its least height.
    private var air: CGFloat { height > 80 ? 9 : 5 }
    /// The first line holds two lines of what is said, at the person's text size as far as the card goes.
    @ScaledMetric(relativeTo: .footnote) private var twoLines: CGFloat = 31
    private var line: CGFloat { max(31, min(twoLines, height - air * 2 - 28)) }
    /// The second line's controls: what the card has left under its first line.
    private var row: CGFloat { min(36, max(28, min(height, 100) - air * 2 - line)) }

    var body: some View {
        let face = self.face
        VStack(alignment: .leading, spacing: 0) {
            content(face)
        }
        .environment(\.studioFirstLine, line)
        .padding(.vertical, air)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
        .studioChromeGlass(cornerRadius: StudioLayout.cardCorner)
        .contentShape(.rect(cornerRadius: StudioLayout.cardCorner))
        .animation(still ? .easeOut(duration: 0.15) : .spring(response: 0.3, dampingFraction: 1), value: face)
        .animation(still ? .easeOut(duration: 0.15) : .spring(response: 0.3, dampingFraction: 1), value: model.said)
        // The lines a keyboard adds come in as the glass grows to hold them.
        .animation(tall ? .easeOut(duration: 0.2).delay(0.14) : .easeOut(duration: 0.1), value: tall)
    }

    // MARK: Which face

    enum Face: Hashable { case holding, asking, working, ended, area, black, fill, theme, clue, review }
    private var face: Face {
        if model.hand != nil { return .holding }
        if model.isAsking { return .asking }
        if model.isBusy { return .working }
        if model.hasEnded, model.step == .fill || model.step == .theme { return .ended }
        switch model.step {
        case .theme: return .theme
        case .fill: return model.isSelecting || model.area.count > 1 ? .area : model.isDrawingBlack ? .black : .fill
        case .clues: return .clue
        case .review: return .review
        }
    }
    @ViewBuilder private func content(_ face: Face) -> some View {
        Group {
            switch face {
            case .holding: holding
            case .asking: asking
            case .working: working
            case .ended: ended
            case .area: area
            case .black: black
            case .fill: fill
            case .theme: StudioThemeCard(model: model, row: row, tall: tall)
            case .clue: StudioClueCard(model: model, row: row, tall: tall)
            case .review: review
            }
        }
        .transition(still ? .opacity : AnyTransition(.blurReplace))
        .id(face)
    }

    // MARK: Lines

    private func title(_ text: String) -> some View {
        Text(text).font(.subheadline.weight(.semibold)).foregroundStyle(paint.ink)
    }
    private func quiet(_ text: String, trouble: Bool = false) -> some View {
        Text(text).font(.subheadline.weight(trouble ? .semibold : .regular)).foregroundStyle(trouble ? paint.trouble : paint.quiet).monospacedDigit()
    }
    private func first(
        @ViewBuilder _ words: @escaping () -> some View, @ViewBuilder keeps: @escaping () -> some View = { EmptyView() }
    ) -> some View {
        StudioFirstLine(model: model, words: words, keeps: keeps)
    }
    private func second(@ViewBuilder _ own: () -> some View) -> some View {
        own().frame(maxWidth: .infinity, minHeight: row, maxHeight: .infinity, alignment: .leading)
    }

    // MARK: Fill

    @ViewBuilder private var fill: some View {
        if let i = model.entryIndex, let e = model.entry {
            let stuck = model.isStuck(i)
            first {
                title(e.name)
                Text(e.pattern).font(.subheadline).tracking(1.2).foregroundStyle(paint.quiet).minimumScaleFactor(0.6)
                    .accessibilityLabel(e.pattern.map { $0 == "?" ? Copy.studioGrid.square.blank : String($0) }.joined(separator: " "))
                Spacer(minLength: 6)
                Button(action: onWords) {
                    HStack(alignment: .firstTextBaseline, spacing: 5) {
                        quiet(note(i, e), trouble: stuck)
                        Image(systemName: "chevron.down").font(.system(size: 11, weight: .bold)).foregroundStyle(stuck ? paint.trouble : paint.quiet)
                    }
                    .contentShape(Rectangle().inset(by: -8))
                }
                .buttonStyle(.plain)
                .accessibilityLabel("\(note(i, e)). \(Copy.studioWords.fill.wordsLabel(entry: e.name))")
                .accessibilityIdentifier("all-words")
            }
            second { StudioWordChips(model: model, row: row, onAll: onWords) }
        } else {
            first { title(Copy.studioPhone.noEntry) }
            second { small(Copy.studioWords.entry.none) }
        }
    }
    /// How many words fit, or what is so of an entry that is filled.
    private func note(_ i: Int, _ e: StudioEntry) -> String {
        if e.locked { return Copy.studioWords.fill.word.locked }
        if e.letters != nil, e.squares.contains(where: model.view.suggested.contains) { return Copy.studioWords.fill.word.suggested }
        if let words = model.desk.words, words.entry == i, let heading = words.heading { return heading }
        return Copy.studioWords.entry.length(count: e.squares.count)
    }
    private func small(_ text: String) -> some View {
        Text(text).font(.footnote).foregroundStyle(paint.quiet).padding(.horizontal, 16)
    }

    // MARK: Black squares, with the key kept on

    private var black: some View {
        let n = model.view.numbers, most = model.view.rules.maxWordCount
        let wrong = model.view.pattern.first
        return Group {
            // Done keeps its place whatever is said, and what is wrong with the pattern is said for as long
            // as it is so.
            first {
                if let wrong {
                    Text(wrong.text).font(.footnote).foregroundStyle(paint.ink).lineLimit(2).minimumScaleFactor(0.85)
                } else {
                    title(Copy.studio.stats.blackSquares)
                    quiet("\(n.blackSquares)")
                }
                Spacer(minLength: 6)
            } keeps: {
                Button(Copy.studioControls.bar.done) { model.run("tool.select") }.buttonStyle(StudioCapsule(filled: true, height: 28))
                    .accessibilityLabel(Copy.studioPhone.black.done).accessibilityIdentifier("black-done")
            }
            second {
                HStack(spacing: 6) {
                    Text(Copy.studio.create.symmetry).font(.footnote).foregroundStyle(paint.quiet)
                    Menu {
                        StudioSymmetryPicker(model: model)
                    } label: {
                        HStack(spacing: 4) {
                            Text(StudioSymmetry.name(model.view.rules.symmetry)).font(.system(size: 15, weight: .semibold))
                            Image(systemName: "chevron.up.chevron.down").font(.system(size: 10, weight: .bold))
                        }
                        .foregroundStyle(paint.ink).frame(minHeight: row).contentShape(.rect)
                    }
                    .accessibilityLabel("\(Copy.studio.create.symmetry), \(StudioSymmetry.name(model.view.rules.symmetry))")
                    Spacer()
                    quiet(most.map { Copy.studioPhone.black.entriesOf(count: n.wordCount, max: $0) } ?? Copy.studioPhone.entries(count: n.wordCount), trouble: most.map { n.wordCount > $0 } ?? false)
                }
                .padding(.horizontal, 16)
            }
        }
    }

    // MARK: Autofill

    private var working: some View {
        let progress = model.desk.autofill?.run?.progress
        let filled = progress?.filled ?? 0, entries = progress?.entries ?? 0
        // Until its last letter is in, a search that has ended says nothing.
        let text = model.standing?.text ?? Copy.studioPhone.arriving
        return Group {
            first { title(text).monospacedDigit().lineLimit(2).minimumScaleFactor(0.8) }
            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    Capsule().fill(paint.ink.opacity(0.1))
                    if entries > 0 {
                        Capsule().fill(paint.gold).frame(width: max(5, geo.size.width * CGFloat(filled) / CGFloat(entries)))
                            .animation(still ? nil : .spring(response: 0.35, dampingFraction: 1), value: filled)
                    } else if !still {
                        // Nothing to count yet: the bar is busy.
                        TimelineView(.animation) { t in
                            let at = t.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 1.4) / 1.4
                            Capsule().fill(paint.gold).frame(width: geo.size.width * 0.28).offset(x: (geo.size.width * 1.28) * at - geo.size.width * 0.28)
                        }
                    }
                }
                .clipShape(.capsule)
                .frame(height: 5)
                .frame(maxHeight: .infinity)
            }
            .padding(.horizontal, 16)
            .frame(minHeight: row, maxHeight: .infinity)
            .accessibilityHidden(true)
        }
    }

    /// How it ended, and everything there is to do about that.
    private var ended: some View {
        let toAccept = model.can("fill.acceptAll"), goesOn = model.desk.commands["autofill.longer"] != nil
        let fixes = model.desk.autofill?.fixes.status ?? .idle
        return Group {
            first {}
            second {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 6) {
                        if toAccept {
                            StudioDo(model: model, id: "fill.acceptAll", filled: true, height: row)
                            StudioDo(model: model, id: "fill.clearAll", height: row)
                        }
                        StudioDo(model: model, id: "autofill.longer", filled: !toAccept, height: row)
                        if fixes != .idle, model.step == .fill {
                            Button(Copy.studioWords.fill.fixes.title, action: onWords).buttonStyle(StudioCapsule(filled: !toAccept && !goesOn, height: row))
                                .accessibilityIdentifier("find-fix")
                        }
                        // In Theme the button at the foot builds another grid.
                        if model.step == .fill { StudioDo(model: model, id: "autofill.grid", height: row) }
                    }
                    .padding(.horizontal, 12)
                }
            }
        }
    }

    private var area: some View {
        let count = model.area.count
        return Group {
            first {
                if count > 1 { title(Copy.studioControls.menu.squares(count: count)) } else {
                    Text(Copy.studioPhone.area.hint).font(.footnote).foregroundStyle(paint.ink).lineLimit(2).minimumScaleFactor(0.85)
                }
                Spacer(minLength: 6)
            } keeps: {
                StudioDo(model: model, id: "select.none", height: 28)
            }
            second {
                HStack(spacing: 6) {
                    StudioDo(model: model, id: "autofill.area", filled: true, height: row)
                    StudioDo(model: model, id: "fill.clearArea", height: row)
                    Menu {
                        StudioMenuRows(model: model, ids: StudioMenus.area)
                    } label: {
                        Image(systemName: "ellipsis").font(.system(size: 15, weight: .semibold)).frame(width: 40, height: row).background(paint.ink.opacity(0.08), in: .capsule)
                    }
                    .foregroundStyle(paint.ink).accessibilityLabel(Copy.studioControls.tools.more)
                }
                .padding(.horizontal, 12)
            }
        }
    }

    // MARK: A theme entry in the hand

    @ViewBuilder private var holding: some View {
        if let hand = model.hand {
            let place = Copy.studioPhone.hand.at(row: hand.to.row + 1, column: hand.to.col + 1)
            // What it costs stands beside its name, before it is put down.
            let name = Text(hand.letters).font(.subheadline.weight(.semibold)).foregroundStyle(paint.ink)
            let says = Text(hand.says.isEmpty ? place : hand.says).font(.footnote).foregroundStyle(hand.says.isEmpty ? paint.quiet : hand.effect.can ? paint.ink : paint.trouble)
            first {
                Text("\(name)  \(says)").lineLimit(2).minimumScaleFactor(0.8).monospacedDigit()
            }
            second {
                HStack(spacing: 6) {
                    StudioDo(model: model, id: "hand.cancel", height: row)
                    StudioDo(model: model, id: "hand.turn", height: row)
                    Spacer(minLength: 0)
                    StudioDo(model: model, id: "hand.place", filled: true, height: row)
                }
                .padding(.horizontal, 12)
            }
        }
    }

    // MARK: A clue that waits for an entry's name

    private var asking: some View {
        Group {
            first { Text(model.standing?.text ?? "").font(.subheadline.weight(.semibold)).foregroundStyle(paint.ink).lineLimit(2).minimumScaleFactor(0.8) }
            second {
                if let asks = model.standing, let way = asks.way {
                    Button(way) {
                        model.press(.way(asks.key))
                        model.writing = true
                    }
                    .buttonStyle(StudioCapsule(height: row)).padding(.horizontal, 12)
                }
            }
        }
    }

    // MARK: Review

    private var review: some View {
        // The minutes since it was published go by.
        TimelineView(.periodic(from: .now, by: 30)) { time in
            let (head, body) = model.standing(time.date)
            VStack(alignment: .leading, spacing: 0) {
                first { title(head) }
                second {
                    Text(body).font(body.count > 44 ? .footnote : .subheadline).foregroundStyle(paint.quiet).lineLimit(2).minimumScaleFactor(0.85)
                        .padding(.horizontal, 16)
                }
            }
        }
    }
}

extension EnvironmentValues {
    /// How tall the card's first line is.
    @Entry fileprivate var studioFirstLine: CGFloat = 31
}

/// The card's first line: its own words, or in their place what is said, with the button beside that. What
/// `keeps` holds is a control, and stays whatever is said.
struct StudioFirstLine<Words: View, Keeps: View>: View {
    let model: StudioModel
    @ViewBuilder let words: () -> Words
    @ViewBuilder let keeps: () -> Keeps
    @Environment(\.studioPaint) private var paint
    @Environment(\.studioFirstLine) private var height
    @Environment(\.accessibilityReduceMotion) private var still
    var body: some View {
        HStack(alignment: .center, spacing: 8) {
            ZStack(alignment: .leading) {
                if let said = model.said {
                    HStack(spacing: 10) {
                        Text(said.text).font(.footnote).foregroundStyle(paint.ink).lineLimit(2).minimumScaleFactor(0.8)
                            .frame(maxWidth: .infinity, alignment: .leading)
                        if let way = said.button {
                            Button(way) { said.run?() }.buttonStyle(StudioCapsule(height: 28)).fixedSize()
                                .accessibilityIdentifier("said-way")
                        }
                    }
                    .transition(still ? .opacity : AnyTransition(.blurReplace))
                    .accessibilityElement(children: .contain)
                } else {
                    HStack(alignment: .firstTextBaseline, spacing: 8, content: words)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .transition(still ? .opacity : AnyTransition(.blurReplace))
                }
            }
            keeps()
        }
        .lineLimit(1)
        .padding(.horizontal, 16)
        .frame(minHeight: height)
        // The controls take what is left, and never a line of this.
        .layoutPriority(1)
    }
}

extension StudioModel {
    /// Where the puzzle stands with the people who solve it: the card's two lines in Review.
    func standing(_ now: Date) -> (String, String) {
        let review = desk.review, words = Copy.studioPublish.self
        let head = review?.heading ?? "", toDo = review?.toDo ?? ""
        let warnings = (review?.list ?? []).filter { $0.kind == .warning && !$0.ignored }.count + (review?.clues == nil ? 0 : 1)
        let fine = warnings == 0 ? Copy.studioPhone.review.fine : Copy.studioPhone.review.warnings(count: warnings)
        let stopped = publishing.stop.map(Self.words)
        switch publishView {
        case .busy(let step):
            let wait = publishing.trouble.map { $0 == .notSignedIn ? words.publish.signInToFinish : words.publish.offline }
            return (step == .saving ? words.publish.saving : words.publish.sending, wait ?? "")
        case .notReady: return (head, toDo)
        case .cannot(let hurdle): return (head, Self.words(hurdle))
        case .unknown: return (head, fine)
        case .ready: return (head, stopped ?? (warnings == 0 ? words.publish.ready : fine))
        case .published(let edition):
            let needsRoom = publishing.room == .none
            return (words.published.title(ago: StudioAgo.words(edition.publishedAt, now)), stopped ?? (needsRoom ? words.published.body : words.publish.ready))
        case .changed(_, let errors): return (words.published.changed, stopped ?? (errors.isEmpty ? Copy.studioPhone.review.changed : toDo))
        case .withdrawn(let edition, let errors):
            return (words.published.withdrawn(ago: StudioAgo.words(edition.withdrawnAt ?? 0, now)), stopped ?? (errors.isEmpty ? words.published.withdrawnBody : toDo))
        }
    }
    static func words(_ stop: PublishStop) -> String {
        let words = Copy.studioPublish.stopped.self
        return switch stop {
        case .hurdle(let hurdle): Self.words(hurdle)
        case .clash: words.clash
        case .movedOn: words.movedOn
        case .notReady: words.notReady
        case .tooOften: words.tooOften
        case .noRoom: words.noRoom
        }
    }
    static func words(_ hurdle: Hurdle) -> String {
        let words = Copy.studioPublish.cannot.self
        return switch hurdle {
        case .signedOut: words.signedOut
        case .notAllowed: words.notAllowed
        case .here: words.here
        case .deleted: words.deleted
        case .offline: words.offline
        case .signInAgain: words.signInAgain
        case .newer: words.newer
        case .refused: words.refused
        }
    }
}
enum StudioAgo {
    /// "2 minutes ago".
    static func words(_ time: Int, _ now: Date = .now) -> String {
        let then = Date(timeIntervalSince1970: Double(time) / 1000)
        guard now.timeIntervalSince(then) >= 60 else { return Copy.studioPhone.justNow }
        let words = RelativeDateTimeFormatter()
        words.unitsStyle = .full
        return words.localizedString(for: then, relativeTo: now)
    }
}

/// The ground under a card that stands over the grid, soft at its upper edge. It is the system's
/// own view and not a drawing: a keyboard's rise is an animation of the system's, which moves the
/// card's glass with the keyboard and leaves a drawing at the end of the move before the card has
/// left. This goes with the card, frame for frame, and comes in as it goes.
struct StudioGround: UIViewRepresentable {
    let color: Color
    let shown: Bool
    func makeUIView(context: Context) -> Ground { Ground() }
    func updateUIView(_ v: Ground, context: Context) {
        v.paint(UIColor(color))
        guard v.shown != shown else { return }
        v.shown = shown
        // It comes in as the card rises, a moment after the keyboard is asked for, and goes
        // as the card comes down.
        UIView.animate(withDuration: shown ? 0.26 : 0.2, delay: shown ? 0.1 : 0, options: [.beginFromCurrentState, .curveEaseOut]) {
            v.alpha = shown ? 1 : 0
        }
    }
    final class Ground: UIView {
        static let edge: CGFloat = 14
        var shown = false
        private let soft = CAGradientLayer()
        private let solid = CALayer()
        override init(frame: CGRect) {
            super.init(frame: frame)
            isUserInteractionEnabled = false
            isAccessibilityElement = false
            alpha = 0
            layer.addSublayer(soft)
            layer.addSublayer(solid)
        }
        required init?(coder: NSCoder) { fatalError() }
        func paint(_ c: UIColor) {
            let c = c.resolvedColor(with: traitCollection)
            soft.colors = [c.withAlphaComponent(0).cgColor, c.cgColor]
            solid.backgroundColor = c.cgColor
        }
        override func layoutSubviews() {
            super.layoutSubviews()
            // The two keep their places in the view; the view is what moves.
            CATransaction.begin()
            CATransaction.setDisableActions(true)
            soft.frame = CGRect(x: 0, y: 0, width: bounds.width, height: Self.edge)
            solid.frame = CGRect(x: 0, y: Self.edge, width: bounds.width, height: max(0, bounds.height - Self.edge))
            CATransaction.commit()
        }
    }
}

// MARK: - Words that fit, on the card

/// The words that fit, where a phone's keyboard keeps its suggestions. A press puts a word in the
/// grid, a press on another puts that one in its place, and a press on the word just put in takes it
/// out again.
struct StudioWordChips: View {
    let model: StudioModel
    let row: CGFloat
    let onAll: () -> Void
    @Environment(\.studioPaint) private var paint
    @Environment(\.accessibilityReduceMotion) private var still
    var body: some View {
        let entry = model.entry, words = model.desk.words
        let isMine = words?.entry == model.entryIndex
        let good = isMine ? (words?.list ?? []).filter { $0.works != .no } : []
        let accepts = model.desk.commands["fill.accept"] != nil
        // What leads the row: a suggested word is kept where it is read, and else the word in the grid, so
        // the row always starts with what is there.
        let lead = Group {
            if accepts {
                StudioDo(model: model, id: "fill.accept", filled: true, height: row).padding(.trailing, 8)
            } else if let letters = entry?.letters {
                here(letters, wasPut: words?.put == letters)
            }
        }
        if good.isEmpty {
            HStack(spacing: 0) {
                lead.fixedSize()
                empty(isMine ? words : nil)
            }
            .padding(.horizontal, 12)
        } else {
            ScrollViewReader { scroll in
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 0) {
                        Color.clear.frame(width: 0, height: 1).id("start")
                        lead
                        ForEach(Array(good.enumerated()), id: \.element.id) { n, word in
                            if n > 0 { Rectangle().fill(paint.ink.opacity(0.12)).frame(width: 1, height: row * 0.5) }
                            chip(word)
                        }
                    }
                    // A shape on the card stands 12 points in, as the card stands from the screen's edge.
                    .padding(.leading, 12).padding(.trailing, 18)
                    .animation(still ? nil : .spring(response: 0.28, dampingFraction: 1), value: entry?.letters)
                }
                .onChange(of: words?.entry) { _, _ in scroll.scrollTo("start", anchor: .leading) }
            }
            .mask {
                // The row runs out softly at the card's ends, as a keyboard's suggestions do.
                LinearGradient(stops: [.init(color: .black, location: 0), .init(color: .black, location: 0.94), .init(color: .clear, location: 1)], startPoint: .leading, endPoint: .trailing)
            }
        }
    }
    /// The word in the grid. Only one that was put in from this row is taken out from here.
    @ViewBuilder private func here(_ letters: String, wasPut: Bool) -> some View {
        let word = face(letters, Color.black.opacity(0.85))
            .background(paint.gold.opacity(0.62), in: .rect(cornerRadius: 10, style: .continuous))
        if wasPut {
            Button { model.press(.word(letters)) } label: { word }.buttonStyle(StudioChipPress())
                .accessibilityLabel("\(letters), \(Copy.studioPhone.words.inGrid)").accessibilityHint(Copy.studioPhone.words.takeOut(word: letters))
                .accessibilityAddTraits(.isSelected)
        } else {
            word.accessibilityLabel("\(letters), \(Copy.studioPhone.words.inGrid)")
        }
    }
    private func face(_ word: String, _ color: Color) -> some View {
        Text(word).font(.system(size: 16, weight: .semibold)).tracking(0.4).foregroundStyle(color)
            .padding(.horizontal, 10).frame(height: row).contentShape(.rect)
    }
    private func chip(_ w: DeskWords.Word) -> some View {
        let works = w.works == .yes
        return Button { model.press(.word(w.word)) } label: { face(w.word, works ? paint.ink : paint.ink.opacity(0.62)) }
            .buttonStyle(StudioChipPress())
            .id(w.word)
            .contextMenu {
                Button(Copy.studioWords.fill.use(word: w.word), systemImage: "square.and.pencil") { model.press(.word(w.word)) }
                Button(Copy.studioWords.fill.exclude(word: w.word), systemImage: "circle.slash", role: .destructive) { model.press(.excludeWord(w.word)) }
            }
            .accessibilityLabel([w.word, Copy.studioWords.fill.score(score: w.score), works ? Copy.studioWords.fill.works : nil, w.note].compactMap(\.self).joined(separator: ", "))
            .accessibilityHint(Copy.studioWords.fill.use(word: w.word))
    }
    @ViewBuilder private func empty(_ words: DeskWords?) -> some View {
        // What the desk says of the empty list, or of why the list is no help.
        let why = words?.none ?? words?.why ?? (model.entry?.letters == nil ? model.trouble : nil)
        if model.trouble != nil, model.entry?.letters == nil {
            Button(Copy.studioWords.fill.findFixes) {
                if model.desk.autofill?.fixes.status == .idle { model.press(.findFixes) }
                onAll()
            }
            .buttonStyle(StudioCapsule(filled: true, height: row)).fixedSize().accessibilityIdentifier("find-fix-strip")
        }
        if model.desk.autofill?.words.status == .failed {
            Button(Copy.studioWords.list.retry) { model.press(.retryWords) }.buttonStyle(StudioCapsule(filled: true, height: row)).fixedSize()
            small(Copy.studioPhone.words.failed)
        } else if let why { small(why) }
    }
    private func small(_ text: String) -> some View {
        Text(text).font(.footnote).foregroundStyle(paint.quiet).lineLimit(2).minimumScaleFactor(0.8).padding(.horizontal, 10)
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}
private struct StudioChipPress: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .opacity(configuration.isPressed ? 0.5 : 1)
            .scaleEffect(configuration.isPressed ? 0.96 : 1)
            .animation(.easeOut(duration: 0.1), value: configuration.isPressed)
    }
}
#endif
