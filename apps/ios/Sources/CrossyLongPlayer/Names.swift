// Who was there, said round the disc (vectors/long-player/names.json): whole where they go in, by their initials where
// they do not, and the same for everyone. Pure. The twin of packages/long-player/src/names.ts.

import Foundation

public struct Somebody: Equatable, Hashable, Sendable, Decodable {
    /// Nil for one who is not in the crew.
    public let name: String?
    /// The colour they wore, or nil when nothing says.
    public let slot: Int?
    public init(name: String?, slot: Int?) { (self.name, self.slot) = (name, slot) }
}
public struct There: Equatable, Hashable, Sendable, Decodable {
    /// Who placed a square, in the order of their first.
    public let people: [Somebody]
    /// The crew's people who were there and placed none.
    public let there: [Somebody]
    /// How many who were there are not in the crew.
    public let others: Int
    /// "3 others", as the reader's language has it, for so many as `othersOf` says.
    public let othersSaid: String
    public init(people: [Somebody], there: [Somebody], others: Int, othersSaid: String) {
        (self.people, self.there, self.others, self.othersSaid) = (people, there, others, othersSaid)
    }
}
struct Said {
    struct Drop {
        let slot: Int?
        /// Where its middle is, in degrees.
        let at: Double
    }
    let words: String
    let on: Round
    /// 0 is the outer one.
    let ring: Int
    let drops: [Drop]
}
private struct Entry {
    var words: String
    let slots: [Int?]
    /// It counts people and names none.
    var counts = false
}

/// How many are counted and not named.
public func othersOf(people: [Somebody], others: Int) -> Int { max(others, people.count { $0.name == nil }) }

private func entriesOf(_ all: There) -> [Entry] {
    var (entries, nameless): ([Entry], [Int?]) = ([], [])
    for one in all.people + all.there {
        if let name = one.name { entries.append(Entry(words: name, slots: [one.slot])) } else { nameless.append(one.slot) }
    }
    if othersOf(people: all.people, others: all.others) > 0 {
        let most = LongPlayer.numbers.names.drop.most
        let slots = nameless.isEmpty ? [nil] : Array(nameless.prefix(most))
        entries.append(Entry(words: all.othersSaid, slots: slots, counts: true))
    }
    return entries
}

/// "Maya C.", where that is shorter than what there was.
func initialled(_ name: String) -> String {
    var words = name.components(separatedBy: " ")
    let last = words.removeLast()
    guard !words.isEmpty else { return name }
    let first = last.unicodeScalars.first.map { String(Character($0)) } ?? ""
    let short = words.joined(separator: " ") + " " + first + "."
    return short.utf16.count < name.utf16.count ? short : name
}

/// The arcs in the order they are read.
private func arcs(_ rings: Int) -> [(ring: Int, foot: Bool)] {
    rings == 1 ? [(0, false), (0, true)] : [(0, false), (1, false), (1, true), (0, true)]
}

/// Names dealt to the arcs of so many rings.
private struct Ringed {
    let rings: Int
    let entries: [Entry]
    let widths: [Double]
    let places: [Range<Int>]
}

func ringsOf(_ all: There, half: Double, own: OwnWidth) -> (rings: Int, said: [Said]) {
    let n = LongPlayer.numbers.names
    let drop = n.drop
    func line(_ ring: Int) -> Double { half - n.edge - Double(ring) * n.lines }
    func dropsWide(_ entry: Entry) -> Double {
        let count = Double(entry.slots.count)
        return count * 2 * drop.r + (count - 1 + 1.6) * drop.apart
    }
    func wide(_ entry: Entry) -> Double { dropsWide(entry) + widthOf(entry.words, high: n.high, own: own) }
    func taken(_ widths: ArraySlice<Double>) -> Double {
        widths.reduce(0, +) + Double(max(0, widths.count - 1)) * n.between
    }

    func dealt(_ entries: [Entry], _ rings: Int) -> Ringed? {
        let widths = entries.map(wide)
        let rooms = arcs(rings).map { (line($0.ring) + n.high * n.middle) * n.arc * .pi / 180 }
        guard let way = deal(entries.count, rooms: rooms, least: 0, takes: { taken(widths[$0]) }), way.full <= 1
        else { return nil }
        return Ringed(rings: rings, entries: entries, widths: widths, places: way.places)
    }
    func short(_ entries: [Entry], _ say: (String) -> String) -> [Entry] {
        entries.map { $0.counts ? $0 : Entry(words: say($0.words), slots: $0.slots) }
    }

    let whole = entriesOf(all)
    let initials = short(whole, initialled)
    var set = dealt(whole, 1) ?? dealt(whole, 2) ?? dealt(initials, 1) ?? dealt(initials, 2)
    var most = initials.map { widthOf($0.words, high: n.high, own: own) }.max() ?? 0
    while set == nil {
        most -= n.narrower
        set = dealt(short(initials) { fitWords($0, high: n.high, room: most, own: own) }, 2)
    }
    let made = set!

    var said: [Said] = []
    for (place, arc) in zip(made.places, arcs(made.rings)) {
        let r = line(arc.ring) + (arc.foot ? n.high : 0)
        let on = measuredOn(Round(r: r, at: 0, foot: arc.foot), high: n.high)
        func at(_ along: Double) -> Double {
            let turn = along / on * 180 / .pi
            return arc.foot ? 90 - turn : -90 + turn
        }
        var x = -taken(made.widths[place]) / 2
        for index in place {
            let (entry, start, end) = (made.entries[index], x, x + made.widths[index])
            x = end + n.between
            let words = start + dropsWide(entry)
            let drops = entry.slots.enumerated().map { k, slot in
                Said.Drop(slot: slot, at: at(start + drop.r + Double(k) * (2 * drop.r + drop.apart)))
            }
            let round = Round(r: r, at: at((words + end) / 2), foot: arc.foot)
            said.append(Said(words: entry.words, on: round, ring: arc.ring, drops: drops))
        }
    }
    return (made.rings, said)
}
