// What stands under the card in Theme, Clues and Review, and the lists that open over the keys:
// theme entries, clues, what is left before publishing, the words that fit.

#if os(iOS)
import CrossyCopy
import CrossyDesign
import CrossyStudioDesk
import CrossyStudioAccount
import CrossyUI
import SwiftUI
import UIKit

extension EnvironmentValues {
    @Entry var studioPaint = StudioPaint(dark: false)
}

// MARK: - A list under the card

/// A step's main button, at the foot of the screen. The list ends over it: under the button there is only
/// the ground.
struct StudioFootButton: View {
    let title: String
    let name: String
    /// What VoiceOver says, when the title alone does not name the thing.
    var spoken: String?
    /// Something else is the thing to do next.
    var quiet = false
    let layout: StudioLayout
    /// The room under the screen for the home indicator. The list goes on down there and the button does not.
    private var under: CGFloat = 0
    let action: () -> Void
    init(
        title: String, name: String, spoken: String? = nil, quiet: Bool = false, layout: StudioLayout,
        action: @escaping () -> Void
    ) {
        self.title = title
        self.name = name
        self.spoken = spoken
        self.quiet = quiet
        self.layout = layout
        self.action = action
    }
    func standing(over under: CGFloat) -> StudioFootButton {
        var button = self
        button.under = under
        return button
    }
    @Environment(\.studioPaint) private var paint
    var body: some View {
        Button(action: action) {
            Text(title).font(.system(size: 16, weight: .semibold)).foregroundStyle(quiet ? paint.ink : paint.canvas)
                .frame(maxWidth: .infinity).frame(height: layout.bottomRow.height)
                .background(quiet ? paint.ink.opacity(0.08) : paint.ink, in: .capsule)
                .contentShape(.capsule)
        }
        .buttonStyle(StudioFootPress())
        .padding(.horizontal, StudioLayout.inset)
        .padding(.top, layout.cardToKeys)
        // Just over the home indicator, and as far from the edge as from the sides where there is none.
        .padding(.bottom, max(StudioLayout.inset, under + 4))
        .accessibilityLabel(spoken ?? title)
        .accessibilityIdentifier(name)
    }
}
private struct StudioFootPress: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .opacity(configuration.isPressed ? 0.7 : 1)
            .scaleEffect(configuration.isPressed ? 0.98 : 1)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
    }
}

extension View {
    /// The system's grouped list on the Studio's ground, to the bottom of the screen. Its first row
    /// starts where Fill's keys start, and rows go up behind the card's glass. They go soft under
    /// the card's upper edge, where its corners turn, so no part of a row shows in the open between
    /// the card and the grid.
    /// A step's button stands on the ground at the list's foot, and the rows go soft as they come
    /// to it. With no button the last row can be scrolled clear of the home indicator, whose room
    /// is `under`.
    func studioList(_ paint: StudioPaint, _ layout: StudioLayout, under: CGFloat, foot: StudioFootButton? = nil) -> some View {
        self
            .listStyle(.insetGrouped)
            .scrollContentBackground(.hidden)
            .contentMargins(.top, layout.listReach + layout.cardToKeys, for: .scrollContent)
            .contentMargins(.top, layout.listReach + 8, for: .scrollIndicators)
            .contentMargins(.bottom, foot == nil ? under + 12 : 0, for: .scrollContent)
            .contentMargins(.horizontal, StudioLayout.inset, for: .scrollContent)
            .listSectionSpacing(14)
            .environment(\.defaultMinListRowHeight, 46)
            .scrollDismissesKeyboard(.interactively)
            .safeAreaInset(edge: .bottom, spacing: 0) {
                if let foot = foot?.standing(over: under) {
                    foot.background(alignment: .bottom) {
                        VStack(spacing: 0) {
                            LinearGradient(colors: [paint.canvas.opacity(0), paint.canvas], startPoint: .top, endPoint: .bottom).frame(height: 18)
                            paint.canvas
                        }
                        .padding(.top, -18).ignoresSafeArea().allowsHitTesting(false)
                    }
                }
            }
            // Whole behind the card's two lines, and gone by its upper edge.
            .mask {
                VStack(spacing: 0) {
                    Color.clear.frame(height: layout.gridToCard)
                    LinearGradient(colors: [.clear, .black], startPoint: .top, endPoint: .bottom).frame(height: StudioLayout.cardCorner)
                    Color.black
                }
            }
    }
}

// MARK: - Theme

