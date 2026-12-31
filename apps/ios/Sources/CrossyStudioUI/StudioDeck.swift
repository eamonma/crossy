// What the hands hold: the solving room's own letter keys, the row under them, and the top bar
// with the step and undo. The keys are KeyDeck itself; the row's keys are the deck's own
// cap.

#if os(iOS)
import CrossyCopy
import CrossyDesign
import CrossyStudioDesk
import CrossyUI
import SwiftUI
import UIKit

// MARK: - The keys

struct StudioFillDeck: View {
    let model: StudioModel
    let layout: StudioLayout
    let onRebus: () -> Void
    @State private var repeating: Task<Void, Never>?
    @State private var blackAt = Date.distantPast
    @State private var blackDown = false
    /// The last single press changed the grid.
    @State private var blackChanged = false
    private var isOn: Bool { model.isDrawingBlack }
    /// True while a finger is on the black square key. It resets on a lift and on a cancel, where
    /// onEnded never runs, so the key can never stay down.
    @GestureState private var blackTouch = false
    @Environment(\.studioPaint) private var paint
    @Environment(\.accessibilityReduceMotion) private var still

    private var ground: GridGround { paint.dark ? .observatory : .studio }
    /// The letter keys have nothing to do while autofill works or black squares are being set.
    private var idle: Bool { model.isBusy || isOn }

    var body: some View {
        // The bottom row is not a row of letters: it stands twice as far off as one letter row
        // from the next.
        VStack(spacing: layout.lettersToBottomRow) {
            KeyDeck(ground: ground, metrics: layout.metrics, onPress: press, onRelease: { _ in repeating?.cancel() })
                .frame(width: layout.letters.width)
                .opacity(idle ? 0.3 : 1)
                .allowsHitTesting(!idle)
                .accessibilityHidden(idle)
            bottomRow
        }
        .frame(maxWidth: .infinity)
        .animation(still ? .easeOut(duration: 0.15) : .spring(response: 0.3, dampingFraction: 1), value: idle)
        .onDisappear { repeating?.cancel() }
    }

    private func press(_ key: DeckKey) {
        switch key {
        case .letter(let c): model.press(.key(String(c)))
        case .rebus: onRebus()
        case .backspace:
            model.press(.key("Backspace"))
            repeating?.cancel()
            repeating = Task {
                try? await Task.sleep(for: .milliseconds(420))
                while !Task.isCancelled {
                    // A refusal said once is enough: a finger held on a locked letter stops here.
                    if model.press(.key("Backspace")).refused != nil { return }
                    try? await Task.sleep(for: .milliseconds(90))
                }
            }
        }
    }

    // MARK: The row under the letters

