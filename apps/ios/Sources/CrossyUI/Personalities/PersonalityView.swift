// What everyone was like, as the timeline's own last rows under Finished board (design/post-game/
// PERSONALITIES.md, Where they show). A row above says when in the margin; one of these says who there, with a
// square of the board in that person's colour. The reader's own is set as a moment is, a headline over its
// deck, the counted line that says why. Everyone else is a row each, ruled off from the next. One person's
// line is on the page at a time: whoever's squares are lit, and until then the reader's. The button goes from
// the one to everyone and back.

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import SwiftUI

struct PersonalityWordsView: View {
    let told: PersonalitiesTold
    let open: Bool
    let lit: String?
    let people: EndgamePeople
    let ground: GridGround
    /// The page the rows stand on, for its margin and its squares.
    let page: EndgamePaperPage
    /// The page as a finger moves it, where the page and not these rows reads a press.
    var scroll: EndgamePageScroll? = nil
    var press: ((PersonalityTarget.Kind) -> Void)? = nil
    /// Where the rows and the button stand, in `TailSpace`.
    var onTargets: (([PersonalityTarget.Kind: CGRect]) -> Void)? = nil
    var focus: AccessibilityFocusState<TailFocus?>.Binding? = nil

    private var ink: Color { Color(rgb: ground.tokens.ink) }
    private var quiet: Color { ink.opacity(EndgameType.quiet) }
    /// The reader's text size.
    private var scale: CGFloat { page.type }

    var body: some View {
        let isOpen = told.shows(open: open)
        VStack(alignment: .leading, spacing: 0) {
            if let mine = told.mine, let yours = told.yours {
                self.mine(mine, yours, isOpen: isOpen)
            }
            if isOpen {
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(told.others(nameOf: people.name), id: \.userId) { other($0) }
                }
                .transition(.opacity)
            }
            button.padding(.top, 10 * scale)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .contain)
        .accessibilityLabel(Text(verbatim: Copy.personality.everyoneName))
        .onPreferenceChange(PersonalityTargetsKey.self) { [onTargets] found in
            guard let onTargets else { return }
            MainActor.assumeIsolated { onTargets(found) }
        }
    }

    /// A row's place on a page that scrolls to it.
    static func rowID(_ userId: String) -> String { "person-" + userId }

    /// Whose line stands on the page.
    private var whose: String? { told.shows(open: open) ? lit ?? told.mine?.userId : told.mine?.userId }

    // MARK: - A person

    private func mine(_ person: PersonalitySaid, _ yours: String, isOpen: Bool) -> some View {
        let size = PersonalitySize.mine * scale
        return VStack(alignment: .leading, spacing: size * 0.16) {
            Text(verbatim: EndgameType.unwidowed(yours))
                .font(.system(size: size, weight: .semibold))
                .tracking(EndgameType.tracking(size))
                .lineSpacing(EndgameType.leading(size, .paragraph))
                .foregroundStyle(stands(person.userId))
            why(person)
        }
        .fixedSize(horizontal: false, vertical: true)
        .padding(.bottom, isOpen ? air : 0)
        .frame(minHeight: PersonalityTarget.least, alignment: .topLeading)
        .modifier(row(person, top: hang(size)))
    }

    private func other(_ piece: PersonalitiesTold.Piece) -> some View {
        let size = PersonalitySize.other * scale
        let person = told.person(piece.userId)
        return VStack(alignment: .leading, spacing: 2 * scale) {
            Text(verbatim: piece.text)
                .font(.system(size: size, weight: .semibold))
                .lineSpacing(EndgameType.leading(size, .prose))
                .foregroundStyle(stands(piece.userId))
            if let person { why(person) }
        }
        .fixedSize(horizontal: false, vertical: true)
        .padding(.vertical, air)
        .frame(maxWidth: .infinity, minHeight: page.pitch, alignment: .topLeading)
        .modifier(row(person, top: air + hang(size)))
        .modifier(TailRule(page: page, ground: ground))
    }

    /// The space over and under a row's words: one line of them stands in a word row's height.
    private var air: CGFloat {
        (page.pitch - EndgameType.faceLine * PersonalitySize.other * scale) / 2
    }

    /// How far down a square hangs for its middle to be on the middle of the first line.
    private func hang(_ size: CGFloat) -> CGFloat {
        (EndgameType.faceLine * size - page.side - 1) / 2
    }

    /// The counted line, set as a moment's deck is.
    @ViewBuilder private func why(_ person: PersonalitySaid) -> some View {
        if person.userId == whose {
            let size = PersonalitySize.line * scale
            Text(verbatim: EndgameType.unwidowed(person.line))
                .font(.system(size: size))
                .lineSpacing(EndgameType.leading(size, .prose))
                .foregroundStyle(quiet)
                .transition(.opacity)
        }
    }

    /// With somebody lit, everybody else steps back, as the rows away from the line do.
    private func stands(_ userId: String) -> Color { lit == nil || lit == userId ? ink : quiet }

    private func row(_ person: PersonalitySaid?, top: CGFloat) -> PersonalityRow {
        let id = person?.userId ?? ""
        let square = PersonalitySquare(
            initial: PersonName.initial(of: people.name(id) ?? Copy.common.someone),
            paint: PersonalityPaint(people.color(id), lit: lit == id, on: ground), side: page.side, ground: ground)
        return PersonalityRow(
            kind: .person(id), square: square, top: top, page: page, ground: ground, scroll: scroll,
            isFound: onTargets != nil, voice: voice(person), press: press, focus: focus)
    }

    // MARK: - The button

    @ViewBuilder private var button: some View {
        if let title = told.button(open: open, nameOf: people.name) {
            TailButton(
                title: title, way: open ? .up : .down, ground: ground, scale: scale,
                target: .word(.everyone), scroll: scroll
            )
            .contentTransition(.opacity)
            .modifier(Found(kind: .everyone, isFound: onTargets != nil))
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Text(verbatim: title))
            .accessibilityAddTraits(.isButton)
            .accessibilityAction { press?(.everyone) }
            .tailFocus(focus, at: .word(.everyone))
        }
    }

    private func voice(_ person: PersonalitySaid?) -> PersonalityVoice {
        guard let person else { return PersonalityVoice(label: "") }
        let mine = person == told.mine
        let part =
            mine
            ? told.yours ?? ""
            : Copy.personality.theirs(name: PersonalitiesTold.name(person, people.name), personality: person.name)
        // The line on the page is read with whoever it is about.
        return PersonalityVoice(
            label: person.userId == whose ? part + (mine ? " " : ". ") + person.line : part,
            hint: Copy.personality.light, isSelected: lit == person.userId)
    }
}

