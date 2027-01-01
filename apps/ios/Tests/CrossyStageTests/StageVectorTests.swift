import CrossyBoards
import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyStage

// Every case of vectors/stage, by path from this file, read as its README says.

final class StageVectorTests: XCTestCase {
    private struct Case {
        let name: String
        let given: SentJSON
        let then: SentJSON
    }

    /// `count` is pinned, so that none is passed over without a word.
    private func cases(_ file: String, _ count: Int, line: UInt = #line) throws -> [Case] {
        let folder = (0..<5).reduce(URL(fileURLWithPath: #filePath)) { url, _ in url.deletingLastPathComponent() }
        let data = try Data(contentsOf: folder.appendingPathComponent("vectors/stage/\(file).json"))
        let cases = try XCTUnwrap(SentJSON(data)?.list).map {
            Case(
                name: "\(file), \(try XCTUnwrap($0["name"]?.text))", given: try XCTUnwrap($0["given"]),
                then: try XCTUnwrap($0["then"]))
        }
        XCTAssertEqual(cases.count, count, file, line: line)
        XCTAssertEqual(Set(cases.map(\.name)).count, count, file, line: line)
        return cases
    }

    func test_whatIsLeftOfAShow_PROTOCOL12() throws {
        for one in try cases("reading", 21) {
            let show = StageReading.show(one.given)
            // The whole of what is left, so nothing more either way.
            XCTAssertEqual(show?.json ?? .null, one.then, one.name)
            XCTAssertEqual(StageReading.show(show?.json), show, "\(one.name), read again")
        }
    }

    func test_whereEverythingIsAtAMillisecond_PROTOCOL12() throws {
        for one in try cases("scenes", 36) {
            let show = try XCTUnwrap(StageReading.show(one.given["show"]), one.name)
            let rows = try XCTUnwrap(one.given["rows"]?.list).compactMap(\.text)
            XCTAssertEqual(show.length, one.then["length"]?.number, one.name)
            XCTAssertEqual(show.stillMs, one.then["still"]?.number, one.name)
            let stage = Stage(show, rows: rows)
            for said in try XCTUnwrap(one.then["at"]?.list) {
                let ms = try XCTUnwrap(said["ms"]?.number)
                guard case .object(var wanted) = said else { return XCTFail(one.name) }
                wanted["ms"] = nil
                let wrong = unlike(stage.scene(at: ms).json, .object(wanted))
                XCTAssert(wrong.isEmpty, "\(one.name), at \(ms) ms: \(wrong.prefix(5).joined(separator: "; "))")
            }
        }
    }

    func test_whatIsHeard_PROTOCOL12() throws {
        for one in try cases("sounds", 2) {
            let show = try XCTUnwrap(StageReading.show(one.given), one.name)
            let heard = show.sounds.map {
                Written.object([
                    ("at", .number($0.at)), ("sound", .string($0.sound?.rawValue ?? "home")),
                    ("note", $0.note.map { .number(Double($0)) }),
                ])
            }
            let wrong = unlike(.array(heard), one.then)
            XCTAssert(wrong.isEmpty, "\(one.name): \(wrong.joined(separator: "; "))")
        }
    }

    /// An object constrains what it lists, null is also what is not there, and numbers are near enough.
    private func unlike(_ actual: SentJSON?, _ wanted: SentJSON, at: String = "it") -> [String] {
        switch (actual, wanted) {
        case (nil, .null), (.null, .null): return []
        case (.number(let a)?, .number(let b)): return abs(a - b) <= 0.001 + 1e-9 ? [] : ["\(at): \(a), not \(b)"]
        case (.array(let a)?, .array(let b)):
            guard a.count == b.count else { return ["\(at): \(a), not \(b)"] }
            return zip(a, b).enumerated().flatMap { i, pair in unlike(pair.0, pair.1, at: "\(at)[\(i)]") }
        case (.object(let a)?, .object(let b)):
            return b.sorted { $0.key < $1.key }.flatMap { unlike(a[$0.key], $0.value, at: "\(at).\($0.key)") }
        default: return actual == wanted ? [] : ["\(at): \(String(describing: actual)), not \(wanted)"]
        }
    }
}

// MARK: - A scene by who is in it, as a case asks for it

extension StagePose {
    fileprivate var json: SentJSON {
        Written.object([("x", .number(x)), ("y", .number(y)), ("turn", .number(turn)), ("size", .number(size))])
    }
}
extension StagePainted {
    fileprivate var json: SentJSON {
        var said: [(String, SentJSON?)] = [("n", .number(Double(n))), ("at", at.json), ("see", .number(see))]
        switch what {
        case .letter(let letter, let ink, let paper):
            said += [
                ("letter", .string(letter)),
                ("ink", Written.object([
                    ("day", ink.day.map { .string($0) }), ("night", ink.night.map { .string($0) }),
                ])),
                ("paper", paper.map {
                    Written.object([
                        ("color", .string($0.color)), ("face", .string($0.face.rawValue)),
                        ("corners", .array($0.corners.map(\.json))),
                    ])
                }),
            ]
        case .square(let color, let round, let eyes):
            said += [
                ("color", color.map { .string($0) }), ("round", .number(round)),
                ("eyes", eyes.map {
                    Written.object([("open", .number($0.open)), ("wide", .number($0.wide)), ("look", $0.look.json)])
                }),
            ]
        case .prop(let shapes):
            said.append(("shapes", .array(shapes.map {
                Written.object([
                    ("path", .string($0.path)), ("color", .string($0.color)), ("line", $0.line.map { .number($0) }),
                ])
            })))
        case .dark(let torch):
            said.append(("torch", torch.map {
                Written.object([("x", .number($0.at.x)), ("y", .number($0.at.y)), ("wide", .number($0.wide))])
            }))
        }
        return Written.object(said)
    }
    fileprivate var name: String {
        switch what {
        case .letter: "letter \(n)"
        case .square: "square \(n)"
        case .prop: "prop \(n)"
        case .dark: "dark"
        }
    }
}
extension StageScene {
    fileprivate var json: SentJSON {
        func of(_ kind: String) -> SentJSON {
            .object(
                painted.filter { $0.name.hasPrefix(kind) }.reduce(into: [:]) { $0["\($1.n)"] = $1.json })
        }
        return Written.object([
            ("board", board.json), ("cells", .object(cells.reduce(into: [:]) { $0["\($1.n)"] = .string($1.color) })),
            ("letters", of("letter")), ("squares", of("square")), ("props", of("prop")),
            ("dark", painted.first { $0.name == "dark" }?.json), ("over", .array(painted.map { .string($0.name) })),
        ])
    }
}
