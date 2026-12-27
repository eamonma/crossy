// What stands on the label (vectors/long-player/label.json): the title over the hole, and under it the day and how long
// it took. Pure. The twin of packages/long-player/src/label.ts.

import Foundation

struct LabelLine {
    let words: String
    let high: Double
    /// Where its letters stand, down from the middle.
    let y: Double
}
private struct Block {
    let high: Double
    let lines: [String]
}
/// How wide the label is for a line of such letters.
private typealias Room = (_ line: Int, _ high: Double) -> Double

/// `facts` has the day, and the time where that is known.
func labelOf(title: String, facts: [String], r: Double, own: OwnWidth) -> [LabelLine] {
    let label = LongPlayer.numbers.label
    func room(_ y: Double, _ high: Double) -> Double {
        let far = max(abs(y), abs(y - high))
        let inside = r - label.edge
        return 2 * max(1e-12, inside * inside - far * far).squareRoot()
    }
    func over(_ line: Int, of: Int, _ high: Double) -> Double {
        -label.title.from - Double(of - 1 - line) * high * label.title.lines
    }
    func under(_ line: Int, _ high: Double) -> Double {
        label.facts.from + high + Double(line) * high * label.facts.lines
    }
    func rooms(of: Int, _ high: Double) -> [Double] { (0..<of).map { room(over($0, of: of, high), high) } }

    let words = title.components(separatedBy: " ")
    let name = whole(words, rooms: rooms, own) ?? shortened(words, rooms: rooms, own)
    let below = factsUnder(facts, room: { room(under($0, $1), $1) }, own)
    let above = name.lines.enumerated().map { i, line in
        LabelLine(words: line, high: name.high, y: over(i, of: name.lines.count, name.high))
    }
    return above
        + below.lines.enumerated().map { i, line in LabelLine(words: line, high: below.high, y: under(i, below.high)) }
}

/// The title at the first size and in the fewest lines it goes in.
private func whole(_ words: [String], rooms: (Int, Double) -> [Double], _ own: OwnWidth) -> Block? {
    func said(_ some: Range<Int>) -> String { words[some].joined(separator: " ") }
    for (i, size) in LongPlayer.numbers.label.title.sizes.enumerated() {
        for high in stride(from: size[0], through: size[1], by: -1) {
            let way = deal(words.count, rooms: rooms(i + 1, high), least: 1) { widthOf(said($0), high: high, own: own) }
            if let way, way.full <= 1 { return Block(high: high, lines: way.places.map(said)) }
        }
    }
    return nil
}
/// As much of it as goes in three lines at the smallest size of all.
private func shortened(_ words: [String], rooms: (Int, Double) -> [Double], _ own: OwnWidth) -> Block {
    let high = LongPlayer.numbers.label.title.sizes.last![1]
    var (left, lines) = (words[...], [String]())
    for (i, has) in rooms(3, high).enumerated() {
        var line: [String] = []
        while let next = left.first, widthOf((line + [next]).joined(separator: " "), high: high, own: own) <= has {
            line.append(left.removeFirst())
        }
        let ends = !left.isEmpty && (i == 2 || line.isEmpty)
        let said = (ends ? line + left : line).joined(separator: " ")
        lines.append(ends ? fitWords(said, high: high, room: has, own: own) : said)
        if ends || left.isEmpty { break }
    }
    return Block(high: high, lines: lines)
}

private func factsUnder(_ facts: [String], room: Room, _ own: OwnWidth) -> Block {
    let f = LongPlayer.numbers.label.facts
    let (largest, smallest) = (f.sizes[0], f.sizes[1])
    for high in stride(from: largest, through: smallest, by: -1)
    where facts.enumerated().allSatisfy({ widthOf($1, high: high, own: own) <= room($0, high) }) {
        return Block(high: high, lines: facts)
    }
    for high in stride(from: f.wrapped, through: smallest, by: -1) {
        if let lines = broken(facts, high, room: room, own) { return Block(high: high, lines: lines) }
    }
    let lines = facts.enumerated().map { fitWords($1, high: smallest, room: room($0, smallest), own: own) }
    return Block(high: smallest, lines: lines)
}
/// Each fact from a line of its own, on to the next where that is full. Nil where a word goes in none.
private func broken(_ facts: [String], _ high: Double, room: Room, _ own: OwnWidth) -> [String]? {
    var lines: [String] = []
    func fits(_ words: String) -> Bool { widthOf(words, high: high, own: own) <= room(lines.count, high) }
    for fact in facts {
        var line = ""
        for word in fact.components(separatedBy: " ") {
            let next = line.isEmpty ? word : line + " " + word
            if fits(next) {
                line = next
                continue
            }
            if line.isEmpty { return nil }
            lines.append(line)
            if !fits(word) { return nil }
            line = word
        }
        lines.append(line)
    }
    return lines
}
