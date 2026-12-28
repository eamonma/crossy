// The Marquee (owner ruling 2026-12-19, design/post-game/ENDGAME.md 5.9): after the finish the room's
// titles are a credits row under the board, "The proofreader · Mara", "The seesaw · Ivo and Sena", billed
// rarest first, each a press that plays that title's moment alone on the reveal's stage. The website's
// row (apps/web/src/endgame/titles/credits-row.css): every title on one line that scrolls sideways, a
// hairline between them and the end faded, so no title waits behind a menu and no name is cut short. The
// porcelain animals standing on the board are where each was earned. Titles stay off the share card.
//
// It stands in the running line while the board rests on the finished room and the line has nothing else
// to say. The clue list's Titles section keeps the full list and Play again.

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
        CopyList.names(names)
    }

    /// What a screen reader hears for one title: its name, and who.
    static func label(_ item: Item) -> String {
        item.people.isEmpty
            ? item.name : Copy.endgame.reveal.marquee.item(name: item.name, people: names(item.people.map(\.name)))
    }
}

/// The credits: every title in one line.
struct EndgameMarqueeView: View {
    let marquee: EndgameMarquee
    let ground: GridGround
    /// The reader's text size.
    var scale: CGFloat = 1
    let play: (Int) -> Void

    /// The row's least height, and how far its end is faded.
    static let least: CGFloat = 48
    static let fade: CGFloat = 24

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            EndgameMarqueeRow(marquee: marquee, ground: ground, scale: scale, play: play)
        }
        .scrollBounceBehavior(.basedOnSize, axes: .horizontal)
        .mask {
            HStack(spacing: 0) {
                Color.black
                LinearGradient(colors: [.black, .clear], startPoint: .leading, endPoint: .trailing)
                    .frame(width: Self.fade)
            }
        }
        .overlay(alignment: .bottom) { Rectangle().fill(Color(rgb: ground.tokens.gridLine)).frame(height: 1) }
        .accessibilityElement(children: .contain)
        .accessibilityLabel(Text(verbatim: Copy.endgame.reveal.list.title))
    }
}

/// What the row scrolls.
struct EndgameMarqueeRow: View {
    let marquee: EndgameMarquee
    let ground: GridGround
    var scale: CGFloat = 1
    let play: (Int) -> Void

    var body: some View {
        HStack(spacing: 0) {
            ForEach(Array(marquee.items.enumerated()), id: \.element.index) { i, item in
                if i > 0 {
                    Rectangle().fill(Color(rgb: ground.tokens.gridLine)).frame(width: 1, height: 18 * scale)
                        .padding(.horizontal, 2)
                }
                Button {
                    play(item.index)
                } label: {
                    EndgameMarqueeCredit(item: item, ink: Color(rgb: ground.tokens.ink), scale: scale)
                        .padding(.horizontal, 10)
                        .frame(minHeight: 44)
                }
                .buttonStyle(MarqueePress(fill: Color(rgb: ground.tokens.ink).opacity(0.07)))
                .accessibilityLabel(Text(verbatim: EndgameMarquee.label(item)))
                .accessibilityHint(Text(verbatim: Copy.endgame.reveal.marquee.play))
            }
        }
        .padding(.horizontal, 12)
        .frame(minHeight: EndgameMarqueeView.least)
    }
}

/// One credit on its line, whole: the title, then a dot in each person's colour and their names.
struct EndgameMarqueeCredit: View {
    let item: EndgameMarquee.Item
    let ink: Color
    var scale: CGFloat = 1

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text(verbatim: item.name)
                .font(.system(size: 20 * scale, weight: .semibold))
                .tracking(EndgameType.tracking(20 * scale))
                .foregroundStyle(ink)
            if !item.people.isEmpty {
                HStack(alignment: .firstTextBaseline, spacing: 4) {
                    Text(verbatim: "·").padding(.trailing, 2)
                    ForEach(Array(item.people.enumerated()), id: \.offset) { _, person in
                        Circle().fill(Color(rgb: person.color)).frame(width: 7, height: 7)
                            // Centred on the letters beside it.
                            .alignmentGuide(.firstTextBaseline) { $0[.bottom] + 1 * scale }
                    }
                    Text(verbatim: EndgameMarquee.names(item.people.map(\.name))).padding(.leading, 2)
                }
                .font(.system(size: EndgameType.note * scale, weight: .medium))
                .foregroundStyle(ink.opacity(EndgameType.quiet))
            }
        }
        .lineLimit(1)
        .fixedSize()
    }
}

/// A credit under the finger: a quiet ground comes up behind it.
private struct MarqueePress: ButtonStyle {
    let fill: Color

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .background(configuration.isPressed ? fill : .clear, in: RoundedRectangle(cornerRadius: 6, style: .continuous))
            .contentShape(Rectangle())
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(.easeOut(duration: 0.15), value: configuration.isPressed)
    }
}

/// How the row comes in once the ceremony is over: wiped down from its top.
struct MarqueeArrival: ViewModifier {
    let shown: Double

    func body(content: Content) -> some View {
        content
            .opacity(shown)
            .mask(alignment: .top) { Rectangle().scaleEffect(x: 1, y: shown, anchor: .top) }
    }

    /// The page under the row, as the row comes and goes.
    static let makesRoom = Animation.easeOut(duration: 0.24)

    static var transition: AnyTransition {
        .asymmetric(
            insertion: .modifier(active: MarqueeArrival(shown: 0), identity: MarqueeArrival(shown: 1))
                .animation(.timingCurve(0.16, 1, 0.3, 1, duration: 0.32)),
            removal: .opacity.animation(.easeOut(duration: 0.2)))
    }
}
