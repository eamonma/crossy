import Foundation
import XCTest

@testable import CrossyStudio

// The document: what a sound one is (vectors/studio/document.json), and that opening one and sending it
// back loses nothing (INV-S15).

final class DocumentTests: XCTestCase {
    func test_thisReaderKnowsEveryFileOfTheFamily() throws {
        let files = try FileManager.default.contentsOfDirectory(atPath: StudioVectors.folder.path)
        // The desk's scenarios are CrossyStudioDeskTests' to play, of looks this app reads one file (LookTests), and
        // no file is opened here: what came in with one goes through as any field this reader does not know.
        XCTAssertEqual(
            files.filter { !["desk", "look", "files"].contains($0) }.sorted(),
            [
                "README.md", "check.json", "commands.json", "create.json", "derive.json",
                "document.json", "left.json", "merge.json", "migrate.json", "place.json",
                "publish.json", "standing.json", "warnings.json",
            ])
    }

    // MARK: - Nothing is lost

    /// A document with something in every part, and a field no version knows in every object the checks
    /// let one be in.
    static let strange = #"""
        {
          "schemaVersion": 2, "type": "crossword", "future": {"a": [1, {"b": 9007199254740993}]},
          "rules": {"preset": "custom", "symmetry": "none", "minEntryLength": 2,
            "uncheckedAllowed": true, "connected": false, "maxWordCount": null,
            "enumerations": false, "x": 1.50},
          "grid": {"rows": 1, "cols": 3, "wrap": {"\u00e9": 1, "e\u0301": 2}, "squares": [
            {"kind": "open", "fill": "A", "run": 3, "suggested": true, "x": "1"},
            {"kind": "open", "fill": "B", "shade": "gray", "x": [null, false]},
            {"kind": "block"}]},
          "answers": {"AB": {"era": 9, "note": "n", "lastEntry": {"dir": "across", "row": 0, "col": 0, "x": 1},
            "clues": [{"id": "c1", "source": "dictionary", "accepted": true, "tone": 2,
              "from": {"name": "Wiktionary", "x": 1},
              "parts": [{"t": "See ", "s": ["b"]}, {"ref": {"dir": "across", "row": 0, "col": 0, "x": 1}, "x": 0.1}]}]}},
          "meta": {"title": "T", "byline": "", "mood": "blue"},
          "autofill": {"wordLists": [{"id": "cwl", "version": "1", "x": 1}], "minScore": 50.0,
            "excluded": ["ERNE"], "speed": 1e2, "runs": {"3": {"at": "2026-12-21T00:00:00Z",
              "engine": "crossy-fill 1", "seed": 7, "wordLists": [], "minScore": 50, "ownWords": 0, "x": 1}}},
          "notes": "private"
        }
        """#

    func test_aFieldThisAppDoesNotKnowGoesBack_atEveryDepth_INVS15() throws {
        let sent = try XCTUnwrap(JSONValue(Self.strange))
        let opened = try open(sent)
        assertJSON(opened.json, sent, "opened and sent back")
        // As text too: read again from what is sent.
        assertJSON(JSONValue(opened.json.text), sent, "through text")
    }

    func test_aNumberGoesBackAsItWasWritten_INVS15() throws {
        let opened = try open(XCTUnwrap(JSONValue(Self.strange)))
        for number in ["9007199254740993", "1.50", "50.0", "1e2", "0.1"] {
            XCTAssertTrue(opened.json.text.contains(number), number)
        }
    }

    func test_whatTheDocumentHoldsIsReadable() throws {
        let document = try open(XCTUnwrap(JSONValue(Self.strange)))
        XCTAssertEqual(document.grid.squares.map(\.kind), [.open, .open, .block])
        XCTAssertEqual(document.grid.squares.map(\.fill), ["A", "B", nil])
        XCTAssertEqual(document.grid.squares[0].run, 3)
        XCTAssertTrue(document.grid.squares[0].suggested)
        XCTAssertEqual(document.grid.squares[1].shade, "gray")
        let record = try XCTUnwrap(document.answers["AB"])
        XCTAssertEqual(record.lastEntry, Place(dir: .across, row: 0, col: 0))
        XCTAssertEqual(record.clues.first?.from, Clue.Origin(name: "Wiktionary"))
        XCTAssertEqual(record.clues.first?.parts.first?.styles, [.bold])
        XCTAssertEqual(document.meta.title, "T")
        XCTAssertNil(document.rules.maxWordCount)
        XCTAssertEqual(document.autofill.minScore, 50)
        XCTAssertEqual(document.autofill.run(3)?.engine, "crossy-fill 1")
        XCTAssertEqual(document.notes, "private")
    }

    // MARK: - The checks

    func test_documentVectors_INVS4() throws {
        try StudioVectors.each(
            "document.json", count: 45, keys: ["name", "given", "edit", "then"]
        ) { c in
            var document = draw(c.given)
            for edit in c.json.list("edit").compactMap(\.object) {
                let path = edit.list("at")
                document = try XCTUnwrap(changed(document, path[...], to: edit["value"]), c.name)
            }
            let broken = validate(document).map {
                JSONValue.object([("rule", .string($0.rule)), ("at", .string($0.at))])
            }
            assertJSON(.array(broken), c.then, c.name)
        }
    }

    /// A value put at a path, or taken out when there is none.
    private func changed(
        _ value: JSONValue, _ path: ArraySlice<JSONValue>, to new: JSONValue?
    ) -> JSONValue? {
        guard let step = path.first else { return new }
        switch (value, step) {
        case (.object(var object), .string(let key)):
            let inner = path.count == 1 ? .null : object[key] ?? .null
            object[key] = changed(inner, path.dropFirst(), to: new)
            return .object(object)
        case (.array(var list), .number(let number)):
            guard let i = number.whole, list.indices.contains(i) else { return nil }
            if let next = changed(list[i], path.dropFirst(), to: new) {
                list[i] = next
            } else {
                list.remove(at: i)
            }
            return .array(list)
        default: return nil
        }
    }

    func test_anythingThatIsNotADocumentIsBroken_andNothingTraps_INVS4() throws {
        for text in [
            "null", "7", #""x""#, "[]", "{}", #"{"grid":{"squares":[null]}}"#,
            #"{"grid":{"rows":1,"cols":1,"squares":[7]},"answers":[],"meta":[],"rules":7}"#,
            #"{"grid":{"rows":1e99,"cols":-1,"squares":[]},"answers":{"AB":7,"CD":{"clues":[7,{}]}}}"#,
            #"{"autofill":{"runs":{"x":1},"excluded":[1],"wordLists":[1]},"schemaVersion":"1"}"#,
        ] {
            XCTAssertFalse(validate(try XCTUnwrap(JSONValue(text))).isEmpty, text)
        }
    }

    // MARK: - Opening

    func test_aNewerDocumentIsNotOpened_andIsNotCalledDamaged_INVS9() throws {
        let newer = try XCTUnwrap(JSONValue(#"{"schemaVersion":3}"#))
        XCTAssertThrowsError(try StudioDocument.open(newer)) {
            XCTAssertEqual($0 as? CannotOpen, .schemaTooNew)
        }
    }

    func test_migrateVectors_INVS9() throws {
        try StudioVectors.each("migrate.json", count: 2, keys: ["name", "given", "then"]) { c in
            assertJSON(try open(.object(c.given), c.name).json, c.then, c.name)
            assertJSON(try open(c.then, c.name).json, c.then, c.name)
        }
    }

    func test_aDamagedDocumentSaysWhere() throws {
        var json = try XCTUnwrap(draw(#"{"grid":["TEN","O#O","NET"]}"#).object)
        var grid = json.object("grid")
        grid["rows"] = .number(4)
        json["grid"] = .object(grid)
        XCTAssertThrowsError(try StudioDocument.open(.object(json))) {
            XCTAssertEqual($0 as? CannotOpen, .unreadable([Violation(rule: "D1", at: "grid")]))
        }
        json["schemaVersion"] = .number(0)
        XCTAssertThrowsError(try StudioDocument.open(.object(json)))
    }

    // MARK: - Nothing is printed

    func test_nothingOfAPuzzleIsPrinted_INVS11() throws {
        let secret = Self.strange.replacingOccurrences(of: "private", with: "SECRET")
            .replacingOccurrences(of: "\"AB\"", with: "\"SECRET\"")
            .replacingOccurrences(of: "\"T\"", with: "\"SECRET\"")
            .replacingOccurrences(of: #""fill": "A""#, with: #""fill": "SEC""#)
            .replacingOccurrences(of: #""fill": "B""#, with: #""fill": "RET""#)
        let document = try open(XCTUnwrap(JSONValue(secret)))
        let record = try XCTUnwrap(document.answers["SECRET"])
        let damaged = CannotOpen.unreadable([Violation(rule: "D6", at: "ans/SECRET")])
        for one in [
            document, document.grid, document.grid.squares[0], document.meta, record,
            record.clues[0], damaged, [document],
        ] as [Any] {
            var printed = "\(one) \(String(reflecting: one))"
            dump(one, to: &printed)
            for word in ["SECRET", "SEC\"", "RET\""] {
                XCTAssertFalse(printed.contains(word), "\(type(of: one)): \(printed)")
            }
        }
    }
}
