// What the play says, as Paper sets it (design/post-game/ENDGAME-SURFACE.md sections 2.5 and 8):
// a pick's sentence as a headline over its deck, the strip that tells a moment in play, and the
// "+M:SS" stamp.
//
// One grammar. What the play says is print: type on the room's own ground. What it says about
// time is ink: a slug with numerals in the ground's colour, square-cornered like a square of the
// board. Nothing here is a badge.

import CrossyDesign
import CrossyProtocol
import SwiftUI

/// A pick's paragraph with its first sentence leading and what followed it set quieter, as a
/// headline carries its deck. Same words, same order. Stacked, as a caption and its row set it,
/// the headline stands on its own lines and the deck under it two steps down the scale, each with
/// its lines evened, so a second sentence never starts at the end of a line.
struct EndgameSentenceView: View {
    let pick: RenderedPick
    let people: EndgamePeople
    let size: CGFloat
    let ink: Color
    var stacked = true
    /// The deck's size where it is stacked: two steps under the headline, at the reader's scale.
    var deckSize: CGFloat?
    /// Digits of one width, for a line whose count ticks: nothing beside a figure moves as it
    /// changes. Run-on setting only.
    var tabular = false

    /// How many characters the first sentence runs to.
    private var leadCount: Int {
        guard pick.pick.sentences.count > 1 else { return .max }
        let p = pick.pick
        let first = EndgamePick(
            slot: p.slot, kind: p.kind, atSeconds: p.atSeconds, playFromSeconds: p.playFromSeconds,
            cells: p.cells, sentences: Array(p.sentences.prefix(1)))
        return EndgameSentences.render(first, nameOf: people.name)?.text.count ?? .max
    }

    /// The paragraph cut after its first `lead` characters. `trimmed` drops the space that joined
    /// the two, for setting them on lines of their own.
    static func split(_ parts: [SentencePart], lead: Int, trimmed: Bool = true)
        -> (lead: [SentencePart], deck: [SentencePart])
    {
        var left = lead
        var head: [SentencePart] = []
        var deck: [SentencePart] = []
        for part in parts {
            switch part {
            case .text(let t):
                let first = String(t.prefix(max(0, left)))
                let rest = String(t.dropFirst(first.count))
                if !first.isEmpty { head.append(.text(first)) }
                if !rest.isEmpty { deck.append(.text(rest)) }
                left = left == .max ? .max : max(0, left - t.count)
            case .person(_, let name):
                if left > 0 { head.append(part) } else { deck.append(part) }
                left = left == .max ? .max : max(0, left - name.count)
            }
        }
        guard trimmed else { return (head, deck) }
        while case .text(let t)? = deck.first {
            let cut = String(t.drop(while: \.isWhitespace))
            if cut.isEmpty { deck.removeFirst() } else { deck[0] = .text(cut); break }
        }
        return (head, deck)
    }

    private func run(_ parts: [SentencePart], leading: Bool, size: CGFloat) -> Text {
        func styled(_ s: String) -> Text {
            Text(verbatim: s)
                .fontWeight(leading ? .semibold : .regular)
                .foregroundStyle(ink.opacity(leading ? 1 : EndgameType.quiet))
        }
        var out = Text(verbatim: "")
        for part in parts {
            switch part {
            case .text(let t): out = Text("\(out)\(styled(t))")
            case .person(let id, let name):
                // The dot sits on the lowercase's middle, so it reads as part of the name.
                let dot = Text(Image(systemName: "circle.fill"))
                    .font(.system(size: size * 0.42))
                    .baselineOffset(size * 0.11)
                    .foregroundStyle(Color(rgb: people.color(id)))
                // A name never parts from its dot.
                out = Text("\(out)\(dot)\(Text(verbatim: "\u{202F}"))\(styled(name))")
            }
        }
        return out
    }