/// The card in Theme: the field for the next theme entry. On the keyboard it has a third line,
/// for what would become of the entry being typed.
struct StudioThemeCard: View {
    let model: StudioModel
    let row: CGFloat
    let tall: Bool
    @State private var typed = ""
    @State private var written: DeskWritten?
    @FocusState private var focused: Bool
    @Environment(\.studioPaint) private var paint
    var body: some View {
        let words = Copy.studioWords.theme.self
        let count = model.view.themeEntries.count, away = model.view.left.theme ?? 0
        StudioFirstLine(model: model) {
            Text(Copy.studio.panels.themeEntries.title).font(.subheadline.weight(.semibold)).foregroundStyle(paint.ink)
            Spacer(minLength: 6)
            Text(count == 0 ? Copy.studioPhone.theme.noneYet : away > 0 ? Copy.studioPhone.theme.away(count: away) : Copy.studioPhone.theme.inGrid(count: count))
                .font(.subheadline).foregroundStyle(away > 0 ? paint.goldText : paint.quiet).monospacedDigit()
        } keeps: {}
        HStack(spacing: 8) {
            TextField(words.placeholder, text: $typed)
                .font(.body).textInputAutocapitalization(.never).autocorrectionDisabled().submitLabel(.done).focused($focused)
                .onSubmit(add).accessibilityIdentifier("theme-field").accessibilityLabel(words.field)
            if let written, written.letters > 0 {
                Text(Copy.studioWords.entry.length(count: written.letters)).font(.subheadline).monospacedDigit().foregroundStyle(paint.quiet)
                Button(words.add, action: add).buttonStyle(StudioCapsule(filled: true, height: min(row, 32), off: !written.can))
                    .accessibilityLabel(Copy.studioPhone.theme.add).accessibilityIdentifier("theme-add")
            }
        }
        .padding(.horizontal, 16)
        .frame(maxWidth: .infinity, minHeight: row, maxHeight: .infinity, alignment: .leading)
        .onChange(of: typed) { _, now in written = now.isEmpty ? nil : model.desk.written(now) }
        if tall {
            // What was just refused is on the first line.
            Text(model.said != nil ? "" : written?.says ?? Copy.studioPhone.theme.hint)
                .font(.footnote).foregroundStyle(paint.quiet).lineLimit(1).minimumScaleFactor(0.8)
                .padding(.horizontal, 16).frame(maxHeight: .infinity, alignment: .top)
                .transition(.opacity)
        }
    }
    private func add() {
        if !typed.isEmpty, model.press(.addTheme(typed)).refused == nil {
            typed = ""
            StudioHaptic.word()
        }
        focused = true
    }
}

struct StudioThemeList: View {
    let model: StudioModel
    let layout: StudioLayout
    let foot: CGFloat
    @Environment(\.studioPaint) private var paint
    @Environment(\.dynamicTypeSize) private var type
    var body: some View {
        let entries = model.view.themeEntries
        List {
            if let hand = model.hand {
                // The card cuts what it costs short when there is much of it, or the text is large.
                if type >= .xxxLarge ? !hand.says.isEmpty : hand.letters.count + hand.says.count > 92 { Section { Text(hand.says).foregroundStyle(paint.ink) }.listRowBackground(paint.surface) }
                Section {
                    ForEach(hand.places, id: \.self) { i in
                        let e = model.view.entries[i]
                        Button { place(at: e, hand) } label: {
                            Text(Copy.studioWords.theme.place(entry: e.name)).font(.body).foregroundStyle(paint.ink)
                                .frame(maxWidth: .infinity, alignment: .leading).contentShape(.rect)
                        }
                    }
                    if hand.places.isEmpty { Text(Copy.studioPhone.theme.drag(answer: hand.letters)).font(.subheadline).foregroundStyle(paint.quiet) }
                } footer: {
                    if !hand.places.isEmpty { Text(Copy.studioPhone.theme.orDrag(answer: hand.letters)) }
                }
                .listRowBackground(paint.surface)
            } else {
                Section {
                    ForEach(entries) { row($0) }
                    if entries.isEmpty {
                        Text(Copy.studioPhone.theme.noTheme).font(.subheadline).foregroundStyle(paint.quiet)
                    }
                } footer: {
                    // Once there is a grid, what a new one keeps is worth knowing before the button is pressed.
                    if !entries.isEmpty, !model.view.blocks.isEmpty { Text(Copy.studioWords.theme.buildReplaces) }
                }
                .listRowBackground(paint.surface)
            }
        }
        .studioList(paint, layout, under: foot, foot: button)
    }
    /// It keeps what is the maker's, so it asks nothing.
    private var button: StudioFootButton? {
        if model.isBusy {
            guard let stop = model.desk.commands["autofill.stop"] else { return nil }
            return StudioFootButton(title: Copy.studioPhone.keys.stop, name: "build-stop", spoken: stop.title, layout: layout) { model.run(stop.id) }
        }
        guard model.hand == nil, !model.view.themeEntries.isEmpty, let build = model.desk.commands["autofill.build"] else { return nil }
        let isNext = build.reason == nil && !model.can("fill.acceptAll") && model.view.left.fill > 0
        return StudioFootButton(title: build.title, name: "build", quiet: !isNext, layout: layout) { model.run(build.id) }
    }
    private func place(at entry: StudioEntry, _ hand: DeskHand) {
        if entry.dir != hand.to.dir { model.run("hand.turn") }
        model.press(.hold(row: entry.row, col: entry.col))
        UISelectionFeedbackGenerator().selectionChanged()
    }
    private func row(_ t: DeskPuzzle.ThemeEntry) -> some View {
        let words = Copy.studioWords.theme.self
        let at = t.entry.map { model.view.entries[$0].name }
        let facts = [
            Copy.studioWords.entry.length(count: t.letters.count), t.revealer ? words.revealer : nil,
            at.map { words.inGrid(entry: $0) } ?? (t.tooLong ? words.tooLong : words.notInGrid),
        ]
        return Button { model.press(.lift(t.letters)) } label: {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text(t.written).font(.body.weight(.medium)).foregroundStyle(paint.ink)
                    Text(facts.compactMap(\.self).joined(separator: " · ")).font(.footnote).foregroundStyle(at == nil ? paint.goldText : paint.quiet)
                }
                Spacer()
                Text(at == nil ? Copy.studioControls.hand.placeShort : Copy.studioPhone.theme.move).font(.system(size: 15, weight: .semibold)).foregroundStyle(paint.ink)
                    .padding(.horizontal, 13).frame(height: 32).background(paint.ink.opacity(0.08), in: .capsule)
                    .opacity(t.tooLong ? 0.35 : 1)
            }
            .contentShape(.rect)
        }
        .accessibilityLabel(at == nil ? Copy.studioPhone.theme.placeNamed(answer: t.written) : Copy.studioPhone.theme.moveNamed(answer: t.written))
        .accessibilityValue(facts.compactMap(\.self).joined(separator: ", "))
        .accessibilityIdentifier("theme-\(t.letters)")
        .swipeActions(edge: .trailing) {
            Button(words.removeShort, role: .destructive) { model.press(.removeTheme(t.letters)) }
            Button(t.revealer ? Copy.studioPhone.theme.notRevealer : words.revealer) { model.press(.revealer(t.letters, !t.revealer)) }.tint(.gray)
        }
        .contextMenu {
            Button(t.revealer ? Copy.studioPhone.theme.notRevealer : Copy.studioPhone.theme.makeRevealer(answer: t.letters), systemImage: "star") { model.press(.revealer(t.letters, !t.revealer)) }
            Button(words.remove(answer: t.letters), systemImage: "trash", role: .destructive) { model.press(.removeTheme(t.letters)) }
        }
    }
}