    private var bottomRow: some View {
        let k = layout.bottomKeys, h = layout.bottomRow.height
        let on = isOn
        let working = model.isBusy
        // The autofill key has glass of its own: the system takes the whole container for what its menu
        // came from, and lets no press through to the rows of the menu that lie over it.
        return HStack(spacing: DeckLayout.keySpacing) {
            StudioKeyRow {
            HStack(spacing: DeckLayout.keySpacing) {
                // The deck's key, with the time of each press: two presses are told from one by when
                // the finger landed, not by when the app got round to it.
                ZStack {
                    if on { RoundedRectangle(cornerRadius: DeckLayout.keyCornerRadius, style: .continuous).fill(paint.ink).transition(.opacity) }
                    // The key says what it makes, in the type of Rebus over it.
                    Text(Copy.studioPhone.keys.black).textCase(.uppercase).font(.system(size: 11, weight: .semibold)).tracking(0.8)
                        .foregroundStyle(on ? paint.canvas : paint.ink).opacity(working ? 0.3 : 1)
                }
                .frame(width: k.black.width, height: h)
                .contentShape(.rect)
                .studioKeySurface(ground, pressed: blackDown)
                .scaleEffect(blackDown ? 0.93 : 1)
                .animation(.spring(response: 0.14, dampingFraction: 1), value: blackDown)
                .gesture(
                    DragGesture(minimumDistance: 0)
                        .updating($blackTouch) { _, touch, _ in touch = true }
                        .onChanged { v in
                            guard !blackDown else { return }
                            blackDown = true
                            UIImpactFeedbackGenerator(style: .light).impactOccurred()
                            black(v.time)
                        }
                        .onEnded { _ in blackDown = false })
                .onChange(of: blackTouch) { _, touch in if !touch { blackDown = false } }
                .allowsHitTesting(!working)
                .accessibilityElement()
                .accessibilityLabel(Copy.studioControls.menu.black)
                .accessibilityHint(on ? Copy.studioPhone.keys.blackOn : Copy.studioPhone.keys.blackOff)
                .accessibilityAddTraits(on ? [.isKeyboardKey, .isSelected] : .isKeyboardKey)
                .accessibilityAction { black(Date()) }
                .accessibilityAction(named: on ? Copy.studioPhone.keys.turnOff : Copy.studioPhone.keys.keepOn) { model.run(on ? "tool.select" : "tool.blackSquares") }
                .accessibilityIdentifier("black-key")
                Group {
                    StudioKeyCap(ground: ground, width: k.previous.width, height: h, name: Copy.studioClues.entry.previous, action: { model.press(.nextEntry(by: -1)) }) { glyph("chevron.left").opacity(idle ? 0.3 : 1) }
                    StudioKeyCap(
                        ground: ground, width: k.direction.width, height: h, name: model.dir == .across ? Copy.studioPhone.keys.across : Copy.studioPhone.keys.down,
                        hint: Copy.studioControls.switchEntry, action: { model.turn() }
                    ) {
                        HStack(spacing: 4) {
                            Image(systemName: model.dir == .across ? "arrow.right" : "arrow.down").font(.system(size: 13, weight: .semibold)).frame(width: 14)
                                .contentTransition(.symbolEffect(.replace))
                            ZStack {
                                Text(Copy.studioPhone.keys.across).hidden()
                                Text(model.dir == .across ? Copy.studioPhone.keys.across : Copy.studioPhone.keys.down)
                            }
                            .font(.system(size: 15, weight: .medium))
                            .lineLimit(1).minimumScaleFactor(0.8)
                        }
                        .padding(.horizontal, 4)
                        .foregroundStyle(paint.ink)
                        .opacity(idle ? 0.3 : 1)
                    }
                    .accessibilityIdentifier("direction-key")
                    StudioKeyCap(ground: ground, width: k.next.width, height: h, name: Copy.studioClues.entry.next, action: { model.press(.nextEntry(by: 1)) }) { glyph("chevron.right").opacity(idle ? 0.3 : 1) }
                }
                .allowsHitTesting(!idle)
            }
            }
            StudioAutofillKey(model: model, width: k.autofill.width, height: h)
        }
        .frame(width: layout.bottomRow.width, height: h)
    }
    private func glyph(_ name: String) -> some View {
        Image(systemName: name).font(.system(size: 17, weight: .semibold)).foregroundStyle(paint.ink)
    }

    /// As Shift is: one press for the square in hand, two quick presses to stay on for every
    /// square pressed, one press to stop. The second of two presses takes back what the first
    /// did to the square in hand: two presses ask for the key, not for a black square.
    private func black(_ at: Date) {
        if isOn {
            model.run("tool.select")
            return
        }
        if at.timeIntervalSince(blackAt) < 0.42 {
            blackAt = .distantPast
            if blackChanged { model.undo() }
            blackChanged = false
            model.run("tool.blackSquares")
            StudioHaptic.set(partner: false)
            return
        }
        blackAt = at
        blackChanged = model.press(.key(".")).refused == nil
    }
}

