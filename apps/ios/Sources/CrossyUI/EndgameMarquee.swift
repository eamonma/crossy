// The Marquee (owner ruling 2026-12-19, design/post-game/ENDGAME.md 5.9): after the finish the
// room's titles are a credits row at the head of its record, "The proofreader · Mara", "The seesaw ·
// Ivo and Sena", billed rarest first, each a press that plays that title's moment alone on the
// reveal's stage. On a phone it is the lead title and "+N", which lists the rest. The porcelain
// animals standing on the board are where each was earned. Titles stay off the share card.
//
// On iOS the room's head is the system's navigation bar, so the credits stand in the record's own
// head: the running line under the board, while the board rests on the finished room and the line
// has nothing else to say. The clue list's Titles section keeps the full list and Play again.
//
// Names are never cut short: who does not fit beside the title goes beneath it, stacked one to a
// line if need be (EndgameMarqueeCredit), and the running line grows to hold them.

import CrossyCopy
import CrossyDesign
import SwiftUI

struct EndgameMarquee: Equatable {
    struct Item: Equatable {
        /// The title's place in the order the reveal played them.
        let index: Int
        let name: String
        /// Who earned it; nobody for the room's moment.
        let people: [EndgameTitlesReveal.Credits.Person]
    }

    /// Billed rarest first (EndgameAnimals.marquee).
    let items: [Item]

    var lead: Item? { items.first }
    var more: [Item] { Array(items.dropFirst()) }

    /// The credits for the titles at rest; nil while the reveal plays and for a room without titles.
    static func make(_ credits: EndgameTitlesReveal.Credits?) -> EndgameMarquee? {
        guard let rows = credits?.rows, !rows.isEmpty else { return nil }
        return EndgameMarquee(
            items: EndgameAnimals.marquee(count: rows.count).map {
                Item(index: $0, name: rows[$0].name, people: rows[$0].people)
            })
    }

    /// "Mara", "Ivo and Sena", "Ana, Ben, and Cleo".
    static func names(_ names: [String]) -> String {
        switch names.count {
        case 0: return ""
        case 1: return names[0]
        case 2: return Copy.common.list.two(first: names[0], second: names[1])
        default:
            return Copy.common.list.last(rest: CopyList.series(Array(names.dropLast())), last: names.last!)
        }
    }

    /// What a screen reader hears for one title: its name, and who.
    static func label(_ item: Item) -> String {
        item.people.isEmpty
            ? item.name : Copy.endgame.reveal.marquee.item(name: item.name, people: names(item.people.map(\.name)))
    }
}

/// The credits in the running line: on a phone the lead title and "+N"; wider, every title in a row.
struct EndgameMarqueeView: View {
    let marquee: EndgameMarquee
    let ground: GridGround
    let play: (Int) -> Void

    @Environment(\.horizontalSizeClass) private var width

    private var ink: Color { Color(rgb: ground.tokens.ink) }

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            if width == .regular {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 18) {
                        ForEach(marquee.items, id: \.index) { item($0) }
                    }
                }
            } else {
                // The lead may run to more lines than one; "+N" stays level with its title.
                if let lead = marquee.lead { item(lead) }
                if !marquee.more.isEmpty { more }
                Spacer(minLength: 0)
            }
        }
    }

    private func item(_ item: EndgameMarquee.Item) -> some View {
        Button {
            play(item.index)
        } label: {
            EndgameMarqueeCredit(item: item, ink: ink)
                .padding(.vertical, 4)
                .frame(minHeight: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text(verbatim: EndgameMarquee.label(item)))
        .accessibilityHint(Text(verbatim: Copy.endgame.reveal.marquee.play))
    }

    private var more: some View {
        Menu {
            ForEach(marquee.more, id: \.index) { item in
                Button {
                    play(item.index)
                } label: {
                    if item.people.isEmpty {
                        Text(verbatim: item.name)
                    } else {
                        Text(verbatim: item.name)
                        Text(verbatim: EndgameMarquee.names(item.people.map(\.name)))
                    }
                }
                .accessibilityLabel(Text(verbatim: EndgameMarquee.label(item)))
            }
        } label: {
            Text(verbatim: Copy.endgame.reveal.marquee.more(count: marquee.more.count))
                .font(.system(size: 15, weight: .semibold).monospacedDigit())
                .foregroundStyle(ink)
                .padding(.horizontal, 10)
                .frame(minWidth: 44, minHeight: 30)
                .overlay(Capsule().strokeBorder(ink.opacity(0.22), lineWidth: 1))
                .frame(minHeight: 44)
                .contentShape(Rectangle())
        }
        .accessibilityLabel(Text(verbatim: Copy.endgame.reveal.marquee.moreLabel(count: marquee.more.count)))
    }
}

/// One credit at full size, never cut short: the title, then who beside it while that fits on the
/// line; otherwise who goes beneath the title, as a row while that fits, else one to a line.
/// ViewThatFits rather than EndgameNameStack: the row and the stack say who differently (the dots
/// together before "Ivo and Sena", against a dot by each name).
struct EndgameMarqueeCredit: View {
    let item: EndgameMarquee.Item
    let ink: Color

    var body: some View {
        let title = Text(verbatim: item.name)
            .font(.system(size: 17, weight: .semibold))
            .tracking(EndgameType.tracking(17))
            .foregroundStyle(ink)
            .fixedSize(horizontal: false, vertical: true)
        if item.people.isEmpty {
            title
        } else {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 7) {
                    title
                    Text(verbatim: "·").foregroundStyle(ink.opacity(EndgameType.quiet))
                    together(item.people)
                }
                VStack(alignment: .leading, spacing: 2) {
                    title
                    together(item.people)
                }
                VStack(alignment: .leading, spacing: 2) {
                    title
                    EndgameNameStack(alignment: .leading, spacing: 14, lineSpacing: 2) {
                        ForEach(Array(item.people.enumerated()), id: \.offset) { _, person in
                            HStack(alignment: .firstTextBaseline, spacing: 5) {
                                dot(person)
                                Text(verbatim: person.name)
                                    .foregroundStyle(ink.opacity(EndgameType.quiet))
                                    .fixedSize(horizontal: false, vertical: true)
                            }
                        }
                    }
                    .font(.system(size: 15, weight: .medium))
                }
            }
        }
    }

    /// Who, on one line: their dots, then their names as a list.
    private func together(_ people: [EndgameTitlesReveal.Credits.Person]) -> some View {
        HStack(spacing: 5) {
            ForEach(Array(people.enumerated()), id: \.offset) { _, person in dot(person) }
            Text(verbatim: EndgameMarquee.names(people.map(\.name)))
                .foregroundStyle(ink.opacity(EndgameType.quiet))
        }
        .font(.system(size: 15, weight: .medium))
        .fixedSize()
    }

    private func dot(_ person: EndgameTitlesReveal.Credits.Person) -> some View {
        Circle().fill(Color(rgb: person.color)).frame(width: 7, height: 7)
            // Sat on the baseline: centred on the lower-case letters beside it.
            .alignmentGuide(.firstTextBaseline) { $0[.bottom] }
    }
}
