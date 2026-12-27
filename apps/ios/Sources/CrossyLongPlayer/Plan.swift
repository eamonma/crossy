// A solved puzzle's back, laid out: every word, drop and piece with its place, as plain values that another thread can
// be given (Bake.swift). INV-6: names, a title and who placed what, and never a letter of the solution. Pure. The twin
// of packages/long-player/src/plan.ts.

import Foundation

/// What a back is made from: what the floor is sent, and its words as the reader's language has them.
public struct BackFacts: Equatable, Hashable, Sendable, Decodable {
    /// "No. 47".
    public let number: String
    public let title: String
    /// The day, and how long it took where that is known.
    public let facts: [String]
    public let there: There
    public let rows: Int
    public let cols: Int
    /// A row to each, `#` where a square is black.
    public let mask: [String]
    /// The slot each of those who placed a square wore.
    public let slots: [Int?]
    public let squares: [Int?]
    public let order: [Int]

    public init(
        number: String, title: String, facts: [String], there: There, rows: Int, cols: Int, mask: [String], slots: [Int?],
        squares: [Int?], order: [Int]
    ) {
        (self.number, self.title, self.facts, self.there) = (number, title, facts, there)
        (self.rows, self.cols, self.mask) = (rows, cols, mask)
        (self.slots, self.squares, self.order) = (slots, squares, order)
    }
}

/// Words and where they stand, from the puzzle's middle.
public struct PlacedWords: Sendable {
    public enum Place: Sendable {
        /// The start of its foot.
        case straight(x: Double, y: Double)
        case round(Round)
    }
    public let words: String
    public let high: Double
    public let on: Place
    /// They are drawn in the phone's own face.
    public let own: Bool

    init(_ words: String, high: Double, on: Place) {
        (self.words, self.high, self.on, own) = (words, high, on, !canCut(words))
    }
}
public struct Plan: Sendable {
    struct Drop: Sendable {
        let x: Double
        let y: Double
        let slot: Int?
    }
    struct Winds: Sendable {
        let half: Double
        let rings: Int
        let placed: Int
        let unknown: Int
    }
    /// Its sides, the longer 1000.
    let wide: Double
    let tall: Double
    /// How much smaller all of it is drawn, about the middle, on a very narrow puzzle.
    let scale: Double
    let winding: Winds
    let pieces: [Piece]
    public let words: [PlacedWords]
    /// The drops of colour before the names.
    let drops: [Drop]
}

extension LongPlayer {
    public static func plan(_ back: BackFacts, own: OwnWidth) -> Plan {
        let longer = Double(max(back.rows, back.cols))
        let (wide, tall) = (Double(back.cols) / longer * 1000, Double(back.rows) / longer * 1000)
        let half = max(numbers.slab.least, min(wide, tall) / 2)
        let scale = min(wide, tall) / 2 / half
        let white = back.mask.reduce(0) { $0 + $1.utf8.count { $0 != UInt8(ascii: "#") } }
        let (pieces, unknown) = lineOf(people: back.slots, squares: back.squares, order: back.order, white: white)
        let (rings, said) = ringsOf(back.there, half: half, own: own)
        let winds = Plan.Winds(half: half, rings: rings, placed: back.order.count, unknown: unknown)
        let label = Winding(half: half, rings: rings, placed: winds.placed, unknown: unknown).label

        let high = numbers.names.high
        var words = said.map { PlacedWords($0.words, high: high, on: .round($0.on)) }
        for line in labelOf(title: back.title, facts: back.facts, r: label, own: own) {
            let x = -widthOf(line.words, high: line.high, own: own) / 2
            words.append(PlacedWords(line.words, high: line.high, on: .straight(x: x, y: line.y)))
        }
        let corner = numbers.number
        let place = PlacedWords.Place.straight(x: corner.x - wide / 2 / scale, y: corner.y - tall / 2 / scale)
        words.append(PlacedWords(back.number, high: corner.high, on: place))

        let drops = said.flatMap { one -> [Plan.Drop] in
            let on = measuredOn(one.on, high: high)
            return one.drops.map { drop in
                let a = drop.at * .pi / 180
                return Plan.Drop(x: cos(a) * on, y: sin(a) * on, slot: drop.slot)
            }
        }
        return Plan(wide: wide, tall: tall, scale: scale, winding: winds, pieces: pieces, words: words, drops: drops)
    }
}