/// Autofill is one key in one place. A press fills the grid. A hold offers the entry in hand, an
/// area and the hardest entry. While autofill works the same key stops it.
struct StudioAutofillKey: View {
    let model: StudioModel
    let width: CGFloat, height: CGFloat
    @Environment(\.studioPaint) private var paint
    @Environment(\.accessibilityReduceMotion) private var still
    var body: some View {
        let working = model.isBusy
        // One filled button at a time: autofill goes quiet while the card has the next thing to do.
        let isNext = !model.can("fill.acceptAll") && !model.hasEnded && model.trouble == nil && model.area.count < 2
        let loud = working || (isNext && model.can("autofill.grid") && !model.isDrawingBlack)
        let grid = model.desk.commands["autofill.grid"]
        Group {
            if working {
                Button { model.run("autofill.stop") } label: { face(Copy.studioPhone.keys.stop, loud: true) }
                    .buttonStyle(StudioKeyPress())
                    .accessibilityLabel(Copy.studioControls.stopAutofill).accessibilityIdentifier("autofill-stop")
            } else {
                Menu {
                    StudioMenuRows(model: model, ids: StudioMenus.autofill)
                    StudioScorePicker(model: model).pickerStyle(.menu)
                    StudioExcludedWords(model: model) { Text(Copy.studioPhone.words.excluded) }
                } label: {
                    face(Copy.studioControls.short.autofill, loud: loud).opacity(grid?.reason == nil ? 1 : 0.4)
                } primaryAction: {
                    if model.isDrawingBlack { model.run("tool.select") }
                    model.run("autofill.grid")
                }
                .buttonStyle(StudioKeyPress())
                .accessibilityLabel(grid?.title ?? "").accessibilityHint(grid?.reason ?? Copy.studioPhone.keys.autofillHold)
                .accessibilityIdentifier("autofill-key")
            }
        }
        .frame(width: width, height: height)
        .animation(still ? .easeOut(duration: 0.15) : .spring(response: 0.3, dampingFraction: 1), value: loud)
        .animation(still ? .easeOut(duration: 0.15) : .spring(response: 0.3, dampingFraction: 1), value: working)
    }
    private func face(_ text: String, loud: Bool) -> some View {
        Text(text).font(.system(size: 15, weight: .semibold))
            .foregroundStyle(loud ? paint.canvas : paint.ink)
            .contentTransition(.opacity)
            .frame(width: width, height: height)
            .background {
                if loud { RoundedRectangle(cornerRadius: DeckLayout.keyCornerRadius, style: .continuous).fill(paint.ink).transition(.opacity) }
            }
            .studioKeySurface(paint.dark ? .observatory : .studio)
            .contentShape(.rect)
    }
}
private struct StudioKeyPress: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.93 : 1)
            .animation(.spring(response: 0.14, dampingFraction: 1), value: configuration.isPressed)
    }
}

// MARK: - The top bar

/// The top bar holds three things: back, the step, undo. The step is a menu, so it takes the same room
/// however many steps there are: it says where the maker is and what is left there, and opens to every step
/// with what is left in each.
struct StudioSteps: View {
    let model: StudioModel
    static let height: CGFloat = 44
    @Environment(\.studioPaint) private var paint

    var body: some View {
        Menu {
            ForEach(StudioStep.allCases) { step in
                Toggle(isOn: Binding(get: { model.step == step }, set: { _ in model.go(step) })) {
                    Text(step.title)
                    Text(left(step))
                }
            }
        } label: {
            HStack(spacing: 7) {
                Text(model.step.title).font(.headline).foregroundStyle(paint.ink)
                Text(left(model.step)).font(.subheadline).monospacedDigit().foregroundStyle(paint.quiet)
                Image(systemName: "chevron.down").font(.footnote.weight(.semibold)).foregroundStyle(paint.quiet)
            }
            .lineLimit(1)
            .padding(.horizontal, 16)
            .frame(height: Self.height)
            // Past this the three things no longer fit one bar.
            .dynamicTypeSize(...DynamicTypeSize.xxLarge)
            .contentShape(.capsule)
        }
        .menuOrder(.fixed)
        .buttonStyle(.plain)
        // Round the menu and not in its label. The system grows a menu out of its label and pours it back,
        // and in a bar it cuts a label's own glass off at the top and the bottom while it does.
        .studioChromeGlass(cornerRadius: Self.height / 2)
        .accessibilityLabel(Copy.studio.layout.steps)
        .accessibilityValue(spoken)
        .accessibilityIdentifier("steps")
    }
    private func hasNoTheme(_ step: StudioStep) -> Bool { step == .theme && model.view.left.theme == nil }
    private func left(_ step: StudioStep) -> String {
        let count = model.left(step), words = Copy.studioPhone.steps.self
        if count > 0 { return words.left(count: count) }
        return hasNoTheme(step) ? words.noTheme : words.nothingLeft
    }
    private var spoken: String {
        let step = model.step, count = model.left(step), words = Copy.studio.layout.self
        if count > 0 { return words.left(name: step.title, count: count) }
        return hasNoTheme(step) ? Copy.studioPhone.noTheme : words.nothingLeft(name: step.title)
    }
}

