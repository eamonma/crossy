import Foundation
import XCTest

@testable import CrossyUI

// The iOS reader of a TV's code, held to the code cases of vectors/party/seat.json (PROTOCOL.md
// §12b "Reading a code"): every reader of a code, the API and each client before it sends, applies
// the one rule. Casing is ASCII only (INV-1): a long s or a fullwidth letter never reads as a code.

final class ScreenCodeVectorTests: XCTestCase {
    private static let vector: URL = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyUITests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // repo root
        .appendingPathComponent("vectors/party/seat.json")

    struct Case {
        let name: String
        let input: String
        /// The canonical code, or nil where the vector says the input is no code.
        let code: String?
    }

    static func cases() throws -> [Case] {
        let data = try Data(contentsOf: vector)
        let raw = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [[String: Any]])
        return try raw.compactMap { entry in
            guard let when = entry["when"] as? [String: Any], let input = when["code"] as? String
            else { return nil }
            let name = try XCTUnwrap(entry["name"] as? String)
            let then = try XCTUnwrap(entry["then"] as? [String: Any], name)
            if then["invalid"] as? Bool == true { return Case(name: name, input: input, code: nil) }
            return Case(name: name, input: input, code: try XCTUnwrap(then["code"] as? String, name))
        }
    }

    func test_INV1_theVectorsCodeCasesLoad() throws {
        // A load that comes back empty would pass every case below vacuously.
        XCTAssertEqual(try Self.cases().count, 17)
    }

    func test_INV1_everyCodeCaseReadsAsTheVectorSays() throws {
        for c in try Self.cases() {
            XCTAssertEqual(ScreenCode.read(c.input), c.code, c.name)
        }
    }

    func test_aCarriageReturnLineFeedPairIsRemovedLikeEachAlone() {
        // Swift folds "\r\n" into one Character; the rule removes code points, so it reads.
        XCTAssertEqual(ScreenCode.read("ABC\r\n347"), "ABC347")
    }

    func test_aLinkWithAnEmptyTVSegmentIsNotACode() {
        XCTAssertNil(ScreenCode.read("https://crossy.ing/tv/"))
        XCTAssertNil(ScreenCode.read("HTTPS://crossy.ing"))
    }

    func test_anUppercaseSchemeIsStillALink() {
        XCTAssertEqual(ScreenCode.read("HTTPS://crossy.ing/tv/abc347"), "ABC347")
    }
}
