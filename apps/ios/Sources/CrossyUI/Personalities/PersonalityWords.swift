// What everyone was like, read and said (design/post-game/PERSONALITIES.md; the `personalities` of
// GET /games/{id}/picks, PROTOCOL.md section 12). The server chooses each one and sends its name and
// its counted line as keys under `personality.`; this looks them up and formats the values as the
// titles' reader does. Nobody's words are chosen from their `kind`, and somebody this build cannot
// say whole is left out. One row per key in vectors/endgame/personalities/keys.json.

import CrossyCopy
import CrossyProtocol
import Foundation

/// One person's, in this build's words: "a wanderer", and the line that says why.
struct PersonalitySaid: Equatable, Sendable {
    let userId: String
    let name: String
    let line: String
}

enum PersonalityWords {
    private typealias Line = EndgameTitleWords.Line
    private typealias Arg = EndgameTitleWords.Arg
    private typealias P = Copy.personality

    private static func named(_ text: @autoclosure @escaping @Sendable () -> String) -> Line {
        Line(types: [:]) { _ in text() }
    }

    /// "Placed twelve squares": the count picks the plural, the amount is printed.
    private static func counted(_ say: @escaping @Sendable (Int, String) -> String) -> Line {
        Line(types: ["count": .count, "amount": .numeral]) { say($0["count"]!.int, $0["amount"]!.text) }
    }

    /// "9 of 14": both in digits.
    private static func part(_ say: @escaping @Sendable (Int, Int) -> String) -> Line {
        Line(types: ["part": .number, "count": .count]) { say($0["part"]!.int, $0["count"]!.int) }
    }

    private static func whole(_ say: @escaping @Sendable (Int) -> String) -> Line {
        Line(types: ["count": .count]) { say($0["count"]!.int) }
    }

    static let table: [String: EndgameTitleWords.Line] = [
        "steadyHand.name": named(P.steadyHand.name),
        "steadyHand.line": counted { P.steadyHand.line(count: $0, amount: $1) },
        "regular.name": named(P.regular.name),
        "regular.line": counted { P.regular.line(count: $0, amount: $1) },
        "regular.lineBoth": named(P.regular.lineBoth),
        "cameo.name": named(P.cameo.name),
        "cameo.line": Line(types: ["count": .count, "amount": .numeral, "clue": .clue]) {
            P.cameo.line(count: $0["count"]!.int, amount: $0["amount"]!.text, clue: $0["clue"]!.text)
        },
        "metronome.name": named(P.metronome.name),
        "metronome.line": counted { P.metronome.line(count: $0, amount: $1) },
        "homebody.name": named(P.homebody.name),
        "homebody.line": part { P.homebody.line(part: $0, count: $1) },
        "homebody.lineAll": whole { P.homebody.lineAll(count: $0) },
        "workhorse.name": named(P.workhorse.name),
        "workhorse.line": counted { P.workhorse.line(count: $0, amount: $1) },
        "lateBloomer.name": named(P.lateBloomer.name),
        "lateBloomer.line": part { P.lateBloomer.line(part: $0, count: $1) },
        "lateBloomer.lineAll": whole { P.lateBloomer.lineAll(count: $0) },
        "earlyBird.name": named(P.earlyBird.name),
        "earlyBird.line": part { P.earlyBird.line(part: $0, count: $1) },
        "earlyBird.lineAll": whole { P.earlyBird.lineAll(count: $0) },
        "openingAct.name": named(P.openingAct.name),
        "openingAct.line": counted { P.openingAct.line(count: $0, amount: $1) },
        "wanderer.name": named(P.wanderer.name),
        "wanderer.line": part { P.wanderer.line(part: $0, count: $1) },
        "wanderer.lineAll": named(P.wanderer.lineAll),
        "meddler.name": named(P.meddler.name),
        "meddler.line": counted { P.meddler.line(count: $0, amount: $1) },
        "topBilling.name": named(P.topBilling.name),
        "topBilling.line": counted { P.topBilling.line(count: $0, amount: $1) },
        "scribbler.name": named(P.scribbler.name),
        "scribbler.line": counted { P.scribbler.line(count: $0, amount: $1) },
        "allRounder.name": named(P.allRounder.name),
        "allRounder.line": counted { P.allRounder.line(count: $0, amount: $1) },
    ]

