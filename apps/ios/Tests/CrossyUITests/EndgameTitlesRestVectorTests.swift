import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

// The shared ground for the animals at rest and the Marquee's order (ENDGAME.md 5.9):
// vectors/endgame/titles/rest-spots.json and marquee.json, written by the web's part of the same
// package. Until they are on this branch's main the cases skip; the rule is held meanwhile by
// EndgameAnimalsTests and EndgameMarqueeTests, ported by hand.

final class EndgameTitlesRestVectorTests: XCTestCase {
    private static let titles = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyUITests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // the checkout
        .appendingPathComponent("vectors/endgame/titles")

    private func cases(_ file: String) throws -> [[String: Any]] {
        let url = Self.titles.appendingPathComponent(file)
        guard FileManager.default.fileExists(atPath: url.path) else {
            throw XCTSkip("\(file) is not on this branch yet")
        }
        let json = try JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any]
        return try XCTUnwrap(json?["cases"] as? [[String: Any]])
    }

    func test_restSpots_asTheVectorsSay() throws {
        for c in try cases("rest-spots.json") {
            let name = c["name"] as? String ?? "?"
            let given = try XCTUnwrap(c["given"] as? [String: Any])
            let grid = try XCTUnwrap(given["grid"] as? [String])
            let cols = grid.first?.count ?? 0
            var blocks = Set<Int>()
            for (r, row) in grid.enumerated() {
                for (col, ch) in row.enumerated() where ch == "#" { blocks.insert(r * cols + col) }
            }
            let titles = try XCTUnwrap(given["titles"] as? [[String: Any]])
            let deeds: [[Int]?] = titles.map { t in
                EndgameAnimals.kinds[t["kind"] as? String ?? ""] == nil ? nil : (t["cells"] as? [Int] ?? [])
            }
            let want: [EndgameAnimals.Spot?] = try XCTUnwrap(c["then"] as? [Any]).map { spot in
                guard let spot = spot as? [String: Int] else { return nil }
                if let b = spot["block"] { return .block(b) }
                return spot["shelf"].map { .shelf($0) }
            }
            XCTAssertEqual(
                EndgameAnimals.rest(deeds: deeds, cols: cols, rows: grid.count, blocks: blocks), want, name)
        }
    }

    func test_theMarqueesOrder_asTheVectorsSay() throws {
        for c in try cases("marquee.json") {
            let name = c["name"] as? String ?? "?"
            let reveal = try XCTUnwrap((c["given"] as? [String: Any])?["reveal"] as? [[String: Any]])
            let then = try XCTUnwrap(c["then"] as? [String: Any])
            let order = EndgameAnimals.marquee(count: reveal.count)
            XCTAssertEqual(order, then["order"] as? [Int], name)
            XCTAssertEqual(
                order.map { reveal[$0]["userIds"] as? [String] ?? [] }, then["who"] as? [[String]], name)
            let phone = EndgameAnimals.marqueeOnPhone(count: reveal.count)
            XCTAssertEqual(phone.lead, then["lead"] as? Int, name)
            XCTAssertEqual(phone.more.count, then["more"] as? Int, name)
        }
    }
}
