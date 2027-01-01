import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyBoards

// Reading vectors/boards, by path from this file, and what its README says of how a case is read.

enum BoardVectors {
    static let folder = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyBoardsTests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // repo root
        .appendingPathComponent("vectors/boards", isDirectory: true)

    struct Case {
        let name: String
        /// The whole case, for what stands beside `given` and `then`.
        let all: SentJSON
        let given: SentJSON
        let then: SentJSON
    }

    /// Every case of a file. `count` is pinned, so that none is passed over without a word.
    static func cases(_ file: String, _ count: Int, line: UInt = #line) throws -> [Case] {
        let data = try Data(contentsOf: folder.appendingPathComponent("\(file).json"))
        let cases = try XCTUnwrap(SentJSON(data)?.list).map { one in
            Case(
                name: "\(file), \(try XCTUnwrap(one["name"]?.text))", all: one, given: try XCTUnwrap(one["given"]),
                then: try XCTUnwrap(one["then"]))
        }
        XCTAssertEqual(cases.count, count, file, line: line)
        XCTAssertEqual(Set(cases.map(\.name)).count, count, file, line: line)
        return cases
    }
}

private func numbers(_ path: String) -> [Double] {
    (BoardPath.words(of: path) ?? []).flatMap(\.numbers)
}

/// What is wrong, or nothing: an object constrains what it lists, null is also what is not there, and numbers are near
/// enough. A color's parts agree within 1, and a path's numbers within 0.1.
func unlike(_ actual: SentJSON?, _ wanted: SentJSON, near: Double = 0.001, at: String = "it") -> [String] {
    func isNear(_ a: Double, _ b: Double, _ by: Double) -> Bool { abs(a - b) <= by + 1e-9 }
    switch (actual, wanted) {
    case (nil, .null), (.null, .null): return []
    case (.number(let a)?, .number(let b)): return isNear(a, b, near) ? [] : ["\(at): \(a), not \(b)"]
    case (.string(let a)?, .string(let b)):
        if BoardReading.isColor(a), BoardReading.isColor(b) {
            let isLike = zip(channels(of: a), channels(of: b)).allSatisfy { abs($0 - $1) <= 1 }
            return isLike ? [] : ["\(at): \(a), not \(b)"]
        }
        if b.first == "M", !numbers(b).isEmpty {
            let (is_, want) = (numbers(a), numbers(b))
            let isLike =
                a.filter(\.isLetter) == b.filter(\.isLetter) && is_.count == want.count
                && zip(is_, want).allSatisfy { isNear($0, $1, 0.1) }
            return isLike ? [] : ["\(at): \(a), not \(b)"]
        }
        return a == b ? [] : ["\(at): \(a), not \(b)"]
    case (.array(let a)?, .array(let b)):
        guard a.count == b.count else { return ["\(at): \(a.count) of them, not \(b.count)"] }
        return zip(a, b).enumerated().flatMap { i, pair in unlike(pair.0, pair.1, near: near, at: "\(at)[\(i)]") }
    case (.object(let a)?, .object(let b)):
        return b.sorted { $0.key < $1.key }.flatMap { unlike(a[$0.key], $0.value, near: near, at: "\(at).\($0.key)") }
    default: return actual == wanted ? [] : ["\(at): \(String(describing: actual)), not \(wanted)"]
    }
}

func assertLike(
    _ actual: SentJSON?, _ wanted: SentJSON, near: Double = 0.001, _ name: String, file: StaticString = #filePath,
    line: UInt = #line
) {
    let wrong = unlike(actual, wanted, near: near)
    XCTAssert(wrong.isEmpty, "\(name): \(wrong.prefix(5).joined(separator: "; "))", file: file, line: line)
}

// MARK: - What was worked out, as a case has it

private func number(_ value: Double) -> SentJSON { .number(value) }

extension ThingAt {
    var json: SentJSON {
        Written.object([
            ("id", .string(id)), ("shown", number(shown)), ("way", .string(way.rawValue)), ("state", number(state)),
            ("strength", number(strength)), ("colors", colors?.json), ("frame", frame.json),
        ])
    }
}
extension BoardMoment {
    var json: SentJSON {
        func squares(_ all: [SquareAt]) -> SentJSON { .array(all.map { Written.list([Double($0.cell), $0.p]) }) }
        return Written.object([
            ("k", number(Double(k))), ("things", .array(things.map(\.json))), ("dark", number(dark)),
            ("gone", squares(gone)), ("lit", squares(lit)),
        ])
    }
}
extension BoardOn {
    var json: SentJSON {
        let all = zip(things, alts).map { thing, alt -> SentJSON in
            guard case .object(var said) = thing.json else { return .null }
            said["alt"] = alt.map { .string($0) } ?? .null
            return .object(said)
        }
        return Written.object([
            ("things", .array(all)), ("dark", number(dark)), ("gone", Written.list(gone.map(Double.init))),
            ("lit", Written.list(lit.map(Double.init))), ("line", line.map { .string($0) }),
        ])
    }
}
extension BoardShape {
    var json: SentJSON {
        func list(_ m: BoardMatrix) -> SentJSON { Written.list([m.a, m.b, m.c, m.d, m.e, m.f]) }
        let drawn: [(String, SentJSON?)] =
            switch ink {
            case .path(let path): [("path", number(Double(path)))]
            case .line(let path, let width, let cut):
                [("path", number(Double(path))), ("line", number(width)), ("cut", cut ? .bool(true) : nil)]
            case .glow(let far): [("glow", number(far))]
            }
        return Written.object(
            drawn + [
                ("m", list(m)), ("color", .string(color)), ("see", number(see)),
                (
                    "inside",
                    .array(inside.map { Written.object([("path", number(Double($0.path))), ("m", list($0.m))]) })
                ),
            ])
    }
}
