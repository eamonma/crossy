import XCTest

@testable import CrossyStudio

// The bodies of the Studio's routes (PROTOCOL.md section 12c).

final class WireTests: XCTestCase {
    private func read<T: StudioAnswer>(
        _ type: T.Type, _ text: String, file: StaticString = #filePath, line: UInt = #line
    ) throws -> T {
        let json = try XCTUnwrap(JSONValue(text), file: file, line: line)
        return try XCTUnwrap(T(json: json), file: file, line: line)
    }

    private static let row = #"""
        {"id": "p-1", "title": "Second Breakfast", "rows": 2, "cols": 3, "preset": "mini",
        "progress": {"squares": 5, "filled": 2, "entries": 4, "clued": 1}, "picture": ["oo#", "._."],
        "revision": 7, "editions": 2, "published": true, "createdAt": "2026-12-20T00:00:00.000Z",
        "updatedAt": "2026-12-22T00:00:00.000Z"}
        """#

    func test_aPuzzleInTheList_PROTOCOL12c() throws {
        let list = try read(PuzzleList.self, #"{"puzzles": [\#(Self.row)], "next": "abc"}"#)
        let puzzle = try XCTUnwrap(list.puzzles.first)
        XCTAssertEqual(list.next, "abc")
        XCTAssertEqual(puzzle.id, "p-1")
        XCTAssertEqual(puzzle.title, "Second Breakfast")
        XCTAssertEqual([puzzle.rows, puzzle.cols], [2, 3])
        XCTAssertEqual(puzzle.preset, .mini)
        XCTAssertEqual(
            [
                puzzle.progress.squares, puzzle.progress.filled, puzzle.progress.entries,
                puzzle.progress.clued,
            ], [5, 2, 4, 1])
        XCTAssertEqual(puzzle.picture, ["oo#", "._."])
        XCTAssertEqual([puzzle.revision, puzzle.editions], [7, 2])
        XCTAssertTrue(puzzle.published)
        XCTAssertNil(puzzle.deletedAt)
    }

    func test_theLastPageHasNoNext_PROTOCOL12c() throws {
        XCTAssertNil(try read(PuzzleList.self, #"{"puzzles": [], "next": null}"#).next)
        let wrong = try XCTUnwrap(JSONValue(#"{"puzzles": [], "next": 7}"#))
        XCTAssertNil(PuzzleList(json: wrong), "a list that would seem to end")
    }

    func test_aPictureHoldsNoLetter_INVS10() throws {
        let leaky = Self.row.replacingOccurrences(of: "oo#", with: "AB#")
        let list = try read(PuzzleList.self, #"{"puzzles": [\#(leaky)], "next": null}"#)
        XCTAssertEqual(list.puzzles, [])
    }

    func test_whatANewerServerSays_costsNothingElse() throws {
        let newer = Self.row.replacingOccurrences(of: #""mini""#, with: #""acrostic""#)
            .replacingOccurrences(of: #""id""#, with: #""stars": 5, "id""#)
        let list = try read(PuzzleList.self, #"{"puzzles": [7, \#(newer)], "next": null}"#)
        XCTAssertEqual(list.puzzles.count, 1)
        XCTAssertNil(list.puzzles.first?.preset)
        let versions = try read(
            VersionList.self,
            #"""
            {"versions": [{"id": "v", "kind": "nightly", "name": null, "revision": 1, "createdAt": "x",
            "progress": {"squares": 1, "filled": 0, "entries": 0, "clued": 0}}], "next": null}
            """#)
        XCTAssertEqual(versions.versions.first?.kind, .other("nightly"))
    }

    func test_versionsAndEditions_PROTOCOL12c() throws {
        let versions = try read(
            VersionList.self,
            #"""
            {"versions": [{"id": "v-1", "kind": "named", "name": "Corner A", "revision": 4,
            "createdAt": "2026-12-21T00:00:00.000Z",
            "progress": {"squares": 5, "filled": 2, "entries": 4, "clued": 1}}], "next": null}
            """#
        ).versions
        XCTAssertEqual(versions.first?.kind, .named)
        XCTAssertEqual(versions.first?.name, "Corner A")
        XCTAssertEqual(versions.first?.revision, 4)
        let published = try read(
            PublishedPuzzle.self,
            #"""
            {"edition": {"number": 2, "puzzleId": "z-1", "change": "clues", "revision": 9,
            "publishedAt": "2026-12-21T00:00:00.000Z", "withdrawnAt": null}, "unchanged": true}
            """#)
        XCTAssertTrue(published.unchanged)
        XCTAssertEqual(published.edition.number, 2)
        XCTAssertEqual(published.edition.puzzleId, "z-1")
        XCTAssertEqual(published.edition.change, .clues)
        XCTAssertNil(published.edition.withdrawnAt)
    }

    func test_anOpenedPuzzleHoldsItsDocumentAsItWasSent_INVS15() throws {
        let document = try XCTUnwrap(JSONValue(DocumentTests.strange))
        let opened = try read(
            PuzzleOpened.self,
            #"{"id": "p-1", "revision": 3, "createdAt": "a", "updatedAt": "b", "document": \#(document.text)}"#
        )
        assertJSON(opened.document, document, "the document")
        assertJSON(try StudioDocument.open(opened.document).json, document, "opened")
    }

    func test_aSavesBody_PROTOCOL12c() throws {
        let document = StudioDocument.create(NewPuzzle(rows: 1, cols: 1, preset: .mini))
        let plain = putPuzzleBody(document)
        assertJSON(plain, .object([("document", document.json)]), "a save")
        let keeping = putPuzzleBody(document, keepingPrevious: true)
        XCTAssertEqual(keeping.object?["keepPrevious"], .string("clash"))
        assertJSON(publishBody(revision: 4), JSONValue(#"{"revision":4}"#), "publish")
    }

    // MARK: - Refusals

    private func refusal(_ text: String) throws -> StudioRefusal {
        try XCTUnwrap(StudioRefusal(json: XCTUnwrap(JSONValue(text))))
    }

    func test_refusals_byCode_withWhatEachCarries_PROTOCOL12c() throws {
        let moved = try refusal(#"{"error":"REVISION_MISMATCH","message":"m","revision":9}"#)
        XCTAssertEqual(moved.code, .revisionMismatch)
        XCTAssertEqual(moved.revision, 9)
        let invalid = try refusal(
            #"{"error":"DOCUMENT_INVALID","message":"m","problems":[{"rule":"D6","at":"ans/SECRET"},7]}"#
        )
        XCTAssertEqual(invalid.problems, [Violation(rule: "D6", at: "ans/SECRET")])
        let notReady = try refusal(
            #"""
            {"error":"NOT_PUBLISHABLE","message":"m","errors":[{"code":"SQUARE_EMPTY","squares":[2]},
            {"code":"CLUE_MISSING","entries":[{"dir":"down","row":0,"col":1}]},{"code":"DEGENERATE_GRID"}]}
            """#)
        XCTAssertEqual(notReady.errors.map(\.problem), [.squareEmpty, .clueMissing, nil])
        XCTAssertEqual(notReady.errors[0].squares, [2])
        XCTAssertEqual(notReady.errors[1].entries, [Place(dir: .down, row: 0, col: 1)])
        let full = try refusal(
            #"{"error":"LIMIT_REACHED","message":"m","limit":"puzzles","max":500}"#)
        XCTAssertEqual(full.limit, "puzzles")
        XCTAssertEqual(full.max, 500)
    }

    func test_aCodeOfAnotherSectionIsNotARefusalOfTheseRoutes() throws {
        for text in [#"{"error":"UNAUTHORIZED","message":"m"}"#, "{}", "[]"] {
            XCTAssertNil(StudioRefusal(json: try XCTUnwrap(JSONValue(text))), text)
        }
    }

    func test_everyCodeHasItsStatus_PROTOCOL12c() {
        let table = [
            "STUDIO_PUZZLE_NOT_FOUND": 404, "VERSION_NOT_FOUND": 404, "EDITION_NOT_FOUND": 404,
            "PUZZLE_EXISTS": 409, "PUZZLE_DELETED": 409, "VERSION_PUBLISHED": 409,
            "SCHEMA_TOO_OLD": 409, "REVISION_MISMATCH": 412, "DOCUMENT_TOO_LARGE": 413,
            "DOCUMENT_INVALID": 422, "SCHEMA_UNKNOWN": 422, "NOT_PUBLISHABLE": 422,
            "IDEMPOTENCY_KEY_REUSED": 422, "LIMIT_REACHED": 422, "PRECONDITION_REQUIRED": 428,
        ]
        let codes = StudioErrorCode.allCases.map { ($0.rawValue, $0.httpStatus) }
        XCTAssertEqual(Dictionary(uniqueKeysWithValues: codes), table)
    }

    func test_nothingOfAnAnswerOrARefusalIsPrinted_INVS11() throws {
        let row = Self.row.replacingOccurrences(of: "Second Breakfast", with: "SECRET")
        let list = try read(PuzzleList.self, #"{"puzzles": [\#(row)], "next": null}"#)
        let opened = try read(
            PuzzleOpened.self,
            #"{"id":"p","revision":3,"createdAt":"a","updatedAt":"b","document":{"meta":"SECRET"}}"#)
        let refused = try refusal(
            #"{"error":"DOCUMENT_INVALID","message":"m","problems":[{"rule":"D6","at":"ans/SECRET"}]}"#
        )
        for one in [list, opened, refused] as [Any] {
            var printed = "\(one) \(String(reflecting: one))"
            dump(one, to: &printed)
            XCTAssertFalse(printed.contains("SECRET"), printed)
        }
        XCTAssertTrue("\(refused)".contains("DOCUMENT_INVALID"), "the code is what a log may have")
    }
}