// MARK: - Clues

/// The card in Clues: the entry and its clue. A press on the clue brings the keyboard, the card
/// rides on the keyboard, and Next on the keyboard goes to the next entry without a clue. Nothing
/// stands between the card and the keyboard: what the keyboard's own bar held is on the card, the
/// arrows where they are with no keyboard and the rest on a last line.
struct StudioClueCard: View {
    @Bindable var model: StudioModel
    let row: CGFloat
    let tall: Bool
    @State private var caret = StudioCaret()
    @Environment(\.studioPaint) private var paint
    var body: some View {
        let e = model.entry, clues = model.desk.clues
        let text = clues?.field?.text ?? ""
        let words = Copy.studioClues.self
        StudioFirstLine(model: model) {
            if let e {
                Text(e.name).font(.subheadline.weight(.semibold)).foregroundStyle(paint.ink)
                Text(e.letters ?? e.pattern).font(.subheadline).tracking(1.2).foregroundStyle(paint.quiet).minimumScaleFactor(0.6)
            } else {
                Text(Copy.studioPhone.noEntry).font(.subheadline.weight(.semibold)).foregroundStyle(paint.ink)
            }
        } keeps: {
            // The arrows keep their place with and without the keyboard.
            HStack(spacing: 2) {
                arrow("chevron.left", words.entry.previous, -1)
                arrow("chevron.right", words.entry.next, 1)
            }
            .font(.system(size: 15, weight: .semibold)).foregroundStyle(paint.ink).padding(.trailing, -10)
        }
        HStack(alignment: .top, spacing: 8) {
            Group {
                if let e, let letters = e.letters {
                    StudioClueField(
                        text: text, answer: letters, at: clues?.field?.caret, ink: UIColor(paint.ink), writing: $model.writing, caret: caret,
                        onChange: { model.press(.writeClue($0)) }, onNext: next, onEnd: leave)
                    .opacity(model.writing ? 1 : 0.02)
                    .overlay(alignment: .topLeading) {
                        if !model.writing || text.isEmpty {
                            Text(text.isEmpty ? words.field.placeholder : text).font(.body)
                                .foregroundStyle(text.isEmpty ? paint.quiet : paint.ink).lineLimit(1)
                                .allowsHitTesting(false).accessibilityHidden(true)
                        }
                    }
                } else {
                    Text(e.map { words.entry.notFilled(entry: $0.name) } ?? words.entry.none).font(.subheadline).foregroundStyle(paint.quiet)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            nextEmpty
        }
        .padding(.leading, 16).padding(.trailing, model.writing ? 16 : 12)
        .frame(maxWidth: .infinity, minHeight: row, maxHeight: .infinity, alignment: .leading)
        if tall {
            Group {
                if let i = model.entryIndex, let w = warnings(i).first {
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        Image(systemName: "exclamationmark.triangle").font(.footnote).foregroundStyle(paint.goldText)
                        Text(w.text).font(.footnote).foregroundStyle(paint.ink).lineLimit(1).frame(maxWidth: .infinity, alignment: .leading)
                        Button(Copy.studioWords.problems.ignore) { model.press(.ignoreClueWarning(w.id)) }.font(.footnote.weight(.semibold)).foregroundStyle(paint.goldText)
                            .accessibilityLabel(words.warning.ignore).accessibilityIdentifier("ignore-clue-warning")
                    }
                } else if let offer = e?.offer {
                    Button(Copy.studioPhone.clues.useOffer(answer: offer.letters, clue: offer.text)) { model.press(.useOffer) }
                        .font(.footnote.weight(.medium)).foregroundStyle(paint.goldText).lineLimit(1)
                } else {
                    StudioMeaning(model: model)
                }
            }
            .padding(.horizontal, 16).frame(height: 20, alignment: .leading)
            .transition(.opacity)
            HStack(spacing: 8) {
                Button(words.naming.action) {
                    let at = caret.read()
                    model.writing = false
                    model.press(.nameEntry(caret: at ?? text.utf16.count))
                }
                .buttonStyle(StudioCapsule(height: 30)).accessibilityIdentifier("add-entry-name")
                Spacer(minLength: 0)
                Button { model.writing = false } label: { Image(systemName: "keyboard.chevron.compact.down").frame(width: 22) }
                    .buttonStyle(StudioCapsule(height: 30)).accessibilityLabel(Copy.studioPhone.keys.closeKeyboard).accessibilityIdentifier("close-keyboard")
            }
            .padding(.horizontal, 12).padding(.top, 6)
            .transition(.opacity)
        }
    }
    /// The keyboard went. When that is because there was nothing more to write, the clue is tidied already, and
    /// another press would take back what was just said.
    private func leave() {
        if !model.desk.says.contains(where: { $0.kind == .refusal }) { model.press(.leaveClue) }
    }
    private func arrow(_ image: String, _ name: String, _ by: Int) -> some View {
        Button {
            model.press(.leaveClue)
            model.press(.nextEntry(by: by))
        } label: { Image(systemName: image).frame(width: 36, height: 24).contentShape(Rectangle().inset(by: -8)) }
            .accessibilityLabel(name)
    }
    private func warnings(_ i: Int) -> [DeskClues.Warning] {
        model.desk.clues.flatMap { i < $0.warnings.count ? $0.warnings[i] : nil } ?? []
    }
    /// With the keyboard down, one press from anywhere in the list to the next entry with no
    /// clue, and its keyboard. It is on the card, so it covers no row, and it is not filled:
    /// writing the clue in hand is still the first thing here.
    @ViewBuilder private var nextEmpty: some View {
        let others = model.view.entries.indices.contains { $0 != model.entryIndex && model.view.entries[$0].letters != nil && model.view.entries[$0].clue == nil }
        if !model.writing, others {
            Button(Copy.studioClues.entry.nextWithoutClue) {
                if model.press(.nextClue).refused == nil { model.writing = true }
            }
            // As far from the card's foot as from its side.
            .buttonStyle(StudioCapsule(height: 28))
            .padding(.top, 2)
            .accessibilityIdentifier("next-clue")
        }
    }
    /// The keyboard's Next. With no other clue to write, the card says how far they are.
    private func next() {
        if model.press(.nextClue).refused != nil { model.writing = false }
    }
}

/// Where the caret is, asked for when a button needs it.
@MainActor final class StudioCaret {
    weak var field: UITextView?
    func read() -> Int? { field?.selectedRange.location }
}

/// The system's text view. Return never reaches the text: it means the next clue, so one clue can
/// never run into another.
struct StudioClueField: UIViewRepresentable {
    let text: String, answer: String
    /// Where the caret goes, when the text was just changed from outside the field.
    let at: Int?
    let ink: UIColor
    @Binding var writing: Bool
    let caret: StudioCaret
    let onChange: (String) -> Void
    let onNext: () -> Void
    let onEnd: () -> Void

