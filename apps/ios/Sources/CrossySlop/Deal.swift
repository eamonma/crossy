// Shuffled decks (apps/web/src/slop/looks/kit/deal.ts, looks/pick.ts). The same ask deals the same cards on
// every screen, so friends in one room get the same jokes in the same order and two waits in a row differ.

/// Mulberry32: a run of numbers from 0 to 1 that starts over the same for the same seed.
public struct SlopDice: Sendable {
    private var a: UInt32
    public init(_ seed: UInt32) { a = seed }

    public mutating func roll() -> Double {
        a = a &+ 0x6d2b_79f5
        var t = (a ^ (a >> 15)) &* (1 | a)
        t = (t &+ ((t ^ (t >> 7)) &* (61 | t))) ^ t
        return Double(t ^ (t >> 14)) / 4_294_967_296
    }
}

public enum SlopDeal {
    /// The number an ask deals by, which is the web's: FNV-1a, then murmur3's last mix.
    public static func seed(_ askId: String) -> UInt32 {
        var h = "deal \(askId)".utf16.reduce(UInt32(0x811c_9dc5)) { ($0 ^ UInt32($1)) &* 0x0100_0193 }
        h = (h ^ (h >> 16)) &* 0x85eb_ca6b
        h = (h ^ (h >> 13)) &* 0xc2b2_ae35
        return h ^ (h >> 16)
    }

    /// The deck in the order this number deals it.
    public static func deal(_ deck: [String], _ seed: UInt32) -> [String] {
        var dice = SlopDice(seed &* 7919 &+ UInt32(deck.count))
        var cards = deck
        for i in stride(from: cards.count - 1, to: 0, by: -1) {
            cards.swapAt(i, Int(dice.roll() * Double(i + 1)))
        }
        return cards
    }

    /// The card a deck gives the `n`th time.
    public static func card(_ deck: [String], _ seed: UInt32, _ n: Int) -> String { deal(deck, seed)[n % deck.count] }
}
