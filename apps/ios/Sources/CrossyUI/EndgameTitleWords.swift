// The titles reader (design/post-game/ENDGAME.md section 5.9; the `titles` of section 7.2): a
// title's name and line said from the generated catalog (copy/endgame.yaml, endgame.title). The
// server chose the words; this file looks each key up and formats each value by its type, as
// EndgameSentences does for a pick, with the one value type titles add: a numeral, written out
// from endgame.numeral under ten and as digits from ten. A `duration` and a `time` read in rounded
// prose (endgame.reveal.duration, endgame.reveal.moment) by vectors/endgame/titles/durations.json.
//
// A key, value type or argument this build does not know says nothing, and its title is dropped;
// the rest stand, in the order sent. No word is ever chosen from `kind`. One row per key in
// vectors/endgame/titles/keys.json.

import CrossyCopy
import CrossyProtocol
import Foundation

/// A title this build can say: the wire's title, its name and its line.
public struct EndgameTitleSaid: Sendable, Equatable {
    public let title: EndgameTitle
    public let name: String
    public let line: String

    public init(title: EndgameTitle, name: String, line: String) {
        self.title = title
        self.name = name
        self.line = line
    }
}

enum EndgameTitleWords {
    enum ValueType: Equatable, Sendable { case count, number, numeral, clue, duration, time, user }

    enum Arg: Sendable {
        case text(String)
        case int(Int)

        var text: String {
            switch self {
            case .text(let t): return t
            case .int(let n): return String(n)
            }
        }
        var int: Int {
            switch self {
            case .int(let n): return n
            case .text: return 0
            }
        }
    }

    struct Line: Sendable {
        let types: [String: ValueType]
        let format: @Sendable ([String: Arg]) -> String
    }

    private typealias T = Copy.endgame.title

