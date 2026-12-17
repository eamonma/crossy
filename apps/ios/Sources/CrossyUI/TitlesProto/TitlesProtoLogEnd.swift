#if DEBUG
// PROTOTYPE, debug builds only. The end of the log on a phone, in each direction: the finished
// board up top as the endgame keeps it, Paper's last row (the finished board, its time hung in the
// margin), and what closes the log after it.
//
//   Curtain call  the credits as a still block, set like the end of a film: a name in its
//                 colour, the title large, the fact small. A pair's title stands between their
//                 names. The room title is the closing card, in the serif.
//   Place cards   the board keeps the titles: a row lifts its squares on the board and pins its
//                 name to them. The room title is the board's caption.
//   Take a bow    one card a person, swiped: their squares lit on a small board, their name and
//                 title. The last card is everyone, under the room title.
//
// Prototype strings ("Taking a bow", "Everyone") sit inline here and are marked as such.

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import SwiftUI

/// Paper's measures, the endgame's own: the margin the times hang in, and the gutter past it.
enum TitlesPaper {
    static let margin: CGFloat = 60
    static let timeInset: CGFloat = 9
    static let gutter: CGFloat = 13
    static let trailing: CGFloat = 20
    static let quiet = 0.62
}

/// Prototype strings, not in the catalog.
enum TitlesProtoText {
    static let takingABow = "Taking a bow"
    static let everyone = "Everyone"
    static let youre = "You're"
    static let onTheTV = "On the TV"
    static let credits = "Credits"
    static let yourBow = "Your bow"
}

struct TitlesProtoLogEnd: View {
    let room: TitlesProto.Room
    let direction: TitlesDirection
    let ground: GridGround
    let still: Bool
    let viewer: String

    @State private var chosen: Int?

    private var cards: [TitlesProtoCard] { room.cards(direction) }
    private var ink: Color { ground.inkColor }

    /// Place cards: the row the board shows, the viewer's own until another is chosen.
    private var lifted: TitlesProtoCard? {
        let people = cards.filter { $0.kind != .room }
        if let chosen, let card = people.first(where: { $0.id == chosen }) { return card }
        return people.first { $0.people.contains { $0.userId == viewer } } ?? people.first
    }

    var body: some View {
        VStack(spacing: 0) {
            TitlesProtoTopBar(ground: ground, title: room.headline)
                .padding(.bottom, 6)
            board
                .frame(maxHeight: 292)
                .padding(.horizontal, 8)
            if direction == .cards, let title = room.roomTitle {
                caption(title)
            }
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    finishRow
                    switch direction {
                    case .curtain: curtain
                    case .cards: placeRows
                    case .bow: bows
                    }
                    Color.clear.frame(height: 96)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .defaultScrollAnchor(direction == .bow ? .top : .bottom)
            .scrollIndicators(.hidden)
            .clipped()
        }
        .overlay(alignment: .bottom) {
            TitlesProtoBar(ground: ground, label: Copy.endgame.log.finished, symbol: "play.fill")
                .padding(.bottom, 4)
        }
        .background(ground.canvasColor)
    }

    // MARK: - The board

    @ViewBuilder private var board: some View {
        switch direction {
        case .curtain:
            TitlesProtoBoard(room: room, ground: ground, wash: .owners)
        case .cards:
            let card = lifted
            let color = card?.people.first.map(ground.color)
            TitlesProtoBoard(
                room: room, ground: ground, wash: .plain, lit: Set(card?.cells ?? []),
                litColor: color, dim: card == nil ? 0 : 0.35
            )
            .overlay {
                GeometryReader { geo in
                    if let card { pin(card, in: geo.size) }
                }
            }
            .animation(still ? .easeOut(duration: 0.15) : .snappy(duration: 0.32), value: card?.id)
        case .bow:
            TitlesProtoBoard(room: room, ground: ground, wash: .owners)
        }
    }

