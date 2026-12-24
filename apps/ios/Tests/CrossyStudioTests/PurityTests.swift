import Foundation
import XCTest

// CrossyStudio is pure (INV-9's rule, kept here too): no IO, clock, randomness or identity. Ids and
// times arrive as data. Package.swift fences its package dependencies; this fences the system ones, so
// Foundation, with its clock and its locales, is a test failure and not a review catch.
final class PurityTests: XCTestCase {
    private static let sources: URL = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyStudioTests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .appendingPathComponent("Sources/CrossyStudio", isDirectory: true)

    private static let allowed: Set<String> = ["import CrossyEngine"]

    func test_crossyStudio_importsTheEngineAtMost_INV9() throws {
        let files = try FileManager.default.contentsOfDirectory(
            at: Self.sources, includingPropertiesForKeys: nil
        ).filter { $0.pathExtension == "swift" }
        XCTAssertFalse(files.isEmpty, "no CrossyStudio sources found at \(Self.sources.path)")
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
                    "\(file.lastPathComponent): CrossyStudio imports CrossyEngine at most, found \(trimmed)")
            }
        }
    }
}
