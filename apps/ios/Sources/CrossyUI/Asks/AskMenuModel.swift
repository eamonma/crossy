// The menu of a held clue (design/solve/ASKING.md A1 to A7): which clue it is for, and what a finger does
// to it. The finger that held the clue can go on to a face and let go there, as it can in the platform's
// own menus; one that lets go where it was leaves the menu standing. What each item then does is the room's.

import CoreGraphics
import CrossyProtocol
import Foundation
import Observation

enum AskMenuItem: Hashable, Sendable {
    /// `asking.menu.everyone`.
    case everyone
    case person(String)
    /// `asking.menu.crews`, and back from it.
    case crews
    case back
}

@MainActor
@Observable
final class AskMenuModel {
    struct Showing: Equatable {
        let clue: ClueEntry
        /// The top left corner of what was held, in the room.
        let at: CGPoint
        /// How tall that was, which the menu opens from.
        let height: CGFloat
    }

    /// How far the finger that held the clue goes before letting go means the thing under it.
    static let slide: CGFloat = 12
    /// A button under the held clue may still hear the finger lift, or a drag under it the finger move.
    private static let settles: TimeInterval = 0.35

    private(set) var showing: Showing?
    /// The people of the reader's crews are on, in place of the menu.
    private(set) var showsCrews = false
    /// What the held finger is over.
    private(set) var lit: AskMenuItem?

    /// Where each thing that can be pressed stands, in the room.
    @ObservationIgnored var frames: [AskMenuItem: CGRect] = [:]
    @ObservationIgnored private var from: CGPoint?
    @ObservationIgnored private var hasSlid = false
    /// The menu can come up with something of its own right under the finger. That is nothing chosen until
    /// the finger has been somewhere else.
    @ObservationIgnored private var hasLeft = false
    @ObservationIgnored private var lifted: TimeInterval = -.infinity
    @ObservationIgnored private let clock: () -> TimeInterval

    init(clock: @escaping () -> TimeInterval = { Date().timeIntervalSinceReferenceDate }) {
        self.clock = clock
    }

    /// The finger that holds a clue is down, or has only just lifted. Its lift is no tap and its slide is no
    /// flick (A2).
    var isHeld: Bool { from != nil || clock() - lifted < Self.settles }

    func open(_ clue: ClueEntry, at: CGPoint, height: CGFloat) {
        frames = [:]
        lit = nil
        showsCrews = false
        showing = Showing(clue: clue, at: at, height: height)
    }

    func close() {
        guard showing != nil else { return }
        showing = nil
        lit = nil
    }

    // MARK: - The finger that held it

    func held(at point: CGPoint) {
        from = point
        hasSlid = false
        hasLeft = false
    }

    func slid(to point: CGPoint) {
        guard let from, showing != nil else { return }
        if hypot(point.x - from.x, point.y - from.y) >= Self.slide { hasSlid = true }
        let over = item(at: point)
        if over != item(at: from) { hasLeft = true }
        let next = hasSlid && hasLeft ? over : nil
        guard next != lit else { return }
        lit = next
        if next != nil { SolveHaptics.shared.play(.travelTick) }
    }

    /// The finger is up. Answers what it was over.
    func letGo(at point: CGPoint) -> AskMenuItem? {
        slid(to: point)
        defer { lift() }
        return lit
    }

    func lift() {
        guard from != nil else { return }
        from = nil
        lifted = clock()
        lit = nil
    }

    private func item(at point: CGPoint) -> AskMenuItem? {
        frames.first { $0.value.contains(point) }?.key
    }

    // MARK: - A press

    enum Choice: Equatable {
        case callEveryone(ClueEntry)
        case ask(RosterMember, ClueEntry)
    }

    /// One press does one thing and closes the menu, but for the list of the crews' people and the way back
    /// from it (A6).
    func choose(_ item: AskMenuItem, of people: AskPeople) -> Choice? {
        guard let clue = showing?.clue else { return nil }
        switch item {
        case .crews: turn(toCrews: true)
        case .back: turn(toCrews: false)
        case .everyone:
            close()
            return .callEveryone(clue)
        case .person(let id):
            guard let person = (people.room + people.crews).first(where: { $0.userId == id }) else { return nil }
            close()
            return .ask(person, clue)
        }
        return nil
    }

    private func turn(toCrews: Bool) {
        frames = [:]
        showsCrews = toCrews
    }
}

/// Where the menu stands: on what was held, its words where the clue's were, and moved up only as far as
/// keeps the whole of it on the screen.
enum AskMenuPlace {
    static let margin: CGFloat = 12
    static let widest: CGFloat = 420

    /// `room` is the part of the screen that is nobody else's.
    static func frame(held: CGPoint, size: CGSize, in room: CGRect) -> CGRect {
        let top = min(held.y, room.maxY - margin - size.height)
        let left = min(held.x, room.maxX - margin - size.width)
        return CGRect(
            origin: CGPoint(x: max(room.minX + margin, left), y: max(room.minY + margin, top)), size: size)
    }

    static func offered(width: CGFloat, in room: CGRect) -> CGSize {
        CGSize(width: min(widest, width, room.width - margin * 2), height: max(0, room.height - margin * 2))
    }
}