    /// A place card on the board, beside the squares it names: above them where there is room,
    /// else below.
    private func pin(_ card: TitlesProtoCard, in size: CGSize) -> some View {
        let box = TitlesProtoBoard.bounds(of: card.cells, in: room) ?? .zero
        let side = min(size.width / CGFloat(room.cols), size.height / CGFloat(room.rows))
        let w = side * CGFloat(room.cols)
        let h = side * CGFloat(room.rows)
        let ox = (size.width - w) / 2
        let oy = (size.height - h) / 2
        let above = box.minY > 0.12
        let y = oy + (above ? box.minY * h - 6 : box.maxY * h + 6)
        let x = ox + box.midX * w
        return PlaceCard(card: card, ground: ground)
            .fixedSize()
            .alignmentGuide(.top) { d in above ? d.height : 0 }
            .position(x: min(max(x, 110), size.width - 110), y: y + (above ? -16 : 16))
            .transition(still ? .opacity : .scale(scale: 0.9).combined(with: .opacity))
            .id(card.id)
    }

    private func caption(_ title: (name: String, detail: String)) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(verbatim: title.name)
                .font(.system(size: 17, weight: .semibold, design: .serif))
            Text(verbatim: title.detail)
                .font(.system(size: 13, weight: .medium))
                .foregroundStyle(ink.opacity(TitlesPaper.quiet))
        }
        .foregroundStyle(ink)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 12)
        .padding(.top, 8)
        .padding(.bottom, 4)
    }

    // MARK: - Paper's last row

    private func time(_ seconds: Double) -> some View {
        Text(verbatim: EndgameSentences.clockDigits(seconds))
            .font(.system(size: 13, weight: .medium).monospacedDigit())
            .foregroundStyle(ink.opacity(TitlesPaper.quiet))
            .frame(width: TitlesPaper.margin - TitlesPaper.timeInset, alignment: .trailing)
    }

    private var finishRow: some View {
        HStack(alignment: .firstTextBaseline, spacing: 0) {
            time(room.finishSeconds)
            Spacer().frame(width: TitlesPaper.timeInset + TitlesPaper.gutter)
            Text(verbatim: Copy.endgame.log.finished)
                .font(.system(size: 22, weight: .semibold))
                .foregroundStyle(ink)
        }
        .padding(.vertical, 14)
        .overlay(alignment: .leading) {
            Rectangle().fill(ink).frame(width: 9, height: 2)
        }
    }

    // MARK: - Curtain call

    private var curtain: some View {
        VStack(spacing: 34) {
            Rectangle().fill(ink.opacity(0.25)).frame(width: 36, height: 1)
                .padding(.top, 18)
            ForEach(cards.filter { $0.kind != .room }) { card in
                CurtainCredit(card: card, ground: ground)
            }
            if let title = cards.first(where: { $0.kind == .room }) {
                VStack(spacing: 8) {
                    Text(verbatim: title.name)
                        .font(.system(size: 34, weight: .semibold, design: .serif))
                        .tracking(-0.6)
                    Text(verbatim: title.detail)
                        .font(.system(size: 15))
                        .foregroundStyle(ink.opacity(TitlesPaper.quiet))
                }
                .padding(.top, 22)
            }
        }
        .multilineTextAlignment(.center)
        .foregroundStyle(ink)
        .frame(maxWidth: .infinity)
        .padding(.horizontal, 24)
    }

    // MARK: - Place cards

    private var placeRows: some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(cards.filter { $0.kind != .room }) { card in
                let on = card.id == lifted?.id
                Button {
                    chosen = card.id
                } label: {
                    PlaceRow(card: card, ground: ground, on: on)
                }
                .buttonStyle(.plain)
            }
        }
        .animation(.easeOut(duration: 0.2), value: lifted?.id)
    }

    // MARK: - Take a bow

    private var bows: some View {
        let stage = cards.filter { $0.kind != .room }
        let closing = cards.first { $0.kind == .room }
        return ScrollView(.horizontal) {
            LazyHStack(spacing: 12) {
                ForEach(stage) { card in
                    BowCard(room: room, card: card, ground: ground, together: false)
                        .containerRelativeFrame(.horizontal) { w, _ in w - 56 }
                }
                BowCard(
                    room: room,
                    card: closing
                        ?? TitlesProtoCard(
                            id: -1, kind: .room, people: room.people, name: "", detail: "",
                            cells: []),
                    ground: ground, together: true
                )
                .containerRelativeFrame(.horizontal) { w, _ in w - 56 }
            }
            .scrollTargetLayout()
        }
        .contentMargins(.horizontal, 28, for: .scrollContent)
        .scrollTargetBehavior(.viewAligned)
        .scrollIndicators(.hidden)
        .padding(.top, 8)
    }
}