    func makeCoordinator() -> Hand { Hand(self) }
    func makeUIView(context: Context) -> UITextView {
        let v = UITextView()
        v.delegate = context.coordinator
        v.backgroundColor = .clear
        v.isScrollEnabled = false
        v.textContainerInset = .zero
        v.textContainer.lineFragmentPadding = 0
        v.font = UIFont.preferredFont(forTextStyle: .body)
        v.adjustsFontForContentSizeCategory = true
        v.returnKeyType = .next
        v.accessibilityIdentifier = "clue-field"
        caret.field = v
        return v
    }
    func updateUIView(_ v: UITextView, context: Context) {
        context.coordinator.field = self
        v.textColor = ink
        v.accessibilityLabel = Copy.studioClues.field.label(answer: answer)
        caret.field = v
        // Only another entry's clue, or an undo, replaces what is in the field.
        if v.text != text, v.markedTextRange == nil {
            v.text = text
            if let at, at <= text.utf16.count { v.selectedRange = NSRange(location: at, length: 0) }
            v.invalidateIntrinsicContentSize()
        }
        if writing != v.isFirstResponder {
            DispatchQueue.main.async { [writing] in
                if writing { if v.window != nil { v.becomeFirstResponder() } } else { v.resignFirstResponder() }
            }
        }
    }
    func sizeThatFits(_ size: ProposedViewSize, uiView v: UITextView, context: Context) -> CGSize? {
        let w = size.width ?? 300
        guard w.isFinite, w > 0 else { return nil }
        return CGSize(width: w, height: min(size.height ?? 120, 120, ceil(v.sizeThatFits(CGSize(width: w, height: .greatestFiniteMagnitude)).height)))
    }
    final class Hand: NSObject, UITextViewDelegate {
        var field: StudioClueField
        init(_ field: StudioClueField) { self.field = field }
        func textView(_ v: UITextView, shouldChangeTextIn range: NSRange, replacementText t: String) -> Bool {
            guard t == "\n" else { return true }
            // After the text view is done with this key.
            DispatchQueue.main.async { self.field.onNext() }
            return false
        }
        func textViewDidChange(_ v: UITextView) { field.onChange(v.text.replacingOccurrences(of: "\n", with: " ")) }
        func textViewDidBeginEditing(_ v: UITextView) { if !field.writing { field.writing = true } }
        func textViewDidEndEditing(_ v: UITextView) {
            if field.writing { field.writing = false }
            field.onEnd()
        }
    }
}

/// The first thing the answer means.
struct StudioMeaning: View {
    let model: StudioModel
    @Environment(\.studioPaint) private var paint
    var body: some View {
        let known = model.desk.clues?.definition?.definition
        let line = known?.groups.lazy.flatMap(\.senses).first?.text ?? known?.names.first.map { "\($0.title): \($0.text)" }
        if let line {
            Text(line).font(.footnote).foregroundStyle(paint.quiet).lineLimit(1)
                .accessibilityLabel("\(Copy.studioClues.definition.title). \(line)")
        }
    }
}

/// All the clues, with how each stands, under the card to the bottom of the screen.
struct StudioClueList: View {
    let model: StudioModel
    let layout: StudioLayout
    let foot: CGFloat
    var onWrite: () -> Void = {}
    @Environment(\.studioPaint) private var paint
    var body: some View {
        ScrollViewReader { scroll in
            List {
                ForEach([StudioDir.across, .down], id: \.self) { d in
                    Section(d == .across ? Copy.studioPhone.keys.across : Copy.studioPhone.keys.down) {
                        ForEach(model.view.entries.indices.filter { model.view.entries[$0].dir == d }, id: \.self) { row($0) }
                    }
                }
                Section { StudioSources() }.listRowBackground(paint.surface)
            }
            // No button at the foot. The card has the next one without a clue while the keyboard is
            // down, and the keyboard's Next does the same while it is up.
            .studioList(paint, layout, under: foot)
            .onAppear { if let i = model.entryIndex { scroll.scrollTo(i, anchor: .center) } }
            .onChange(of: model.entryIndex) { _, i in if let i { withAnimation(.snappy) { scroll.scrollTo(i, anchor: .center) } } }
        }
    }
    private func row(_ i: Int) -> some View {
        let e = model.view.entries[i], here = i == model.entryIndex
        let clue = e.clue?.text ?? Copy.studioClues.noClueYet
        let warning = model.desk.clues.flatMap { i < $0.warnings.count ? $0.warnings[i].first : nil }
        return Button {
            model.press(.entry(i))
            if e.letters != nil { onWrite() }
        } label: {
            HStack(alignment: .firstTextBaseline, spacing: 10) {
                Text("\(e.number)").font(.subheadline.weight(.medium)).monospacedDigit().foregroundStyle(paint.quiet).frame(width: 26, alignment: .trailing)
                VStack(alignment: .leading, spacing: 2) {
                    Text(clue).font(.body).foregroundStyle(e.clue == nil ? paint.quiet : paint.ink)
                    Text(e.letters ?? e.pattern).font(.caption.weight(.medium)).tracking(1).foregroundStyle(paint.quiet)
                    if let warning {
                        Label(warning.text, systemImage: "exclamationmark.triangle").font(.caption).foregroundStyle(paint.goldText)
                    }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading).contentShape(.rect)
        }
        .id(i)
        .listRowBackground(here ? paint.gold.opacity(paint.dark ? 0.28 : 0.22) : paint.surface)
        .accessibilityLabel("\(e.name), \(e.letters ?? Copy.studioClues.state.notFilled). \(clue)")
        .accessibilityAddTraits(here ? .isSelected : [])
    }
}

// MARK: - Review

struct StudioReview: View {
    let model: StudioModel
    let layout: StudioLayout
    let foot: CGFloat
    @State private var at: [String: Int] = [:]
    @State private var withdrawing = false
    @State private var showsIgnored = false
    @State private var title = ""
    @State private var byline = ""
    @ScaledMetric(relativeTo: .body) private var name: CGFloat = 52
    @Environment(\.dynamicTypeSize) private var type
    @Environment(\.studioPaint) private var paint
    @Environment(\.studioWays) private var ways
    var body: some View {
        let list = model.desk.review?.list ?? []
        let shown = model.publishView
        let foot = main(shown)
        let words = Copy.studioWords.problems.self
        let warnings = list.filter { $0.kind == .warning }
        let ignored = warnings.filter(\.ignored)
        List {
            // The card cuts its second line short at the largest text sizes.
            let standing = model.standing(.now).1
            if type >= .xxxLarge, !standing.isEmpty { Section { Text(standing).foregroundStyle(paint.ink) }.listRowBackground(paint.surface) }
            if let trouble = model.accountTrouble { account(trouble) }
            rooms(shown, foot?.name)
            Section {
                let setup = Copy.studioControls.setup.self
                field(setup.title, setup.title, Copy.studioPhone.review.titlePrompt, $title, "title-field") { model.press(.title($0)) }
                field(Copy.studioPhone.review.by, setup.byline, setup.bylinePlaceholder, $byline, "byline-field") { model.press(.byline($0)) }
            }
            .listRowBackground(paint.surface)
            section(words.errors, list.filter { $0.kind == .error })
            // The title has its field over this.
            section(words.toFinish, list.filter { $0.kind == .toFinish && $0.about != .review })
            if warnings.count > ignored.count || model.desk.review?.clues != nil {
                Section(words.warnings) {
                    ForEach(warnings.filter { !$0.ignored }) { warning($0) }
                    if let clues = model.desk.review?.clues {
                        Button(action: goToClueWarning) { row(clues, nil, true) }.accessibilityIdentifier("clue-warnings")
                    }
                }
                .listRowBackground(paint.surface)
            }
            if !ignored.isEmpty {
                Section {
                    DisclosureGroup(words.ignored(count: ignored.count), isExpanded: $showsIgnored) {
                        ForEach(ignored) { warning($0) }
                    }
                    .font(.subheadline).foregroundStyle(paint.quiet).tint(paint.quiet)
                }
                .listRowBackground(paint.surface)
            }
            withdraw(shown)
            // What the top bar's menu held, where the whole puzzle is looked over.
            Section(Copy.studio.panels.grid.title) {
                let n = model.view.numbers
                LabeledContent(Copy.studio.list.size(cols: model.view.cols, rows: model.view.rows), value: Copy.studioPhone.entries(count: n.wordCount))
                LabeledContent(Copy.studio.stats.blackSquares, value: "\(n.blackSquares)")
                StudioSymmetryPicker(model: model).accessibilityIdentifier("symmetry")
            }
            .listRowBackground(paint.surface)
            Section(Copy.studioControls.short.autofill) {
                StudioScorePicker(model: model)
                StudioExcludedWords(model: model) {
                    LabeledContent(Copy.studioPhone.words.excluded, value: "\(model.view.excluded.count)")
                }
            }
            .listRowBackground(paint.surface)
        }
        .studioList(paint, layout, under: self.foot, foot: foot)
        .alert(Copy.studioPublish.withdraw.title, isPresented: $withdrawing) {
            Button(Copy.studioPublish.withdraw.confirm, role: .destructive) { Task { await model.publishing.withdraw() } }
            Button(Copy.studioPublish.withdraw.cancel, role: .cancel) {}
        } message: { Text(Copy.studioPublish.withdraw.body) }
        .onAppear {
            title = model.view.title
            byline = model.view.byline
        }
        // Another device's title, unless one is being typed here.
        .onChange(of: model.view.title) { _, now in if now != title.trimmingCharacters(in: .whitespaces) { title = now } }
        .onChange(of: model.view.byline) { _, now in if now != byline.trimmingCharacters(in: .whitespaces) { byline = now } }
    }

