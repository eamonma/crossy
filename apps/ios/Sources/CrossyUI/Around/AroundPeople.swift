// Everyone round the board while it is stepped back. Each person is a seat seen from above in their colour
// with their face in it, turned to the board; somebody away has moved back from it, somebody watching has
// an outline, somebody of the crew who has not come has one with no face in it, and a free colour is a
// smaller place with nobody in it. They stand under the board, so they come out from its
// edges and go back there. The words for the furniture never appear on a screen: the drawing says it.

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import SwiftUI

/// Where each of them is on the page this frame: what is drawn, and what a finger lands on.
struct AroundPicture {
    enum Stands: Equatable, Sendable {
        case here, away, watching, toCome
        case free(Int)

        var isFree: Bool { if case .free = self { true } else { false } }

        /// How far out from the board's edge the middle of a place is, in places, a free colour's in its own.
        var out: CGFloat {
            switch self {
            case .here, .watching, .toCome: return 0.68
            case .away: return 0.8
            case .free: return 0.52
            }
        }
    }

    let motion: AroundMotion
    /// The board as it is drawn now.
    let board: CGRect
    let back: AroundBack
    /// Where the free colours stand, and how they come.
    var colours: [AroundPlaces.Colour] = []

    private static func smooth(_ a: Double, _ b: Double, _ x: Double) -> Double {
        let t = min(1, max(0, (x - a) / (b - a)))
        return t * t * (3 - 2 * t)
    }

    /// How much of everybody shows, and of their names, which come last and go first.
    var people: Double { (1 - Self.smooth(0.3, AroundMotion.hidden, motion.depth)) * motion.opacity }
    var names: Double { (1 - Self.smooth(0, 0.4, motion.depth)) * motion.opacity }
    /// How far the board has come off the page.
    var lift: Double { min(1, max(0, 1 - motion.depth)) * motion.opacity }

    /// Under the edge of the board, on the way there and back.
    private var tuck: CGFloat { CGFloat(min(1, max(0, motion.depth))) * 1.05 * back.place }

    func spot(_ one: AroundOne) -> AroundPlaces.Spot? {
        guard let walk = motion.walk(one.id) else { return nil }
        if case .free = one.stands { return nil }
        return at(walk, out: one.stands.out * back.place)
    }

    private func at(_ walk: Double, out: CGFloat) -> AroundPlaces.Spot {
        let spot = AroundPlaces.spot(walk, board.size, out: out - tuck)
        return AroundPlaces.Spot(x: board.midX + spot.x, y: board.midY + spot.y, turn: spot.turn)
    }

    /// A free colour on its way, and how much of it shows. It slides out from under the board, a little away
    /// from the reader, along its own edge and never round a corner, where it would show too soon.
    func spot(free i: Int, _ fan: AroundFan) -> (at: AroundPlaces.Spot, shows: Double)? {
        guard colours.indices.contains(i), let walk = motion.walk(AroundOne.free(i).id) else { return nil }
        let colour = colours[i]
        let (way, shows) = fan.way(colour)
        let edge = walk.rounded(.down)
        let leans = min(
            max(edge + Double(AroundPlaces.share), walk),
            max(min(edge, walk), walk - colour.side * AroundFan.lean * (1 - way)))
        let out = back.free * (AroundPicture.Stands.free(i).out - 1.15 * CGFloat(1 - way))
        return (at(leans, out: out), shows)
    }

    /// Whoever's place is under a finger: the nearest, within a finger's reach of its middle. The free
    /// colours are there to press only while they are offered.
    func hit(_ point: CGPoint, _ all: [AroundOne], colours fan: AroundFan? = nil) -> String? {
        var best: (id: String, far: CGFloat)?
        for one in all {
            let at: AroundPlaces.Spot?
            var size = back.place
            if case .free(let i) = one.stands {
                at = fan.flatMap { spot(free: i, $0) }.flatMap { $0.shows > 0 ? $0.at : nil }
                size = back.free
            } else {
                at = spot(one)
            }
            guard let at else { continue }
            let far = hypot(at.x - point.x, at.y - point.y)
            if far <= max(AroundPlaces.finger, size) / 2 + 3, far < best?.far ?? .infinity { best = (one.id, far) }
        }
        return best?.id
    }
}

