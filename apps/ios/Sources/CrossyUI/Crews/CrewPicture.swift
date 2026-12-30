// A crew, drawn: a round table seen from above with a chair for each person, in the colour that person
// has in the crew. The reader sits at the foot (`tableSeats`, vectors/crews/table.json) and everyone sits
// in the exact middle of their chair (docs/design/brand-log/2026-12-23-new-game-is-table.md). A chair
// says where its person stands. The picture may show chairs; no word on screen says chair or table.

import CrossyCopy
import CrossyCrews
import CrossyDesign
import CrossyProtocol
import SwiftUI

/// The SDK ships a colour of the same name.
private typealias RGB = CrossyDesign.RGBColor

extension GridGround {
    /// The colour a person has in a crew, 0 to 11.
    func crewColor(_ slot: Int) -> CrossyDesign.RGBColor {
        rosterColor(IdentityRoster.colors[abs(slot) % IdentityRoster.colors.count])
    }

    /// The chair kept for the reader (`--chair-yours`), and the only gold in the picture.
    static let chairYours = CrossyDesign.RGBColor(0xD9A43A)

    /// Second lines on the crews screens. The paper's number ink is under 4.5:1 on the canvas.
    var crewQuiet: Color { Color(rgb: crewQuietTone) }
    var crewQuietTone: CrossyDesign.RGBColor { isDark ? RGB(0xA3A9B4) : RGB(0x66625A) }
    /// Where an invitation speaks: a step up from the page in either light.
    var crewBubble: Color { Color(rgb: crewBubbleTone) }
    var crewBubbleTone: CrossyDesign.RGBColor { isDark ? RGB(0x1D222C) : tokens.cell }

    fileprivate var tableLit: Color { Color(rgb: isDark ? RGB(0x2B313C) : RGB(0xFFFFFF)) }
    fileprivate var tableTurned: Color { Color(rgb: isDark ? RGB(0x181C24) : RGB(0xEEEBDF)) }
    fileprivate var tableEdge: Color { Color(rgb: isDark ? RGB(0x3B424E) : RGB(0xDDD8C9)) }
}

enum CrewMotion {
    /// A chair or a card finding its place: interruptible, and settled inside 300 ms to the eye.
    static let settle = Animation.spring(response: 0.3, dampingFraction: 0.86)
    /// Somebody arriving, the one slow thing.
    static let arrive = Animation.spring(response: 0.5, dampingFraction: 0.72)
    /// What a change becomes under Reduce Motion.
    static let fade = Animation.easeOut(duration: 0.18)

    static func settle(_ reduceMotion: Bool) -> Animation { reduceMotion ? fade : settle }
}

// MARK: - A person

/// Somebody at the table.
struct CrewChair: Identifiable, Equatable {
    enum Stands: Equatable {
        /// At the table: solving now, or there is no room to be in.
        case up
        /// Pushed back: in the crew, and known not to be in the room.
        case back
        /// An outline: asked, and still to come.
        case asked
        /// Gold, and pulled out for the reader.
        case yours
    }

    let id: String
    /// What they are called at the table.
    let name: String
    let initial: String
    let avatarUrl: String?
    let slot: Int
    var stands: Stands
    /// A second, quieter line under the name.
    var note: String?
    /// A place kept for whoever opens a link, in nobody's colour.
    var isAnyones = false

    /// Wider than the chair, so it stands on two lines and further out.
    var isLongNamed: Bool { name.count > 10 }

    var spoken: String { note.map { "\(name), \($0)" } ?? name }

    /// A crew's chairs. A chair is pushed back only when its person is known not to have the room open:
    /// with no puzzle, or `here` nil, every chair is at rest (PROTOCOL.md section 12d, "Who is in the
    /// room": unknown is not nobody).
    static func of(_ people: [CrewPerson], you: String, here: [String]?, waitsForYou: Bool = false)
        -> [CrewChair]
    {
        let called = CrewWords.calledAtTable(people)
        return people.map { person in
            let name = called[person.userId] ?? Copy.common.someone
            let isYou = person.userId == you
            let inRoom = here?.contains(person.userId) ?? false
            let stands: Stands =
                isYou && waitsForYou ? .yours : person.asked ? .asked : here == nil || inRoom ? .up : .back
            return CrewChair(
                id: person.userId, name: isYou ? Copy.crews.you : name, initial: PersonName.initial(of: name),
                avatarUrl: person.avatarUrl, slot: person.slot, stands: stands,
                note: stands == .yours
                    ? nil : person.asked ? Copy.crews.person.asked : inRoom ? Copy.crews.person.here : nil)
        }
    }
}

