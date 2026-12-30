import XCTest

@testable import CrossyStudio

// vectors/studio/create.json, commands.json and merge.json.

final class CommandTests: XCTestCase {
    private static let outcome: Set<String> = [
        "grid", "squares", "answers", "meta", "rules", "autofill", "notes",
    ]

    func test_createVectors() throws {
        try StudioVectors.each("create.json", count: 10, keys: ["name", "when", "then"]) { c in
            let when = c.json.object("when")
            let known: Set = [
                "rows", "cols", "preset", "symmetry", "title", "byline", "themeEntries", "wordLists",
            ]
            XCTAssertEqual(Set(when.keys).subtracting(known), [], c.name)
            let new = NewPuzzle(
                rows: try XCTUnwrap(when.whole("rows")), cols: try XCTUnwrap(when.whole("cols")),
                preset: try XCTUnwrap(when.string("preset").flatMap(Preset.init)),
                symmetry: when.string("symmetry").flatMap(Symmetry.init),
                title: when.string("title") ?? "", byline: when.string("byline") ?? "",
                themeEntries: when.list("themeEntries").compactMap(\.string),
                wordLists: when.list("wordLists").compactMap(\.object).map(WordListRef.init))
            let document = StudioDocument.create(new)
            assertMatch(document.json, c.then, c.name)
            if let answers = c.then.object?["answers"] {
                assertJSON(document.json.object?["answers"], answers, c.name)
            }
            assertSound(document, c.name)
            XCTAssertTrue(document.grid.squares.allSatisfy { $0 == Square(.open) }, c.name)
        }
    }

    func test_commandVectors_INVS2_INVS4_INVS14() throws {
        try StudioVectors.each(
            "commands.json", count: 74, keys: ["name", "given", "when", "then"]
        ) { c in
            let then = c.then.object ?? JSONObject()
            let extra: Set = ["unchanged", "changes"]
            XCTAssertEqual(
                Set(then.keys).subtracting(Self.outcome).subtracting(extra), [], c.name)
            let before = try c.document()
            let after = try readCommands(c.json.list("when")).reduce(before) { $0.applying($1) }
            assertSound(after, c.name)
            XCTAssertEqual(after == before, then.isTrue("unchanged"), c.name)
            assertOutcome(after, then, c.name)
            if let paths = then["changes"] {
                let changed = before.changes(to: after).map { JSONValue.string($0.path) }
                assertJSON(.array(changed), paths, c.name)
            }
        }
    }

    func test_mergeVectors_bothWaysRound_INVS7() throws {
        try StudioVectors.each(
            "merge.json", count: 35, keys: ["name", "given", "mine", "theirs", "then"]
        ) { c in
            let then = c.then.object ?? JSONObject()
            XCTAssertEqual(
                Set(then.keys).subtracting(Self.outcome).subtracting(["status"]), [], c.name)
            let base = try c.document()
            let mine = try readCommands(c.json.list("mine")).reduce(base) { $0.applying($1) }
            let theirs = try readCommands(c.json.list("theirs")).reduce(base) { $0.applying($1) }
            for merged in [
                merge(base: base, mine: mine, theirs: theirs),
                merge(base: base, mine: theirs, theirs: mine),
            ] {
                guard case .merged(let document) = merged else {
                    XCTAssertEqual(then.string("status"), "clash", c.name)
                    continue
                }
                XCTAssertEqual(then.string("status"), "merged", c.name)
                assertSound(document, c.name)
                assertOutcome(document, then, c.name)
            }
        }
    }

    func test_aBlackSquareAndWhoseItIsAreOneValue_INVS7() throws {
        let empty = try open(draw(#"{"grid": ["A.B", "..."]}"#))
        let own = try open(draw(#"{"grid": ["A#B", "..."]}"#))
        let suggested = #"{"grid": ["A#B", "..."], "squares": {"1": {"suggested": true}}}"#
        let gray = try open(draw(suggested))
        XCTAssertEqual(empty.changes(to: gray).map(\.path), ["sq/0/1/kind"])
        XCTAssertEqual(try empty.patched(with: empty.changes(to: gray)), gray)
        XCTAssertEqual(merge(base: empty, mine: own, theirs: gray), .clash)
        XCTAssertEqual(merge(base: empty, mine: gray, theirs: own), .clash)
        XCTAssertEqual(merge(base: gray, mine: own, theirs: empty), .clash)
        // A puzzle of schema 1 takes in what a newer Crossy did to it.
        var old = empty
        old.other["schemaVersion"] = .number(1)
        let titled = old.applying(.setMeta(MetaEdit(title: "T")))
        let both = gray.applying(.setMeta(MetaEdit(title: "T")))
        XCTAssertEqual(merge(base: old, mine: titled, theirs: gray), .merged(both))
    }

    /// What a case says of the document it ends with (README.md, "commands.json").
    private func assertOutcome(_ document: StudioDocument, _ then: JSONObject, _ name: String) {
        let json = document.json.object ?? JSONObject()
        if let grid = then["grid"] { assertJSON(drawing(document), grid, "\(name): grid") }
        for (i, square) in then.object("squares").fields {
            let actual = Int(i).map { JSONValue.object(document.grid.squares[$0].json) }
            assertJSON(actual, square, "\(name): square \(i)")
        }
        for key in ["answers", "meta"] {
            if let expected = then[key] { assertJSON(json[key], expected, "\(name): \(key)") }
        }
        if let rules = then["rules"] { assertMatch(json["rules"], rules, "\(name): rules") }
        for (key, value) in then.object("autofill").fields {
            assertJSON(document.autofill.json[key], value, "\(name): autofill/\(key)")
        }
        if let notes = then["notes"] {
            XCTAssertEqual(notes, .null, "a case says only that there are none")
            XCTAssertNil(json["notes"], name)
        }
    }

    /// The grid as `draw` reads it. A rebus shows its first letter.
    private func drawing(_ document: StudioDocument) -> JSONValue {
        let all = document.grid.squares.map { square -> String in
            switch square.kind {
            case .block: return "#"
            case .void: return "_"
            case .open: return square.fill.map { String($0.prefix(1)) } ?? "."
            }
        }
        let cols = document.grid.cols
        let rows = (0..<document.grid.rows).map { all[$0 * cols..<($0 + 1) * cols].joined() }
        return .array(rows.map(JSONValue.string))
    }
}

func assertSound(
    _ document: StudioDocument, _ message: String, file: StaticString = #filePath,
    line: UInt = #line
) {
    let broken = validate(document.json).map { "\($0.rule) \($0.at)" }
    XCTAssertEqual(broken, [], "\(message): a sound document", file: file, line: line)
}
