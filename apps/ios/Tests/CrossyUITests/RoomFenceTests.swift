import Foundation
import XCTest

// The room's replay stays out of the solve path (PROTOCOL.md §9a): the remote lives in
// Sources/CrossyUI/Room, every type it declares is named Room*, and only the endgame names one.
// No solve view (any CrossyUI source outside Room/ that is not an Endgame* file, SolveScreen
// among them) may name a type declared there. A source scan, the CopyRatchetTests pattern.
// Older room chrome (RoomBar, RoomChromeModel and the like) predates the folder and is not
// fenced; the fence is the folder's types.

final class RoomFenceTests: XCTestCase {
    private static let sources = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyUITests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .appendingPathComponent("Sources/CrossyUI", isDirectory: true)

    private static func swiftFiles(in folder: URL) throws -> [URL] {
        try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)
            .filter { $0.pathExtension == "swift" }
    }

    /// Every type, protocol and alias the Room folder declares at the top level (a nested type
    /// is named through its outer one).
    private static func roomTypes() throws -> Set<String> {
        let pattern = try NSRegularExpression(
            pattern: #"(?m)^(?:public |private |fileprivate |internal |final |@MainActor |@Observable )*(?:struct|class|enum|protocol|actor|typealias)\s+([A-Za-z_][A-Za-z0-9_]*)"#)
        var names = Set<String>()
        for file in try swiftFiles(in: sources.appendingPathComponent("Room")) {
            let text = try String(contentsOf: file, encoding: .utf8)
            for match in pattern.matches(in: text, range: NSRange(text.startIndex..., in: text)) {
                if let range = Range(match.range(at: 1), in: text) { names.insert(String(text[range])) }
            }
        }
        return names
    }

    func test_theRoomFoldersTypes_areNamedRoom() throws {
        let types = try Self.roomTypes()
        XCTAssertFalse(types.isEmpty, "no Room types found")
        for name in types {
            XCTAssertTrue(name.hasPrefix("Room"), "\(name) is declared in Room/ but not named Room*")
        }
    }

    func test_noSolveViewNamesARoomType_PROTOCOL9a() throws {
        let types = try Self.roomTypes()
        let solve = try Self.swiftFiles(in: Self.sources).filter {
            !$0.lastPathComponent.hasPrefix("Endgame")
        }
        XCTAssertTrue(
            solve.contains { $0.lastPathComponent == "SolveScreen.swift" }, "SolveScreen is fenced")
        let word = try NSRegularExpression(pattern: #"\b[A-Za-z_][A-Za-z0-9_]*\b"#)
        var found: [String] = []
        for file in solve {
            let text = try String(contentsOf: file, encoding: .utf8)
            for match in word.matches(in: text, range: NSRange(text.startIndex..., in: text)) {
                guard let range = Range(match.range, in: text) else { continue }
                let name = String(text[range])
                if types.contains(name) { found.append("\(file.lastPathComponent): \(name)") }
            }
        }
        XCTAssertEqual(found, [], "the remote is the endgame's; no solve view names a Room/ type")
    }
}
