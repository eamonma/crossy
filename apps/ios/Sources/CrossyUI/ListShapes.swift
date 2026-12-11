// The remembered shape of a list (docs/design/loading.md, rule 4): the loading skeleton draws
// as many cards as the list held at its last load, clamped to one screen, so the loaded list
// lands where the cards already stood. A remembered zero draws none, because the empty state
// is what will land; a fixed default is for the first visit only. Per device, in
// UserDefaults, the NavigationSettingsStore convention. A hint, never a dependency: absent or
// junk values degrade to the default, count by count.

import Foundation

/// The rooms shelf's shape: how many cards each of its sections holds, in shelf order.
public struct RoomsShelfShape: Equatable, Sendable {
    public var live: Int
    public var solved: Int
    public var ended: Int

    public init(live: Int, solved: Int, ended: Int) {
        self.live = live
        self.solved = solved
        self.ended = ended
    }

    /// The shape a loaded list draws: its three shelves counted (RoomCardModel.shelved).
    public init(rooms: [RoomCardModel]) {
        let shelved = RoomCardModel.shelved(rooms)
        self.init(
            live: shelved.live.count, solved: shelved.solved.count, ended: shelved.ended.count)
    }

    /// Nothing remembered: one row of the featured wall, no sections. Small, because most
    /// first visits land on few rooms or none, and a wall that shrinks moves everything.
    public static let firstVisit = RoomsShelfShape(live: 2, solved: 0, ended: 0)

    /// One phone screen of cards: the 2x2 wall and two compact rows under the title on a
    /// 6.1-inch phone. Past it the cards are below the fold and only cost.
    public static let cap = 6

    /// What the loading shelf draws: live first, then solved, then ended, at most `cap` cards
    /// in all. A section left with zero draws nothing, its label included.
    public func planned(cap: Int = Self.cap) -> RoomsShelfShape {
        let live = min(max(live, 0), cap)
        let solved = min(max(solved, 0), cap - live)
        let ended = min(max(ended, 0), cap - live - solved)
        return RoomsShelfShape(live: live, solved: solved, ended: ended)
    }

    /// No cards at all: the loading shelf draws nothing.
    public var isEmpty: Bool { live + solved + ended == 0 }
}

/// The Rooms screen's featured wall: the first few live rooms as large silhouette cards in a
/// 2x2 grid, the rest as compact rows. The loaded shelf and the loading shelf split here, so
/// they cannot disagree about where the wall ends.
public enum FeaturedWall {
    /// Four fills a clean 2x2 on a phone (each face about half the width, still legible for a
    /// 15x15); a live count at or below this features them all, so the compact list appears
    /// only at five or more live rooms.
    public static let count = 4

    public static func split<T>(_ live: [T]) -> (featured: [T], rest: [T]) {
        (Array(live.prefix(count)), Array(live.dropFirst(count)))
    }
}

/// The puzzles library's bounds.
public enum PuzzlesShelf {
    /// One phone screen of puzzle cards under the title.
    public static let cap = 7
    /// Nothing remembered.
    public static let firstVisit = 3
}

/// The per-device memory of each list's shape, written when a load succeeds (zero included)
/// and read once when the next first load begins.
public struct ListShapeStore {
    /// The defaults keys, namespaced beside the Solving prefs (`nav.`, `board.`).
    private enum Key {
        static let roomsLive = "loading.rooms.live"
        static let roomsSolved = "loading.rooms.solved"
        static let roomsEnded = "loading.rooms.ended"
        static let puzzles = "loading.puzzles"
    }

    private let defaults: UserDefaults

    public init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
    }

    /// The remembered rooms shelf, planned to the cap. Each section degrades to its first-visit
    /// count alone.
    public func roomsShelf() -> RoomsShelfShape {
        let first = RoomsShelfShape.firstVisit
        return RoomsShelfShape(
            live: count(Key.roomsLive) ?? first.live,
            solved: count(Key.roomsSolved) ?? first.solved,
            ended: count(Key.roomsEnded) ?? first.ended
        ).planned()
    }

    /// The remembered puzzles count, clamped to the cap.
    public func puzzlesCount() -> Int {
        min(count(Key.puzzles) ?? PuzzlesShelf.firstVisit, PuzzlesShelf.cap)
    }

    /// Remember the rooms shelf's shape when its first page lands.
    public func remember(rooms shape: RoomsShelfShape) {
        write(shape.live, Key.roomsLive)
        write(shape.solved, Key.roomsSolved)
        write(shape.ended, Key.roomsEnded)
    }

    /// Remember how many puzzles the library's first page held.
    public func remember(puzzles count: Int) {
        write(count, Key.puzzles)
    }

    /// A stored whole count, or nil when absent or junk. A launch argument
    /// (`-loading.puzzles 0`) arrives as a numeral string, so one reads too. A Bool is not a
    /// count, though Foundation would bridge it to one.
    private func count(_ key: String) -> Int? {
        switch defaults.object(forKey: key) {
        case let number as NSNumber:
            guard CFGetTypeID(number) != CFBooleanGetTypeID() else { return nil }
            let value = number.intValue
            return value >= 0 && Double(value) == number.doubleValue ? value : nil
        case let string as String:
            return Int(string).flatMap { $0 >= 0 ? $0 : nil }
        default:
            return nil
        }
    }

    private func write(_ count: Int, _ key: String) {
        guard count >= 0 else { return }
        defaults.set(count, forKey: key)
    }
}
