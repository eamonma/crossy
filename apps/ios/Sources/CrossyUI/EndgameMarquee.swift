// The Marquee (owner ruling 2026-12-19, design/post-game/ENDGAME.md 5.9): after the finish the
// room's titles are a credits row at the head of its record, "The proofreader · Mara", "The seesaw ·
// Ivo and Sena", billed rarest first, each a press that plays that title's moment alone on the
// reveal's stage. On a phone it is the lead title and "+N", which lists the rest. The porcelain
// animals standing on the board are where each was earned. Titles stay off the share card.
//
// On iOS the room's head is the system's navigation bar, so the credits stand in the record's own
// head: the running line under the board, while the board rests on the finished room and the line
// has nothing else to say. The clue list's Titles section keeps the full list and Play again.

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
        HStack(spacing: 8) {
            if width == .regular {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 18) {
                        ForEach(marquee.items, id: \.index) { item($0) }
                    }
                }
            } else {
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
            HStack(spacing: 7) {
                Text(verbatim: item.name)
                    .font(.system(size: 17, weight: .semibold))
                    .tracking(EndgameType.tracking(17))
                    .foregroundStyle(ink)
                    .layoutPriority(1)
                if !item.people.isEmpty {
                    Text(verbatim: "·").foregroundStyle(ink.opacity(EndgameType.quiet))
                    HStack(spacing: 5) {
                        ForEach(Array(item.people.enumerated()), id: \.offset) { _, person in
                            Circle().fill(Color(rgb: person.color)).frame(width: 7, height: 7)
                        }
                        Text(verbatim: EndgameMarquee.names(item.people.map(\.name)))
                            .foregroundStyle(ink.opacity(EndgameType.quiet))
                    }
                    .font(.system(size: 15, weight: .medium))
                }
            }
            .lineLimit(1)
            .truncationMode(.tail)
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
