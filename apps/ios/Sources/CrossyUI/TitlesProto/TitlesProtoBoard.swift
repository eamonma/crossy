#if DEBUG
// PROTOTYPE, debug builds only. The finished board as the titles prototype draws it, and the few
// pieces every direction shares: a credit's words, a person's colour, the room's bar. Drawn here,
// not by the solve's grid, so a prototype never reaches into the room's state.

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import SwiftUI

/// The three directions under review.
enum TitlesDirection: String, CaseIterable, Identifiable, Sendable {
    /// Film credits: the board dims and the credits roll; the room title is the closing card.
    case curtain
    /// The titles land on the finished board, each tied to the squares that earned it.
    case cards
    /// One person at a time takes the stage, then everyone together under the room title.
    case bow

    var id: String { rawValue }

    var label: String {
        switch self {
        case .curtain: return "Curtain call"
        case .cards: return "Place cards"
        case .bow: return "Take a bow"
        }
    }

    /// Where the room title stands in the bill.
    var roomAt: TitlesProtoBill.RoomAt { self == .cards ? .first : .last }
}

enum TitlesSurface: String, CaseIterable, Identifiable, Sendable {
    case log, party, rooms, share
    /// The reveal's Anvil (the web prototype's 1b.1), in a scene: TitlesAnvilStage.
    case anvil
    var id: String { rawValue }
    var label: String {
        switch self {
        case .log: return "Log end"
        case .party: return "Party phone"
        case .rooms: return "Rooms card"
        case .share: return "Share card"
        case .anvil: return "Anvil"
        }
    }
}

/// One card of the bill, with its words said.
struct TitlesProtoCard: Identifiable, Equatable {
    enum Kind: Equatable { case room, credit, shared, bows }
    let id: Int
    let kind: Kind
    let people: [TitlesProto.Person]
    /// The name, large; empty for a bow.
    let name: String
    let detail: String
    let cells: [Int]
    /// The act's moment on the solve clock; nil for the bows.
    var at: Double? = nil

    /// What the screen says on the card, for its reading time.
    var said: String {
        (people.map(\.name) + [name, detail]).filter { !$0.isEmpty }.joined(separator: " ")
    }
}

extension TitlesProto.Room {
    /// The bill for a direction, said: the cards this build can say, in their order.
    func cards(_ direction: TitlesDirection) -> [TitlesProtoCard] {
        var out: [TitlesProtoCard] = []
        for (i, card) in TitlesProtoBill.cards(titles, roomAt: direction.roomAt).enumerated() {
            switch card {
            case .room:
                guard let r = titles.room, let name = TitlesProtoWords.say(r.name),
                    let detail = TitlesProtoWords.say(r.detail)
                else { continue }
                out.append(
                    TitlesProtoCard(
                        id: i, kind: .room, people: people, name: name, detail: detail,
                        cells: r.cells, at: r.atSeconds))
            case .credit(let k):
                let c = titles.credits[k]
                guard let who = person(c.userId), let name = TitlesProtoWords.say(c.name),
                    let detail = TitlesProtoWords.say(c.detail)
                else { continue }
                out.append(
                    TitlesProtoCard(
                        id: i, kind: .credit, people: [who], name: name, detail: detail,
                        cells: c.cells, at: c.atSeconds))
            case .shared(let k):
                let s = titles.shared[k]
                let who = s.userIds.compactMap(person)
                guard who.count == s.userIds.count, let name = TitlesProtoWords.say(s.name),
                    let detail = TitlesProtoWords.say(s.detail)
                else { continue }
                out.append(
                    TitlesProtoCard(
                        id: i, kind: .shared, people: who, name: name, detail: detail,
                        cells: s.cells, at: s.atSeconds))
            case .bows:
                let who = titles.bows.compactMap(person)
                guard !who.isEmpty else { continue }
                out.append(
                    TitlesProtoCard(id: i, kind: .bows, people: who, name: "", detail: "", cells: []))
            }
        }
        return out
    }

    /// The room title said, when there is one.
    var roomTitle: (name: String, detail: String)? {
        guard let r = titles.room, let name = TitlesProtoWords.say(r.name),
            let detail = TitlesProtoWords.say(r.detail)
        else { return nil }
        return (name, detail)
    }

    /// A display headline for the room, as the Rooms list would carry the puzzle's title.
    /// Prototype text.
    var headline: String { isMini ? "Thursday mini" : "Thursday daily" }

    /// The silhouette mask, `#` for a black square.
    var mask: [String] {
        (0..<rows).map { r in
            String((0..<cols).map { c in letters[r * cols + c] == nil ? "#" : "." })
        }
    }
}

