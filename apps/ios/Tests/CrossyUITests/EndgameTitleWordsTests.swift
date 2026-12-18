import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

// The titles reader (design/post-game/ENDGAME.md section 5.9 and the `titles` of section 7.2): a
// title's name and line are keys under endgame.title with typed values, looked up in the catalog and
// formatted by type, as a pick's sentences are. A title whose key, value type or argument this build
// does not know is dropped and the rest stand; no word is ever chosen from `kind`. Spans and moments
// read in rounded prose (vectors/endgame/titles/durations.json). Pinned by lines.json and keys.json.

final class EndgameTitleWordsTests: XCTestCase {
    private typealias W = EndgameTitleWords

    private func sentence(_ key: String, _ args: [String: EndgameJSON] = [:]) -> EndgameSentence {
        EndgameSentence(key: key, args: args)
    }

    private func count(_ n: Double) -> [String: EndgameJSON] {
        ["count": .object(["count": .number(n)]), "amount": .object(["numeral": .number(n)])]
    }

    private func title(
        kind: String = "sprinter", userIds: [String] = ["u1"], name: EndgameSentence? = nil,
        line: EndgameSentence? = nil
    ) -> EndgameTitle {
        var sprint = count(14)
        sprint["span"] = .object(["duration": .number(28.4)])
        return EndgameTitle(
            kind: kind, userIds: userIds, atSeconds: 10, cells: [1, 2, 3],
            name: name ?? sentence("sprinter.name"), line: line ?? sentence("sprinter.line", sprint))
    }

    func test_aNameAndALineAreSaidFromTheCatalogWithTheirNumerals() {
        XCTAssertEqual(W.say(sentence("safecracker.name")), "The safecracker")
        XCTAssertEqual(
            W.say(sentence("proofreader.line", count(6))),
            "For putting six wrong letters right in one pass.")
        var sprint = count(14)
        sprint["span"] = .object(["duration": .number(28.4)])
        XCTAssertEqual(W.say(sentence("sprinter.line", sprint)), "For 14 squares in 28 seconds.")
        XCTAssertEqual(
            W.say(
                sentence(
                    "blitz.line",
                    [
                        "squares": .object(["number": .number(186)]),
                        "span": .object(["duration": .number(540)]),
                    ])),
            "All 186 squares in nine minutes.")
        var cavalry = count(23)
        cavalry["time"] = .object(["time": .number(720)])
        XCTAssertEqual(
            W.say(sentence("cavalry.line", cavalry)),
            "For turning up 12 minutes in and solving 23 squares.")
    }

    func test_numeralsUnderTenAreWords_tenAndUpAreDigits() {
        XCTAssertEqual(W.numeral(0), "zero")
        XCTAssertEqual(W.numeral(3), "three")
        XCTAssertEqual(W.numeral(9), "nine")
        XCTAssertEqual(W.numeral(10), "10")
        XCTAssertEqual(W.numeral(186), "186")
    }

    func test_aSentenceThisBuildCannotSayIsNil() {
        XCTAssertNil(W.say(sentence("unheardOf.name")), "an unknown key")
        XCTAssertNil(
            W.say(sentence("closer.line", ["clue": .object(["colour": .number(1)])])),
            "an unknown value type")
        XCTAssertNil(W.say(sentence("proofreader.line", [:])), "a missing argument")
        var extra = count(6)
        extra["colour"] = .object(["count": .number(1)])
        XCTAssertNil(W.say(sentence("proofreader.line", extra)), "an argument it does not know")
        XCTAssertNil(
            W.say(sentence("proofreader.line", ["count": .object(["count": .number(6)]), "amount": .object(["count": .number(6)])])),
            "a value of the wrong type for its argument")
        XCTAssertNil(
            W.say(sentence("proofreader.line", ["count": .object(["count": .number(2.5)]), "amount": .object(["numeral": .number(2.5)])])),
            "a count that is not whole")
        // The first titles' keys stay in the catalog until they are removed; nothing reads them.
        XCTAssertNil(W.say(sentence("name.run.a")))
        XCTAssertNil(W.say(sentence("credit.fixed", count(3))))
    }

