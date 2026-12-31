import CrossyProtocol
import Foundation
import XCTest

// `GET /crews/{id}/tiles` (PROTOCOL.md section 12d, "Puzzles laid out"), read as
// packages/protocol/src/crews/read.ts reads it.

final class CrewTilesWireTests: XCTestCase {
    private func fixture() throws -> [String: Any] {
        try XCTUnwrap(JSONSerialization.jsonObject(with: fixtureData(.rest, "crew-tiles")) as? [String: Any])
    }
    private func read(_ json: Any) throws -> CrewTiles {
        try JSONDecoder().decode(CrewTiles.self, from: JSONSerialization.data(withJSONObject: json))
    }
    /// The fixture with its one tile changed. Nil takes a field away.
    private func read(tile change: [String: Any?]) throws -> CrewTiles {
        var all = try fixture()
        var tile = try XCTUnwrap((all["tiles"] as? [[String: Any]])?.first)
        for (key, value) in change { tile[key] = value }
        all["tiles"] = [tile]
        return try read(all)
    }

    func test_everyFieldReads_PROTOCOL12d() throws {
        let page = try read(try fixture())
        XCTAssertEqual(
            page.stones,
            [
                CrewStone(number: 1, gameId: "g-1", x: -7, y: 12, cols: 15, rows: 15),
                CrewStone(number: 12, gameId: "g-12", x: 12, y: -8, cols: 3, rows: 3),
            ])
        XCTAssertEqual(page.nextBefore, 12)
        let tile = try XCTUnwrap(page.tiles.first)
        XCTAssertEqual(tile.number, 12)
        XCTAssertEqual(tile.stone, CrewTile.Place(x: 12, y: -8))
        XCTAssertEqual(tile.face.gameId, "g-12")
        XCTAssertEqual(tile.face.mask, ["..#", "...", "#.."])
        XCTAssertEqual(tile.solve, CrewSolve(seconds: 412, by: ["u-maya"], others: 1))
        XCTAssertEqual(tile.completedAt, "2026-12-22T19:41:00.000Z")
        XCTAssertTrue(tile.open)
        XCTAssertEqual(tile.people, [.init(userId: "u-maya", slot: 0), .init(userId: nil, slot: 7)])
        XCTAssertEqual(tile.squares, [0, 0, nil, 1, 0, 0, nil, 1, 1])
        XCTAssertEqual(tile.order, [1, 0, 3, 4, 5, 7, 8])
        XCTAssertEqual(tile.lead, .init(kind: "closer", by: [0], cell: 8))
    }

    /// Absent and null both read as a server that has none, which is not a floor with nothing on it.
    func test_anAnswerWithNoStonesHasNone_andAnEmptyFloorIsEmpty_PROTOCOL12d() throws {
        var all = try fixture()
        all["stones"] = nil
        XCTAssertNil(try read(all).stones)
        all["stones"] = NSNull()
        XCTAssertNil(try read(all).stones)
        all["stones"] = [Any]()
        XCTAssertEqual(try read(all).stones, [])
        XCTAssertNil(try read(tile: ["stone": nil]).tiles.first?.stone)
    }

    func test_aStoneFromAServerThatDoesNotSayWhichPuzzleItIs_stillReads_PROTOCOL12d() throws {
        var all = try fixture()
        all["stones"] = [["number": 1, "x": -7, "y": 12, "cols": 15, "rows": 15]]
        XCTAssertEqual(try read(all).stones, [CrewStone(number: 1, gameId: nil, x: -7, y: 12, cols: 15, rows: 15)])
    }

    func test_aTileFromBeforeTitlesHasNoLead_andAKindNobodyKnowsStillReads_PROTOCOL12d() throws {
        XCTAssertNil(try XCTUnwrap(read(tile: ["lead": nil]).tiles.first).lead)
        let newer: [String: Any] = ["kind": "a-new-one", "by": [Int](), "cell": NSNull()]
        XCTAssertEqual(try read(tile: ["lead": newer]).tiles.first?.lead, .init(kind: "a-new-one", by: [], cell: nil))
    }

    /// A square is an index into `people` and an order into the squares, so a tile with one that points
    /// nowhere is dropped, and alone.
    func test_aTileThatDoesNotAddUpIsDropped() throws {
        let person: [String: Any] = ["userId": "u-maya", "slot": 0]
        let wrong: [[String: Any?]] = [
            ["squares": [0, 0]], ["squares": [2, 0, nil, 1, 0, 0, nil, 1, 1] as [Int?]], ["order": [9]],
            ["people": [person, ["userId": "u-theo", "slot": 12]]], ["people": [person, NSNull()]],
            ["lead": ["kind": "closer", "by": [2], "cell": 0]], ["lead": ["kind": "closer", "by": [0], "cell": 9]],
            ["stone": ["x": 0.5, "y": 12]], ["mask": ["..A", "...", "#.."]], ["number": -1],
        ]
        for change in wrong {
            let page = try read(tile: change)
            XCTAssertEqual(page.tiles.count, 0, "\(change)")
            XCTAssertEqual(page.stones?.count, 2)
        }
    }

    func test_aLetterAClueOrACodeGoesNoFurther_INV6() throws {
        let page = try read(tile: ["solution": "ABCDEFG", "clues": ["1A"], "inviteCode": "ABCD2345"])
        XCTAssertEqual(page, try read(try fixture()))
        XCTAssertFalse(String(describing: page).contains("ABCDEFG"))
    }
}