/// What a screen reader has at a person's row.
struct PersonalityVoice: Equatable {
    let label: String
    var hint = ""
    var isSelected = false
}

/// Where the rows and the button stand, in `TailSpace`.
private struct PersonalityTargetsKey: PreferenceKey {
    static let defaultValue: [PersonalityTarget.Kind: CGRect] = [:]
    static func reduce(
        value: inout [PersonalityTarget.Kind: CGRect], nextValue: () -> [PersonalityTarget.Kind: CGRect]
    ) {
        value.merge(nextValue()) { $1 }
    }
}

private struct Found: ViewModifier {
    let kind: PersonalityTarget.Kind
    let isFound: Bool

    func body(content: Content) -> some View {
        content.background {
            if isFound {
                GeometryReader { proxy in
                    Color.clear.preference(
                        key: PersonalityTargetsKey.self, value: [kind: proxy.frame(in: .named(TailSpace.name))])
                }
            }
        }
    }
}

/// A square of the board, a word row's own size, with a person's initial in it.
private struct PersonalitySquare: View {
    let initial: String
    let paint: PersonalityPaint
    let side: CGFloat
    let ground: GridGround

    var body: some View {
        Canvas { context, size in
            let rect = CGRect(origin: .zero, size: size).insetBy(dx: 0.5, dy: 0.5)
            context.fill(Path(rect), with: .color(Color(rgb: paint.fill)))
            context.drawSquareValue(
                initial, side: rect.width, centre: CGPoint(x: rect.midX, y: rect.midY),
                weight: Font.Weight(cssAxis: ground.glyphWeight), color: Color(rgb: paint.ink), sizeScale: 1.04)
            context.stroke(Path(rect), with: .color(Color(rgb: ground.board.gridLine)), lineWidth: 1)
        }
        .frame(width: side + 1, height: side + 1)
        .accessibilityHidden(true)
    }
}

/// Somebody's row: their square hung in the margin where a row has its time, and the whole of it one press.
private struct PersonalityRow: ViewModifier {
    let kind: PersonalityTarget.Kind
    let square: PersonalitySquare
    /// How far down the square hangs.
    let top: CGFloat
    let page: EndgamePaperPage
    let ground: GridGround
    let scroll: EndgamePageScroll?
    let isFound: Bool
    let voice: PersonalityVoice
    let press: ((PersonalityTarget.Kind) -> Void)?
    let focus: AccessibilityFocusState<TailFocus?>.Binding?

    func body(content: Content) -> some View {
        content
            .frame(maxWidth: .infinity, alignment: .leading)
            .overlay(alignment: .topLeading) {
                square.offset(x: -(page.numbers.gutter + page.numbers.timeInset + page.side + 1), y: top)
            }
            .background { TailPressGround(target: .word(kind), page: page, ground: ground, scroll: scroll) }
            .modifier(Found(kind: kind, isFound: isFound))
            .contentShape(Rectangle())
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Text(verbatim: voice.label))
            .accessibilityHint(Text(verbatim: voice.hint))
            .accessibilityAddTraits(voice.isSelected ? [.isButton, .isSelected] : .isButton)
            .accessibilityAction { press?(kind) }
            .tailFocus(focus, at: .word(kind))
            .id(id)
    }

    private var id: String { if case .person(let id) = kind { PersonalityWordsView.rowID(id) } else { "" } }
}