struct CrewFace: View {
    let initial: String
    let avatarUrl: String?
    let slot: Int
    let size: CGFloat
    var ring: Color?
    @Environment(\.gridGround) private var ground
    @Environment(\.avatarImageCache) private var cache

    var body: some View {
        ZStack {
            Circle().fill(Color(rgb: ground.crewColor(slot)))
            Text(verbatim: initial)
                .font(.system(size: size * 0.46, weight: .semibold))
                .foregroundStyle(Color(rgb: ground.initialInk(on: ground.crewColor(slot))))
            if let avatarUrl, let image = cache?.image(for: avatarUrl) {
                let photo = size - PersonRim.width(size) * 2
                image.resizable().scaledToFill().frame(width: photo, height: photo).clipShape(Circle())
            }
        }
        .frame(width: size, height: size)
        .overlay { if let ring { Circle().stroke(ring, lineWidth: 2) } }
        .task(id: avatarUrl) { if let avatarUrl { cache?.load(avatarUrl) } }
        .accessibilityHidden(true)
    }
}

/// Faces in a row, a few and then a count. `label` is what a screen reader says for all of them.
struct CrewFaces: View {
    let people: [CrewPerson]
    var others = 0
    var size: CGFloat = 22
    var most = 3
    let label: String
    @Environment(\.gridGround) private var ground

    var body: some View {
        let shown = people.prefix(most)
        let more = people.count - shown.count + others
        HStack(spacing: -size * 0.24) {
            ForEach(shown, id: \.userId) { person in
                CrewFace(
                    initial: PersonName.initial(of: PersonName.whole(person.name) ?? Copy.common.someone),
                    avatarUrl: person.avatarUrl, slot: person.slot, size: size,
                    ring: Color(rgb: ground.tokens.cell))
            }
            if more > 0 {
                Text(verbatim: "+\(more)").font(.caption2.weight(.medium)).foregroundStyle(ground.crewQuiet)
                    .padding(.leading, size * 0.24 + 4)
            }
        }
        .fixedSize()
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: label))
    }
}

// MARK: - A chair

/// A shell chair from above in a 72 by 72 box, open toward the table below it. The back and arms go round
/// the middle of the box, so a face there has the seat evenly round it.
private struct ChairShell: Shape {
    func path(in rect: CGRect) -> Path {
        func at(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: x, y: y) }
        var p = Path()
        p.move(to: at(5, 38))
        p.addCurve(to: at(36, 5), control1: at(4, 16), control2: at(15, 5))
        p.addCurve(to: at(67, 38), control1: at(57, 5), control2: at(68, 16))
        p.addCurve(to: at(61, 61), control1: at(66.6, 47), control2: at(65, 55))
        p.addCurve(to: at(52, 66.6), control1: at(59, 64), control2: at(56, 66))
        p.addCurve(to: at(36, 67), control1: at(49, 67), control2: at(46, 67))
        p.addCurve(to: at(20, 66.6), control1: at(26, 67), control2: at(23, 67))
        p.addCurve(to: at(11, 61), control1: at(16, 66), control2: at(13, 64))
        p.addCurve(to: at(5, 38), control1: at(7, 55), control2: at(5.4, 47))
        p.closeSubpath()
        return p.applying(CGAffineTransform(scaleX: rect.width / 72, y: rect.height / 72))
    }
}

private struct ChairSeat: Shape {
    func path(in rect: CGRect) -> Path {
        func at(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: x, y: y) }
        var p = Path()
        p.move(to: at(13, 36))
        p.addArc(
            center: at(36, 36), radius: 23, startAngle: .degrees(180), endAngle: .degrees(360),
            clockwise: false)
        p.addLine(to: at(59, 61))
        p.addQuadCurve(to: at(53, 67), control: at(59, 67))
        p.addLine(to: at(19, 67))
        p.addQuadCurve(to: at(13, 61), control: at(13, 67))
        p.closeSubpath()
        return p.applying(CGAffineTransform(scaleX: rect.width / 72, y: rect.height / 72))
    }
}

/// One chair, turned to face the table, with its person upright in the exact middle.
struct CrewChairView: View {
    let chair: CrewChair
    let size: CGFloat
    /// Clockwise from the head of the table, in degrees.
    let turn: Double
    var showsFace = true
    @Environment(\.gridGround) private var ground