    static let table: [String: Line] = [
        "sprinter.name": Line(types: [:]) { _ in T.sprinter.name },
        "sprinter.line": Line(types: ["count": .count, "amount": .numeral, "span": .duration]) {
            T.sprinter.line(count: $0["count"]!.int, amount: $0["amount"]!.text, span: $0["span"]!.text)
        },
        "headliner.name": Line(types: [:]) { _ in T.headliner.name },
        "headliner.line": Line(types: ["count": .count, "amount": .numeral, "clue": .clue, "span": .duration]) {
            T.headliner.line(count: $0["count"]!.int, amount: $0["amount"]!.text, clue: $0["clue"]!.text, span: $0["span"]!.text)
        },
        "iceBreaker.name": Line(types: [:]) { _ in T.iceBreaker.name },
        "iceBreaker.line": Line(types: ["clue": .clue, "span": .duration]) {
            T.iceBreaker.line(clue: $0["clue"]!.text, span: $0["span"]!.text)
        },
        "canOpener.name": Line(types: [:]) { _ in T.canOpener.name },
        "canOpener.line": Line(types: ["clue": .clue, "span": .duration, "count": .count, "amount": .numeral]) {
            T.canOpener.line(clue: $0["clue"]!.text, span: $0["span"]!.text, count: $0["count"]!.int, amount: $0["amount"]!.text)
        },
        "saboteur.name": Line(types: [:]) { _ in T.saboteur.name },
        "saboteur.line": Line(types: ["count": .count, "amount": .numeral, "span": .duration]) {
            T.saboteur.line(count: $0["count"]!.int, amount: $0["amount"]!.text, span: $0["span"]!.text)
        },
        "proofreader.name": Line(types: [:]) { _ in T.proofreader.name },
        "proofreader.line": Line(types: ["count": .count, "amount": .numeral]) {
            T.proofreader.line(count: $0["count"]!.int, amount: $0["amount"]!.text)
        },
        "referee.name": Line(types: [:]) { _ in T.referee.name },
        "referee.line": Line(types: ["time": .time, "count": .count, "amount": .numeral]) {
            T.referee.line(time: $0["time"]!.text, count: $0["count"]!.int, amount: $0["amount"]!.text)
        },
        "houseSitter.name": Line(types: [:]) { _ in T.houseSitter.name },
        "houseSitter.line": Line(types: ["count": .count, "amount": .numeral]) {
            T.houseSitter.line(count: $0["count"]!.int, amount: $0["amount"]!.text)
        },
        "bloodhound.name": Line(types: [:]) { _ in T.bloodhound.name },
        "bloodhound.line": Line(types: ["count": .count, "amount": .numeral, "span": .duration]) {
            T.bloodhound.line(count: $0["count"]!.int, amount: $0["amount"]!.text, span: $0["span"]!.text)
        },
        "closer.name": Line(types: [:]) { _ in T.closer.name },
        "closer.line": Line(types: ["clue": .clue, "span": .duration]) {
            T.closer.line(clue: $0["clue"]!.text, span: $0["span"]!.text)
        },
        "safecracker.name": Line(types: [:]) { _ in T.safecracker.name },
        "safecracker.line": Line(types: ["count": .count, "amount": .numeral, "clue": .clue]) {
            T.safecracker.line(count: $0["count"]!.int, amount: $0["amount"]!.text, clue: $0["clue"]!.text)
        },
        "cavalry.name": Line(types: [:]) { _ in T.cavalry.name },
        "cavalry.line": Line(types: ["time": .time, "count": .count, "amount": .numeral]) {
            T.cavalry.line(time: $0["time"]!.text, count: $0["count"]!.int, amount: $0["amount"]!.text)
        },
        "seesaw.name": Line(types: [:]) { _ in T.seesaw.name },
        "seesaw.line": Line(types: ["count": .count, "amount": .numeral, "clue": .clue]) {
            T.seesaw.line(count: $0["count"]!.int, amount: $0["amount"]!.text, clue: $0["clue"]!.text)
        },
        "seesaw.lineEvery": Line(types: ["clue": .clue]) {
            T.seesaw.lineEvery(clue: $0["clue"]!.text)
        },
        "pillowFight.name": Line(types: [:]) { _ in T.pillowFight.name },
        "pillowFight.line": Line(types: ["count": .count, "amount": .numeral, "clue": .clue]) {
            T.pillowFight.line(count: $0["count"]!.int, amount: $0["amount"]!.text, clue: $0["clue"]!.text)
        },
        "jinx.name": Line(types: [:]) { _ in T.jinx.name },
        "jinx.line": Line(types: ["clue": .clue]) { T.jinx.line(clue: $0["clue"]!.text) },
        "potluck.name": Line(types: [:]) { _ in T.potluck.name },
        "potluck.line": Line(types: ["count": .count, "amount": .numeral, "clue": .clue]) {
            T.potluck.line(count: $0["count"]!.int, amount: $0["amount"]!.text, clue: $0["clue"]!.text)
        },
        "potluck.lineOneEach": Line(types: ["clue": .clue]) {
            T.potluck.lineOneEach(clue: $0["clue"]!.text)
        },
        "hinge.name": Line(types: [:]) { _ in T.hinge.name },
        "hinge.line": Line(types: ["clue": .clue, "other": .clue]) {
            T.hinge.line(clue: $0["clue"]!.text, other: $0["other"]!.text)
        },
        "dominoes.name": Line(types: [:]) { _ in T.dominoes.name },
        "dominoes.line": Line(types: ["count": .count, "amount": .numeral, "span": .duration]) {
            T.dominoes.line(count: $0["count"]!.int, amount: $0["amount"]!.text, span: $0["span"]!.text)
        },
        "allHands.name": Line(types: [:]) { _ in T.allHands.name },
        "allHands.line": Line(types: ["clue": .clue]) { T.allHands.line(clue: $0["clue"]!.text) },
        "hunt.name": Line(types: [:]) { _ in T.hunt.name },
        "hunt.line": Line(types: ["count": .count, "amount": .numeral, "span": .duration]) {
            T.hunt.line(count: $0["count"]!.int, amount: $0["amount"]!.text, span: $0["span"]!.text)
        },
        "secondWind.name": Line(types: [:]) { _ in T.secondWind.name },
        "secondWind.line": Line(types: ["span": .duration]) {
            T.secondWind.line(span: $0["span"]!.text)
        },
        "secondWind.lineSolo": Line(types: ["span": .duration]) {
            T.secondWind.lineSolo(span: $0["span"]!.text)
        },
        "slowCooker.name": Line(types: [:]) { _ in T.slowCooker.name },
        "slowCooker.line": Line(types: ["count": .count, "amount": .numeral, "span": .duration]) {
            T.slowCooker.line(count: $0["count"]!.int, amount: $0["amount"]!.text, span: $0["span"]!.text)
        },
        "slowCooker.lineSolo": Line(types: ["count": .count, "amount": .numeral, "span": .duration]) {
            T.slowCooker.lineSolo(count: $0["count"]!.int, amount: $0["amount"]!.text, span: $0["span"]!.text)
        },
        "blitz.name": Line(types: [:]) { _ in T.blitz.name },
        "blitz.line": Line(types: ["squares": .number, "span": .duration]) {
            T.blitz.line(squares: $0["squares"]!.int, span: $0["span"]!.text)
        },
        "rushHour.name": Line(types: [:]) { _ in T.rushHour.name },
        "rushHour.line": Line(types: ["squares": .number, "count": .count, "amount": .numeral]) {
            T.rushHour.line(squares: $0["squares"]!.int, count: $0["count"]!.int, amount: $0["amount"]!.text)
        },
        "wave.name": Line(types: [:]) { _ in T.wave.name },
        "wave.line": Line(types: ["count": .count, "amount": .numeral, "span": .duration]) {
            T.wave.line(count: $0["count"]!.int, amount: $0["amount"]!.text, span: $0["span"]!.text)
        },
        "slowBurn.name": Line(types: [:]) { _ in T.slowBurn.name },
        "slowBurn.line": Line(types: ["span": .duration]) {
            T.slowBurn.line(span: $0["span"]!.text)
        },
        "fullHouse.name": Line(types: [:]) { _ in T.fullHouse.name },
        "fullHouse.line": Line(types: ["count": .count, "amount": .numeral]) {
            T.fullHouse.line(count: $0["count"]!.int, amount: $0["amount"]!.text)
        },
        "veto.name": Line(types: [:]) { _ in T.veto.name },
        "veto.line": Line(types: ["time": .time]) { T.veto.line(time: $0["time"]!.text) },
    ]