/// What the board needs to step back (CrossyGridView): who stands round it, and what a press on them does.
struct AroundBoard {
    let model: AroundModel
    /// Everybody there could be a place for, the ones still to come among them (`AroundEveryone`).
    let people: [RosterMember]
    let selfUserId: String?
    let take: (Int) -> Void

    @MainActor func press(_ point: CGPoint, in picture: AroundPicture) {
        guard let id = picture.hit(point, model.standing, colours: model.offers ? model.fan : nil) else {
            return model.close()
        }
        act(id)
    }

    @MainActor func act(_ id: String) {
        if case .free(let i)? = model.standing.first(where: { $0.id == id })?.stands {
            if model.offers, model.free.indices.contains(i) { take(model.free[i]) }
        } else {
            model.pick(id)
        }
    }
}

struct AroundPeople: View {
    let around: AroundBoard
    let picture: AroundPicture
    /// What the picture may cover, for how long a name beside the board can be.
    let width: CGFloat
    let ground: GridGround

    private var model: AroundModel { around.model }
    private var back: AroundBack { picture.back }

    var body: some View {
        ZStack(alignment: .topLeading) {
            // The board lies on the page while it is smaller than itself.
            Rectangle().fill(Color(rgb: ground.board.cell))
                .shadow(
                    color: .black.opacity(picture.lift * (ground.isDark ? 0.55 : 0.18)), radius: 15, y: 10)
                .frame(width: picture.board.width, height: picture.board.height)
                .opacity(picture.lift > 0 ? model.motion.opacity : 0)
                .offset(x: picture.board.minX, y: picture.board.minY)
                .accessibilityElement()
                .accessibilityLabel(Text(verbatim: Copy.room.around.back))
                .accessibilityAddTraits(.isButton)
                .accessibilityAction { model.close() }
            // Under everybody, whoever they pass, and read after them.
            AroundColours(around: around, picture: picture)
                .accessibilitySortPriority(-1)
            ForEach(around.people) { person in
                if let one = model.standing.first(where: { $0.id == person.userId }), let spot = picture.spot(one) {
                    seat(person, one, spot)
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .accessibilityElement(children: .contain)
        .accessibilityLabel(Text(verbatim: Copy.room.around.label))
        .accessibilityHidden(!model.isOpen)
        // The board's own gestures read a press (CrossyGridView), over the board and beside it.
        .allowsHitTesting(false)
    }

    private func seat(_ person: RosterMember, _ one: AroundOne, _ spot: AroundPlaces.Spot) -> some View {
        let isSelf = person.userId == around.selfUserId
        // While one person's squares are lit everybody else steps back. Your own light is a look at the
        // colours, and there everybody has theirs.
        let isDim = model.picked != nil && model.picked != person.userId && model.picked != around.selfUserId
        let name =
            isSelf ? Copy.room.you : person.displayName.isEmpty ? Copy.common.someone : person.displayName
        let slot = IdentityRoster.slot(forWireColor: person.wireColor) ?? IdentityRoster.slot(for: person.userId)
        let spoken = Copy.room.around.person(
            here: one.stands == .toCome ? "toCome" : person.connected ? "here" : "away", name: name,
            colour: ColourWords.name(slot))
        let edge = AroundPlaces.edge(model.motion.walk(one.id) ?? 0)
        let traits: AccessibilityTraits = model.picked == person.userId ? [.isButton, .isSelected] : .isButton
        return ZStack {
            AroundSeat(person: person, slot: slot, stands: one.stands, size: back.place, turn: spot.turn)
                .opacity(isDim ? 0.32 : 1)
                .animation(.easeOut(duration: AroundLight.seconds), value: isDim)
                .opacity(picture.people)
            nameView(name, at: edge, isQuiet: one.stands == .toCome)
                .opacity(isDim ? 0.45 : 1)
                .opacity(picture.names)
        }
        .frame(width: back.place, height: back.place)
        .accessibilityElement()
        .accessibilityLabel(Text(verbatim: spoken))
        .accessibilityAddTraits(traits)
        .accessibilityAction { around.act(one.id) }
        .offset(x: spot.x - back.place / 2, y: spot.y - back.place / 2)
    }

    /// How long a name at this edge can be, and where its middle is from the middle of the place: under it,
    /// over it at the far edge, and at the sides no wider than there is room for. The whole name is in the
    /// line once their place is pressed.
    private func nameRoom(_ edge: Int) -> (most: CGFloat, at: CGSize)? {
        let margin = (width - back.size.width) / 2
        let down = back.place / 2 + 10
        let beside = CGFloat(AroundPlaces.edges(model.people.count)[edge])
        if edge % 2 == 1 {
            // Three at one side of a small phone stand too near each other for a name between them.
            guard AroundPlaces.namedAtSides(model.people.count, back) else { return nil }
            // A place stands nearer the board than the middle of the space beside it.
            let aside = margin / 2 - back.place * AroundPicture.Stands.here.out
            return (margin - 4, CGSize(width: edge == 1 ? -aside : aside, height: down))
        }
        let most = beside > 1 ? back.size.width / beside - 6 : max(120, back.size.width * 0.6)
        return (most, CGSize(width: 0, height: edge == 2 ? -down : down))
    }

    @ViewBuilder
    private func nameView(_ name: String, at edge: Int, isQuiet: Bool) -> some View {
        if let room = nameRoom(edge) {
            Text(verbatim: name)
                .font(.system(size: 12, weight: .semibold))
                .foregroundStyle(isQuiet ? ground.crewQuiet : Color(rgb: ground.tokens.ink))
                .lineLimit(1)
                .frame(width: room.most)
                .offset(room.at)
        }
    }
}

/// The colours nobody has, on their way out from under the board or back. A view of its own, since it alone
/// is drawn again as they move.
private struct AroundColours: View {
    let around: AroundBoard
    let picture: AroundPicture

    private var model: AroundModel { around.model }

    var body: some View {
        let fan = model.fan
        ZStack(alignment: .topLeading) {
            if model.offers || !fan.isIn {
                ForEach(Array(model.free.enumerated()), id: \.offset) { i, slot in
                    if let (at, shows) = picture.spot(free: i, fan) { one(i, slot, at, shows) }
                }
            }
        }
        .accessibilityHidden(!model.offers)
    }

    private func one(_ index: Int, _ slot: Int, _ spot: AroundPlaces.Spot, _ shows: Double) -> some View {
        let size = picture.back.free
        let chair = CrewChair(
            id: AroundOne.free(index).id, name: "", initial: "", avatarUrl: nil, slot: slot, stands: .up)
        return CrewChairView(chair: chair, size: size, turn: spot.turn, showsFace: false)
            .animation(.easeOut(duration: 0.25), value: slot)
            .opacity(picture.people * shows)
            // A finger's room, for a screen reader's own cursor.
            .frame(width: AroundPlaces.finger, height: AroundPlaces.finger)
            .accessibilityElement()
            .accessibilityLabel(Text(verbatim: Copy.room.around.take(colour: ColourWords.name(slot))))
            .accessibilityAddTraits(.isButton)
            .accessibilityAction { around.act(AroundOne.free(index).id) }
            .offset(x: spot.x - AroundPlaces.finger / 2, y: spot.y - AroundPlaces.finger / 2)
    }
}

/// One person's place: their seat, and their face upright in the middle of it.
private struct AroundSeat: View {
    let person: RosterMember
    let slot: Int
    let stands: AroundPicture.Stands
    let size: CGFloat
    let turn: Double

    var body: some View {
        ZStack {
            CrewChairView(
                chair: CrewChair(
                    id: person.userId, name: "", initial: person.initial, avatarUrl: person.avatarUrl,
                    slot: slot,
                    stands: stands == .watching || stands == .toCome ? .asked : stands == .away ? .back : .up),
                size: size, turn: turn)
            if stands == .watching {
                CrewFace(initial: person.initial, avatarUrl: person.avatarUrl, slot: slot, size: size * 0.52)
            }
        }
        .animation(.easeOut(duration: 0.25), value: slot)
        // An outline fills as its person comes in.
        .animation(.easeOut(duration: 0.25), value: stands)
    }
}
