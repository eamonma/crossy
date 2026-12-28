// What is said of a crew's floor: on the card under it, on the back of a puzzle, and to a screen
// reader. The words are copy/crews.yaml's (`crews.laid`), the twin of apps/web/src/crews/floor/floorWords.ts.
// INV-6: a name, a size and a count of squares, and never a letter. Pure.

import CrossyCopy
import CrossyLongPlayer
import CrossyProtocol
import Foundation

/// A few lines on the card: what it is, and what there is to say of that.
struct FloorSaid: Equatable, Sendable {
    let title: String
    let lines: [String]
    init(_ title: String, _ lines: String...) {
        self.title = title
        self.lines = lines.filter { !$0.isEmpty }
    }
    var spoken: String { ([title] + lines).joined(separator: ". ") }
}

struct FloorWords: Sendable {
    private typealias C = Copy.crews.laid
    let people: [CrewPerson]
    let you: String

    /// "22 December 2026", in the reader's own order.
    static func day(_ iso: String) -> String {
        guard let ms = WireTime.milliseconds(iso) else { return "" }
        return Date(timeIntervalSince1970: Double(ms) / 1000).formatted(.dateTime.day().month(.wide).year())
    }

    /// Who was there, by name for the crew's people and counted for the rest.
    private func names(_ solve: CrewSolve) -> [String] {
        let called = CrewWords.calledAtTable(people)
        return people.filter { solve.by.contains($0.userId) }.map { $0.userId == you ? Copy.crews.you : called[$0.userId]! }
            + (solve.others > 0 ? [Copy.crews.page.together.others(count: solve.others)] : [])
    }
    func who(_ tile: CrewTile) -> String { CopyList.names(names(tile.solve)) }
    func when(_ tile: CrewTile) -> String {
        let date = Self.day(tile.completedAt)
        return tile.solve.seconds.map { C.solvedOn(date: date, time: CrewWords.time($0)) } ?? date
    }

    /// A puzzle under the crystal, or up in it, where there is room for how long it took.
    func puzzle(_ tile: CrewTile, isUp: Bool = false) -> FloorSaid {
        FloorSaid(CrewWords.puzzle(tile.face), isUp ? when(tile) : Self.day(tile.completedAt), who(tile))
    }
    /// The same while it is played, with so many squares in.
    func played(_ tile: CrewTile, _ placed: Int) -> FloorSaid {
        FloorSaid(CrewWords.puzzle(tile.face), Self.squares(tile, placed), who(tile))
    }
    static func squares(_ tile: CrewTile, _ placed: Int) -> String { C.squares(placed: placed, count: tile.order.count) }
    /// The same while it is pressed by somebody who had no seat in its room, and does not give.
    func closed(_ tile: CrewTile) -> FloorSaid { FloorSaid(CrewWords.puzzle(tile.face), C.closed) }
    /// An animal, by the title it stands for. Nil for a kind this build has no name for.
    func animal(_ tile: CrewTile) -> FloorSaid? {
        guard let lead = tile.lead, let name = EndgameTitleWords.table[Self.camel(lead.kind) + ".name"]?.format([:]) else { return nil }
        // Whom it is for: the crew's people by name, and everyone there for a title of the whole room.
        let ids = lead.by.map { tile.people[$0].userId }
        let named = ids.compactMap { $0 }
        let whom = lead.by.isEmpty ? tile.solve : CrewSolve(seconds: nil, by: named, others: ids.count - named.count)
        return FloorSaid(
            name, CopyList.names(names(whom)),
            C.earned(title: CrewWords.puzzle(tile.face), date: Self.day(tile.completedAt)))
    }
    private static func camel(_ kind: String) -> String {
        let parts = kind.split(separator: "-")
        return ([parts.first.map(String.init) ?? ""] + parts.dropFirst().map { $0.prefix(1).uppercased() + $0.dropFirst() }).joined()
    }

    /// The floor with the table turned to when so many of `all` were solved. `newest` is the last of those.
    static func night(_ shown: Int, of all: Int, newest: CrewTile?) -> FloorSaid {
        if shown == 0 { return FloorSaid(C.before, C.shown(count: 0)) }
        let count = C.shown(count: shown)
        guard shown < all, let newest else { return FloorSaid(C.today, count) }
        return FloorSaid(day(newest.completedAt), count, C.newest(title: CrewWords.puzzle(newest.face)))
    }
    /// As much as the table ever says while it is turned: the longest name there is, and a long date. The card keeps
    /// the room this takes, so that it does not change under the finger.
    static func longest(_ tiles: [Int: CrewTile]) -> FloorSaid {
        let named = tiles.values.max { CrewWords.puzzle($0.face).count < CrewWords.puzzle($1.face).count }
        let days = tiles.values.map { day($0.completedAt) }
        return FloorSaid(
            days.max { $0.count < $1.count } ?? C.before, C.shown(count: tiles.count),
            named.map { C.newest(title: CrewWords.puzzle($0.face)) } ?? C.turnBack)
    }
    /// The same with the table up and not yet turned.
    static func table(_ all: Int) -> FloorSaid { FloorSaid(C.today, C.shown(count: all), C.turnBack) }

    /// Everything about a puzzle in one breath, for whoever hears it: all that its back says, and its title.
    func all(_ tile: CrewTile) -> String {
        let number = C.number(number: tile.number)
        return [CrewWords.puzzle(tile.face), when(tile), who(tile), animal(tile)?.title ?? "", number]
            .filter { !$0.isEmpty }.joined(separator: ". ")
    }

    /// What its back says: its name, when, how long, and who was there by their own names, the reader's too, since
    /// it is made to be shown to somebody else. The twin of apps/web/src/crews/floor/back/sayBack.ts.
    func back(of tile: CrewTile) -> BackFacts {
        let called = CrewWords.calledAtTable(people)
        func name(_ id: String) -> String { called[id] ?? Copy.common.someone }
        let placed = Set(tile.squares.compactMap { $0 })
        let painters = tile.people.enumerated().filter { placed.contains($0.offset) }.map(\.element)
        let said = painters.map { Somebody(name: $0.userId.map(name), slot: $0.slot) }
        let already = Set(painters.compactMap(\.userId))
        let there = people.filter { tile.solve.by.contains($0.userId) && !already.contains($0.userId) }
        let others = tile.solve.others
        let counted = Copy.crews.page.together.others(count: othersOf(people: said, others: others))
        let time = tile.solve.seconds.map(CrewWords.timeBriefly) ?? ""
        let facts = [Self.briefDay(tile.completedAt), time].filter { !$0.isEmpty }
        return BackFacts(
            number: C.number(number: tile.number), title: CrewWords.puzzle(tile.face),
            facts: facts,
            there: There(
                people: said, there: there.map { Somebody(name: name($0.userId), slot: $0.slot) }, others: others,
                othersSaid: counted),
            rows: tile.face.rows, cols: tile.face.cols, mask: tile.face.mask, slots: tile.people.map(\.slot),
            squares: tile.squares, order: tile.order)
    }
    /// "22 Dec 2026", in the reader's own order.
    private static func briefDay(_ iso: String) -> String {
        guard let ms = WireTime.milliseconds(iso) else { return "" }
        return Date(timeIntervalSince1970: Double(ms) / 1000).formatted(.dateTime.day().month(.abbreviated).year())
    }
}
