// What everyone was like, under Finished board on the page's own ground (design/post-game/
// PERSONALITIES.md, Where they show). The reader's own is a headline over the counted line that says
// why; everyone's is one sentence whose parts are pressed, and the line of whoever is lit stands under
// it. The button under the words goes from the one to the other and back.

import CrossyCopy
import CrossyDesign
import SwiftUI

struct PersonalityWordsView: View {
    let told: PersonalitiesTold
    let open: Bool
    let lit: String?
    let people: EndgamePeople
    let ground: GridGround
    /// The reader's text size.
    let scale: CGFloat
    var touched: PersonalityTarget.Kind? = nil
    var press: ((PersonalityTarget.Kind) -> Void)? = nil
    /// Where the parts and the button stand, in `PersonalityType.space`.
    var onTargets: (([PersonalityTarget.Kind: [CGRect]]) -> Void)? = nil
    var focus: AccessibilityFocusState<TailFocus?>.Binding? = nil

    private var ink: Color { Color(rgb: ground.tokens.ink) }
    private var quiet: Color { ink.opacity(EndgameType.quiet) }
    private var line: CGFloat {
        (told.shows(open: open) ? PersonalitySize.everyoneLine : PersonalitySize.mineLine) * scale
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if told.shows(open: open) {
                VStack(alignment: .leading, spacing: 2) {
                    everyone
                    // Two lines are kept for whoever is pressed, so nothing under them moves.
                    under.frame(minHeight: Self.reserved(scale), alignment: .topLeading)
                }
                .transition(.opacity)
            } else {
                mine.transition(.opacity)
            }
            button
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .contain)
        .accessibilityLabel(Text(verbatim: Copy.personality.everyoneName))
        .onPreferenceChange(PersonalityTargetsKey.self) { [onTargets] found in
            guard let onTargets else { return }
            MainActor.assumeIsolated { onTargets(found) }
        }
    }

    /// A space no line breaks at.
    private static let tie = "\u{00A0}"

    static func reserved(_ scale: CGFloat) -> CGFloat {
        (EndgameType.line(PersonalitySize.everyoneLine, .prose) * 2 * scale).rounded(.up)
    }

    // MARK: - The reader's own

    private var mine: some View {
        VStack(alignment: .leading, spacing: 2) {
            if let person = told.mine, let yours = told.yours {
                let size = PersonalitySize.mine * scale
                type([part(yours, person.userId)], size: size, spacing: size * 0.16)
                Text(verbatim: person.line)
                    .font(.system(size: line))
                    .lineSpacing(EndgameType.leading(line, .prose))
                    .foregroundStyle(quiet)
                    .fixedSize(horizontal: false, vertical: true)
                    // Read with the headline.
                    .accessibilityHidden(true)
            }
        }
    }

    // MARK: - Everyone's

    private var everyone: some View {
        let size = PersonalitySize.everyone * scale
        return type(
            told.everyone(nameOf: people.name).map { piece in
                piece.userId.map { part(piece.text, $0) } ?? PersonalityRun(text: piece.text, ink: ink)
            }, size: size, spacing: PersonalitySize.open(size))
    }

    /// Whoever is lit, and why.
    @ViewBuilder private var under: some View {
        if let lit, let person = told.person(lit) {
            let name = person == told.mine ? Copy.room.you : PersonalitiesTold.name(person, people.name)
            let dot = Text(Image(systemName: "circle.fill"))
                .font(.system(size: line * 0.5)).baselineOffset(line * 0.08)
                .foregroundStyle(Color(rgb: people.color(lit)))
            // A name never parts from its dot.
            let who = Text(verbatim: Self.tie + name).fontWeight(.semibold).foregroundStyle(ink)
            let why = Text(verbatim: "  " + person.line).foregroundStyle(quiet)
            Text("\(dot)\(who)\(why)")
                .font(.system(size: line))
                .lineSpacing(EndgameType.leading(line, .prose))
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityLabel(Text(verbatim: name + " " + person.line))
                .tailFocus(focus, at: .line)
                .id(lit)
                .transition(.opacity)
        } else {
            Color.clear.frame(height: 0)
        }
    }

    // MARK: - The button

    @ViewBuilder private var button: some View {
        if let title = told.button(open: open, nameOf: people.name) {
            TailPress(
                title: title, way: open ? .up : .down, ink: ink, scale: scale,
                isTouched: touched == .everyone
            )
            .contentTransition(.opacity)
            .background {
                if onTargets != nil {
                    GeometryReader { proxy in
                        Color.clear.preference(
                            key: PersonalityTargetsKey.self,
                            value: [.everyone: [proxy.frame(in: .named(PersonalityType.space))]])
                    }
                }
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Text(verbatim: title))
            .accessibilityAddTraits(.isButton)
            .accessibilityAction { press?(.everyone) }
            .tailFocus(focus, at: .word(.everyone))
        }
    }

    // MARK: - Type

    private func part(_ text: String, _ userId: String) -> PersonalityRun {
        let paint = PersonalityPaint(people.color(userId), lit: lit == userId, on: ground)
        return PersonalityRun(
            text: text, target: .person(userId), wash: paint.fill, ink: Color(rgb: paint.ink))
    }

    private func type(_ runs: [PersonalityRun], size: CGFloat, spacing: CGFloat) -> some View {
        PersonalityType(
            runs: runs, size: size, spacing: spacing, touched: touched,
            voice: onTargets == nil ? nil : { voice($0) }, press: press, focus: focus)
    }

    private func voice(_ target: PersonalityTarget.Kind) -> PersonalityVoice {
        guard case .person(let id) = target, let person = told.person(id) else { return PersonalityVoice(label: "") }
        let mine = person == told.mine
        let part =
            mine
            ? told.yours ?? ""
            : Copy.personality.theirs(name: PersonalitiesTold.name(person, people.name), personality: person.name)
        // Their own line is on screen with the sentence closed, and is read with it.
        return PersonalityVoice(
            label: mine && !told.shows(open: open) ? part + " " + person.line : part,
            hint: Copy.personality.light, isSelected: lit == id)
    }
}

/// A press in the timeline, after its last row: plain words with a chevron that says which way they go,
/// a finger tall. The page's one gesture reads a press on it.
struct TailPress: View {
    /// Which way its chevron points; none for a press that goes nowhere.
    enum Way { case up, down, on }

    let title: String
    let way: Way?
    let ink: Color
    let scale: CGFloat
    var isTouched = false

    var body: some View {
        let size = PersonalitySize.button * scale
        HStack(alignment: .firstTextBaseline, spacing: 6 * scale) {
            Text(verbatim: title)
                .font(.system(size: size, weight: .semibold))
                .fixedSize(horizontal: false, vertical: true)
            Group {
                switch way {
                case .up: Image(systemName: "chevron.up")
                case .down: Image(systemName: "chevron.down")
                case .on: Image(systemName: "chevron.right")
                case nil: EmptyView()
                }
            }
            .font(.system(size: size * 0.72, weight: .bold))
        }
        .foregroundStyle(ink)
        .opacity(isTouched ? 0.55 : 1)
        .animation(.easeOut(duration: 0.12), value: isTouched)
        .frame(minWidth: PersonalityTarget.least, minHeight: PersonalityTarget.least, alignment: .leading)
        // The words and the chevron move as one.
        .geometryGroup()
        .contentShape(Rectangle())
    }
}