    func test_aTitleThisBuildCannotSayIsDropped_andTheRestStandInTheOrderSent() {
        let titles = [
            title(kind: "first"),
            title(name: sentence("unheardOf.name")),
            title(line: sentence("proofreader.line", [:])),
            title(kind: "last", userIds: []),
        ]
        let said = W.said(titles)
        XCTAssertEqual(said.map(\.title.kind), ["first", "last"])
        XCTAssertEqual(said[0].name, "The sprinter")
        XCTAssertEqual(said[0].line, "For 14 squares in 28 seconds.")
    }

    func test_neverChoosesWordsFromKind() {
        // A kind this build has never heard of is said by its keys; a kind it knows with keys it
        // does not know is dropped.
        let said = W.said([
            title(kind: "a-kind-from-the-future"),
            title(kind: "closer", name: sentence("closer.nameNew")),
        ])
        XCTAssertEqual(said.map(\.title.kind), ["a-kind-from-the-future"])
        XCTAssertEqual(said[0].name, "The sprinter")
    }
}

// MARK: - vectors/endgame/titles: lines.json, keys.json, durations.json

final class EndgameTitleVectorTests: XCTestCase {
    private typealias W = EndgameTitleWords

    private static let vectors: URL = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyUITests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // repo root
        .appendingPathComponent("vectors/endgame/titles")

    private func load(_ name: String) throws -> Any {
        try JSONSerialization.jsonObject(
            with: Data(contentsOf: Self.vectors.appendingPathComponent(name)))
    }

    /// Each case's titles said aloud: the name, then the line (ENDGAME.md section 5.9's table).
    private static let said: [String: [[String]]] = [
        "every kind's line in a room, in the stored order": [
            ["The sprinter", "For 14 squares in 28 seconds."],
            ["The headliner", "For all 15 squares of 17 Across, in 12 seconds."],
            ["The ice breaker", "For the right letter in 37 Across that ended three minutes without one."],
            [
                "The can opener",
                "For the right letter in 12 Across after one minute without one. Then 24 more followed inside a minute.",
            ],
            ["The saboteur", "For wiping 10 squares we\u{2019}d already solved. We had them back in nine seconds."],
            ["The proofreader", "For putting six wrong letters right in one pass."],
            ["The referee", "For calling a check 19 minutes in. It caught three wrong squares."],
            ["The house sitter", "For 31 squares, alone, while everyone else was away."],
            ["The bloodhound", "For finding the one wrong square in a full grid. It took three minutes."],
            ["The closer", "For the very last square, in 14 Across. It held out for two minutes."],
            ["The safecracker", "For one square in 14 Down, cracked on try number five."],
            ["The cavalry", "For turning up 12 minutes in and solving 23 squares."],
            ["The seesaw", "For 37 Down, passed back and forth four times."],
            ["The seesaw", "For taking turns on every square of 31 Across."],
            ["The pillow fight", "For one square in 14 Down, written four times between them."],
            ["The jinx", "For the same square in 5 Down, the same letter, inside a second."],
            ["The potluck", "For 23 Down, with letters from all three of them."],
            ["The potluck", "For 23 Across, one letter from each of them."],
            ["The hinge", "For one letter that finished 17 Across and 4 Down at once."],
            ["The dominoes", "For five answers finished in eight seconds."],
            ["All hands", "Every one of us put a letter in 18 Across."],
            ["The hunt", "The grid was full and four squares were wrong. We found them in two minutes."],
            ["The second wind", "We came back 44 hours later and finished it."],
            ["The slow cooker", "We sat down five times over three days."],
            ["The blitz", "All 186 squares in nine minutes."],
            ["The rush hour", "43 squares in one minute, from four of us."],
            ["The wave", "A square each from four of us, one after another, in three seconds."],
            ["The slow burn", "One sitting, 52 minutes."],
            ["The full house", "All eight of us solved this one."],
            ["The veto", "A check was called 19 minutes in. We voted no and finished it anyway."],
        ],
        "alone, the room's lines take you for we": [
            ["The second wind", "You came back seven hours later and finished it."],
            ["The slow cooker", "You sat down four times over three hours."],
            ["The sprinter", "For 10 squares in nine seconds."],
        ],
        "no titles": [],
    ]