extension GridGround {
    func color(_ person: TitlesProto.Person) -> Color { Color(rgb: rosterColor(person.color)) }
    var inkColor: Color { Color(rgb: tokens.ink) }
    var canvasColor: Color { Color(rgb: tokens.canvas) }
}

/// A person's colour, as a dot.
struct TitlesDot: View {
    let color: Color
    var size: CGFloat = 9
    var body: some View { Circle().fill(color).frame(width: size, height: size) }
}

/// A person's name beside their dot.
struct TitlesName: View {
    let person: TitlesProto.Person
    let ground: GridGround
    var size: CGFloat = 15
    var body: some View {
        HStack(spacing: 6) {
            TitlesDot(color: ground.color(person), size: size * 0.6)
            Text(verbatim: person.name)
                .font(.system(size: size, weight: .semibold))
                .foregroundStyle(ground.color(person))
        }
        .fixedSize()
    }
}

// MARK: - The board

/// The finished board: letters on the ground's squares, each square washed in its owner's colour
/// as the share card's mosaic is, with a set of squares lit and the rest stepped back.
struct TitlesProtoBoard: View {
    enum Wash: Equatable {
        /// Every square in its owner's colour, faintly.
        case owners
        /// No owner's colour.
        case plain
        /// One person's squares in their colour, firmly; the rest plain.
        case person(String)
        /// Owner colours, firmly: the mosaic.
        case mosaic
    }

    let room: TitlesProto.Room
    let ground: GridGround
    var wash: Wash = .owners
    /// Squares to outline, in a colour.
    var lit: Set<Int> = []
    var litColor: Color? = nil
    /// How far the rest of the board steps back, 0 to 1.
    var dim: Double = 0
    var letters = true

    var body: some View {
        Canvas { context, size in
            let side = min(size.width / CGFloat(room.cols), size.height / CGFloat(room.rows))
            let w = side * CGFloat(room.cols)
            let h = side * CGFloat(room.rows)
            let origin = CGPoint(x: (size.width - w) / 2, y: (size.height - h) / 2)
            let board = ground.board
            func rect(_ cell: Int) -> CGRect {
                CGRect(
                    x: origin.x + CGFloat(cell % room.cols) * side,
                    y: origin.y + CGFloat(cell / room.cols) * side, width: side, height: side)
            }
            let ownerTint: Double = {
                switch wash {
                case .owners: return ground.isDark ? 0.2 : 0.16
                case .mosaic: return ground.isDark ? 0.55 : 0.42
                default: return 0
                }
            }()
            for cell in 0..<(room.rows * room.cols) {
                let r = rect(cell)
                if room.isBlock(cell) {
                    context.fill(Path(r), with: .color(Color(rgb: board.block)))
                    continue
                }
                context.fill(Path(r), with: .color(Color(rgb: board.cell)))
                let owner = room.owners.indices.contains(cell) ? room.owners[cell] : -1
                if owner >= 0, owner < room.people.count {
                    let who = room.people[owner]
                    switch wash {
                    case .owners, .mosaic:
                        context.fill(Path(r), with: .color(ground.color(who).opacity(ownerTint)))
                    case .person(let id) where id == who.userId:
                        context.fill(
                            Path(r),
                            with: .color(ground.color(who).opacity(ground.isDark ? 0.6 : 0.5)))
                    default: break
                    }
                }
                if lit.contains(cell), let litColor {
                    context.fill(Path(r), with: .color(litColor.opacity(ground.isDark ? 0.42 : 0.3)))
                }
            }
            // Letters, over the washes.
            if letters, side >= 9 {
                for cell in 0..<(room.rows * room.cols) {
                    guard let ch = room.letters[cell] else { continue }
                    let r = rect(cell)
                    let text = Text(verbatim: String(ch))
                        .font(.system(size: side * 0.56, weight: .medium))
                        .foregroundStyle(Color(rgb: ground.tokens.ink))
                    context.draw(text, at: CGPoint(x: r.midX, y: r.midY + side * 0.04))
                }
            }
            // The lattice and the frame.
            var lines = Path()
            for c in 1..<room.cols {
                let x = origin.x + CGFloat(c) * side
                lines.move(to: CGPoint(x: x, y: origin.y))
                lines.addLine(to: CGPoint(x: x, y: origin.y + h))
            }
            for r in 1..<room.rows {
                let y = origin.y + CGFloat(r) * side
                lines.move(to: CGPoint(x: origin.x, y: y))
                lines.addLine(to: CGPoint(x: origin.x + w, y: y))
            }
            context.stroke(lines, with: .color(Color(rgb: board.gridLine)), lineWidth: 0.5)
            context.stroke(
                Path(CGRect(x: origin.x, y: origin.y, width: w, height: h)),
                with: .color(Color(rgb: board.gridLine)), lineWidth: 1)
            // The rest steps back.
            if dim > 0 {
                // Open squares only: the black squares keep their ink, so the board stays crisp.
                var rest = Path()
                for cell in 0..<(room.rows * room.cols) where !room.isBlock(cell) && !lit.contains(cell) {
                    rest.addRect(rect(cell))
                }
                context.fill(rest, with: .color(Color(rgb: ground.tokens.canvas).opacity(dim)))
            }
            // The lit squares' outline, square by square edge.
            if let litColor, !lit.isEmpty {
                var edge = Path()
                for cell in lit {
                    let r = rect(cell)
                    let c = cell % room.cols
                    if !lit.contains(cell - room.cols) || cell < room.cols {
                        edge.move(to: CGPoint(x: r.minX, y: r.minY))
                        edge.addLine(to: CGPoint(x: r.maxX, y: r.minY))
                    }
                    if !lit.contains(cell + room.cols) {
                        edge.move(to: CGPoint(x: r.minX, y: r.maxY))
                        edge.addLine(to: CGPoint(x: r.maxX, y: r.maxY))
                    }
                    if c == 0 || !lit.contains(cell - 1) {
                        edge.move(to: CGPoint(x: r.minX, y: r.minY))
                        edge.addLine(to: CGPoint(x: r.minX, y: r.maxY))
                    }
                    if c == room.cols - 1 || !lit.contains(cell + 1) {
                        edge.move(to: CGPoint(x: r.maxX, y: r.minY))
                        edge.addLine(to: CGPoint(x: r.maxX, y: r.maxY))
                    }
                }
                context.stroke(
                    edge, with: .color(litColor),
                    style: StrokeStyle(lineWidth: max(2, side * 0.1), lineCap: .square))
            }
        }
        .aspectRatio(CGFloat(room.cols) / CGFloat(room.rows), contentMode: .fit)
        .accessibilityHidden(true)
    }