    // MARK: Publishing

    /// The one filled button: what comes next. Nil when there is nothing to press.
    private func main(_ shown: PublishView) -> StudioFootButton? {
        func button(_ title: String, _ name: String, _ run: @escaping () -> Void) -> StudioFootButton {
            StudioFootButton(title: title, name: name, layout: layout, action: run)
        }
        switch shown {
        case .unknown, .notReady, .busy: return nil
        case .cannot(.signedOut), .cannot(.signInAgain): return button(Copy.studioPublish.cannot.signIn, "sign-in", model.signIn)
        case .cannot(.here): return button(Copy.studio.account.save, "save-to-account") { model.saveToAccount() }
        case .cannot(.deleted): return button(Copy.studio.gone.action, "restore") { Task { await model.page.restore() } }
        case .cannot: return nil
        case .ready: return button(Copy.studioPublish.publish.action, "publish") { model.publish() }
        case .changed(_, let errors): return errors.isEmpty ? button(Copy.studioPublish.published.publishChanges, "publish") { model.publish() } : nil
        case .withdrawn(_, let errors): return errors.isEmpty ? button(Copy.studioPublish.publish.action, "publish") { model.publish() } : nil
        case .published:
            switch model.publishing.room {
            case .none: return button(Copy.studioPublish.room.start, "start-room", startRoom)
            case .open(let room): return button(Copy.studioPublish.room.enter, "open-room") { ways.room(room.gameId) }
            default: return nil
            }
        }
    }
    private func startRoom() {
        let publishing = model.publishing
        Task {
            await publishing.startRoom()
            if publishing.stop == nil, case .open(let room) = publishing.room { ways.room(room.gameId) } else { StudioHaptic.refuse() }
        }
    }
    /// What else can be done with the rooms on what was published. `foot`: what the filled button does.
    @ViewBuilder private func rooms(_ shown: PublishView, _ foot: String?) -> some View {
        switch shown {
        case .published, .changed:
            switch model.publishing.room {
            case .none where foot != "start-room":
                Section { Button(Copy.studioPublish.room.start, action: startRoom).accessibilityIdentifier("start-room") }.listRowBackground(paint.surface)
            case .starting:
                Section { Text(Copy.studioPublish.room.starting).foregroundStyle(paint.quiet) }.listRowBackground(paint.surface)
            case .open(let room):
                Section {
                    if foot != "open-room" {
                        Button(Copy.studioPublish.room.enter) { ways.room(room.gameId) }.accessibilityIdentifier("open-room")
                    }
                    if let url = ShareInvite.url(gameId: room.gameId, code: room.code) {
                        Button { ways.share(url) } label: {
                            Label(Copy.studioPhone.review.shareLink, systemImage: "square.and.arrow.up")
                        }
                        .accessibilityIdentifier("share-link")
                    }
                    Button(Copy.studioPublish.room.another, action: startRoom).accessibilityIdentifier("another-room")
                }
                .listRowBackground(paint.surface)
            default: EmptyView()
            }
        default: EmptyView()
        }
    }
    @ViewBuilder private func withdraw(_ shown: PublishView) -> some View {
        switch shown {
        case .published, .changed:
            Section {
                if model.publishing.isWithdrawing == true {
                    Text(Copy.studioPublish.withdraw.working).foregroundStyle(paint.quiet)
                } else {
                    Button(Copy.studioPublish.withdraw.action) { withdrawing = true }.foregroundStyle(paint.quiet)
                        .accessibilityLabel(Copy.studioPublish.withdraw.confirm).accessibilityIdentifier("withdraw")
                }
            }
            .listRowBackground(paint.surface)
        default: EmptyView()
        }
    }
    /// What stands between the puzzle and the account, for as long as it does.
    private func account(_ trouble: StudioMessage) -> some View {
        Section {
            Text(trouble.text).font(.subheadline).foregroundStyle(paint.ink)
            if let button = trouble.button { Button(button) { trouble.run?() } }
        }
        .listRowBackground(paint.surface)
    }
    private func field(_ name: String, _ spoken: String, _ prompt: String, _ text: Binding<String>, _ id: String, _ set: @escaping (String) -> Void) -> some View {
        HStack(spacing: 12) {
            Text(name).font(.body).foregroundStyle(paint.quiet).frame(width: self.name, alignment: .leading)
            TextField(prompt, text: text).font(.body).submitLabel(.done).accessibilityLabel(spoken).accessibilityIdentifier(id)
                .onChange(of: text.wrappedValue) { _, t in set(t) }
        }
    }
    @ViewBuilder private func section(_ name: String, _ rows: [DeskReview.Row]) -> some View {
        if !rows.isEmpty {
            Section(name) {
                ForEach(rows) { f in Button { go(to: f) } label: { row(f.text, f.advice, !f.places.isEmpty) } }
            }
            .listRowBackground(paint.surface)
        }
    }
    /// A warning can be ignored where it is read, and comes back from the list of those that are.
    private func warning(_ f: DeskReview.Row) -> some View {
        HStack(spacing: 12) {
            Button { go(to: f) } label: { row(f.text, f.advice, false) }.buttonStyle(.plain)
            Button(f.ignored ? Copy.studioWords.problems.unignore : Copy.studioWords.problems.ignore) { model.press(.ignore(f.id, !f.ignored)) }
                .buttonStyle(.borderless).font(.subheadline.weight(.semibold)).foregroundStyle(paint.goldText)
                .accessibilityIdentifier(f.ignored ? "stop-ignoring" : "ignore-warning")
        }
    }
    /// To the next of its places, in the step where it is put right.
    private func go(to f: DeskReview.Row) {
        let n = (at[f.id] ?? -1) + 1
        at[f.id] = n
        if f.about != .review { model.go(f.about) }
        guard !f.places.isEmpty else { return }
        let place = f.places[n % f.places.count]
        if let dir = place.dir, let i = model.view.entries.firstIndex(where: { $0.dir == dir && $0.squares.first == place.square }) {
            model.press(.entry(i))
        } else { model.goTo(place.square) }
    }
    private func goToClueWarning() {
        model.go(.clues)
        let warned = (model.desk.clues?.warnings ?? []).indices.filter { model.desk.clues?.warnings[$0].isEmpty == false }
        guard !warned.isEmpty else { return }
        let n = (at["clues"] ?? -1) + 1
        at["clues"] = n
        model.press(.entry(warned[n % warned.count]))
    }
    private func row(_ text: String, _ advice: String?, _ goes: Bool) -> some View {
        HStack {
            VStack(alignment: .leading, spacing: 2) {
                Text(text).font(.body).foregroundStyle(paint.ink)
                if let advice { Text(advice).font(.footnote).foregroundStyle(paint.quiet) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if goes { Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(paint.quiet) }
        }
        .contentShape(.rect)
    }
}

// MARK: - Lists that open over the keys

/// More than one letter in a square.
struct StudioRebus: ViewModifier {
    let model: StudioModel
    @Binding var open: Bool
    @State private var text = ""
    func body(content: Content) -> some View {
        content.alert(Copy.studioControls.rebus, isPresented: $open) {
            TextField(Copy.studioPhone.rebus.letters, text: $text).textInputAutocapitalization(.characters).autocorrectionDisabled()
            Button(Copy.studioControls.setup.cancel, role: .cancel) { text = "" }
            Button(Copy.studioPhone.rebus.put) {
                let letters = text.uppercased().filter { $0.isASCII && ($0.isLetter || $0.isNumber) }
                if !letters.isEmpty { model.rebus(letters) }
                text = ""
            }
        } message: { Text(Copy.studioPhone.rebus.body) }
    }
}

/// The words that fit, over the keys. The bar at the top is the card's glass, and the words go under it.
struct StudioWordSheet: View {
    let model: StudioModel
    let onDone: () -> Void
    @Environment(\.studioPaint) private var paint
    /// Room for the sheet's grabber, the bar, and where rows go soft under the bar's upper edge.
    private static let grabber: CGFloat = 20, bar: CGFloat = 50, soft: CGFloat = 16
    var body: some View {
        ZStack(alignment: .top) {
            StudioWordList(model: model, top: Self.grabber + Self.bar)
                // Gone by the bar's upper edge, so that nothing passes the grabber.
                .mask {
                    VStack(spacing: 0) {
                        Color.clear.frame(height: Self.grabber)
                        LinearGradient(colors: [.clear, .black], startPoint: .top, endPoint: .bottom).frame(height: Self.soft)
                        Color.black
                    }
                    .ignoresSafeArea()
                }
            HStack {
                Text(model.entry.map { Copy.studioWords.fill.wordsLabel(entry: $0.name) } ?? "").font(.headline).foregroundStyle(paint.ink).accessibilityAddTraits(.isHeader)
                Spacer()
                Button(Copy.studioControls.bar.done, action: onDone).buttonStyle(StudioCapsule(height: 34)).accessibilityIdentifier("words-done")
            }
            .lineLimit(1)
            .padding(.leading, 16).padding(.trailing, 8)
            .frame(height: Self.bar)
            .dynamicTypeSize(...DynamicTypeSize.accessibility1)
            .studioChromeGlass(cornerRadius: Self.bar / 2)
            .padding(.horizontal, StudioLayout.inset)
            .padding(.top, Self.grabber)
        }
        .background(paint.canvas.ignoresSafeArea())
    }
}

/// Every word tried so far, with what each does to the entries that cross it.
struct StudioWordList: View {
    let model: StudioModel
    /// What stands over the list's top.
    let top: CGFloat
    @State private var showsBad = false
    @Environment(\.studioPaint) private var paint
    var body: some View {
        let words = model.desk.words, list = words?.list ?? []
        let good = list.filter { $0.works != .no }, bad = list.filter { $0.works == .no }
        let fixes = model.desk.autofill?.fixes
        List {
            if model.trouble != nil || fixes?.status ?? .idle != .idle { StudioTrouble(model: model) }
            Section {
                ForEach(good) { row($0) }
                if let none = words?.none { Text(none).font(.subheadline).foregroundStyle(paint.quiet) }
            } header: {
                if let heading = words?.heading, model.trouble == nil || !good.isEmpty { Text(heading) }
            } footer: {
                if let why = words?.why { Text(why) }
            }
            .listRowBackground(paint.surface)
            if !bad.isEmpty {
                Section {
                    DisclosureGroup(showsBad ? Copy.studioWords.fill.hideBad : Copy.studioWords.fill.showBad(count: bad.count), isExpanded: $showsBad) {
                        ForEach(bad) { row($0) }
                    }
                    .font(.subheadline)
                }
                .listRowBackground(paint.surface)
            }
        }
        .listStyle(.insetGrouped)
        .scrollContentBackground(.hidden)
        .contentMargins(.top, top + 10, for: .scrollContent)
        .contentMargins(.horizontal, StudioLayout.inset, for: .scrollContent)
        .listSectionSpacing(14)
        .contentMargins(.top, top, for: .scrollIndicators)
    }
    private func row(_ w: DeskWords.Word) -> some View {
        Button { model.press(.word(w.word)) } label: {
            HStack(spacing: 10) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(w.word).font(.body.weight(.semibold)).foregroundStyle(w.works == .no ? paint.quiet : paint.ink)
                    if let note = w.note, !note.isEmpty { Text(note).font(.footnote).foregroundStyle(paint.quiet) }
                }
                Spacer(minLength: 6)
                if w.works == .yes { Text(Copy.studioWords.fill.works).font(.footnote.weight(.semibold)).foregroundStyle(paint.works) }
                Text("\(w.score)").font(.footnote.monospacedDigit()).foregroundStyle(paint.quiet)
                    .accessibilityLabel(Copy.studioWords.fill.score(score: w.score))
            }
            .contentShape(.rect)
        }
        .listRowBackground(paint.surface)
        .swipeActions(edge: .trailing) {
            Button(Copy.studioWords.fill.exclude(word: w.word), role: .destructive) { model.press(.excludeWord(w.word)) }
        }
    }
}

/// Why the grid can't be filled, and what could be changed.
struct StudioTrouble: View {
    let model: StudioModel
    @Environment(\.studioPaint) private var paint
    var body: some View {
        let fixes = model.desk.autofill?.fixes
        // Autofill said why as it ended, and looked for fixes by itself.
        let why = model.trouble ?? model.desk.says.first { $0.kind == .news }?.text
        Section {
            VStack(alignment: .leading, spacing: 10) {
                if let why { Text(why).font(.subheadline).foregroundStyle(paint.ink) }
                if fixes?.status == .idle {
                    Button(Copy.studioWords.fill.findFixes) { model.press(.findFixes) }.buttonStyle(StudioCapsule())
                        .accessibilityIdentifier("find-fix")
                } else if let says = fixes?.says {
                    HStack {
                        if fixes?.status == .looking { ProgressView() }
                        Text(says).font(.footnote).foregroundStyle(paint.quiet)
                    }
                }
            }
            .padding(.vertical, 4)
            ForEach(Array((fixes?.list ?? []).enumerated()), id: \.offset) { i, fix in
                Button { model.press(.fix(i)) } label: {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(fix.text).font(.subheadline.weight(.medium)).foregroundStyle(paint.ink)
                            if !fix.cost.isEmpty { Text(fix.cost).font(.footnote).foregroundStyle(paint.trouble) }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        Text(Copy.studioPhone.useFix).font(.footnote.weight(.semibold)).foregroundStyle(paint.goldText)
                    }
                    .contentShape(.rect)
                }
            }
        }
        .listRowBackground(paint.surface)
    }
}

// MARK: - The menu on a square

extension StudioModel {
    /// The system's context menu where the cursor is: the desk's commands for the square and its entry, or
    /// for the selected area.
    func menu() -> UIMenu {
        func rows(_ ids: [String]) -> [UIMenuElement] {
            desk.commands(ids).map { command in
                let off: UIMenuElement.Attributes = command.reason == nil ? [] : .disabled
                let out: UIMenuElement.Attributes = StudioMenus.takesOut(command.id) ? .destructive : []
                return UIAction(
                    title: command.title, subtitle: command.reason ?? command.preview, image: UIImage(systemName: StudioMenus.icon(command.id)),
                    attributes: off.union(out)
                ) { [weak self] _ in self?.run(command.id) }
            }
        }
        func part(_ rows: [UIMenuElement]) -> UIMenu { UIMenu(options: .displayInline, children: rows) }
        if area.count > 1 {
            return UIMenu(title: Copy.studioControls.menu.squares(count: area.count), children: [
                part(rows(["autofill.area", "fill.clearArea"])), part(rows(StudioMenus.area)),
            ])
        }
        return UIMenu(title: entry?.name ?? "", children: [
            part(rows(StudioMenus.black)), part(rows(StudioMenus.marks)), part(theme + rows(StudioMenus.entry)),
        ])
    }
    private var theme: [UIMenuElement] {
        guard let entry, let letters = entry.letters, !view.blocks.contains(cursor) else { return [] }
        let isTheme = entry.themeEntry || entry.revealer
        let title = isTheme ? Copy.studioPhone.theme.unmake(answer: letters) : Copy.studioPhone.theme.make(answer: letters)
        return [UIAction(title: title, image: UIImage(systemName: "star")) { [weak self] _ in
            self?.press(isTheme ? .removeTheme(letters) : .addTheme(letters))
        }]
    }
}
#endif