/// One control for undo, in the top bar in every step. A hold gives Redo, as in Pages and Numbers.
struct StudioUndo: View {
    let model: StudioModel
    var body: some View {
        let words = Copy.studio.actions.self
        Menu {
            Button(words.redo, systemImage: "arrow.uturn.forward") { model.redo() }.disabled(!model.can("history.redo"))
            Button(words.undo, systemImage: "arrow.uturn.backward") { model.undo() }.disabled(!model.can("history.undo"))
        } label: {
            Image(systemName: "arrow.uturn.backward")
        } primaryAction: {
            model.undo()
        }
        .disabled(!model.can("history.undo") && !model.can("history.redo"))
        .accessibilityLabel(words.undo).accessibilityHint(Copy.studioPhone.keys.undoHold).accessibilityIdentifier("undo")
    }
}

enum StudioSymmetry {
    static let all = ["rotational", "leftRight", "upDown", "quarterTurn", "diagonal", "antiDiagonal", "none"]
    static func name(_ id: String) -> String {
        let words = Copy.studio.symmetry.self
        return switch id {
        case "rotational": words.rotational
        case "leftRight": words.leftRight
        case "upDown": words.upDown
        case "quarterTurn": words.quarterTurn
        case "diagonal": words.diagonal
        case "antiDiagonal": words.antiDiagonal
        default: words.none
        }
    }
}
struct StudioSymmetryPicker: View {
    let model: StudioModel
    var body: some View {
        Picker(Copy.studio.create.symmetry, selection: Binding(get: { model.view.rules.symmetry }, set: { model.press(.symmetry($0)) })) {
            ForEach(StudioSymmetry.all, id: \.self) { Text(StudioSymmetry.name($0)).tag($0) }
        }
    }
}
struct StudioScorePicker: View {
    let model: StudioModel
    var body: some View {
        Picker(Copy.studioWords.fill.minScore, selection: Binding(get: { model.view.minScore }, set: { model.press(.minScore($0)) })) {
            ForEach([50, 60, 70, 80, 90], id: \.self) { Text("\($0)").tag($0) }
        }
    }
}
/// The words this puzzle may not use, each a press from being allowed again.
struct StudioExcludedWords<Name: View>: View {
    let model: StudioModel
    @ViewBuilder let name: () -> Name
    var body: some View {
        if !model.view.excluded.isEmpty {
            Menu {
                ForEach(model.view.excluded, id: \.self) { word in
                    Button(Copy.studioControls.allow(word: word)) { model.press(.allowWord(word)) }
                }
            } label: { name() }
        }
    }
}

// MARK: - Menus of the desk's commands

enum StudioMenus {
    static let autofill = ["fill.acceptAll", "fill.clearAll", "autofill.around", "select.squares", "fill.hardest"]
    static let area = [
        "fill.acceptArea", "fill.clearAreaSuggestions", "fill.clearAreaKeep", "locks.area", "marks.circle", "marks.shade",
        "blackSquares.addArea", "blackSquares.removeArea",
    ]
    static let black = ["blackSquares.accept", "blackSquares.add", "blackSquares.remove", "blackSquares.removeOnly"]
    static let marks = ["marks.circle", "marks.shade"]
    static let entry = ["fill.accept", "autofill.around", "locks.entry", "fill.clearEntry", "fill.clearEntryKeep"]

    static func icon(_ id: String) -> String {
        switch id {
        case "fill.acceptAll", "fill.acceptArea", "fill.accept", "blackSquares.accept": "checkmark"
        case "fill.clearAll", "fill.clearAreaSuggestions": "trash"
        case "autofill.around": "wand.and.stars"
        case "select.squares": "rectangle.dashed"
        case "fill.hardest": "scope"
        case "locks.area", "locks.entry": "lock"
        case "marks.circle": "circle"
        case "marks.shade": "square.righthalf.filled"
        case "blackSquares.add", "blackSquares.addArea": "square.fill"
        case "blackSquares.remove", "blackSquares.removeArea", "blackSquares.removeOnly": "square"
        default: "eraser"
        }
    }
    static func takesOut(_ id: String) -> Bool { id.hasPrefix("fill.clear") }
}
/// Rows for the commands that belong where the maker is, as a menu opens. One that cannot run says why
/// under its name.
struct StudioMenuRows: View {
    let model: StudioModel
    let ids: [String]
    var body: some View {
        ForEach(model.desk.commands(ids)) { command in
            Button(role: StudioMenus.takesOut(command.id) ? .destructive : nil) { model.run(command.id) } label: {
                Text(command.title)
                if let note = command.reason ?? command.preview { Text(note) }
                Image(systemName: StudioMenus.icon(command.id))
            }
            .disabled(command.reason != nil)
        }
    }
}
#endif
