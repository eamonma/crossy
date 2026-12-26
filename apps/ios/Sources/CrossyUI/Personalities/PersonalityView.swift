// What everyone was like, under the finished board (design/post-game/PERSONALITIES.md, Where they
// show). The reader's own is a headline over the counted line that says why, with the way to
// everyone's at the line's end; everyone's is one sentence whose parts are pressed, and the line of
// whoever is lit stands under it. It is print on the page's own ground, as the record is.

import CrossyCopy
import CrossyDesign
import SwiftUI

/// The words at one size, and nothing about where they stand.
struct PersonalityWordsView: View {
    let told: PersonalitiesTold
    let open: Bool
    let lit: String?
    let people: EndgamePeople
    let ground: GridGround
    let size: CGFloat
    /// The reader's text size.
    let scale: CGFloat
    var touched: PersonalityTarget.Kind? = nil
    /// Where the words run past their place: the sentence is cut to a window this tall, drawn up by
    /// `pan`, and the line stays in sight under it.
    var window: Window? = nil
    var press: ((PersonalityTarget.Kind) -> Void)? = nil
    /// The parts, in `PersonalityType.space`; nil where the words are only measured.
    var onTargets: (([PersonalityTarget.Kind: [CGRect]]) -> Void)? = nil

    struct Window: Equatable {
        let height: CGFloat
        let pan: CGFloat
        let over: CGFloat
    }

    private var ink: Color { Color(rgb: ground.tokens.ink) }
    private var quiet: Color { ink.opacity(EndgameType.quiet) }
    private var set: CGFloat { size * scale }
    private var lineSize: CGFloat { PersonalitySizes.line(under: size) * scale }