// MARK: - Pieces

/// One credit as the end of a film sets it.
struct CurtainCredit: View {
    let card: TitlesProtoCard
    let ground: GridGround
    var scale: CGFloat = 1

    private var ink: Color { ground.inkColor }

    var body: some View {
        VStack(spacing: 6 * scale) {
            switch card.kind {
            case .credit:
                TitlesName(person: card.people[0], ground: ground, size: 15 * scale)
                title
            case .shared where card.people.count == 2:
                // A pair's title stands between their two names; on a narrow line the names go over it.
                ViewThatFits(in: .horizontal) {
                    HStack(alignment: .firstTextBaseline, spacing: 14 * scale) {
                        TitlesName(person: card.people[0], ground: ground, size: 15 * scale)
                        Text(verbatim: card.name)
                            .font(.system(size: 22 * scale, weight: .semibold)).fixedSize()
                        TitlesName(person: card.people[1], ground: ground, size: 15 * scale)
                    }
                    VStack(spacing: 6 * scale) {
                        names
                        title
                    }
                }
            case .shared:
                names
                title
            case .bows:
                Text(verbatim: TitlesProtoText.takingABow.uppercased())
                    .font(.system(size: 12 * scale, weight: .semibold)).tracking(1.6)
                    .foregroundStyle(ink.opacity(TitlesPaper.quiet))
                names
            case .room:
                EmptyView()
            }
            if !card.detail.isEmpty {
                Text(verbatim: card.detail)
                    .font(.system(size: 15 * scale))
                    .foregroundStyle(ink.opacity(TitlesPaper.quiet))
            }
        }
        .foregroundStyle(ink)
        .accessibilityElement(children: .combine)
    }

    private var title: some View {
        Text(verbatim: card.name)
            .font(.system(size: 28 * scale, weight: .semibold))
            .tracking(-0.45 * scale)
    }

    private var names: some View {
        HStack(spacing: 14 * scale) {
            ForEach(card.people, id: \.userId) {
                TitlesName(person: $0, ground: ground, size: 15 * scale)
            }
        }
    }
}

/// A title pinned to the board: the person's colour, the name.
struct PlaceCard: View {
    let card: TitlesProtoCard
    let ground: GridGround

    var body: some View {
        HStack(spacing: 6) {
            HStack(spacing: -3) {
                ForEach(card.people, id: \.userId) {
                    TitlesDot(color: ground.color($0), size: 9)
                        .overlay(Circle().stroke(ground.canvasColor, lineWidth: 1.5))
                }
            }
            Text(verbatim: card.name.isEmpty ? card.people.map(\.name).joined(separator: ", ") : card.name)
                .font(.system(size: 13, weight: .semibold))
                .lineLimit(1)
        }
        .foregroundStyle(ground.inkColor)
        .padding(.horizontal, 10)
        .padding(.vertical, 6)
        .background(
            Capsule().fill(Color(rgb: ground.tokens.cell))
                .shadow(color: .black.opacity(ground.isDark ? 0.5 : 0.16), radius: 8, y: 3)
        )
        .overlay(
            Capsule().strokeBorder(
                (card.people.first.map(ground.color) ?? ground.inkColor).opacity(0.7),
                lineWidth: 1.5))
    }
}

/// A row of Paper for one title: its moment in the margin, the names in their colours, the title
/// as the row's sentence and its fact as the deck.
struct PlaceRow: View {
    let card: TitlesProtoCard
    let ground: GridGround
    let on: Bool

    private var ink: Color { ground.inkColor }