    private var shell: RGB {
        let person = chair.stands == .yours ? GridGround.chairYours : ground.crewColor(chair.slot)
        guard chair.stands == .back else { return person }
        return person.mixed(toward: ground.tokens.canvas, amount: showsFace ? 0.28 : 0.5)
    }
    private var seat: RGB {
        let person = chair.stands == .yours ? GridGround.chairYours : ground.crewColor(chair.slot)
        guard chair.stands == .back else {
            return person.mixed(toward: RGB(ground.isDark ? 0x000000 : 0xFFFFFF), amount: 0.28)
        }
        return person.mixed(toward: ground.tokens.canvas, amount: showsFace ? 0.55 : 0.76)
    }

    var body: some View {
        ZStack {
            Group {
                if chair.stands == .asked {
                    ChairShell().stroke(
                        chair.isAnyones ? ground.crewQuiet : Color(rgb: shell),
                        style: StrokeStyle(lineWidth: max(1.2, size / 30), dash: [size / 12, size / 16]))
                } else {
                    ChairShell().fill(Color(rgb: shell))
                    ChairSeat().fill(Color(rgb: seat))
                }
            }
            .rotationEffect(.degrees(turn))
            .shadow(
                color: .black.opacity(chair.stands == .asked ? 0 : ground.isDark ? 0.4 : 0.18),
                radius: size * 0.06, y: size * 0.05)
            if showsFace, chair.stands == .up || chair.stands == .back {
                CrewFace(
                    initial: chair.initial, avatarUrl: chair.avatarUrl, slot: chair.slot, size: size * 0.52)
                    .opacity(chair.stands == .back ? 0.72 : 1)
                    .transition(.scale(scale: 0.6).combined(with: .opacity))
            }
        }
        .frame(width: size, height: size)
    }
}

// MARK: - The table

/// Where everything stands round a table, in shares of its width: apps/web/src/crews/tableLayout.ts.
struct CrewTableShape {
    /// The top's radius.
    let top: CGFloat
    /// A chair's width.
    let chair: CGFloat
    /// A small table is a mark: bigger chairs, and no faces.
    let isMark: Bool

    init(people: Int, isMark: Bool) {
        self.isMark = isMark
        let many = people > 7
        top = isMark ? (many ? 0.35 : 0.33) : (many ? 0.3 : 0.285)
        chair = isMark ? (many ? 0.145 : 0.2) : (many ? 0.112 : 0.132)
    }

    /// How far a chair's middle stands from the table's.
    func reach(_ stands: CrewChair.Stands) -> CGFloat {
        let out: CGFloat =
            switch stands {
            case .up: isMark ? 0.2 : 0.42
            case .back, .asked: isMark ? 0.4 : 0.74
            case .yours: isMark ? 0.72 : 0.92
            }
        return top + chair * out
    }

    /// How far out from its chair's middle a name this wide stands, in points, so that it is beside the top and never on it.
    /// A smaller table brings its chairs in, and a name keeps its size. `edge` is where the name begins, down from the middle.
    func clear(_ name: CGFloat, x: CGFloat, edge: CGFloat, size: CGFloat) -> CGFloat {
        let radius = top * size
        // At the head and the foot it is past the top already.
        guard abs(edge) < radius else { return 0 }
        return max(0, (radius * radius - edge * edge).squareRoot() + 4 + name / 2 - abs(x))
    }
}

/// The picture. It is decoration unless `label` names it: the words beside it say the rest.
struct CrewTable<Middle: View, Items: View>: View {
    let chairs: [CrewChair]
    /// Who sits at the foot, nil for somebody looking in.
    let you: String?
    let size: CGFloat
    var isMark = false
    var showsNames = false
    /// What a press on a chair does, and what the press is called.
    var press: ((CrewChair) -> (label: String, act: () -> Void)?)?
    /// What a press on a chair opens, as a system menu. Nil offers nothing.
    var menu: ((CrewChair) -> Items)?
    @ViewBuilder var middle: Middle
    @Environment(\.gridGround) private var ground

