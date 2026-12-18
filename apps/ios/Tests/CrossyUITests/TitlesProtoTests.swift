#if DEBUG
import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

// The titles prototype (debug only), on titles version 2 (ENDGAME.md section 5.9): the wire's
// `titles` body, `{ reveal: [{ kind, userIds, atSeconds, cells, name, line }] }`, up to five in
// playing order, the rarest last. The bill keeps the server's order and never re-sorts by moment
// or any count (ENDGAME-SURFACE.md rule 19); a line is never cut short of its reading time (rules
// 5 and 25); each name and line is said from the catalog by its key and typed values, and a title
// whose key, value type or argument this build does not know is dropped.

final class TitlesProtoTests: XCTestCase {
    private func sentence(_ key: String, _ args: [String: EndgameJSON] = [:]) -> EndgameSentence {
        EndgameSentence(key: key, args: args)
    }

    private func count(_ n: Int) -> [String: EndgameJSON] {
        ["count": .object(["count": .number(Double(n))]), "amount": .object(["numeral": .number(Double(n))])]
    }

    private func title(_ users: [String], at: Double, count n: Int) -> TitlesProto.Title {
        TitlesProto.Title(
            kind: "proofreader", userIds: users, atSeconds: at, cells: [0],
            name: sentence("proofreader.name"), line: sentence("proofreader.line", count(n)))
    }

    // MARK: - The bill

    func test_INV19_theBillKeepsTheServersOrderNeverByMomentOrCount() {
        // The rarest last, whatever their moments: the biggest count first, the latest moment first.
        let titles = TitlesProto.Titles(reveal: [
            title(["a"], at: 300, count: 40), title(["b", "c"], at: 100, count: 3),
            title([], at: 200, count: 1),
        ])
        XCTAssertEqual(TitlesProtoBill.cards(titles), [.credit(0), .shared(1), .shared(2)])
    }

    func test_theRoomsMomentIsTheRarestTitleThatNamesNobody() {
        let none = TitlesProto.Titles(reveal: [title(["a"], at: 1, count: 3)])
        XCTAssertNil(TitlesProtoBill.roomMoment(none))
        let two = TitlesProto.Titles(reveal: [
            title([], at: 5, count: 3), title(["a"], at: 1, count: 3), title([], at: 9, count: 3),
        ])
        XCTAssertEqual(TitlesProtoBill.roomMoment(two), 2)
    }

    // MARK: - The reel

    func test_eachCardStandsItsReadingTimeBetweenTheFloorAndTheCeiling() {
        // 0.5 s to find it and 2.8 words a second, held between 1.6 and 4.5 s.
        let nine = "Bea The proofreader For putting six wrong letters right."
        let one = "Wren"
        let thirty = Array(repeating: "word", count: 30).joined(separator: " ")
        let slots = TitlesProtoReel.schedule(lines: [nine, one, thirty], gap: 0.5)
        XCTAssertEqual(slots.count, 3)
        XCTAssertEqual(slots[0].start, 0, accuracy: 1e-9)
        XCTAssertEqual(slots[0].stand, 0.5 + 9 / 2.8, accuracy: 1e-9)
        XCTAssertEqual(slots[1].start, 0.5 + 9 / 2.8 + 0.5, accuracy: 1e-9)
        XCTAssertEqual(slots[1].stand, 1.6, accuracy: 1e-9)
        XCTAssertEqual(slots[2].start, slots[1].start + 1.6 + 0.5, accuracy: 1e-9)
        XCTAssertEqual(slots[2].stand, 4.5, accuracy: 1e-9)
    }

    func test_theReelSaysWhichCardIsUpAtAMomentAndNeverCutsOneShort() {
        let slots = TitlesProtoReel.schedule(lines: ["a b c d e f", "g"], gap: 0.4)
        XCTAssertEqual(TitlesProtoReel.up(at: 0, slots), 0)
        XCTAssertEqual(TitlesProtoReel.up(at: slots[0].stand - 0.01, slots), 0)
        // Between two cards the earlier one is still the one up: the change is a cross-fade.
        XCTAssertEqual(TitlesProtoReel.up(at: slots[0].stand + 0.2, slots), 0)
        XCTAssertEqual(TitlesProtoReel.up(at: slots[1].start, slots), 1)
        // The last card holds once it is up.
        XCTAssertEqual(TitlesProtoReel.up(at: 999, slots), 1)
        XCTAssertNil(TitlesProtoReel.up(at: -1, slots))
    }

    // MARK: - The words

