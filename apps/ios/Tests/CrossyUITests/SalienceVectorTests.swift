import Foundation
import XCTest

@testable import CrossyUI

// The salience vectors (vectors/salience, design/solve/SALIENCE.md): which entries a clue names
// (D26), each layer's tier (Y1), a board's state to what steps back (Y2 to Y9, Y17), and the
// clock (Y12 to Y16). Every case runs through the app's own values. A file, a key, a tier, a
// stage or a square letter this reader does not know fails.

final class SalienceVectorTests: XCTestCase {
    private static let family = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyUITests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // repo root
        .appendingPathComponent("vectors/salience")

    private func rows(_ file: String) throws -> [[String: Any]] {
        let data = try Data(contentsOf: Self.family.appendingPathComponent(file))
        let rows = try XCTUnwrap(
            JSONSerialization.jsonObject(with: data) as? [[String: Any]], "\(file) is a list")
        XCTAssertFalse(rows.isEmpty, file)
        return rows
    }

    private func object(_ row: [String: Any], _ key: String) throws -> [String: Any] {
        try XCTUnwrap(row[key] as? [String: Any], "\(key) of \(row["name"] ?? row)")
    }

    private func knows(_ object: [String: Any], _ keys: Set<String>, _ name: String) {
        XCTAssertEqual(Set(object.keys).subtracting(keys), [], "\(name): unknown keys")
    }

    func test_theReaderKnowsEveryFileInTheFamily() throws {
        XCTAssertEqual(
            try FileManager.default.contentsOfDirectory(atPath: Self.family.path)
                .filter { !$0.hasPrefix(".") }.sorted(),
            ["README.md", "board.json", "clock.json", "layers.json", "links.json"])
    }

    // MARK: links.json

    func test_D26_INV1_everyCaseNamesTheEntriesItShould() throws {
        for row in try rows("links.json") {
            let name = try XCTUnwrap(row["name"] as? String)
            knows(row, ["name", "given", "then"], name)
            let given = try object(row, "given")
            knows(given, ["clues", "active"], name)
            let entries = try object(given, "clues").map { id, text in
                // A clue with no text is an empty string here.
                ClueEntry(
                    number: try XCTUnwrap(Int(id.dropLast()), "\(name): \(id)"),
                    text: text as? String ?? "", cells: [], isAcross: id.hasSuffix("A"))
            }
            let book = ClueBook(
                across: entries.filter(\.isAcross), down: entries.filter { !$0.isAcross })
            let active = given["active"] as? String
            let current = entries.first { $0.id == active }
            XCTAssertEqual(current?.id, active, name)
            let names = try XCTUnwrap(try object(row, "then")["names"] as? [String])
            XCTAssertEqual(book.referencedIds(for: current), Set(names), name)
        }
    }

    // MARK: layers.json

    func test_Y1_theTableIsTheFilesRowsForThisApp_tierForTier() throws {
        var expected: [String: String] = [:]
        for row in try rows("layers.json") {
            knows(row, ["layer", "tier", "on"], "\(row)")
            let layer = try XCTUnwrap(row["layer"] as? String)
            let tier = try XCTUnwrap(row["tier"] as? String)
            XCTAssertNotNil(BoardTier(rawValue: tier), "\(layer): unknown tier \(tier)")
            let on = try XCTUnwrap(row["on"] as? [String])
            if on.contains("ios") { expected[layer] = tier }
        }
        XCTAssertEqual(
            Dictionary(
                uniqueKeysWithValues: BoardLayer.allCases.map { ($0.rawValue, $0.tier.rawValue) }),
            expected)
    }

    // MARK: board.json

    private struct Cursor {
        let cell: Int
        let isAcross: Bool

        init(_ json: Any) throws {
            let object = try XCTUnwrap(json as? [String: Any])
            cell = try XCTUnwrap(object["cell"] as? Int)
            let direction = try XCTUnwrap(object["direction"] as? String)
            XCTAssertTrue(["across", "down"].contains(direction), direction)
            isAcross = direction == "across"
        }
    }