    var body: some View {
        let cut = Self.split(pick.parts, lead: leadCount, trimmed: stacked)
        Group {
            if stacked {
                let small = deckSize ?? EndgameType.deck(of: size)
                VStack(alignment: .leading, spacing: size * 0.16) {
                    EndgameBalance {
                        run(cut.deck.isEmpty ? EndgameType.unwidowed(cut.lead) : cut.lead, leading: true, size: size)
                            .font(.system(size: size))
                            .tracking(EndgameType.tracking(size))
                            .lineSpacing(EndgameType.leading(size, .headline))
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    if !cut.deck.isEmpty {
                        EndgameBalance {
                            // Read, not shown: a deck takes no tracking at any size.
                            run(EndgameType.unwidowed(cut.deck), leading: false, size: small)
                                .font(.system(size: small))
                                .lineSpacing(EndgameType.leading(small, .prose))
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                }
            } else {
                // Run on at one size: headline and what follows, the last two words bound.
                let lead = cut.deck.isEmpty ? EndgameType.unwidowed(cut.lead) : cut.lead
                Text("\(run(lead, leading: true, size: size))\(run(EndgameType.unwidowed(cut.deck), leading: false, size: size))")
                    .font(tabular ? .system(size: size).monospacedDigit() : .system(size: size))
                    .tracking(EndgameType.tracking(size))
                    .lineSpacing(EndgameType.leading(size, .paragraph))
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: pick.text))
    }
}

/// Evens a short text's lines: the narrowest width that keeps the lines it has, so a headline
/// breaks into lines of a length and no last word is left alone.
struct EndgameBalance: Layout {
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

    func placeSubviews(
        in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()
    ) {
        subviews.first?.place(
            at: bounds.origin, proposal: ProposedViewSize(width: bounds.width, height: bounds.height))
    }
}

/// The strip (section 2.5, iOS): the moment up as one line in the band under the board, its
/// first sentence alone, never half the screen. It is set at 17 pt and steps down to 15 before it
/// would run past the edge; two lines at 15 are the last resort, and a sentence longer still runs
/// on past the band rather than be cut, so a line is never clipped. A
/// stamp stands at the band's far end, beside the line when there is room for both at the line's
/// own size, else it gives way. The line comes in on a fade over ARRIVE and dissolves in place.
///
/// A line that counts while its moment happens holds still: it is sized and placed for the
/// sentence as sent, its digits are of one width, and only the figures change.
struct EndgameStripView: View {
    /// The moment up as told now (`EndgameLive.told`), first sentence only; nil for none.
    let line: RenderedPick?
    /// The same sentence as it was sent, what the line is sized for. Nil sizes it for itself.
    var sent: RenderedPick?
    let people: EndgamePeople
    /// The reader's text size, capped at `EndgameStrip.most`.
    let scale: CGFloat
    let ink: Color
    let ground: Color
    /// The line's age and what is left of it as it fades, as the clock has them.
    let age: Double
    let out: Double
    let arrive: Double
    /// The stamp up, if any, and its life and press.
    let stamp: EndgameClock.StampUp?
    let life: Double
    let press: Double

    private func words(_ pick: RenderedPick, _ size: CGFloat, lines: Int) -> some View {
        EndgameSentenceView(
            pick: pick, people: people, size: size * scale, ink: ink, stacked: false, tabular: true
        )
        .lineLimit(lines > 0 ? lines : nil)
    }

    /// The line at one size: the sentence as sent holds its room, unseen, and the line as told
    /// now is set on it from the leading edge.
    private func text(_ pick: RenderedPick, _ size: CGFloat, lines: Int = 1) -> some View {
        words(sent ?? pick, size, lines: lines)
            .hidden()
            .overlay(alignment: .topLeading) {
                words(pick, size, lines: lines)
                    .fixedSize(horizontal: lines > 0, vertical: true)
            }
            .opacity(EndgamePaperPage.shown(age: age, out: out, arrive: arrive))
    }

    @ViewBuilder
    private var stampView: some View {
        if let s = stamp {
            EndgameStampView(
                seconds: s.seconds, age: s.age, life: life, press: press, ink: ink, ground: ground)
        }
    }

    var body: some View {
        if let pick = line {
            // Checked across and down: a line must fit the width, two lines at 15 the band.
            ViewThatFits(in: [.horizontal, .vertical]) {
                ForEach(EndgameStrip.sizes, id: \.self) { size in
                    if stamp != nil {
                        HStack(spacing: 12) {
                            text(pick, size).fixedSize()
                            Spacer(minLength: 0)
                            stampView
                        }
                    }
                    text(pick, size).fixedSize()
                }
                // Two lines at 15 where they fit the band; past that a long name runs on over the
                // page's fade rather than be cut: never "...at 20".
                text(pick, EndgameStrip.sizes.last ?? 15, lines: 0)
                    .fixedSize(horizontal: false, vertical: true)
                text(pick, EndgameStrip.sizes.last ?? 15, lines: 0)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .id(pick.pick.slot + "\(pick.pick.atSeconds)")
        } else {
            HStack {
                Spacer(minLength: 0)
                stampView
            }
        }
    }
}

/// A slug of ink with its numerals in the ground's colour: how the play marks time.
/// Square-cornered, a square of the board's own black, never a capsule.
struct EndgameSlug: View {
    let text: String
    let ink: Color
    let ground: Color
    var size: CGFloat = EndgameType.time

    var body: some View {
        Text(verbatim: text)
            .font(.system(size: size, weight: .semibold).monospacedDigit())
            .foregroundStyle(ground)
            .padding(.horizontal, (size * 0.5).rounded())
            .frame(height: (size * 1.62).rounded())
            .background(RoundedRectangle(cornerRadius: size * 0.34, style: .continuous).fill(ink))
            .fixedSize()
    }
}

/// "+2:40": a silence cut to a beat, stamped. It lands pressed down from a little large, stands,
/// and dissolves in its last quarter without moving.
struct EndgameStampView: View {
    let seconds: Double
    /// Wall seconds since it appeared.
    let age: Double
    /// STAMP and PRESS, the clock's: how long it stays and how long it takes to land.
    let life: Double
    let press: Double
    let ink: Color
    let ground: Color

    var body: some View {
        let e = EndgamePaperPage.stamp(age: age, life: life, press: press)
        EndgameSlug(text: EndgameStamp.text(seconds), ink: ink, ground: ground)
            .scaleEffect(e.scale)
            .opacity(e.opacity)
            .accessibilityElement()
            .accessibilityLabel(Text(verbatim: EndgameStamp.spoken(seconds)))
    }
}