    var body: some View {
        HStack(alignment: .top, spacing: 0) {
            Group {
                if let at = card.at {
                    Text(verbatim: EndgameSentences.clockDigits(at))
                        .font(.system(size: 13, weight: .medium).monospacedDigit())
                        .foregroundStyle(ink.opacity(TitlesPaper.quiet))
                } else {
                    Text(verbatim: "")
                }
            }
            .frame(width: TitlesPaper.margin - TitlesPaper.timeInset, alignment: .trailing)
            .padding(.top, 3)
            Spacer().frame(width: TitlesPaper.timeInset + TitlesPaper.gutter)
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 10) {
                    ForEach(card.people, id: \.userId) {
                        TitlesName(person: $0, ground: ground, size: 13)
                    }
                }
                if !card.name.isEmpty {
                    Text(verbatim: card.name).font(.system(size: 22, weight: .semibold))
                }
                if !card.detail.isEmpty {
                    Text(verbatim: card.detail).font(.system(size: 15))
                        .foregroundStyle(ink.opacity(TitlesPaper.quiet))
                }
            }
            .padding(.trailing, TitlesPaper.trailing)
            Spacer(minLength: 0)
        }
        .foregroundStyle(ink)
        .opacity(on ? 1 : 0.5)
        .padding(.vertical, 10)
        .overlay(alignment: .leading) {
            if on, let who = card.people.first {
                Rectangle().fill(ground.color(who)).frame(width: 3)
                    .padding(.leading, TitlesPaper.margin - 1.5)
                    .padding(.vertical, 8)
            }
        }
        .contentShape(Rectangle())
    }
}

/// One person on stage: their squares lit, their name and title. `together` is the last card:
/// everyone, under the room title.
struct BowCard: View {
    let room: TitlesProto.Room
    let card: TitlesProtoCard
    let ground: GridGround
    let together: Bool

    private var ink: Color { ground.inkColor }
    private var lead: TitlesProto.Person? { together ? nil : card.people.first }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            board
                .frame(maxWidth: .infinity)
                .frame(height: 140)
            VStack(alignment: .leading, spacing: 4) {
                if together {
                    HStack(spacing: 10) {
                        ForEach(room.people, id: \.userId) { TitlesName(person: $0, ground: ground, size: 13) }
                    }
                    Text(verbatim: card.name.isEmpty ? TitlesProtoText.everyone : card.name)
                        .font(.system(size: 26, weight: .semibold, design: .serif))
                } else {
                    HStack(spacing: 10) {
                        ForEach(card.people, id: \.userId) { TitlesName(person: $0, ground: ground, size: 15) }
                    }
                    if card.kind == .bows {
                        Text(verbatim: TitlesProtoText.takingABow)
                            .font(.system(size: 26, weight: .semibold))
                            .foregroundStyle(ink.opacity(TitlesPaper.quiet))
                    } else {
                        Text(verbatim: card.name).font(.system(size: 26, weight: .semibold))
                    }
                }
                if !card.detail.isEmpty {
                    Text(verbatim: card.detail).font(.system(size: 15))
                        .foregroundStyle(ink.opacity(TitlesPaper.quiet))
                }
            }
            .lineLimit(2)
            .minimumScaleFactor(0.8)
            Spacer(minLength: 0)
        }
        .foregroundStyle(ink)
        .padding(16)
        .padding(.top, 4)
        .frame(height: 300, alignment: .top)
        .background(Color(rgb: ground.tokens.cell))
        .overlay(alignment: .top) {
            // The person's colour across the card's head: the stage lit for them.
            Rectangle().fill(lead.map(ground.color) ?? .clear).frame(height: 5)
        }
        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 22, style: .continuous)
                .strokeBorder(Color(rgb: ground.tokens.gridLine), lineWidth: 1))
    }

    @ViewBuilder private var board: some View {
        if together {
            TitlesProtoBoard(room: room, ground: ground, wash: .mosaic, letters: false)
        } else if card.kind == .credit, let lead {
            TitlesProtoBoard(room: room, ground: ground, wash: .person(lead.userId), letters: false)
        } else if card.kind == .shared {
            TitlesProtoBoard(
                room: room, ground: ground, wash: .plain, lit: Set(card.cells),
                litColor: card.people.first.map(ground.color), letters: false)
        } else {
            TitlesProtoBoard(room: room, ground: ground, wash: .plain, letters: false)
                .opacity(0.6)
        }
    }
}
#endif
