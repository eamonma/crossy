// What the play says, as Paper sets it (design/post-game/ENDGAME-SURFACE.md sections 2.5 and 8):
// a pick's sentence as a headline over its deck, the caption that arrives with it, the "+M:SS"
// stamp and the head's count.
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
                    .font(.system(size: size))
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

/// The caption: the pick's sentence as a headline over its deck at the page's step (`base`) times
/// the reader's text size (`scale`), set as its row is, stepping down the scale only when the slot
/// (`room`) runs out. It arrives from 6 pt below on a row's curve and leaves on a dissolve that
/// does not move.
struct EndgameCaptionView: View {
    let pick: RenderedPick
    let people: EndgamePeople
    let base: CGFloat
    let scale: CGFloat
    let ink: Color
    /// Wall seconds since it appeared.
    let age: Double
    /// What is left of it as it fades: the clock's linear fade, eased here.
    let out: Double
    /// The slot's height.
    let room: CGFloat
    let arrive: Double

    var body: some View {
        EndgameCaptionType(pick: pick, people: people, base: base, scale: scale, ink: ink, room: room)
            .equatable()
            .opacity(EndgamePaperPage.shown(age: age, out: out, arrive: arrive))
            .offset(y: EndgamePaperPage.arrival(age: age, arrive: arrive))
            .id(pick.pick.slot + "\(pick.pick.atSeconds)")
            .accessibilityAddTraits(.updatesFrequently)
    }
}

/// The caption's type. Equatable, so a frame that only moves or fades it sets nothing again.
private struct EndgameCaptionType: View, Equatable {
    let pick: RenderedPick
    let people: EndgamePeople
    let base: CGFloat
    let scale: CGFloat
    let ink: Color
    let room: CGFloat

    nonisolated static func == (a: EndgameCaptionType, b: EndgameCaptionType) -> Bool {
        a.pick == b.pick && a.base == b.base && a.scale == b.scale && a.ink == b.ink && a.room == b.room
            && a.people == b.people
    }

    var body: some View {
        ViewThatFits(in: .vertical) {
            ForEach(EndgameType.descent(from: base), id: \.self) { step in
                EndgameSentenceView(
                    pick: pick, people: people, size: step * scale, ink: ink,
                    deckSize: EndgameType.deck(of: step) * scale)
            }
        }
        .frame(maxHeight: room, alignment: .topLeading)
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

/// "60 / 186" in a slot as wide as it will ever be, so nothing beside it moves as it gains a digit.
struct EndgameCount: View {
    let text: String
    let widest: String

    var body: some View {
        ZStack(alignment: .leading) {
            Text(verbatim: widest).hidden().accessibilityHidden(true)
            Text(verbatim: text)
        }
        .monospacedDigit()
        .lineLimit(1)
    }
}
