import CrossyParty
import CrossyProtocol
import Foundation
import XCTest

// The Swift reader for vectors/party/follow.json (its README, "The follower"): every case folds
// its inputs through the real `follow`, step by step, from `given.state` with `given.config`, and
// each step's effects, in order, and the final state must be the vector's. Both are compared as
// JSON, so a field the fold adds, drops or renames fails the case (every field is asserted).
//
// The reader is strict: an object with a key it does not know, or without one it needs, is a
// read error naming the case, so a vector the reader half-understands cannot pass.

final class FollowVectorTests: XCTestCase {
    private static let vector: URL = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyPartyTests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // repo root
        .appendingPathComponent("vectors/party/follow.json")

    /// The cases in follow.json when this reader was written. A load that finds none, or loses
    /// some, fails here before the fold is ever asked.
    private static let expectedCaseCount = 69

    struct Case {
        let name: String
        let config: FollowConfig
        let state: FollowState
        let when: [FollowInput]
        let steps: [Any]
        let finalState: Any
        let givenState: Any
    }

    static func cases() throws -> [Case] {
        let data = try Data(contentsOf: vector)
        guard let raw = try JSONSerialization.jsonObject(with: data) as? [Any] else {
            throw FollowRead.error("follow.json is not an array of cases")
        }
        // Not ported yet: the shown word's cases, skipped by their name (vectors/party/README.md).
        return try raw.filter { (($0 as? [String: Any])?["name"] as? String)?.hasPrefix("follow: show a word: ") != true }.map { entry in
            let c = try FollowRead.object(entry, ["name", "intent", "given", "when", "then"], "a case")
            guard let name = c["name"] as? String else { throw FollowRead.error("a case has no name") }
            let given = try FollowRead.object(c["given"] as Any, ["config", "state"], name)
            let then = try FollowRead.object(c["then"] as Any, ["steps", "state"], name)
            guard let when = c["when"] as? [Any], let steps = then["steps"] as? [Any] else {
                throw FollowRead.error("\(name): when and then.steps must be arrays")
            }
            return Case(
                name: name,
                config: try FollowRead.config(given["config"] as Any, name),
                state: try FollowRead.state(given["state"] as Any, name),
                when: try when.map { try FollowRead.input($0, name) },
                steps: steps, finalState: then["state"] as Any, givenState: given["state"] as Any)
        }
    }

    // A silently empty or truncated load must not pass the fold test below.
    func test_followVector_hasEveryCase() throws {
        let cases = try Self.cases()
        XCTAssertEqual(cases.count, Self.expectedCaseCount)
        XCTAssertEqual(Set(cases.map(\.name)).count, cases.count, "case names must be unique")
        for c in cases {
            XCTAssertTrue(c.name.hasPrefix("follow: "), "\(c.name): a follow.json name starts follow:")
        }
    }

    // The reader holds every field of a state: what it reads, written back, is the vector's.
    func test_followVector_readerRoundTripsEveryGivenState() throws {
        for c in try Self.cases() {
            assertJSON(FollowWrite.state(c.state), c.givenState, "\(c.name): given.state")
        }
    }

    // PROTOCOL.md §9a, "What a client may assume": every case of vectors/party/follow.json.
    func test_followVector_everyCase_effectsAndFinalStateAreTheVectors() throws {
        for c in try Self.cases() {
            XCTAssertEqual(
                c.steps.count, c.when.count, "\(c.name): then.steps needs one entry per input")
            var state = c.state
            for (index, input) in c.when.enumerated() {
                let result = follow(c.config, state, input)
                state = result.state
                guard index < c.steps.count,
                    let step = c.steps[index] as? [String: Any],
                    Set(step.keys) == ["effects"]
                else {
                    XCTFail("\(c.name): step \(index) is not { effects }")
                    continue
                }
                assertJSON(
                    result.effects.map(FollowWrite.effect), step["effects"] as Any,
                    "\(c.name): step \(index) effects")
            }
            assertJSON(FollowWrite.state(state), c.finalState, "\(c.name): final state")
        }
    }

    private func assertJSON(
        _ actual: Any, _ expected: Any, _ message: String,
        file: StaticString = #filePath, line: UInt = #line
    ) {
        guard (actual as AnyObject).isEqual(expected as AnyObject) else {
            XCTFail(
                "\(message)\n  expected: \(Self.render(expected))\n  actual:   \(Self.render(actual))",
                file: file, line: line)
            return
        }
    }

    private static func render(_ value: Any) -> String {
        guard JSONSerialization.isValidJSONObject([value]),
            let data = try? JSONSerialization.data(
                withJSONObject: [value], options: [.sortedKeys, .fragmentsAllowed]),
            let text = String(data: data, encoding: .utf8)
        else { return String(describing: value) }
        return String(text.dropFirst().dropLast())
    }
}
