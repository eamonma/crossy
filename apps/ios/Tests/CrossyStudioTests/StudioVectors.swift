import Foundation
import XCTest

@testable import CrossyStudio

// Reading vectors/studio (its README), by path from this file, with the module's own JSON.

struct VectorError: Error, CustomStringConvertible {
    let description: String
}

struct VectorCase {
    let name: String
    let json: JSONObject

    var given: JSONObject { json.object("given") }
    var then: JSONValue { json["then"] ?? .null }

    /// The document its `given` draws, opened, and so sound.
    func document(file: StaticString = #filePath, line: UInt = #line) throws -> StudioDocument {
        try open(draw(given), "\(name): given is a sound document", file: file, line: line)
    }
}

enum StudioVectors {
    static let folder = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyStudioTests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // repo root
        .appendingPathComponent("vectors/studio", isDirectory: true)

    /// Runs `body` on every case of a file. The count is written beside each call, so a case that is
    /// added, lost or not read fails, and each case has only the keys its reader knows.
    static func each(
        _ name: String, count: Int, keys: Set<String>, file: StaticString = #filePath,
        line: UInt = #line, _ body: (VectorCase) throws -> Void
    ) throws {
        let data = try Data(contentsOf: folder.appendingPathComponent(name))
        guard case .array(let cases)? = JSONValue(parsing: data) else {
            throw VectorError(description: "\(name) is not a list")
        }
        XCTAssertEqual(cases.count, count, name, file: file, line: line)
        var names: Set<String> = []
        for one in cases {
            guard let json = one.object, let title = json.string("name") else {
                throw VectorError(description: "\(name): a case has no name")
            }
            XCTAssertTrue(names.insert(title).inserted, title, file: file, line: line)
            let unknown = Set(json.keys).subtracting(keys)
            XCTAssertEqual(unknown, [], title, file: file, line: line)
            try body(VectorCase(name: title, json: json))
        }
    }
}

/// A document as vectors/studio/README.md draws one.
func draw(_ drawn: JSONObject) -> JSONValue {
    let rows = drawn.list("grid").compactMap(\.string)
    let extra = drawn.object("squares")
    var squares: [JSONValue] = []
    for c in rows.joined() {
        var square: JSONObject
        switch c {
        case "#": square = Square(.block).json
        case "_": square = Square(.void).json
        case ".": square = Square(.open).json
        default: square = JSONObject([("kind", .string("open")), ("fill", .string(String(c)))])
        }
        for (key, value) in extra.object(String(squares.count)).fields { square[key] = value }
        squares.append(.object(square))
    }
    func with(_ key: String, _ defaults: String) -> JSONValue {
        var object = JSONValue(defaults)?.object ?? JSONObject()
        for (field, value) in drawn.object(key).fields { object[field] = value }
        return .object(object)
    }
    var document = JSONObject([
        ("schemaVersion", .number(StudioDocument.schemaVersion)), ("type", .string("crossword")),
        (
            "rules",
            with(
                "rules",
                #"""
                {"preset":"custom","symmetry":"none","minEntryLength":2,"uncheckedAllowed":true,
                "connected":false,"maxWordCount":null,"enumerations":false}
                """#)
        ),
        (
            "grid",
            .object([
                ("rows", .number(rows.count)), ("cols", .number(rows.first?.count ?? 0)),
                ("squares", .array(squares)),
            ])
        ),
        ("answers", .object(drawn.object("answers"))),
        ("meta", with("meta", #"{"title":"","byline":""}"#)),
        (
            "autofill",
            with("autofill", #"{"wordLists":[],"minScore":50,"excluded":[],"runs":{}}"#)
        ),
    ])
    document["notes"] = drawn["notes"]
    return .object(document)
}

func draw(_ json: String) -> JSONValue {
    draw(JSONValue(json)?.object ?? JSONObject())
}

func open(
    _ json: JSONValue, _ message: String = "", file: StaticString = #filePath, line: UInt = #line
) throws -> StudioDocument {
    do {
        return try StudioDocument.open(json)
    } catch {
        let broken = validate(json).map { "\($0.rule) \($0.at)" }
        throw VectorError(description: "\(message): \(broken)")
    }
}

/// JSON compared as JSON, and shown when it differs: tests may print what the app may not.
func assertJSON(
    _ actual: JSONValue?, _ expected: JSONValue?, _ message: String,
    file: StaticString = #filePath, line: UInt = #line
) {
    guard actual != expected else { return }
    XCTFail(
        "\(message)\n  expected \(expected?.text ?? "nothing")\n  got      \(actual?.text ?? "nothing")",
        file: file, line: line)
}

/// The assertion rule: an expected object constrains the fields it lists, a list is exact.
func assertMatch(
    _ actual: JSONValue?, _ expected: JSONValue, _ path: String, file: StaticString = #filePath,
    line: UInt = #line
) {
    switch (expected, actual) {
    case (.object(let wanted), .object(let got)?):
        for (key, value) in wanted.fields {
            assertMatch(got[key], value, "\(path).\(key)", file: file, line: line)
        }
    case (.array(let wanted), .array(let got)?) where wanted.count == got.count:
        for (i, value) in wanted.enumerated() {
            assertMatch(got[i], value, "\(path)[\(i)]", file: file, line: line)
        }
    default: assertJSON(actual, expected, path, file: file, line: line)
    }
}