    func test_aNameAndALineAreSaidFromTheCatalogWithTheirNumerals() {
        XCTAssertEqual(TitlesProtoWords.say(sentence("safecracker.name")), "The safecracker")
        XCTAssertEqual(
            TitlesProtoWords.say(sentence("proofreader.line", count(6))),
            "For putting six wrong letters right in one pass.")
        var sprint = count(14)
        sprint["span"] = .object(["duration": .number(28.4)])
        XCTAssertEqual(TitlesProtoWords.say(sentence("sprinter.line", sprint)), "For 14 squares in 28 seconds.")
        XCTAssertEqual(
            TitlesProtoWords.say(
                sentence(
                    "blitz.line",
                    ["squares": .object(["number": .number(186)]), "span": .object(["duration": .number(540)])])),
            "All 186 squares in nine minutes.")
        XCTAssertEqual(
            TitlesProtoWords.say(
                sentence(
                    "cavalry.line",
                    count(23).merging(["time": .object(["time": .number(720)])]) { a, _ in a })),
            "For turning up 12 minutes in and solving 23 squares.")
    }

    func test_aLineThisBuildCannotSayIsNil_theFirstTitlesKeysIncluded() {
        XCTAssertNil(TitlesProtoWords.say(sentence("unheardOf.name")))
        XCTAssertNil(
            TitlesProtoWords.say(sentence("closer.line", ["clue": .object(["colour": .number(1)])])))
        XCTAssertNil(TitlesProtoWords.say(sentence("proofreader.line", [:])))
        XCTAssertNil(
            TitlesProtoWords.say(
                sentence("proofreader.line", count(6).merging(["colour": .object(["count": .number(1)])]) { a, _ in a })))
        // Version 1's keys stay in the catalog until the coordinator removes them; the lab no longer
        // reads them.
        XCTAssertNil(TitlesProtoWords.say(sentence("name.run.a")))
        XCTAssertNil(TitlesProtoWords.say(sentence("credit.fixed", count(3))))
    }

    // MARK: - The wire

    func test_theWireBodyReadsEveryTitleInTheOrderSent() throws {
        let body = """
            {"reveal":[
              {"kind":"seesaw","userIds":["u1","u2"],"atSeconds":40,"cells":[9,8],
               "name":{"key":"seesaw.name","args":{}},
               "line":{"key":"seesaw.lineEvery","args":{"clue":{"clue":{"number":31,"direction":"across"}}}}},
              {"kind":"all-hands","userIds":[],"atSeconds":12.5,"cells":[3,4],
               "name":{"key":"allHands.name","args":{}},
               "line":{"key":"allHands.line","args":{"clue":{"clue":{"number":18,"direction":"across"}}}}}
            ]}
            """
        let titles = try XCTUnwrap(TitlesProtoWire.read(Data(body.utf8)))
        XCTAssertEqual(titles.reveal.map(\.kind), ["seesaw", "all-hands"])
        XCTAssertEqual(titles.reveal[0].userIds, ["u1", "u2"])
        XCTAssertEqual(titles.reveal[1].userIds, [])
        XCTAssertEqual(titles.reveal[1].cells, [3, 4])
        XCTAssertEqual(titles.reveal[1].atSeconds, 12.5)
        XCTAssertEqual(TitlesProtoWords.say(titles.reveal[0].line), "For taking turns on every square of 31 Across.")
        XCTAssertEqual(TitlesProtoWords.say(titles.reveal[1].name), "All hands")
    }