    func test_Y2toY9_Y17_everyBoardStepsBackAsItShould() throws {
        for row in try rows("board.json") {
            let name = try XCTUnwrap(row["name"] as? String)
            let given = try object(row, "given")
            knows(
                given,
                [
                    "grid", "on", "status", "viewer", "linked", "leaving", "friends", "stickers",
                    "call",
                ], name)
            let grid = try XCTUnwrap(given["grid"] as? [String])
            let squares = Array(grid.joined())
            let cols = grid[0].count
            let puzzle = GridPuzzle(
                rows: grid.count, cols: cols,
                blocks: Set(squares.indices.filter { squares[$0] == "#" }), numbers: [:])
            func word(_ at: Cursor) -> Set<Int> {
                puzzle.wordCells(through: at.cell, isAcross: at.isAcross)
            }
            let viewer = given["viewer"] is NSNull
                ? nil : try Cursor(XCTUnwrap(given["viewer"], name))
            let friends = try XCTUnwrap(given["friends"] as? [Any]).map(Cursor.init)
            let call = given["call"] as? [String: Any]
            if let call { knows(call, ["word", "squares", "ducking"], name) }
            let called = Set(call?["word"] as? [Int] ?? [])
                .union(call?["squares"] as? [Int] ?? [])
            let facts = SalienceFacts(
                isOn: try XCTUnwrap(given["on"] as? Bool),
                isLive: try XCTUnwrap(given["status"] as? String) == "ongoing",
                cell: viewer?.cell, word: try viewer.map(word) ?? [],
                linked: Set(try XCTUnwrap(given["linked"] as? [Int])),
                hasFriends: !friends.isEmpty, called: called)
            let salience = Salience.decide(facts, leaving: (given["leaving"] as? [Int]).map(Set.init))

            /// A string a row, blocks kept.
            func drawn(_ square: (Int) -> String) -> [String] {
                (0..<grid.count).map { r in
                    (0..<cols).map { c in
                        let cell = r * cols + c
                        return puzzle.blocks.contains(cell) ? "#" : square(cell)
                    }.joined()
                }
            }
            var then: [String: Any] = ["back": salience != nil]
            if let salience {
                then["squares"] = drawn {
                    switch salience.place($0) {
                    case .own: return "y"
                    case .asks: return "a"
                    case .kept: return "k"
                    case .rest: return "s"
                    }
                }
                let frame = SalienceFrame(salience: salience, level: 1)
                then["friends"] = friends.map {
                    [
                        "mark": frame.yield(.friendPuck, at: $0.cell),
                        "word": frame.yield(.friendWordOutline, covering: word($0)),
                    ]
                }
                then["stickers"] = frame.stickers
            }
            if call?["ducking"] as? Bool == true {
                var duck = BoardDuck()
                duck.request(forward: called, at: 0)
                let deepest = BoardDuck.Shape.standard.down
                let own = facts.word.union(viewer.map { [$0.cell] } ?? [])
                then["ducked"] = drawn {
                    duck.dimming(cell: $0, alsoForward: own, at: deepest) > 0 ? "d" : "."
                }
            }
            XCTAssertEqual(then as NSDictionary, try object(row, "then") as NSDictionary, name)
        }
    }

    // MARK: clock.json

    private static let stages: [String: SalienceClock.Stage] = [
        "forward": .forward, "stepping": .stepping, "back": .back, "returning": .returning,
    ]

    func test_Y12toY16_everyClockStandsWhereItShould() throws {
        for row in try rows("clock.json") {
            let name = try XCTUnwrap(row["name"] as? String)
            let given = try object(row, "given")
            knows(given, ["reduced"], name)
            let reduced = try XCTUnwrap(given["reduced"] as? Bool)
            let told = try XCTUnwrap(row["when"] as? [[String: Any]])
            for ask in try XCTUnwrap(row["then"] as? [[String: Any]]) {
                knows(ask, ["at", "stage", "level"], name)
                let at = try XCTUnwrap(ask["at"] as? Int)
                var clock = SalienceClock()
                for tell in told {
                    knows(tell, ["at", "applies", "wants"], name)
                    let when = try XCTUnwrap(tell["at"] as? Int)
                    guard when <= at else { continue }
                    clock.tell(
                        SalienceAsk(
                            applies: try XCTUnwrap(tell["applies"] as? Bool),
                            wants: try XCTUnwrap(tell["wants"] as? Bool)),
                        at: seconds(when))
                }
                let stage = try XCTUnwrap(
                    Self.stages[try XCTUnwrap(ask["stage"] as? String)], "\(name): \(ask)")
                // A microsecond past the instant: a whole millisecond is not exact in seconds.
                let now = seconds(at) + 1e-6
                XCTAssertEqual(
                    clock.stage(at: now, reduceMotion: reduced), stage, "\(name) at \(at)")
                if let level = ask["level"] as? Double {
                    XCTAssertEqual(
                        clock.level(at: now, reduceMotion: reduced), level, accuracy: 1e-4,
                        "\(name) at \(at)")
                }
            }
        }
    }

    func test_Y12_Y13_wokenAtEveryChangeItNames_theClockNeedsNoAskingInBetween() throws {
        for row in try rows("clock.json") {
            let name = try XCTUnwrap(row["name"] as? String)
            let reduced = try XCTUnwrap(try object(row, "given")["reduced"] as? Bool)
            let told = try XCTUnwrap(row["when"] as? [[String: Any]])
            var clock = SalienceClock()
            var next: TimeInterval?
            var stage = SalienceClock.Stage.forward
            for ms in 0...4000 {
                let now = seconds(ms) + 1e-6
                let tell = told.first { $0["at"] as? Int == ms }
                if let tell {
                    clock.tell(
                        SalienceAsk(
                            applies: tell["applies"] as? Bool ?? false,
                            wants: tell["wants"] as? Bool ?? false), at: now)
                }
                if tell != nil || next.map({ now >= $0 - 1e-7 }) == true {
                    clock.settle(at: now)
                    stage = clock.stage(at: now, reduceMotion: reduced)
                    next = clock.nextChange(after: now, reduceMotion: reduced)
                }
                XCTAssertEqual(
                    stage, clock.stage(at: now, reduceMotion: reduced), "\(name) at \(ms)")
            }
        }
    }

    private func seconds(_ milliseconds: Int) -> TimeInterval { Double(milliseconds) / 1000 }
}
