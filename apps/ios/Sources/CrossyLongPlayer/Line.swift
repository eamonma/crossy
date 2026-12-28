// The pieces of the line, a new one each time another hand takes over (vectors/long-player/line.json). INV-6: numbers
// for people and for squares, and no letter. Pure. The twin of packages/long-player/src/line.ts.

struct Piece: Equatable, Sendable, Decodable {
    /// Nil for a colour nobody remembers.
    let slot: Int?
    /// Its first square's place in the order, and the place after its last.
    let from: Int
    var to: Int
}

/// `people` has the slot each wore, and `white` is how many squares are not black.
func lineOf(people: [Int?], squares: [Int?], order: [Int], white: Int) -> (pieces: [Piece], unknown: Int) {
    var pieces: [Piece] = []
    var hand: Int?
    for (i, cell) in order.enumerated() {
        let who = squares.indices.contains(cell) ? squares[cell] : nil
        if !pieces.isEmpty, who == hand {
            pieces[pieces.count - 1].to = i + 1
        } else {
            let slot = who.flatMap { people.indices.contains($0) ? people[$0] : nil }
            pieces.append(Piece(slot: slot, from: i, to: i + 1))
        }
        hand = who
    }
    return (pieces, max(0, white - order.count))
}
