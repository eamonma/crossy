import CrossyProtocol
import XCTest

@testable import CrossyBoards

// Every case of vectors/boards. An app that plays an ending runs those its README marks "player"; the other two, the
// server's, are at the end.

final class BoardVectorTests: XCTestCase {
    private func grid(_ value: SentJSON?) throws -> BoardGrid {
        BoardGrid(
            cols: Int(try XCTUnwrap(value?["cols"]?.number)), rows: Int(try XCTUnwrap(value?["rows"]?.number)))
    }

    func test_whatEachBoardHas_PROTOCOL12() throws {
        for one in try BoardVectors.cases("holds", 14) {
            let strip = try XCTUnwrap(BoardReading.strip(one.given["strip"]), one.name)
            assertLike(
                .array(strip.boards.indices.map { strip.board($0).json }), try XCTUnwrap(one.then["boards"]), one.name)
        }
    }

    func test_whenEachSquareIsReached_PROTOCOL12() throws {
        for one in try BoardVectors.cases("squares", 38) {
            let grid = try grid(one.given["grid"])
            let way = try XCTUnwrap(one.given["way"]?.text.flatMap(BoardWay.init(rawValue:)), one.name)
            let p = try XCTUnwrap(one.given["p"]?.number)
            for said in try XCTUnwrap(one.then.list) {
                let at = try XCTUnwrap(said.list).compactMap(\.number)
                XCTAssertEqual(
                    grid.square(Int(at[0]), Int(at[1]), way, p), at[2], accuracy: 0.001 + 1e-9, "\(one.name), \(at)")
            }
        }
    }

    func test_whereEverythingIsAtAMillisecond_PROTOCOL12() throws {
        for one in try BoardVectors.cases("moments", 17) {
            let at = try XCTUnwrap(one.then["at"]?.list)
            if one.given["lessMotion"] == .bool(true) {
                for said in at {
                    let pair = try XCTUnwrap(said.list).compactMap(\.number)
                    XCTAssertEqual(BoardStrip.lessMotion(at: pair[0]), pair[1], accuracy: 0.001 + 1e-9, one.name)
                }
                continue
            }
            let strip = try XCTUnwrap(BoardReading.strip(one.given["strip"]), one.name)
            let grid = try grid(one.given["grid"])
            XCTAssertEqual(strip.length, one.then["length"]?.number, one.name)
            for said in at {
                let ms = try XCTUnwrap(said["ms"]?.number)
                assertLike(
                    strip.moment(at: ms, on: grid).json, try XCTUnwrap(said["moment"]), "\(one.name), at \(ms) ms")
            }
        }
    }

    func test_whatADrawingPaints_PROTOCOL12() throws {
        for one in try BoardVectors.cases("drawings", 32) {
            let drawing = try XCTUnwrap(BoardReading.drawing(one.given["drawing"]), one.name)
            let colors = try XCTUnwrap(one.given["colors"]?.list).compactMap(\.text)
            let shapes = drawing.shapes(at: try XCTUnwrap(one.given["state"]?.number), in: colors)
            assertLike(.array(shapes.map(\.json)), one.then, near: 0.01, one.name)
        }
    }

    func test_whatIsLeftOfSomethingMalformed_PROTOCOL12() throws {
        for one in try BoardVectors.cases("reading", 36) {
            let read: SentJSON?
            switch one.all["as"]?.text {
            case "strip": read = BoardReading.strip(one.given)?.json
            case "drawing": read = BoardReading.drawing(one.given)?.json
            case "layers": read = .array(BoardReading.layers(one.given).map(\.json))
            default: return XCTFail("\(one.name): nothing is read as that")
            }
            assertLike(read, one.then, one.name)
        }
    }

    func test_whatIsTooMuch_PROTOCOL12() throws {
        for one in try BoardVectors.cases("limits", 15) {
            func much(_ key: String) throws -> Double { try XCTUnwrap(one.given[key]?.number, one.name) }
            let strip = try made(
                boards: Int(much("boards")), ms: much("ms"), hold: much("hold"), things: Int(much("things")),
                shapes: Int(much("shapes")), bytes: Int(much("bytes")))
            let wanted = try XCTUnwrap(one.then.list).compactMap(\.text)
            XCTAssertEqual(strip.over.map(\.rawValue), wanted, one.name)
            XCTAssertEqual(BoardReading.strip(strip.json) == nil, !wanted.isEmpty, one.name)
        }
    }

    /// A strip with so much of each.
    private func made(boards: Int, ms: Double, hold: Double, things: Int, shapes: Int, bytes: Int) -> BoardStrip {
        func strip(_ path: String) -> BoardStrip {
            var mark = BoardMark(.path(0))
            mark.at = Array(repeating: BoardPlace([0, 0]), count: shapes)
            var there = StripThingChange()
            (there.shown, there.frame) = (1, ArtFrame(x: 0, y: 0, w: 1, h: 1))
            var first = StripBoard()
            let all = (0..<things).map { i in
                first.things["t\(i)"] = there
                let drawing = BoardDrawing(
                    box: .init(x: 0, y: 0, w: 100, h: 100), paths: [i == 0 ? path : "M0 0 L9 9"], marks: [mark])
                return StripThing(id: "t\(i)", body: .drawing(drawing))
            }
            var later = StripBoard()
            (later.ms, later.hold) = (ms, hold)
            return BoardStrip(things: all, boards: (0..<boards).map { $0 == 0 ? first : later })
        }
        let plain = strip("M0 0 L9 9")
        let more = bytes - Written.bytes(plain.json)
        return more <= 0
            ? plain : strip("M0 0" + String(repeating: " L9 9", count: Int((Double(more) / 5).rounded())))
    }

    // MARK: - The server's

    func test_whatChangesBetweenTwoBoards_andHowLongItTakes_PROTOCOL12() throws {
        for one in try BoardVectors.cases("steps", 13) {
            let strip = try XCTUnwrap(BoardReading.unlimited(one.given["strip"]), one.name)
            let (ms, steps) = strip.steps(to: Int(try XCTUnwrap(one.given["k"]?.number)))
            let said = steps.map {
                Written.object([
                    ("of", .string($0.of)), ("what", .string($0.what.rawValue)), ("from", .number($0.from)),
                    ("to", .number($0.to)),
                ])
            }
            // Whole milliseconds are near enough.
            assertLike(Written.object([("ms", .number(ms)), ("steps", .array(said))]), one.then, near: 0.5, one.name)
        }
    }

    func test_whatEverybodyIsSent_saysNothingOfWhatWaitsForTheSolve_INV6() throws {
        for one in try BoardVectors.cases("cut", 13) {
            func art(_ cut: StripCut) -> SentJSON? { cut.art.map { .array($0.map(\.json)) } }
            let cut = try XCTUnwrap(BoardReading.unlimited(one.given["strip"]), one.name).cut
            if let wanted = one.then["art"] { assertLike(art(cut), wanted, near: 0.01, one.name) }
            if let wanted = one.then["ending"] { assertLike(cut.ending?.json, wanted, near: 0.01, one.name) }
            for other in try XCTUnwrap(one.given["others"]?.list) {
                let other = try XCTUnwrap(BoardReading.unlimited(other), one.name)
                XCTAssertEqual(art(other.cut), art(cut), one.name)
            }
        }
    }
}
