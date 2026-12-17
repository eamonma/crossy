#if DEBUG
// PROTOTYPE, debug builds only. A title's name and detail, said from the generated catalog
// (copy/endgame.yaml, endgame.title). The server chose the words; this file looks the key up and
// formats each value by its type, as EndgameSentences does for a pick, with the two value types
// titles add: a region, passed to the message's select as it is, and a numeral, written out from
// endgame.numeral under ten and as digits from ten. Spans and moments read in rounded prose
// (endgame.reveal.duration, endgame.reveal.moment), rounded by vectors/endgame/titles/durations.json. A key, value type or argument this build does
// not know says nothing (nil). One row per key of vectors/endgame/titles/keys.json.

import CrossyCopy
import CrossyProtocol
import Foundation

enum TitlesProtoWords {
    enum ValueType: Sendable { case count, number, numeral, region, clue, duration, time, user }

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

    static let regions: Set<String> = [
        "northwest", "north", "northeast", "west", "middle", "east", "southwest", "south", "southeast",
    ]

    private typealias T = Copy.endgame.title

    static let table: [String: Line] = [
        "name.run.a": Line(types: [:]) { _ in T.name.run.a },
        "name.run.b": Line(types: [:]) { _ in T.name.run.b },
        "name.run.c": Line(types: [:]) { _ in T.name.run.c },
        "name.brokeQuiet.a": Line(types: [:]) { _ in T.name.brokeQuiet.a },
        "name.brokeQuiet.b": Line(types: [:]) { _ in T.name.brokeQuiet.b },
        "name.brokeQuiet.c": Line(types: [:]) { _ in T.name.brokeQuiet.c },
        "name.fixed.a": Line(types: [:]) { _ in T.name.fixed.a },
        "name.fixed.b": Line(types: [:]) { _ in T.name.fixed.b },
        "name.fixed.c": Line(types: [:]) { _ in T.name.fixed.c },
        "name.wroteOver.a": Line(types: [:]) { _ in T.name.wroteOver.a },
        "name.wroteOver.b": Line(types: [:]) { _ in T.name.wroteOver.b },
        "name.wroteOver.c": Line(types: [:]) { _ in T.name.wroteOver.c },
        "name.calledCheck.a": Line(types: [:]) { _ in T.name.calledCheck.a },
        "name.calledCheck.b": Line(types: [:]) { _ in T.name.calledCheck.b },
        "name.calledCheck.c": Line(types: [:]) { _ in T.name.calledCheck.c },
        "name.firstBack.a": Line(types: [:]) { _ in T.name.firstBack.a },
        "name.firstBack.b": Line(types: [:]) { _ in T.name.firstBack.b },
        "name.firstBack.c": Line(types: [:]) { _ in T.name.firstBack.c },
        "name.lastSquare.a": Line(types: [:]) { _ in T.name.lastSquare.a },
        "name.lastSquare.b": Line(types: [:]) { _ in T.name.lastSquare.b },
        "name.lastSquare.c": Line(types: [:]) { _ in T.name.lastSquare.c },
        "name.openedRegion.a": Line(types: ["region": .region]) { T.name.openedRegion.a(region: $0["region"]!.text) },
        "name.openedRegion.b": Line(types: ["region": .region]) { T.name.openedRegion.b(region: $0["region"]!.text) },
        "name.tookRegion.a": Line(types: ["region": .region]) { T.name.tookRegion.a(region: $0["region"]!.text) },
        "name.tookRegion.b": Line(types: ["region": .region]) { T.name.tookRegion.b(region: $0["region"]!.text) },
        "name.wholeWord.a": Line(types: [:]) { _ in T.name.wholeWord.a },
        "name.wholeWord.b": Line(types: [:]) { _ in T.name.wholeWord.b },
        "name.wholeWord.c": Line(types: [:]) { _ in T.name.wholeWord.c },
        "name.inARow.a": Line(types: [:]) { _ in T.name.inARow.a },
        "name.inARow.b": Line(types: [:]) { _ in T.name.inARow.b },
        "name.inARow.c": Line(types: [:]) { _ in T.name.inARow.c },
        "name.closedRegion.a": Line(types: ["region": .region]) { T.name.closedRegion.a(region: $0["region"]!.text) },
        "name.closedRegion.b": Line(types: ["region": .region]) { T.name.closedRegion.b(region: $0["region"]!.text) },
        "name.startedWord.a": Line(types: [:]) { _ in T.name.startedWord.a },
        "name.startedWord.b": Line(types: [:]) { _ in T.name.startedWord.b },
        "name.startedWord.c": Line(types: [:]) { _ in T.name.startedWord.c },
        "name.squaresIn.a": Line(types: ["clue": .clue]) { T.name.squaresIn.a(clue: $0["clue"]!.text) },
        "name.squaresIn.b": Line(types: ["clue": .clue]) { T.name.squaresIn.b(clue: $0["clue"]!.text) },
        "name.hands.a": Line(types: [:]) { _ in T.name.hands.a },
        "name.hands.b": Line(types: [:]) { _ in T.name.hands.b },
        "name.hands.c": Line(types: [:]) { _ in T.name.hands.c },
        "name.backAndForth.a": Line(types: [:]) { _ in T.name.backAndForth.a },
        "name.backAndForth.b": Line(types: [:]) { _ in T.name.backAndForth.b },
        "name.backAndForth.c": Line(types: [:]) { _ in T.name.backAndForth.c },
        "name.tugOfWar.a": Line(types: [:]) { _ in T.name.tugOfWar.a },
        "name.tugOfWar.b": Line(types: [:]) { _ in T.name.tugOfWar.b },
        "name.tugOfWar.c": Line(types: [:]) { _ in T.name.tugOfWar.c },
        "name.lastTwo.a": Line(types: [:]) { _ in T.name.lastTwo.a },
        "name.lastTwo.b": Line(types: [:]) { _ in T.name.lastTwo.b },
        "credit.run": Line(types: ["count": .count, "amount": .numeral, "span": .duration]) { T.credit.run(count: $0["count"]!.int, amount: $0["amount"]!.text, span: $0["span"]!.text) },
        "credit.brokeQuiet": Line(types: ["clue": .clue, "span": .duration]) { T.credit.brokeQuiet(clue: $0["clue"]!.text, span: $0["span"]!.text) },
        "credit.brokeDrought": Line(types: ["clue": .clue, "span": .duration]) { T.credit.brokeDrought(clue: $0["clue"]!.text, span: $0["span"]!.text) },
        "credit.fixed": Line(types: ["count": .count, "amount": .numeral]) { T.credit.fixed(count: $0["count"]!.int, amount: $0["amount"]!.text) },
        "credit.fixedIn": Line(types: ["count": .count, "amount": .numeral, "clue": .clue]) { T.credit.fixedIn(count: $0["count"]!.int, amount: $0["amount"]!.text, clue: $0["clue"]!.text) },
        "credit.wroteOver": Line(types: ["count": .count, "amount": .numeral, "span": .duration]) { T.credit.wroteOver(count: $0["count"]!.int, amount: $0["amount"]!.text, span: $0["span"]!.text) },
        "credit.calledCheck": Line(types: ["time": .time, "count": .count, "amount": .numeral]) { T.credit.calledCheck(time: $0["time"]!.text, count: $0["count"]!.int, amount: $0["amount"]!.text) },
        "credit.firstBack": Line(types: ["span": .duration]) { T.credit.firstBack(span: $0["span"]!.text) },
        "credit.lastSquare": Line(types: ["clue": .clue]) { T.credit.lastSquare(clue: $0["clue"]!.text) },
        "credit.lastSquareFound": Line(types: ["span": .duration]) { T.credit.lastSquareFound(span: $0["span"]!.text) },
        "credit.openedRegion": Line(types: ["clue": .clue]) { T.credit.openedRegion(clue: $0["clue"]!.text) },
        "credit.tookRegion": Line(types: ["count": .count, "amount": .numeral]) { T.credit.tookRegion(count: $0["count"]!.int, amount: $0["amount"]!.text) },
        "credit.wholeWord": Line(types: ["count": .count, "amount": .numeral, "clue": .clue]) { T.credit.wholeWord(count: $0["count"]!.int, amount: $0["amount"]!.text, clue: $0["clue"]!.text) },
        "credit.inARow": Line(types: ["count": .count, "amount": .numeral]) { T.credit.inARow(count: $0["count"]!.int, amount: $0["amount"]!.text) },
        "credit.closedRegion": Line(types: ["count": .count, "amount": .numeral]) { T.credit.closedRegion(count: $0["count"]!.int, amount: $0["amount"]!.text) },
        "credit.closedRegionLast": Line(types: [:]) { _ in T.credit.closedRegionLast },
        "credit.startedWord": Line(types: ["clue": .clue, "time": .time]) { T.credit.startedWord(clue: $0["clue"]!.text, time: $0["time"]!.text) },
        "credit.squaresIn": Line(types: ["count": .count, "amount": .numeral]) { T.credit.squaresIn(count: $0["count"]!.int, amount: $0["amount"]!.text) },
        "shared.hands": Line(types: ["count": .count, "amount": .numeral, "clue": .clue]) { T.shared.hands(count: $0["count"]!.int, amount: $0["amount"]!.text, clue: $0["clue"]!.text) },
        "shared.backAndForth": Line(types: ["count": .count, "amount": .numeral, "clue": .clue]) { T.shared.backAndForth(count: $0["count"]!.int, amount: $0["amount"]!.text, clue: $0["clue"]!.text) },
        "shared.tugOfWar": Line(types: ["count": .count, "amount": .numeral, "clue": .clue]) { T.shared.tugOfWar(count: $0["count"]!.int, amount: $0["amount"]!.text, clue: $0["clue"]!.text) },
        "shared.lastTwo": Line(types: [:]) { _ in T.shared.lastTwo },
        "room.backIn": Line(types: ["squares": .number, "count": .count]) { T.room.backIn(squares: $0["squares"]!.int, count: $0["count"]!.int) },
        "room.backAtOnce": Line(types: ["count": .count]) { T.room.backAtOnce(count: $0["count"]!.int) },
        "room.backInDetail": Line(types: ["count": .count, "span": .duration]) { T.room.backInDetail(count: $0["count"]!.int, span: $0["span"]!.text) },
        "room.everybodyIn": Line(types: ["clue": .clue]) { T.room.everybodyIn(clue: $0["clue"]!.text) },
        "room.everybodyInDetail": Line(types: ["count": .count, "amount": .numeral]) { T.room.everybodyInDetail(count: $0["count"]!.int, amount: $0["amount"]!.text) },
        "room.intermission": Line(types: ["count": .count]) { T.room.intermission(count: $0["count"]!.int) },
        "room.intermissionDays": Line(types: ["count": .count]) { T.room.intermissionDays(count: $0["count"]!.int) },
        "room.intermissionDetail": Line(types: ["span": .duration]) { T.room.intermissionDetail(span: $0["span"]!.text) },
        "room.hunt": Line(types: ["count": .count]) { T.room.hunt(count: $0["count"]!.int) },
        "room.huntDetail": Line(types: ["full": .time, "done": .time]) { T.room.huntDetail(full: $0["full"]!.text, done: $0["done"]!.text) },
    ]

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
    static func numeral(_ n: Int) -> String { n < 10 ? Copy.endgame.numeral(digit: "d\(n)") : String(n) }

    /// The line, or nil when this build cannot say it.
    static func say(_ sentence: EndgameSentence) -> String? {
        guard let line = table[sentence.key] else { return nil }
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
        case (.region, "region"):
            guard case .string(let r) = value, regions.contains(r) else { return nil }
            return .text(r)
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
#endif