    func test_aTitleThisBuildCannotReadOrSayIsDroppedAndTheRestStand() throws {
        let body = """
            {"reveal":[
              {"kind":"later","userIds":["u1"],"atSeconds":1,"cells":[],
               "name":{"key":"someday.name","args":{}},"line":{"key":"someday.line","args":{}}},
              {"kind":"closer","userIds":["u1"],"atSeconds":2,"cells":[0],
               "name":{"key":"closer.name","args":{}},
               "line":{"key":"closer.line","args":{"clue":{"glyph":"A"},"span":{"duration":20}}}},
              {"kind":"jinx","userIds":["u1",7],"atSeconds":3,"cells":[0],
               "name":{"key":"jinx.name","args":{}},
               "line":{"key":"jinx.line","args":{"clue":{"clue":{"number":5,"direction":"down"}}}}},
              {"kind":"veto","userIds":[],"atSeconds":4,"cells":[],
               "name":{"key":"veto.name","args":{}},"line":{"key":"veto.line","args":{"time":{"time":1115}}}}
            ]}
            """
        let titles = try XCTUnwrap(TitlesProtoWire.read(Data(body.utf8)))
        XCTAssertEqual(titles.reveal.map(\.kind), ["veto"])
        XCTAssertNil(TitlesProtoWire.read(Data(#"{"credits":[]}"#.utf8)))
    }

    // MARK: - The rooms

    private static let checkout: URL = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        .deletingLastPathComponent().deletingLastPathComponent()

    func test_theRoomsAreTheWebPrototypesRoomsWithTheSameReveals() throws {
        let data = try Data(
            contentsOf: Self.checkout.appendingPathComponent("apps/web/src/demo/titles/rooms.json"))
        let any = try JSONSerialization.jsonObject(with: data)
        let web = try XCTUnwrap(any as? [[String: Any]])
        let rooms = TitlesProtoFixtures.rooms
        XCTAssertEqual(Set(rooms.map(\.key)), Set(web.compactMap { $0["key"] as? String }))
        for w in web {
            let key = try XCTUnwrap(w["key"] as? String)
            let room = try XCTUnwrap(TitlesProtoFixtures.room(key))
            let body = try XCTUnwrap((w["body"] as? [String: Any])?["titles"])
            let want = try XCTUnwrap(TitlesProtoWire.read(TitlesProtoWire.json(body)))
            XCTAssertEqual(room.titles, want, key)
            XCTAssertEqual(
                room.people.map(\.userId),
                (w["members"] as? [[String: Any]])?.compactMap { $0["userId"] as? String }, key)
        }
    }

    func test_everyRoomSaysEveryTitle_upToFive_andSomeAreTheRooms() {
        let rooms = TitlesProtoFixtures.rooms
        XCTAssertEqual(rooms.count, 6)
        for room in rooms {
            XCTAssertLessThanOrEqual(room.titles.reveal.count, 5, room.key)
            for t in room.titles.reveal {
                XCTAssertNotNil(TitlesProtoWords.say(t.name), "\(room.key) \(t.name.key)")
                XCTAssertNotNil(TitlesProtoWords.say(t.line), "\(room.key) \(t.line.key)")
                for id in t.userIds { XCTAssertNotNil(room.person(id), "\(room.key) \(id)") }
            }
        }
        let all = rooms.flatMap(\.titles.reveal)
        XCTAssertTrue(all.contains { $0.userIds.isEmpty && !$0.cells.isEmpty })
        XCTAssertTrue(all.contains { $0.userIds.count > 1 })
    }
}

// MARK: - vectors/endgame/titles: lines.json and keys.json

final class TitlesProtoVectorTests: XCTestCase {
    private static let vectors: URL = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        .deletingLastPathComponent().deletingLastPathComponent()
        .appendingPathComponent("vectors/endgame/titles")

    private func load(_ name: String) throws -> Any {
        try JSONSerialization.jsonObject(with: Data(contentsOf: Self.vectors.appendingPathComponent(name)))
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
            let titles = try XCTUnwrap(TitlesProtoWire.read(TitlesProtoWire.json(then)), name)
            let wire = try XCTUnwrap((then as? [String: Any])?["reveal"] as? [[String: Any]])
            XCTAssertEqual(titles.reveal.count, wire.count, "\(name): a title was dropped")
            XCTAssertEqual(titles.reveal.map(\.kind), wire.compactMap { $0["kind"] as? String }, name)
            let got = titles.reveal.map { [TitlesProtoWords.say($0.name) ?? "?", TitlesProtoWords.say($0.line) ?? "?"] }
            XCTAssertEqual(got, Self.said[name], name)
        }
    }

    func test_vectors_keysJson_theTableHoldsEveryKeyInUseWithItsTypes_andNoRetiredKey() throws {
        let doc = try XCTUnwrap(try load("keys.json") as? [String: Any])
        XCTAssertEqual(doc["prefix"] as? String, "endgame.title")
        let keys = try XCTUnwrap(doc["keys"] as? [[String: Any]])
        let types: [String: TitlesProtoWords.ValueType] = [
            "count": .count, "number": .number, "numeral": .numeral, "clue": .clue,
            "duration": .duration, "time": .time, "user": .user,
        ]
        var live: Set<String> = []
        for k in keys {
            let key = try XCTUnwrap(k["key"] as? String)
            if k["retired"] as? Bool == true {
                XCTAssertNil(TitlesProtoWords.table[key], "retired \(key)")
                continue
            }
            live.insert(key)
            let row = try XCTUnwrap(TitlesProtoWords.table[key], key)
            let args = try XCTUnwrap(k["args"] as? [String: String], key)
            XCTAssertEqual(row.types, args.mapValues { types[$0]! }, key)
        }
        XCTAssertEqual(Set(TitlesProtoWords.table.keys), live)
        // Every kind's name and lines are rows of the table.
        let kinds = try XCTUnwrap(doc["kinds"] as? [String: [String: Any]])
        XCTAssertEqual(kinds.count, 28)
        for (kind, entry) in kinds {
            let name = try XCTUnwrap(entry["name"] as? String)
            XCTAssertNotNil(TitlesProtoWords.table[name], kind)
            for line in try XCTUnwrap(entry["lines"] as? [String]) {
                XCTAssertNotNil(TitlesProtoWords.table[line], kind)
            }
        }
    }
}
#endif
