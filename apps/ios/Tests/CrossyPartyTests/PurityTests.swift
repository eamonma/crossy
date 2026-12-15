import Foundation
import XCTest

// CrossyParty is a pure fold: no IO, clock, randomness, UI or networking. Package.swift fences
// its package dependencies (CrossyProtocol, for the wire shapes the fold speaks); this fences the
// system frameworks a source file could still import, so SwiftUI, UIKit or Network in the fold is
// a test failure, not a review catch.
final class PurityTests: XCTestCase {
    private static let sources: URL = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyPartyTests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .appendingPathComponent("Sources/CrossyParty", isDirectory: true)

    private static let allowed: Set<String> = ["import Foundation", "import CrossyProtocol"]

    func test_crossyParty_importsFoundationAndTheWireAtMost() throws {
        let files = try FileManager.default.contentsOfDirectory(
            at: Self.sources, includingPropertiesForKeys: nil
        ).filter { $0.pathExtension == "swift" }
        XCTAssertFalse(files.isEmpty, "no CrossyParty sources found at \(Self.sources.path)")
        for file in files {
            let text = try String(contentsOf: file, encoding: .utf8)
            for line in text.split(separator: "\n") {
                let trimmed = line.trimmingCharacters(in: .whitespaces)
                let isImport =
                    trimmed.hasPrefix("import ")
                    || (trimmed.hasPrefix("@") && trimmed.contains(" import "))
                guard isImport else { continue }
                XCTAssertTrue(
                    Self.allowed.contains(trimmed),
                    "\(file.lastPathComponent): CrossyParty imports Foundation and CrossyProtocol at most, found \(trimmed)")
            }
        }
    }
}