    private struct Placed: Identifiable {
        let chair: CrewChair
        let angle: Double
        var id: String { chair.id }
    }
    private var placed: [Placed] {
        let byId = Dictionary(chairs.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
        return tableSeats(chairs.map(\.id), you: you).compactMap { seat in
            byId[seat.userId].map { Placed(chair: $0, angle: seat.angle) }
        }
    }

    var body: some View {
        let shape = CrewTableShape(people: chairs.count, isMark: isMark)
        ZStack {
            ForEach(placed) { seat($0, shape) }
            top.frame(width: size * shape.top * 2, height: size * shape.top * 2)
            if showsNames { ForEach(placed) { name($0, shape) } }
        }
        .frame(width: size, height: size)
        // The names at the head and the foot stand past the table's own square.
        .padding(.top, showsNames ? (chairs.contains(where: \.isLongNamed) ? 40 : 24) : 0)
        .padding(.bottom, showsNames ? 24 : 0)
        // Every name in the picture is also in words on the page, at the reader's own size.
        .dynamicTypeSize(...DynamicTypeSize.xLarge)
    }

    private var top: some View {
        ZStack {
            Circle()
                .fill(
                    RadialGradient(
                        colors: [ground.tableLit, ground.tableTurned], center: UnitPoint(x: 0.34, y: 0.26),
                        startRadius: 0, endRadius: size * 0.55))
                .overlay(Circle().strokeBorder(ground.tableEdge, lineWidth: 1))
                .shadow(color: .black.opacity(ground.isDark ? 0.5 : 0.14), radius: size * 0.04, y: size * 0.018)
            middle
        }
    }

    @ViewBuilder
    private func seat(_ one: Placed, _ shape: CrewTableShape) -> some View {
        let far = size * shape.reach(one.chair.stands)
        let turn = one.angle * .pi / 180
        let picture = CrewChairView(
            chair: one.chair, size: size * shape.chair, turn: one.angle, showsFace: !isMark)
        Group {
            if let menu {
                Menu {
                    menu(one.chair)
                } label: {
                    picture.frame(minWidth: 44, minHeight: 44).contentShape(Circle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(Text(verbatim: Copy.crews.person.show(name: one.chair.spoken)))
            } else if let press = press?(one.chair) {
                Button(action: press.act) {
                    picture.frame(minWidth: 44, minHeight: 44).contentShape(Circle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(Text(verbatim: press.label))
            } else {
                picture.accessibilityHidden(true)
            }
        }
        .offset(x: sin(turn) * far, y: -cos(turn) * far)
    }

    /// Over its chair at the head of the table, under it everywhere else, and centred on the chair.
    private func name(_ one: Placed, _ shape: CrewTableShape) -> some View {
        let far = shape.reach(one.chair.stands)
        let turn = one.angle * .pi / 180
        let y = -cos(turn) * far
        let isBelow = y >= -0.06
        let edge = (y + (isBelow ? 1 : -1) * shape.chair * 0.62) * size
        let height: CGFloat = 56
        let x = sin(turn) * far * size
        return VStack(spacing: 0) {
            // Two lines before it is cut.
            Text(verbatim: one.chair.name).font(.footnote.weight(.semibold))
                .foregroundStyle(Color(rgb: ground.tokens.ink))
                .lineLimit(2)
            if let note = one.chair.note {
                Text(verbatim: note).font(.caption2).foregroundStyle(ground.crewQuiet).lineLimit(1)
            }
        }
        .multilineTextAlignment(.center)
        // By the width it comes to: a short name stays under its chair.
        .alignmentGuide(HorizontalAlignment.center) { name in
            let clear = shape.clear(name.width, x: x, edge: edge, size: size)
            return name.width / 2 - (x < 0 ? -clear : clear)
        }
        .frame(width: 92, height: height, alignment: isBelow ? .top : .bottom)
        .offset(x: x, y: edge + (isBelow ? height / 2 : -height / 2))
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

extension CrewTable where Items == EmptyView {
    init(
        chairs: [CrewChair], you: String?, size: CGFloat, isMark: Bool = false, showsNames: Bool = false,
        press: ((CrewChair) -> (label: String, act: () -> Void)?)? = nil, @ViewBuilder middle: () -> Middle
    ) {
        self.chairs = chairs
        self.you = you
        self.size = size
        self.isMark = isMark
        self.showsNames = showsNames
        self.press = press
        menu = nil
        self.middle = middle()
    }
}

/// A crew at the size of a card's picture, with the puzzle in progress on the table, or whoever is making
/// one.
struct CrewMark: View {
    let chairs: [CrewChair]
    let you: String
    let size: CGFloat
    var face: CrewPuzzleFace?
    var isMaking = false
    @Environment(\.gridGround) private var ground

    var body: some View {
        CrewTable(chairs: chairs, you: you, size: size, isMark: true) {
            if isMaking { CrewMakingMark(height: size * 0.46) }
            if let face {
                PuzzleSilhouetteView(rows: face.rows, cols: face.cols, mask: face.mask, ground: ground)
                    .frame(width: size * 0.36, height: size * 0.36)
            }
        }
        .accessibilityHidden(true)
    }
}

/// Whoever makes a crew's puzzles, standing still: a card is not where to watch the work.
struct CrewMakingMark: View {
    let height: CGFloat

    var body: some View {
        #if os(iOS)
            SlopMascot(pose: .carry, isStill: true).frame(height: height)
        #endif
    }
}
