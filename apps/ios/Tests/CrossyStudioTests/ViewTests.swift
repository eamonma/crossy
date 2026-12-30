import CrossyEngine
import Foundation
import XCTest

@testable import CrossyStudio

// What is worked out from a document: vectors/studio/derive.json, check.json, warnings.json, and the part
// of publish.json that says what stops a puzzle (`compiled` is the server's).

final class ViewTests: XCTestCase {
    func test_deriveVectors_INVS1_INVS3() throws {
        try StudioVectors.each("derive.json", count: 34, keys: ["name", "given", "then"]) { c in
            assertMatch(plain(derive(try c.document())), c.then, c.name)
        }
    }

    func test_checkVectors() throws {
        try StudioVectors.each("check.json", count: 12, keys: ["name", "given", "then"]) { c in
            let document = try c.document()
            let found = check(document, derive(document)).map(plain)
            assertJSON(.array(found), c.then, c.name)
        }
    }

    func test_warningVectors() throws {
        try StudioVectors.each("warnings.json", count: 13, keys: ["name", "given", "then"]) { c in
            let document = try c.document()
            let found = warnings(document, derive(document)).map(plain)
            assertJSON(.array(found), c.then, c.name)
        }
    }

    func test_publishVectors_whatStopsAPuzzle_INVS12() throws {
        try StudioVectors.each("publish.json", count: 23, keys: ["name", "given", "then"]) { c in
            let document = try c.document()
            let then = c.then.object ?? JSONObject()
            let unknown = Set(then.keys).subtracting(["errors", "warnings", "compiled"])
            XCTAssertEqual(unknown, [], c.name)
            let found = publishProblems(document, derive(document))
            let none = JSONValue.array([])
            assertJSON(.array(found.errors.map(plain)), then["errors"] ?? none, c.name)
            assertJSON(.array(found.warnings.map(plain)), then["warnings"] ?? none, c.name)
            // The server refuses exactly the puzzles this names an error in.
            XCTAssertEqual(found.errors.isEmpty, then["compiled"] != nil, c.name)
        }
    }

    // MARK: - As the vectors write them (README.md, "derive.json")

    private func plain(_ place: Place) -> JSONValue { place.json }
    private func plain(_ list: [Int]) -> JSONValue { .array(list.map(JSONValue.number)) }
    private func plain(_ set: Set<Int>) -> JSONValue { plain(set.sorted()) }
    private func plain(_ list: [String]) -> JSONValue { .array(list.map(JSONValue.string)) }
    private func plain<T>(_ map: [Int: T], _ value: (T) -> JSONValue) -> JSONValue {
        .object(map.sorted { $0.key < $1.key }.map { (String($0.key), value($0.value)) })
    }

    private func plain(_ entry: Entry) -> JSONValue {
        .object([
            ("number", .number(entry.number)),
            ("direction", .string(Dir(entry.direction).rawValue)), ("squares", plain(entry.squares)),
        ])
    }

    private func plain(_ slices: GridSlices) -> JSONValue {
        let pattern = slices.pattern
        let all = 0..<(slices.rows * slices.cols)
        return .object([
            ("shape", .object([("rows", .number(slices.rows)), ("cols", .number(slices.cols))])),
            (
                "pattern",
                .object([
                    ("rows", .number(pattern.rows)), ("cols", .number(pattern.cols)),
                    ("blocks", plain(pattern.blocks)), ("voids", plain(pattern.voids)),
                    ("bars", plain(pattern.bars) { .number($0.rawValue) }),
                ])
            ),
            ("numbers", plain(slices.structure.numbers, JSONValue.number)),
            ("letters", plain(slices.letters, JSONValue.string)),
            ("suggestedBlocks", plain(slices.suggestedBlocks)),
            ("suggested", plain(slices.suggested)), ("given", plain(slices.given)),
            ("circled", plain(slices.circled)), ("shaded", plain(slices.shaded)),
            ("notes", plain(slices.notes)),
            ("lockedEntries", .array(slices.lockedEntries.map(plain))),
            ("loneLocks", plain(slices.loneLocks)), ("themeSquares", plain(slices.themeSquares)),
            ("symmetry", .string(slices.symmetry.rawValue)),
            ("partners", .array(all.map { plain(slices.partners(of: $0)) })),
        ])
    }

    private func plain(_ entry: EntryView) -> JSONValue {
        let clue = entry.clue.map { clue in
            JSONValue.object([
                ("id", .string(clue.id)), ("text", .string(clue.text)),
                ("state", .string(clue.state.rawValue)), ("accepted", .bool(clue.accepted)),
            ])
        }
        return .object([
            ("dir", .string(entry.place.dir.rawValue)), ("row", .number(entry.place.row)),
            ("col", .number(entry.place.col)), ("number", .number(entry.number)),
            ("squares", plain(entry.squares)),
            ("letters", entry.letters.map(JSONValue.string) ?? .null),
            ("pattern", .string(entry.pattern)), ("crossings", plain(entry.crossings)),
            ("locked", .bool(entry.locked)), ("themeEntry", .bool(entry.themeEntry)),
            ("revealer", .bool(entry.revealer)), ("clue", clue ?? .null),
            ("offers", plain(entry.offers)),
        ])
    }

    private func plain(_ view: PuzzleView) -> JSONValue {
        let numbers = view.numbers
        return .object([
            ("slices", plain(view.slices)), ("entries", .array(view.entries.map(plain))),
            (
                "numbers",
                .object([
                    ("wordCount", .number(numbers.wordCount)),
                    ("blackSquares", .number(numbers.blackSquares)),
                    ("openSquares", .number(numbers.openSquares)),
                    ("filledSquares", .number(numbers.filledSquares)),
                    ("filledEntries", .number(numbers.filledEntries)),
                    ("cluedEntries", .number(numbers.cluedEntries)),
                    ("suggestedSquares", .number(numbers.suggestedSquares)),
                    ("uncheckedSquares", .number(numbers.uncheckedSquares)),
                ])
            ),
            ("notInGrid", plain(view.notInGrid)),
        ])
    }

    private func plain<Code: RawRepresentable<String>>(_ finding: Finding<Code>) -> JSONValue {
        var out = JSONObject([("code", .string(finding.code.rawValue))])
        out["squares"] = finding.squares.map(plain)
        out["entries"] = finding.entries.map { .array($0.map(plain)) }
        out["letters"] = finding.letters.map(plain)
        out["data"] = finding.data.map(plain)
        return .object(out)
    }

    private func plain(_ data: FindingData) -> JSONValue {
        switch data {
        case .size(let rows, let cols, let max):
            return .object([
                ("rows", .number(rows)), ("cols", .number(cols)), ("max", .number(max)),
            ])
        case .words(let count, let max):
            return .object([("count", .number(count)), ("max", .number(max))])
        case .shortest(let min): return .object([("min", .number(min))])
        case .word(let word, let guessed):
            return .object([("word", .string(word)), ("guessed", .bool(guessed))])
        }
    }
}
