import Foundation
import XCTest

@testable import CrossyHand

/// Every case of vectors/hand. They outrank what is here (CLAUDE.md).
final class HandVectorTests: XCTestCase {
    private static let root = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyHandTests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // repo root
    private static let folder = root.appendingPathComponent("vectors/hand", isDirectory: true)

    private func read<File: Decodable>(_ file: String) throws -> File {
        try JSONDecoder().decode(File.self, from: Data(contentsOf: Self.folder.appendingPathComponent(file)))
    }

    private func bytes(_ hex: String) -> [UInt8] {
        let digits = hex.compactMap { $0.hexDigitValue.map(UInt8.init) }
        return stride(from: 0, to: digits.count, by: 2).map { digits[$0] << 4 | digits[$0 + 1] }
    }

    private func hand(_ lines: [[[Double]]]) -> Hand {
        Hand(lines: lines.map { $0.map { HandPoint(x: $0[0], y: $0[1], width: $0[2], time: $0[3]) } })
    }

    func testThereIsNoFileThatIsNotRead() throws {
        XCTAssertEqual(
            try FileManager.default.contentsOfDirectory(atPath: Self.folder.path).filter { !$0.hasPrefix(".") }.sorted(),
            ["README.md", "outline.json", "read.json", "refused.json", "write.json"])
    }

    func testRead() throws {
        struct Case: Decodable {
            let name: String
            let bytes: String
            let text: String
            let lines: [[[Double]]]
        }
        let cases: [Case] = try read("read.json")
        for one in cases {
            let wanted = hand(one.lines)
            XCTAssertEqual(Hand.read(bytes(one.bytes)), .hand(wanted), one.name)
            XCTAssertEqual(Hand.read(text: one.text), .hand(wanted), one.name)
            XCTAssertEqual(wanted.bytes, bytes(one.bytes), one.name)
            XCTAssertEqual(wanted.text, one.text, one.name)
            XCTAssertEqual(wanted.seconds, one.lines.last?.last?[3], one.name)
        }
        XCTAssertEqual(cases.map { $0.bytes.count / 2 }.max(), Hand.longestBytes)
        XCTAssertEqual(cases.map(\.text.count).max(), Hand.longestText)
    }

    func testWrite() throws {
        struct Case: Decodable {
            let name: String
            let lines: [[[Double]]]
            let bytes: String?
        }
        for one in try read("write.json") as [Case] {
            XCTAssertEqual(hand(one.lines).bytes, one.bytes.map(bytes), one.name)
            if one.bytes == nil { XCTAssertNil(hand(one.lines).text, one.name) }
        }
    }

    func testANumberThatIsNoneIsTheLeastThereIs() {
        XCTAssertEqual(hand([[[.nan, .nan, .nan, .nan]]]).bytes, bytes("01010100000000"))
    }

    func testRefused() throws {
        struct Case: Decodable {
            let name: String
            let bytes: String?
            let text: String?
            let why: String
        }
        for one in try read("refused.json") as [Case] {
            let why = try XCTUnwrap(HandRefusal(rawValue: one.why), one.name)
            let got = try one.bytes.map { Hand.read(bytes($0)) } ?? Hand.read(text: XCTUnwrap(one.text, one.name))
            XCTAssertEqual(got, .refused(why), one.name)
        }
    }

    func testOutline() throws {
        struct Part: Decodable {
            let round: [Double]?
            let ribbon: [Double]?
            var numbers: [Double] { round ?? ribbon ?? [] }
            var shape: String { round == nil ? "ribbon of \(numbers.count)" : "round" }
        }
        struct Shown: Decodable {
            let until: Double?
            let least: Double
            let parts: [Part]
        }
        struct Case: Decodable {
            let name: String
            let text: String
            let shown: [Shown]
        }
        struct File: Decodable {
            let within: Double
            let hands: [Case]
        }
        let file: File = try read("outline.json")
        for one in file.hands {
            guard case .hand(let hand) = Hand.read(text: one.text) else { return XCTFail(one.name) }
            for shown in one.shown {
                let what = "\(one.name), until \(shown.until ?? .infinity)"
                let drawn = hand.outline(until: shown.until ?? .infinity, least: shown.least).map { part in
                    switch part {
                    case .round(let at, let radius): Part(round: [at.x, at.y, radius], ribbon: nil)
                    case .ribbon(let places): Part(round: nil, ribbon: places.flatMap { [$0.x, $0.y] })
                    }
                }
                XCTAssertEqual(drawn.map(\.shape), shown.parts.map(\.shape), what)
                let far = zip(drawn.flatMap(\.numbers), shown.parts.flatMap(\.numbers)).map { abs($0 - $1) }
                XCTAssertLessThanOrEqual(far.max() ?? 0, file.within, what)
            }
        }
    }

    /// Pure by having nothing to reach for: no file of the target imports anything.
    func testItImportsNothing() throws {
        let sources = Self.root.appendingPathComponent("apps/ios/Sources/CrossyHand", isDirectory: true)
        let files = try XCTUnwrap(FileManager.default.enumerator(at: sources, includingPropertiesForKeys: nil))
            .compactMap { $0 as? URL }.filter { $0.pathExtension == "swift" }
        XCTAssertEqual(files.count, 5)
        for file in files {
            let lines = try String(contentsOf: file, encoding: .utf8).split(separator: "\n")
            XCTAssertFalse(lines.contains { $0.hasPrefix("import ") || $0.contains(" import ") }, file.lastPathComponent)
        }
    }
}
