import CrossyCopy
import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

// vectors/endgame/personalities, the files a device can run (design/post-game/PERSONALITIES.md): the
// keys and their value types, every line said, the names held apart from the titles', and when a
// person's own sentence may say tonight. The rest of the folder pins the rules, which only the server
// runs.

final class PersonalityVectorTests: XCTestCase {
    private typealias W = PersonalityWords
    private typealias T = EndgameTitleWords

    private static let vectors: URL = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // Personalities
        .deletingLastPathComponent()  // CrossyUITests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // repo root
        .appendingPathComponent("vectors/endgame/personalities")

    private func load(_ name: String) throws -> [String: Any] {
        try XCTUnwrap(
            try JSONSerialization.jsonObject(
                with: Data(contentsOf: Self.vectors.appendingPathComponent(name))) as? [String: Any])
    }

    func test_keysJson_theTableHoldsEveryKeyWithItsTypes_andNoOther() throws {
        let doc = try load("keys.json")
        XCTAssertEqual(doc["prefix"] as? String, "personality")
        let types: [String: T.ValueType] = [
            "count": .count, "number": .number, "numeral": .numeral, "clue": .clue,
            "duration": .duration, "time": .time, "user": .user,
        ]
        let keys = try XCTUnwrap(doc["keys"] as? [[String: Any]])
        for k in keys {
            let key = try XCTUnwrap(k["key"] as? String)
            let args = try XCTUnwrap(k["args"] as? [String: String], key)
            XCTAssertEqual(W.table[key]?.types, args.mapValues { types[$0]! }, key)
        }
        XCTAssertEqual(Set(W.table.keys), Set(keys.compactMap { $0["key"] as? String }))
    }

    /// lines.json's lines in its order, as this phone says them.
    private static let said = [
        "Dropped in for one square, in 23 Across.",
        "Showed up both times we sat down.",
        "Showed up all three times we sat down.",
        "Put 11 of 15 squares in the same corner.",
        "Put all 8 squares in the same corner.",
        "Placed 12 squares, each one right first time.",
        "Placed at least four squares in every tenth of the solve.",
        "Typed 61 letters, do-overs included.",
        "Placed 10 of 16 squares after the grid was two thirds done.",
        "Placed all 9 squares after the grid was two thirds done.",
        "Placed 9 of 14 squares before the grid was a third done.",
        "Placed all 9 squares before the grid was a third done.",
        "Placed 62 squares.",
        "Put the first letter in six answers someone else finished.",
        "Finished five answers someone else started.",
        "Left squares in 13 of the grid's 15 rows.",
        "Left squares in every row of the grid.",
        "Placed more than half the squares in each of three long answers.",
        "Put letters in 12 different answers.",
    ]

    func test_linesJson_everyLineOnTheWireIsReadAndSaid() throws {
        let cases = try XCTUnwrap(try load("lines.json")["cases"] as? [[String: Any]])
        let sent = cases.compactMap { $0["then"] as? [String: Any] }
        let body = try JSONSerialization.data(withJSONObject: ["picks": [], "personalities": sent])
        let read = try XCTUnwrap(EndgameWire.readPicksBody(body)).personalities
        XCTAssertEqual(read.count, cases.count, "one did not read")
        XCTAssertEqual(W.said(read).map(\.line), Self.said)
    }

    func test_namesJson_everyKindsNameIsTheCatalogs_andNoTitleSharesOne() throws {
        let doc = try load("names.json")
        let names = try XCTUnwrap(doc["personalities"] as? [String: String])
        let kinds = try XCTUnwrap(try load("keys.json")["kinds"] as? [String: [String: Any]])
        XCTAssertEqual(Set(names.keys), Set(kinds.keys))
        for (kind, name) in names {
            let key = try XCTUnwrap(kinds[kind]?["name"] as? String)
            XCTAssertEqual(T.say(EndgameSentence(key: key, args: [:]), in: W.table), name, kind)
        }
        let bare = Set(names.values.map { $0.split(separator: " ").dropFirst().joined(separator: " ") })
        for title in T.table.keys where title.hasSuffix(".name") {
            let said = try XCTUnwrap(T.say(EndgameSentence(key: title, args: [:])))
            let name = said.replacingOccurrences(of: "The ", with: "").lowercased()
            XCTAssertFalse(bare.contains(name), said)
        }
    }

    func test_tonightJson_onThePhonesOwnClock() throws {
        let cases = try XCTUnwrap(try load("tonight.json")["cases"] as? [[String: Any]])
        XCTAssertGreaterThan(cases.count, 10)
        // The vector's times are wall clocks with no zone, so any zone must read them alike.
        for zone in ["America/Toronto", "Asia/Tokyo", "UTC"] {
            var calendar = Calendar(identifier: .gregorian)
            calendar.timeZone = try XCTUnwrap(TimeZone(identifier: zone))
            let wall = DateFormatter()
            wall.locale = Locale(identifier: "en_US_POSIX")
            wall.calendar = calendar
            wall.timeZone = calendar.timeZone
            wall.dateFormat = "yyyy-MM-dd'T'HH:mm"
            for c in cases {
                let given = try XCTUnwrap(c["given"] as? [String: Any])
                let finished = (given["finishedAt"] as? String).flatMap(wall.date(from:))
                let now = try XCTUnwrap((given["now"] as? String).flatMap(wall.date(from:)))
                XCTAssertEqual(
                    PersonalityTonight.isTonight(finishedAt: finished, now: now, calendar: calendar),
                    c["then"] as? String == "yours", "\(c["name"] ?? "") in \(zone)")
            }
        }
    }
}