    /// Where a set of squares sits on a board of `size`, as a share of it: their bounding box.
    static func bounds(of cells: [Int], in room: TitlesProto.Room) -> CGRect? {
        guard !cells.isEmpty else { return nil }
        let rows = cells.map { $0 / room.cols }
        let cols = cells.map { $0 % room.cols }
        let minR = rows.min()!, maxR = rows.max()!, minC = cols.min()!, maxC = cols.max()!
        return CGRect(
            x: CGFloat(minC) / CGFloat(room.cols), y: CGFloat(minR) / CGFloat(room.rows),
            width: CGFloat(maxC - minC + 1) / CGFloat(room.cols),
            height: CGFloat(maxR - minR + 1) / CGFloat(room.rows))
    }
}

// MARK: - The room's bar

/// The room's one bar near the thumb, drawn for the prototype: the reaction circle and the
/// transport, glass. With a TV the transport says what the TV is doing.
struct TitlesProtoBar: View {
    let ground: GridGround
    let label: String
    var symbol = "play.fill"

    var body: some View {
        HStack(spacing: 8) {
            Circle()
                .fill(.ultraThinMaterial)
                .overlay(Image(systemName: "face.smiling").font(.system(size: 20, weight: .regular)))
                .frame(width: 52, height: 52)
            HStack(spacing: 10) {
                Image(systemName: "tv").font(.system(size: 15, weight: .semibold))
                Text(verbatim: label)
                    .font(.system(size: 15, weight: .semibold))
                    .lineLimit(1)
                Spacer(minLength: 0)
                Image(systemName: symbol).font(.system(size: 18, weight: .semibold))
                    .frame(width: 44, height: 44)
            }
            .padding(.leading, 18)
            .padding(.trailing, 6)
            .frame(height: 52)
            .background(.ultraThinMaterial, in: Capsule())
        }
        .foregroundStyle(ground.inkColor)
        .padding(.horizontal, 16)
    }
}

/// A row of glass at the top: back, and the room's name.
struct TitlesProtoTopBar: View {
    let ground: GridGround
    let title: String
    var body: some View {
        HStack {
            Image(systemName: "chevron.left").font(.system(size: 17, weight: .semibold))
                .frame(width: 44, height: 44)
                .background(.ultraThinMaterial, in: Circle())
            Spacer()
            Text(verbatim: title).font(.system(size: 17, weight: .semibold))
            Spacer()
            Image(systemName: "square.and.arrow.up").font(.system(size: 17, weight: .semibold))
                .frame(width: 44, height: 44)
                .background(.ultraThinMaterial, in: Circle())
        }
        .foregroundStyle(ground.inkColor)
        .padding(.horizontal, 16)
    }
}
#endif
