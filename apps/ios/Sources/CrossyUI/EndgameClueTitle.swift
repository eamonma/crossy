// The word view's head (design/post-game/ENDGAME-SURFACE.md sections 5 and 8). The clue is the
// title: it is what the word was, and the most prominent thing on the page. "25 Across" is its
// label, small above it, and it stands alone: the board lights a whole word, not a square, so the
// head names the open word and no other.

import CrossyCopy
import CrossyProtocol
import SwiftUI

/// Story's type, on the scale of section 8: the system's own steps and nothing between them.
/// Three weights, one job each: semibold is what is said, regular what is read after it, medium
/// the small type at 12 and 13.
enum StoryType {
    static let note: CGFloat = 12
    /// A time, a clue tag, a line of facts.
    static let time: CGFloat = 13
    /// A control.
    static let control: CGFloat = 15
    /// Prose: a sentence in the page, a clue's text read after its title.
    static let prose: CGFloat = 17
    static let third: CGFloat = 20
    /// A sentence on the page, and the clue as a title.
    static let second: CGFloat = 22

    /// Ink's two strengths under the board: what is said, and what stands beside it.
    static let quiet = 0.62

    /// Tracking added to the system's own, in points: nothing under 20, tighter as it grows.
    static func tracking(_ size: CGFloat) -> CGFloat {
        let em: CGFloat = size >= 33 ? -0.02 : size >= 26 ? -0.016 : size >= 19.5 ? -0.01 : 0
        return size * em
    }

    enum Leading {
        /// A balanced headline of a line or three: 1.21.
        case headline
        /// A sentence that runs on over several lines at headline size: 1.25.
        case paragraph
        /// A deck, a clue's text: regular weight at a reading size, 1.31.
        case prose
    }

    /// Line spacing added to the face's own (about 1.19), in points. Leading opens as type
    /// shrinks and as it is read for longer.
    static func leading(_ size: CGFloat, _ kind: Leading) -> CGFloat {
        switch kind {
        case .headline: return size * 0.02
        case .paragraph: return size * 0.06
        case .prose: return size * 0.12
        }
    }

    /// One line's height at `size`, as the system face sets it with `leading` added.
    static func line(_ size: CGFloat, _ kind: Leading) -> CGFloat {
        size * 1.193 + leading(size, kind)
    }

    /// The text with its last two words bound, so no paragraph ends on one word. Left alone where
    /// there are too few words to spare one, or the pair would be too long to break.
    static func unwidowed(_ text: String) -> String {
        guard let last = text.lastIndex(of: " ") else { return text }
        let head = text[..<last]
        guard let before = head.lastIndex(of: " ") else { return text }
        let pair = text[text.index(after: before)...]
        guard pair.count <= 18, !head[..<before].isEmpty else { return text }
        return String(head) + "\u{00A0}" + String(text[text.index(after: last)...])
    }
}

enum EndgameClueText {
    /// The clue as the title sets it. A blank is bound to the word it belongs to (the one after it
    /// when it leads the clue, the one before it otherwise) and the last two words are bound, so
    /// no line is a blank or a single word. Its quotes are the marks it means (`quoted`). No word
    /// of the puzzle's text is changed.
    static func set(_ text: String) -> String {
        let text = quoted(text)
        let words = text.split(separator: " ", omittingEmptySubsequences: false).map(String.init)
        guard words.count > 1 else { return text }
        var joins = Array(repeating: " ", count: words.count - 1)
        for (i, word) in words.enumerated() where word.contains("__") {
            joins[max(0, i - 1)] = "\u{00A0}"
        }
        var out = words[0]
        for i in 1..<words.count { out += joins[i - 1] + words[i] }
        return StoryType.unwidowed(out)
    }

    /// Typewriter quotes as the marks they stand for, all of a kind or none. Double quotes turn
    /// only if they pair off, each opening one at the start of a word and each closing one at the
    /// end of something; single ones only if every one follows a letter. A double quote after a
    /// figure is an inch mark and is never counted.
    static func quoted(_ text: String) -> String {
        let chars = Array(text)
        func before(_ i: Int) -> Character? { i > 0 ? chars[i - 1] : nil }
        let doubles = chars.indices.filter { chars[$0] == "\"" && before($0)?.isNumber != true }
        let opens: (Int) -> Bool = { i in
            guard let p = before(i) else { return true }
            return p.isWhitespace || "([{\u{2014}\u{2013}-/".contains(p)
        }
        let paired =
            !doubles.isEmpty && doubles.count.isMultiple(of: 2)
            && doubles.enumerated().allSatisfy { k, i in opens(i) == k.isMultiple(of: 2) }
        let singles = chars.indices.filter { chars[$0] == "'" }
        let apostrophes = !singles.isEmpty && singles.allSatisfy { before($0)?.isLetter == true }
        guard paired || apostrophes else { return text }
        var out = chars
        if paired {
            for (k, i) in doubles.enumerated() { out[i] = k.isMultiple(of: 2) ? "\u{201C}" : "\u{201D}" }
        }
        if apostrophes { for i in singles { out[i] = "\u{2019}" } }
        return String(out)
    }
}

