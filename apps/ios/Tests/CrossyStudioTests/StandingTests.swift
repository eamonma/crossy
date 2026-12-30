import XCTest

@testable import CrossyStudio

// What stands, putting theme entries in the grid, and which of them left it: vectors/studio/standing.json,
// place.json and left.json.

final class StandingTests: XCTestCase {
    func test_standingVectors() throws {
        try StudioVectors.each(
            "standing.json", count: 6, keys: ["name", "given", "when", "then"]
        ) { c in
            let when = c.json.object("when")
            XCTAssertEqual(Set(when.keys).subtracting(["blocks", "among"]), [], c.name)
            let among = when["among"] == nil ? nil : wholes(when.list("among"))
            let stands = standingGrid(
                try c.document(), blocks: when.isTrue("blocks"), among: among)
            let rebus = stands.rebus.map {
                JSONValue.array([.number($0.square), .string($0.letters)])
            }
            let plain = JSONValue.object([
                ("pattern", .array(stands.pattern.map(JSONValue.string))),
                ("rebus", .array(rebus)),
                ("locked", .array(stands.locked.map(JSONValue.number))),
            ])
            assertJSON(plain, c.then, c.name)
        }
    }

    func test_placeVectors_INVS4_INVS16() throws {
        try StudioVectors.each(
            "place.json", count: 23, keys: ["name", "given", "when", "then"]
        ) { c in
            let before = try c.document()
            let placements = try c.json.list("when").compactMap(\.object).map { one in
                let to = try XCTUnwrap(one["to"].flatMap(Place.init), c.name)
                return ThemePlacement(
                    one.string("letters") ?? "", to: to, from: one["from"].flatMap(Place.init))
            }
            let then = c.then.object ?? JSONObject()
            switch placeThemeEntries(before, placements) {
            case .failure(let cannot):
                let plain = JSONValue.object([
                    ("why", .string(cannot.why.rawValue)),
                    ("squares", .array(cannot.squares.map(JSONValue.number))),
                ])
                assertJSON(plain, then["cannot"], c.name)
            case .success(let commands):
                XCTAssertNil(then["cannot"], c.name)
                let after = commands.reduce(before) { $0.applying($1) }
                assertSound(after, c.name)
                XCTAssertEqual(commands.isEmpty, then.isTrue("unchanged"), c.name)
                assertOutcome(after, then, c.name)
                let entries = derive(after).entries
                for placement in placements {
                    let there = entries.first { $0.place == placement.to }
                    XCTAssertEqual(there?.letters, placement.letters, c.name)
                }
            }
        }
    }

    func test_leftVectors() throws {
        try StudioVectors.each("left.json", count: 7, keys: ["name", "given", "when", "then"]) { c in
            let before = try c.document()
            let after = try readCommands(c.json.list("when")).reduce(before) { $0.applying($1) }
            let left = leftTheGrid(from: derive(before), to: derive(after))
            assertJSON(.array(left.map(JSONValue.string)), c.then, c.name)
            XCTAssertEqual(leftTheGrid(from: derive(before), to: derive(before)), [], c.name)
        }
    }

    private func wholes(_ list: [JSONValue]) -> [Int] {
        list.compactMap { if case .number(let n) = $0 { n.whole } else { nil } }
    }
}