    /// The titles this build can say, in the order sent. A title whose name or line it cannot say
    /// is dropped and the rest stand.
    static func said(
        _ titles: [EndgameTitle], say: (EndgameSentence) -> String? = EndgameTitleWords.say
    ) -> [EndgameTitleSaid] {
        titles.compactMap { title in
            guard let name = say(title.name), let line = say(title.line) else { return nil }
            return EndgameTitleSaid(title: title, name: name, line: line)
        }
    }

    /// A span's unit, as vectors/endgame/titles/durations.json names it.
    enum SpanUnit: String, Sendable { case underSecond, second, minute, hour, day }

    /// The largest unit reached, rounded to nearest with ties up; 60 seconds, 60 minutes and 48
    /// hours promote. Each scale rounds from the original span, so rounding seconds never pushes
    /// a minute across its midpoint.
    static func span(_ seconds: Double) -> (unit: SpanUnit, amount: Int) {
        if seconds < 1 { return (.underSecond, 0) }
        func at(_ scale: Double) -> Int { Int((seconds / scale).rounded(.toNearestOrAwayFromZero)) }
        if at(1) < 60 { return (.second, at(1)) }
        if at(60) < 60 { return (.minute, at(60)) }
        if at(3600) < 48 { return (.hour, at(3600)) }
        return (.day, at(86400))
    }

    /// A span in rounded prose, like four minutes.
    static func duration(_ seconds: Double) -> String {
        let (unit, count) = span(seconds)
        let units = Copy.endgame.reveal.duration.self
        let amount = numeral(count)
        switch unit {
        case .underSecond: return units.underSecond
        case .second: return units.second(count: count, amount: amount)
        case .minute: return units.minute(count: count, amount: amount)
        case .hour: return units.hour(count: count, amount: amount)
        case .day: return units.day(count: count, amount: amount)
        }
    }

    /// A number under ten as a word, ten up in digits.
    static func numeral(_ n: Int) -> String {
        n < 10 ? Copy.endgame.numeral(digit: "d\(n)") : String(n)
    }

    /// The line, or nil when this build cannot say it.
    static func say(_ sentence: EndgameSentence) -> String? { say(sentence, in: table) }

    /// The same from another table of the catalog: the personalities' (PersonalityWords).
    static func say(_ sentence: EndgameSentence, in table: [String: Line]) -> String? {
        // An argument this build does not know is as unsayable as a key it does not know.
        guard let line = table[sentence.key],
            sentence.args.keys.allSatisfy({ line.types[$0] != nil })
        else { return nil }
        var args: [String: Arg] = [:]
        for (name, type) in line.types {
            guard let value = format(sentence.args[name], as: type) else { return nil }
            args[name] = value
        }
        return line.format(args)
    }

    private static func format(_ json: EndgameJSON?, as type: ValueType) -> Arg? {
        guard case .object(let members)? = json, members.count == 1, let (tag, value) = members.first
        else { return nil }
        switch (type, tag) {
        case (.count, "count"), (.number, "number"):
            guard let n = whole(value) else { return nil }
            return .int(n)
        case (.numeral, "numeral"):
            guard let n = whole(value) else { return nil }
            return .text(numeral(n))
        case (.clue, "clue"):
            guard let clue = EndgameWire.clue(value) else { return nil }
            return .text(EndgameSentences.clueName(clue))
        case (.duration, "duration"):
            guard case .number(let s) = value, s.isFinite, s >= 0 else { return nil }
            return .text(duration(s))
        case (.time, "time"):
            guard case .number(let s) = value, s.isFinite, s >= 0 else { return nil }
            return .text(Copy.endgame.reveal.moment(span: duration(s)))
        default:
            return nil
        }
    }

    private static func whole(_ json: EndgameJSON) -> Int? {
        guard case .number(let n) = json, n.isFinite, n >= 0, n == n.rounded(), n < 1e9 else {
            return nil
        }
        return Int(n)
    }
}