    func test_vectors_linesJson_everyTitleOnTheWireIsReadAndSaidInOrder() throws {
        let cases = try XCTUnwrap(try load("lines.json") as? [[String: Any]])
        XCTAssertEqual(Set(cases.compactMap { $0["name"] as? String }), Set(Self.said.keys))
        for c in cases {
            let name = try XCTUnwrap(c["name"] as? String)
            let then = try XCTUnwrap(c["then"])
            // The wire's picks body, with the vector's titles as its `titles`.
            let body = try JSONSerialization.data(withJSONObject: ["picks": [], "titles": then])
            let read = try XCTUnwrap(EndgameWire.readPicksBody(body), name)
            let wire = try XCTUnwrap((then as? [String: Any])?["reveal"] as? [[String: Any]])
            XCTAssertEqual(read.titles.count, wire.count, "\(name): a title did not read")
            let said = W.said(read.titles)
            XCTAssertEqual(said.count, wire.count, "\(name): a title could not be said")
            XCTAssertEqual(said.map(\.title.kind), wire.compactMap { $0["kind"] as? String }, name)
            XCTAssertEqual(said.map { [$0.name, $0.line] }, Self.said[name], name)
        }
    }

    func test_vectors_keysJson_theTableHoldsEveryKeyInUseWithItsTypes() throws {
        let doc = try XCTUnwrap(try load("keys.json") as? [String: Any])
        XCTAssertEqual(doc["prefix"] as? String, "endgame.title")
        let keys = try XCTUnwrap(doc["keys"] as? [[String: Any]])
        let types: [String: W.ValueType] = [
            "count": .count, "number": .number, "numeral": .numeral, "clue": .clue,
            "duration": .duration, "time": .time, "user": .user,
        ]
        var live: Set<String> = []
        for k in keys {
            let key = try XCTUnwrap(k["key"] as? String)
            if k["retired"] as? Bool == true {
                XCTAssertNil(W.table[key], "retired \(key)")
                continue
            }
            live.insert(key)
            let row = try XCTUnwrap(W.table[key], key)
            let args = try XCTUnwrap(k["args"] as? [String: String], key)
            XCTAssertEqual(row.types, args.mapValues { types[$0]! }, key)
        }
        XCTAssertEqual(Set(W.table.keys), live)
        let kinds = try XCTUnwrap(doc["kinds"] as? [String: [String: Any]])
        XCTAssertEqual(kinds.count, 28)
        for (kind, entry) in kinds {
            XCTAssertNotNil(W.table[try XCTUnwrap(entry["name"] as? String)], kind)
            for line in try XCTUnwrap(entry["lines"] as? [String]) {
                XCTAssertNotNil(W.table[line], kind)
            }
        }
    }

    private struct Span: Decodable {
        let seconds: Double
        let unit: String
        let amount: Int
    }

    private func spans() throws -> [Span] {
        struct File: Decodable { let cases: [Span] }
        return try JSONDecoder().decode(
            File.self, from: Data(contentsOf: Self.vectors.appendingPathComponent("durations.json"))
        ).cases
    }

    func test_vectors_durationsJson_everySpanRoundsToItsUnitAndAmount() throws {
        let all = try spans()
        XCTAssertFalse(all.isEmpty)
        for c in all {
            let span = W.span(c.seconds)
            XCTAssertEqual(span.unit.rawValue, c.unit, "\(c.seconds)")
            XCTAssertEqual(span.amount, c.amount, "\(c.seconds)")
        }
    }

    func test_vectors_durationsJson_aSpanAndAMomentAreSaidInRoundedProse() throws {
        let words = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"]
        for c in try spans() {
            let amount = c.amount < 10 ? words[c.amount] : String(c.amount)
            let span =
                c.unit == "underSecond"
                ? "under a second" : "\(amount) \(c.unit)\(c.amount == 1 ? "" : "s")"
            XCTAssertEqual(W.duration(c.seconds), span, "\(c.seconds)")
            var referee: [String: EndgameJSON] = [
                "count": .object(["count": .number(3)]), "amount": .object(["numeral": .number(3)]),
            ]
            referee["time"] = .object(["time": .number(c.seconds)])
            XCTAssertEqual(
                W.say(EndgameSentence(key: "referee.line", args: referee)),
                "For calling a check \(span) in. It caught three wrong squares.")
        }
    }
}