    /// Everyone this build can say, in the order sent.
    static func said(_ people: [EndgamePersonality]) -> [PersonalitySaid] {
        people.compactMap { person in
            guard let name = EndgameTitleWords.say(person.name, in: table),
                let line = EndgameTitleWords.say(person.line, in: table)
            else { return nil }
            return PersonalitySaid(userId: person.userId, name: name, line: line)
        }
    }
}

/// Whether a person's own sentence may say tonight (vectors/endgame/personalities/tonight.json), on
/// this phone's own clock: the evening runs from five in the afternoon to four in the morning, and
/// the small hours belong to the evening before.
enum PersonalityTonight {
    static func isTonight(finishedAt: Date?, now: Date, calendar: Calendar = .current) -> Bool {
        guard let finishedAt, finishedAt <= now, let evening = evening(of: finishedAt, calendar) else {
            return false
        }
        return evening == self.evening(of: now, calendar)
    }

    /// The evening a moment is in, by the day it began on; nil in the daytime.
    private static func evening(of at: Date, _ calendar: Calendar) -> Date? {
        let hour = calendar.component(.hour, from: at)
        if hour >= 4, hour < 17 { return nil }
        let day = calendar.startOfDay(for: at)
        return hour < 4 ? calendar.date(byAdding: .day, value: -1, to: day) : day
    }
}

/// The room's people as this phone says them: the reader first, then everyone else in the order the
/// server sent, which is by first square and never by a number. Nil where there is nobody to say.
struct PersonalitiesTold: Equatable, Sendable {
    /// The reader's own; nil for somebody who placed nothing.
    let mine: PersonalitySaid?
    let others: [PersonalitySaid]
    let tonight: Bool

    init?(_ people: [PersonalitySaid], me: String?, tonight: Bool) {
        guard !people.isEmpty else { return nil }
        mine = people.first { $0.userId == me }
        others = people.filter { $0.userId != me }
        self.tonight = tonight
    }

    /// A stretch of the sentence: a person's own part, which can be pressed, or the text between.
    struct Piece: Equatable, Sendable {
        let text: String
        var userId: String? = nil
    }

    /// "You were a wanderer tonight."
    var yours: String? {
        mine.map {
            tonight
                ? Copy.personality.yours(personality: $0.name)
                : Copy.personality.yoursAnyTime(personality: $0.name)
        }
    }

    /// Whether everyone's sentence stands: opened, or the reader has none of their own.
    func shows(open: Bool) -> Bool { open || mine == nil }

    /// The button under the words: to everyone's, or the other person's name in a room of two, and back
    /// to the reader's own. Nil with nothing to open.
    func button(open: Bool, nameOf: (String) -> String?) -> String? {
        guard mine != nil, let first = others.first else { return nil }
        if open { return Copy.personality.onlyYou }
        return others.count == 1 ? Self.name(first, nameOf) : Copy.personality.everyone
    }

    func person(_ userId: String) -> PersonalitySaid? {
        mine?.userId == userId ? mine : others.first { $0.userId == userId }
    }

    static func name(_ person: PersonalitySaid, _ nameOf: (String) -> String?) -> String {
        nameOf(person.userId) ?? Copy.common.someone
    }

    /// The whole sentence in pieces. The catalog orders and joins the parts, so it is asked for with
    /// a mark in each part's place and a name is set after the split: nothing in one can break it.
    func everyone(nameOf: (String) -> String?) -> [Piece] {
        var out: [Piece] = []
        if let mine, let yours { out.append(Piece(text: yours, userId: mine.userId)) }
        guard !others.isEmpty else { return out }
        if !out.isEmpty { out.append(Piece(text: " ")) }
        let marks = others.indices.map { "\u{E000}\($0)\u{E001}" }
        var rest = Substring(Copy.personality.others(people: CopyList.names(marks)))
        while let start = rest.firstIndex(of: "\u{E000}"), let end = rest.firstIndex(of: "\u{E001}") {
            if start > rest.startIndex { out.append(Piece(text: String(rest[..<start]))) }
            if let i = Int(rest[rest.index(after: start)..<end]), others.indices.contains(i) {
                let said = Copy.personality.theirs(
                    name: Self.name(others[i], nameOf), personality: others[i].name)
                out.append(Piece(text: said, userId: others[i].userId))
            }
            rest = rest[rest.index(after: end)...]
        }
        if !rest.isEmpty { out.append(Piece(text: String(rest))) }
        return out
    }
}
