import Foundation
import XCTest

// Show on a TV (Sources/CrossyUI/Screens) opens from the share menu while solving, so it sits on
// the solve path and, like a solve view, names no type the Room folder declares (PROTOCOL.md §9a).
// RoomFenceTests reads only CrossyUI's top level; this reads Screens/ the same way.

final class ScreensFenceTests: XCTestCase {
    private static let sources = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyUITests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .appendingPathComponent("Sources/CrossyUI", isDirectory: true)

    private static func swiftFiles(in folder: String) throws -> [URL] {
        try FileManager.default.contentsOfDirectory(
            at: sources.appendingPathComponent(folder), includingPropertiesForKeys: nil
        )
        .filter { $0.pathExtension == "swift" }
    }

    private static func matches(_ pattern: String, group: Int, in text: String) throws -> [String] {
        let regex = try NSRegularExpression(pattern: pattern)
        return regex.matches(in: text, range: NSRange(text.startIndex..., in: text)).compactMap {
            Range($0.range(at: group), in: text).map { String(text[$0]) }
        }
    }

    func test_noScreensFileNamesARoomType_PROTOCOL9a() throws {
        var roomTypes = Set<String>()
        for file in try Self.swiftFiles(in: "Room") {
            roomTypes.formUnion(
                try Self.matches(
                    #"(?m)^(?:public |private |fileprivate |internal |final |@MainActor |@Observable )*(?:struct|class|enum|protocol|actor|typealias)\s+([A-Za-z_][A-Za-z0-9_]*)"#,
                    group: 1, in: String(contentsOf: file, encoding: .utf8)))
        }
        XCTAssertFalse(roomTypes.isEmpty, "no Room types found")
        let screens = try Self.swiftFiles(in: "Screens")
        XCTAssertFalse(screens.isEmpty, "no Screens sources found")
        var found: [String] = []
        for file in screens {
            let words = try Self.matches(
                #"\b[A-Za-z_][A-Za-z0-9_]*\b"#, group: 0, in: String(contentsOf: file, encoding: .utf8))
            found += words.filter(roomTypes.contains).map { "\(file.lastPathComponent): \($0)" }
        }
        XCTAssertEqual(found, [], "Show on a TV is on the solve path; it names no Room/ type")
    }
}