/// The clue as the page's title: semibold at 22, lines balanced. It holds to three lines and steps
/// down to 20, then 17, only when it would run past them; at 17 it may take four. Past that a head
/// that stays put cuts it (`cut`), and a page that scrolls sets it whole.
struct EndgameClueTitle: View, Equatable {
    let text: String
    /// The reader's text size, as far as the page lets a title grow.
    var scale: CGFloat = 1
    let ink: Color
    var cut = true

    static let steps: [CGFloat] = [StoryType.second, StoryType.third, StoryType.prose]

    /// A headline at 22 and 20; at 17 several lines are read, so they open a little.
    static func leading(_ step: CGFloat) -> StoryType.Leading {
        step >= 19.5 ? .headline : .paragraph
    }

    /// The most a title stands tall: three lines at the first step, four at the last.
    static func room(scale: CGFloat) -> CGFloat {
        guard let first = steps.first, let last = steps.last else { return 0 }
        return max(
            3 * StoryType.line(first * scale, leading(first)),
            4 * StoryType.line(last * scale, leading(last))) + 1
    }

    private func set(_ step: CGFloat) -> some View {
        let size = step * scale
        return Text(verbatim: EndgameClueText.set(text))
            .font(.system(size: size, weight: .semibold))
            .tracking(StoryType.tracking(size))
            .lineSpacing(StoryType.leading(size, Self.leading(step)))
    }

    var body: some View {
        let last = Self.steps[Self.steps.count - 1]
        return StoryHug(height: Self.room(scale: scale)) {
            ViewThatFits(in: .vertical) {
                ForEach(Self.steps, id: \.self) { step in
                    StoryBalance { set(step).fixedSize(horizontal: false, vertical: true) }
                }
                if cut {
                    set(last).lineLimit(4)
                } else {
                    StoryBalance { set(last).fixedSize(horizontal: false, vertical: true) }
                }
            }
        }
        .foregroundStyle(ink)
        .frame(maxWidth: .infinity, alignment: .leading)
        // The label speaks it: "25 Across. Clue."
        .accessibilityHidden(true)
    }
}

/// The head's label: the open word's name, spelled out ("25 Across"), falling to the tag ("25A")
/// where the row cannot hold it. A screen reader hears it as the page's heading, with the clue.
struct EndgameClueLabel: View {
    let clue: EndgameClue
    let size: CGFloat
    let ink: Color
    let spoken: String

    var body: some View {
        ViewThatFits(in: .horizontal) {
            Text(verbatim: EndgameSentences.clueName(clue)).fixedSize()
            Text(verbatim: Copy.solve.clueTag(number: clue.number, direction: clue.direction.rawValue))
                .fixedSize()
        }
        .font(.system(size: size, weight: .medium))
        .foregroundStyle(ink)
        .lineLimit(1)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: spoken))
        .accessibilityAddTraits(.isHeader)
    }
}

/// Offers its content `height` and no more, and stands only as tall as the content then takes.
struct StoryHug: Layout {
    let height: CGFloat

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        subviews.first?.sizeThatFits(ProposedViewSize(width: proposal.width, height: height)) ?? .zero
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        subviews.first?.place(
            at: bounds.origin, proposal: ProposedViewSize(width: bounds.width, height: height))
    }
}

/// Evens a short text's lines: the narrowest width that keeps the lines it has, so a title breaks
/// into lines of a length.
struct StoryBalance: Layout {
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        guard let view = subviews.first else { return .zero }
        let full = view.sizeThatFits(proposal)
        guard let width = proposal.width, width.isFinite, width > 0, full.height > 0 else { return full }
        // `hi` is only ever a width the text was measured at and kept its lines.
        var hi = width
        var lo = min(width, full.width) / 2
        for _ in 0..<8 {
            let mid = (lo + hi) / 2
            if view.sizeThatFits(ProposedViewSize(width: mid, height: nil)).height > full.height + 0.5 {
                lo = mid
            } else {
                hi = mid
            }
        }
        return CGSize(width: min(width, hi.rounded(.up)), height: full.height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        subviews.first?.place(
            at: bounds.origin, proposal: ProposedViewSize(width: bounds.width, height: bounds.height))
    }
}
