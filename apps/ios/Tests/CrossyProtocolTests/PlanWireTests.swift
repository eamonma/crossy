import CrossyProtocol
import Foundation
import XCTest

// `GET /me/usage` (PROTOCOL.md section 12f), read as packages/protocol/src/plans/read.ts reads it: the example
// of the section, and the cases of plans.wire.test.ts beside that file.

final class PlanWireTests: XCTestCase {
    private func body() throws -> [String: Any] {
        try XCTUnwrap(JSONSerialization.jsonObject(with: fixtureData(.rest, "usage")) as? [String: Any])
    }
    private func limit() throws -> [String: Any] {
        try XCTUnwrap((try body()["limits"] as? [[String: Any]])?.first)
    }
    private func read(_ json: Any) throws -> Usage {
        try JSONDecoder().decode(Usage.self, from: JSONSerialization.data(withJSONObject: json, options: .fragmentsAllowed))
    }
    /// The example with its limit changed.
    private func read(limit changes: [String: Any]) throws -> Usage {
        try read(body().merging(["limits": [limit().merging(changes) { $1 }]]) { $1 })
    }

    func test_theExampleReadsWhole_PROTOCOL12f() throws {
        let usage = try read(body())
        XCTAssertEqual(usage.plan, .deluxe)
        XCTAssertFalse(usage.card)
        let limit = try XCTUnwrap(usage.limits.first)
        XCTAssertEqual(limit.name, .slopPuzzles)
        XCTAssertEqual([limit.count, limit.hours, limit.left], [5, 24, 3])
        XCTAssertEqual(limit.resetsAt, "2026-12-25T18:10:00.000Z")
        XCTAssertEqual(limit.lastUsedAt, "2026-12-24T19:02:00.000Z")
        XCTAssertEqual(limit.puzzles?.map(\.title), ["Coo d'État"])
        XCTAssertEqual(limit.puzzles?.first?.mask.count, 9)
    }

    func test_aPatternWithAnythingButSquaresIsLeftOut_INV6() throws {
        for mask in [["CAT"], [], [".#", "."], NSNull(), [""]] as [Any] {
            let puzzle: [String: Any] = ["gameId": "g1", "title": NSNull(), "mask": mask]
            XCTAssertEqual(try read(limit: ["puzzles": [puzzle]]).limits.first?.puzzles, [], "\(mask)")
        }
    }

    /// A row that says more than was promised says it to nobody.
    func test_anAnswerOrAClueHasNowhereToGo_INV6() throws {
        let puzzle: [String: Any] = ["gameId": "g1", "title": "T", "mask": ["..#"], "solution": ["A"], "words": "cats"]
        let read = try XCTUnwrap(read(limit: ["puzzles": [puzzle]]).limits.first?.puzzles)
        XCTAssertEqual(read, [UsedPuzzle(gameId: "g1", title: "T", mask: ["..#"])])
    }

    func test_aLimitThisAppHasNoNameFor_isLeftOut_PROTOCOL12f() throws {
        let other = try limit().merging(["name": "somethingElse"]) { $1 }
        XCTAssertEqual(try read(body().merging(["limits": [other, limit()]]) { $1 }), try read(body()))
        XCTAssertEqual(try read(body().merging(["limits": [other]]) { $1 }).limits, [])
        XCTAssertEqual(try read(body().merging(["limits": [Any]()]) { $1 }).limits, [])
    }

    func test_aThingThatMakesNoPuzzles_andOneNotUsedYet_PROTOCOL12f() throws {
        let usage = try read(limit: ["puzzles": NSNull(), "resetsAt": NSNull(), "lastUsedAt": NSNull()])
        let limit = try XCTUnwrap(usage.limits.first)
        XCTAssertNil(limit.puzzles)
        XCTAssertNil(limit.resetsAt)
        XCTAssertNil(limit.lastUsedAt)
    }

    func test_aPlanThisAppHasNoNameFor_isNoAnswer_PROTOCOL12f() throws {
        XCTAssertThrowsError(try read(body().merging(["plan": "grand"]) { $1 }))
        XCTAssertThrowsError(try read([String: Any]()))
        XCTAssertThrowsError(try read("deluxe"))
    }

    /// A title is what its owner typed.
    func test_aTitleIsNotPrinted_INVS11() throws {
        let usage = try read(body())
        var dumped = ""
        dump(usage, to: &dumped)
        let printed = "\(usage) \(String(reflecting: usage)) \(dumped)"
        XCTAssertFalse(printed.contains("Coo"), printed)
    }
}