    var body: some View {
        Group {
            if told.shows(open: open) {
                VStack(alignment: .leading, spacing: Self.gap) {
                    everyone.modifier(PersonalityWindow(window: window))
                    under
                        // Two lines are kept for whoever is pressed, so nothing moves as they are; with
                        // the sentence cut short that space is the sentence's.
                        .frame(
                            minHeight: window == nil ? Self.reserved(size, scale) : 0, alignment: .topLeading)
                }
            } else {
                mine.modifier(PersonalityWindow(window: window))
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .onPreferenceChange(PersonalityTargetsKey.self) { [onTargets] found in
            guard let onTargets else { return }
            MainActor.assumeIsolated { onTargets(found) }
        }
    }

    nonisolated static let gap: CGFloat = 6
    /// A space no line breaks at.
    private static let tie = "\u{00A0}"

    static func reserved(_ size: CGFloat, _ scale: CGFloat) -> CGFloat {
        (EndgameType.line(PersonalitySizes.line(under: size), .prose) * 2 * scale).rounded(.up)
    }

    // MARK: - The reader's own

    private var mine: some View {
        VStack(alignment: .leading, spacing: 5) {
            if let person = told.mine, let yours = told.yours {
                type([part(yours, person.userId)], size: set, spacing: set * 0.24)
                type(
                    [PersonalityRun(text: person.line, ink: quiet, weight: .regular)] + way(opening: true),
                    size: lineSize, spacing: EndgameType.leading(lineSize, .prose))
            }
        }
    }

    /// "Everyone" and a chevron, run on at the end of the words as a phone sets "more".
    private func way(opening: Bool) -> [PersonalityRun] {
        guard let name = told.opens(nameOf: people.name) else { return [] }
        let chevron = PersonalityRun(
            text: "", symbol: opening ? "chevron.down" : "chevron.up", target: .everyone, ink: ink,
            weight: .bold, size: lineSize * 0.72)
        let space = PersonalityRun(text: opening ? "  " : " ", ink: ink)
        // The name never parts from its chevron.
        return opening
            ? [space, PersonalityRun(text: name + Self.tie, target: .everyone, ink: ink), chevron]
            : [space, chevron]
    }

    // MARK: - Everyone's

    private var everyone: some View {
        type(
            told.everyone(nameOf: people.name).map { piece in
                piece.userId.map { part(piece.text, $0) } ?? PersonalityRun(text: piece.text, ink: ink)
            } + way(opening: false), size: set, spacing: set * 0.34)
    }

    /// Whoever is lit, and why.
    @ViewBuilder fileprivate var under: some View {
        if let lit, let person = told.person(lit) {
            let name = person == told.mine ? Copy.room.you : PersonalitiesTold.name(person, people.name)
            let dot = Text(Image(systemName: "circle.fill"))
                .font(.system(size: lineSize * 0.5)).baselineOffset(lineSize * 0.08)
                .foregroundStyle(Color(rgb: people.color(lit)))
            // A name never parts from its dot.
            let who = Text(verbatim: Self.tie + name).fontWeight(.semibold).foregroundStyle(ink)
            let why = Text(verbatim: "  " + person.line).foregroundStyle(quiet)
            Text("\(dot)\(who)\(why)")
                .font(.system(size: lineSize))
                .lineSpacing(EndgameType.leading(lineSize, .prose))
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityLabel(Text(verbatim: name + " " + person.line))
                .id(lit)
                .transition(.opacity)
        } else {
            Color.clear.frame(height: 0)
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
            voice: onTargets == nil ? nil : { voice($0) }, press: press)
    }

    private func voice(_ target: PersonalityTarget.Kind) -> PersonalityVoice {
        switch target {
        case .everyone:
            return PersonalityVoice(
                label: told.opens(nameOf: people.name) ?? Copy.personality.everyone, isSelected: open)
        case .person(let id):
            guard let person = told.person(id) else { return PersonalityVoice(label: "") }
            let mine = person == told.mine
            let part =
                mine
                ? told.yours ?? ""
                : Copy.personality.theirs(
                    name: PersonalitiesTold.name(person, people.name), personality: person.name)
            // Their own line is on screen with the sentence closed, and is read with it.
            return PersonalityVoice(
                label: mine && !told.shows(open: open) ? part + " " + person.line : part,
                hint: Copy.personality.light, isSelected: lit == id)
        }
    }
}

/// A sentence longer than its place: a window on it, faded where there is more.
private struct PersonalityWindow: ViewModifier {
    let window: PersonalityWordsView.Window?

    func body(content: Content) -> some View {
        if let window {
            content
                .offset(y: -window.pan)
                .frame(height: window.height, alignment: .top)
                .mask {
                    VStack(spacing: 0) {
                        LinearGradient(colors: [.black.opacity(window.pan > 1 ? 0 : 1), .black], startPoint: .top, endPoint: .bottom)
                            .frame(height: 14)
                        Color.black
                        LinearGradient(
                            colors: [.black, .black.opacity(window.pan < window.over - 1 ? 0 : 1)], startPoint: .top,
                            endPoint: .bottom
                        )
                        .frame(height: 20)
                    }
                    .padding(.horizontal, -8)
                }
        } else {
            content
        }
    }
}

/// How tall the words are: whole, at each size, and the line alone at the smallest, for a window on the
/// sentence over it.
struct PersonalityMeasured: Equatable {
    struct Key: Hashable {
        let open: Bool
        let size: CGFloat
    }

    var whole: [Key: CGFloat] = [:]
    var line: CGFloat = 0

    /// Every size's height, the largest first; nil until all are known.
    func heights(open: Bool) -> [CGFloat]? {
        let sizes = PersonalitySizes.of(open: open)
        let known = sizes.compactMap { whole[Key(open: open, size: $0)] }
        return known.count == sizes.count ? known : nil
    }

    /// The window the sentence is seen through where it runs past `room`; nil where it fits.
    func window(least: CGFloat, in room: CGFloat, open: Bool, reserved: CGFloat, pan: CGFloat)
        -> PersonalityWordsView.Window?
    {
        guard least > room else { return nil }
        // Closed, the headline and its line are one block.
        let gap = PersonalityWordsView.gap
        let height = max(44, room - (open && line > 0 ? line + gap : 0))
        let over = max(0, (open ? least - max(line, reserved) - gap : least) - height)
        return PersonalityWordsView.Window(height: height, pan: min(pan, over), over: over)
    }
}

/// The words in their place on the page: the largest size that fits, or a window on them.
struct PersonalitiesPlaced: View {
    let told: PersonalitiesTold
    let open: Bool
    let lit: String?
    let people: EndgamePeople
    let ground: GridGround
    let scale: CGFloat
    /// Its width, and the height it has; nil in a list, which scrolls, where it takes what it needs.
    let width: CGFloat
    let room: CGFloat?
    /// The window on a sentence that runs past it (PersonalityMeasured.window).
    var window: PersonalityWordsView.Window? = nil
    let measured: PersonalityMeasured
    var touched: PersonalityTarget.Kind? = nil
    let press: (PersonalityTarget.Kind) -> Void
    let onTargets: ([PersonalityTarget.Kind: [CGRect]]) -> Void
    let onMeasure: ((inout PersonalityMeasured) -> Void) -> Void

    private var shows: Bool { told.shows(open: open) }
    private var sizes: [CGFloat] { PersonalitySizes.of(open: shows) }

    var body: some View {
        let heights = measured.heights(open: shows)
        let size = sizes[room.flatMap { r in heights.map { PersonalityPlace.size($0, in: r) } } ?? 0]
        words(size)
            .frame(width: width, alignment: .leading)
            // Nothing is drawn before it is known where it fits.
            .opacity(room == nil || heights != nil ? 1 : 0)
            .background(alignment: .topLeading) {
                if room != nil { measures }
            }
            .accessibilityElement(children: .contain)
            .accessibilityLabel(Text(verbatim: Copy.personality.everyoneName))
    }

    private func words(_ size: CGFloat) -> PersonalityWordsView {
        PersonalityWordsView(
            told: told, open: open, lit: lit, people: people, ground: ground, size: size, scale: scale,
            touched: touched, window: window, press: press, onTargets: onTargets)
    }

    private func unread(_ size: CGFloat) -> PersonalityWordsView {
        PersonalityWordsView(
            told: told, open: open, lit: lit, people: people, ground: ground, size: size, scale: scale)
    }

    private var measures: some View {
        ZStack(alignment: .topLeading) {
            ForEach(sizes, id: \.self) { size in
                let key = PersonalityMeasured.Key(open: shows, size: size)
                unread(size)
                    .frame(width: width)
                    .fixedSize(horizontal: false, vertical: true)
                    .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { height in
                        onMeasure { $0.whole[key] = height }
                    }
                    .id(key)
            }
            unread(sizes[sizes.count - 1]).under
                .frame(width: width, alignment: .leading)
                .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { height in
                    onMeasure { $0.line = height }
                }
        }
        .frame(width: 0, height: 0, alignment: .topLeading)
        .clipped()
        .hidden()
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}
