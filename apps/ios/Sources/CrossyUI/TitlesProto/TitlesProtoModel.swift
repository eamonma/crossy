#if DEBUG
// PROTOTYPE, debug builds only. The endgame's titles (design/post-game/ENDGAME.md section 5.9) on
// a phone, for review: the wire's `titles` body read into plain values, the order the credits run
// in, and how long each one stands. Nothing here is wired to a server or ships in a release build.
//
// This build has no titles reader of its own yet (the shipping wire reads the picks and passes
// `titles` by, EndgameWireTests), so the prototype reads the body here, into the shipping
// `EndgameSentence`, and says each line from the generated catalog (TitlesProtoWords).

import CrossyDesign
import CrossyProtocol
import Foundation

enum TitlesProto {
    /// One person's title: a name over a detail, and the squares it is about.
    struct Credit: Equatable, Sendable {
        let userId: String
        /// For drawing only; never chooses words.
        let kind: String
        let atSeconds: Double
        let cells: [Int]
        let name: EndgameSentence
        let detail: EndgameSentence
    }

    /// A moment two or more people made together.
    struct Shared: Equatable, Sendable {
        let kind: String
        let userIds: [String]
        let atSeconds: Double
        let cells: [Int]
        let name: EndgameSentence
        let detail: EndgameSentence
    }

    /// The room's one line over the finished board.
    struct RoomTitle: Equatable, Sendable {
        let kind: String
        let atSeconds: Double
        let cells: [Int]
        let name: EndgameSentence
        let detail: EndgameSentence
    }

    struct Titles: Equatable, Sendable {
        let credits: [Credit]
        let shared: [Shared]
        /// People at the finish with no title: a name and a colour, no words.
        let bows: [String]
        let room: RoomTitle?
    }

    struct Person: Equatable, Sendable {
        let userId: String
        let name: String
        let color: IdentityColor
    }

    struct Word: Equatable, Sendable {
        let clue: EndgameClue
        let cells: [Int]
    }

    /// A finished room as a device holds it, with its titles.
    struct Room: Sendable {
        let key: String
        let label: String
        let rows: Int
        let cols: Int
        /// The finished board's letters, row-major; nil for a black square.
        let letters: [Character?]
        let words: [Word]
        /// The roster, in the order people joined.
        let people: [Person]
        /// Each square's owner, an index into `people`, or -1.
        let owners: [Int]
        /// When each square went in, as a share of the solve, or -1.
        let filled: [Double]
        /// The finish on the solve clock.
        let finishSeconds: Double
        let titles: Titles

        func person(_ id: String) -> Person? { people.first { $0.userId == id } }
        func isBlock(_ cell: Int) -> Bool { letters.indices.contains(cell) && letters[cell] == nil }
        /// The squares a person owns.
        func squares(of id: String) -> Set<Int> {
            guard let i = people.firstIndex(where: { $0.userId == id }) else { return [] }
            return Set(owners.indices.filter { owners[$0] == i })
        }
        var isSolo: Bool { people.count == 1 }
        var isMini: Bool { rows <= 7 }
    }
}

// MARK: - The bill

/// The order the credits run in. Rooms may be compared, people never (ENDGAME-SURFACE.md rule
/// 19): the people's credits run in the order their acts happened, as the wire sends them, never
/// by a count; then what two or more made together, in the same order; then the bows, in the
/// order the roster holds them. The room title opens or closes the bill, by direction.
enum TitlesProtoBill {
    enum RoomAt: Sendable { case first, last }

    enum Card: Equatable, Sendable {
        case room
        case credit(Int)
        case shared(Int)
        case bows
    }

    static func cards(_ titles: TitlesProto.Titles, roomAt: RoomAt) -> [Card] {
        // A stable sort on the moment: two acts at one moment keep the order the server sent.
        let credits = titles.credits.indices
            .sorted { (titles.credits[$0].atSeconds, $0) < (titles.credits[$1].atSeconds, $1) }
            .map(Card.credit)
        let shared = titles.shared.indices
            .sorted { (titles.shared[$0].atSeconds, $0) < (titles.shared[$1].atSeconds, $1) }
            .map(Card.shared)
        var cards = credits + shared
        if !titles.bows.isEmpty { cards.append(.bows) }
        if titles.room != nil {
            switch roomAt {
            case .first: cards.insert(.room, at: 0)
            case .last: cards.append(.room)
            }
        }
        return cards
    }
}

// MARK: - The reel

/// How long each card stands, by the reading rule (ENDGAME-SURFACE.md rules 5 and 25): READ_LEAD
/// to find it and its words at READ_RATE, between STAND_MIN and STAND_MAX, in wall seconds, never
/// cut short. The words are what the screen says on the card: the names, the title and its detail.
enum TitlesProtoReel {
    struct Slot: Equatable, Sendable {
        let start: Double
        let stand: Double
        var end: Double { start + stand }
    }

    /// The change between two cards, a cross-fade, which belongs to neither card's reading.
    static let gap: Double = 0.6

    static func schedule(lines: [String], gap: Double = gap) -> [Slot] {
        var at = 0.0
        return lines.map { line in
            let stand = EndgameClock.readTime(words: EndgameClock.words(line))
            defer { at += stand + gap }
            return Slot(start: at, stand: stand)
        }
    }

    /// The card up at `t`: the last one started. Between two cards the earlier stays up, so its
    /// reading is never cut; the last holds. Nil before the first.
    static func up(at t: Double, _ slots: [Slot]) -> Int? {
        slots.lastIndex { $0.start <= t + 1e-9 }
    }

    /// The reel's length to the last card's reading end.
    static func length(_ slots: [Slot]) -> Double { slots.last?.end ?? 0 }
}
#endif
