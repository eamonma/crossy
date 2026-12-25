import CrossyProtocol
import Foundation
import XCTest

@testable import CrossySlop

// vectors/slop, read by path from this file (vectors/slop/README.md): what a screen draws for each answer,
// and what may be typed. The API and the maker own the rest of the family. An ask is given to the app's own
// reader, whole, so the wire twin is held to the same cases.

private enum SlopVectors {
    static let folder = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossySlopTests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // repo root
        .appendingPathComponent("vectors/slop", isDirectory: true)

    static func cases(_ file: String, _ list: String) throws -> [[String: Any]] {
        let read = try JSONSerialization.jsonObject(with: Data(contentsOf: folder.appendingPathComponent(file)))
        let object = try XCTUnwrap(read as? [String: Any], file)
        return try XCTUnwrap(object[list] as? [[String: Any]], "\(file): \(list)")
    }
}

final class SlopVectorTests: XCTestCase {
    /// A key absent from a `given` is null, false, 0 or an empty list (README.md).
    private static var nothing: [String: Any] { [
        "askId": "a1", "size": 9, "level": "medium", "askedAt": "2026-12-22T20:00:00.000Z",
        "usuallySeconds": NSNull(), "state": "queued", "why": NSNull(), "ahead": 0, "words": NSNull(),
        "wordsPrivate": false, "namesSomeone": false, "title": NSNull(), "idea": NSNull(), "turned": NSNull(),
        "tries": [Any](), "mask": NSNull(), "entries": NSNull(),
    ] }

    func test_theFamilyIsWhatThisReaderKnows() throws {
        let files = try FileManager.default.contentsOfDirectory(atPath: SlopVectors.folder.path)
        XCTAssertEqual(Set(files), ["README.md", "level.json", "wait.json", "words.json"])
    }

    func test_whatAScreenDraws_vectorsSlopWait() throws {
        let cases = try SlopVectors.cases("wait.json", "screen")
        XCTAssertGreaterThan(cases.count, 20)
        for one in cases {
            let name = try XCTUnwrap(one["name"] as? String)
            let given = try XCTUnwrap(one["given"] as? [String: Any], name)
            let then = try XCTUnwrap(one["then"] as? [String: Any], name)
            XCTAssertTrue(Set(given.keys).isSubset(of: ["ask", "gameId", "yours"]), name)
            XCTAssertTrue(Set(then.keys).isSubset(of: ["stage", "line", "may", "open"]), name)

            let body = Self.nothing.merging(try XCTUnwrap(given["ask"] as? [String: Any], name)) { $1 }
            let ask = try JSONDecoder().decode(SlopAsk.self, from: JSONSerialization.data(withJSONObject: body))
            let screen = WaitScreen(ask, gameId: given["gameId"] as? String, yours: given["yours"] as? Bool ?? false)

            XCTAssertEqual(screen.stage.rawValue, then["stage"] as? String, name)
            XCTAssertEqual(screen.line.rawValue, then["line"] as? String, name)
            XCTAssertEqual(screen.open, then["open"] as? String, name)
            XCTAssertEqual(Set(screen.may.map(\.rawValue)), Set(then["may"] as? [String] ?? []), name)
        }
    }

    func test_whatMayBeTyped_vectorsSlopWords() throws {
        let cases = try SlopVectors.cases("words.json", "asked")
        XCTAssertGreaterThan(cases.count, 15)
        for one in cases {
            let name = try XCTUnwrap(one["name"] as? String)
            let typed = try XCTUnwrap(one["given"] as? String, name)
            let then = try XCTUnwrap(one["then"] as? [String: String], name)
            switch AskedWords(typed) {
            case .words(let words):
                // Scalar for scalar: Swift's == takes two spellings of one character for the same.
                XCTAssertEqual(Array(words.unicodeScalars), then["words"].map { Array($0.unicodeScalars) }, name)
                XCTAssertEqual(AskedWords.count(typed), words.unicodeScalars.count, name)
            case .no(let no): XCTAssertEqual(no.rawValue, then["no"], name)
            }
        }
    }

    func test_oneOrTwoWordsAreVague() {
        XCTAssertTrue(AskedWords.isVague("cheese"))
        XCTAssertTrue(AskedWords.isVague(" shrimp  law "))
        XCTAssertFalse(AskedWords.isVague("a pigeon's five year plan"))
        XCTAssertFalse(AskedWords.isVague("ok"), "too short is said, and is not vague")
    }
}
