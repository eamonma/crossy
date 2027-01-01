import Foundation
import XCTest

// CrossyStage is pure: it is told the time and draws nothing, so every platform that runs the same vectors has the
// same board. Package.swift fences its packages; this fences the system's frameworks, the clock and chance.
final class PurityTests: XCTestCase {
    private static let allowed: Set<String> = ["import Foundation", "import CrossyProtocol", "import CrossyBoards"]
    private static let never = ["Date(", "Date.now", "Clock", "random", "CACurrentMediaTime", "ProcessInfo"]

    func test_crossyStageImportsNoFrameworkOfTheSystem_andAsksForNoTime() throws {
        let sources = (0..<3).reduce(URL(fileURLWithPath: #filePath)) { url, _ in url.deletingLastPathComponent() }
            .appendingPathComponent("Sources/CrossyStage", isDirectory: true)
        let files = (FileManager.default.enumerator(at: sources, includingPropertiesForKeys: nil)?.allObjects ?? [])
            .compactMap { $0 as? URL }.filter { $0.pathExtension == "swift" }
        XCTAssertFalse(files.isEmpty)
        for file in files {
            for line in try String(contentsOf: file, encoding: .utf8).split(separator: "\n") {
                let line = line.trimmingCharacters(in: .whitespaces)
                if line.hasPrefix("//") { continue }
                if line.hasPrefix("import ") || line.hasPrefix("@") && line.contains(" import ") {
                    XCTAssert(Self.allowed.contains(line), "\(file.lastPathComponent): \(line)")
                }
                for word in Self.never { XCTAssertFalse(line.contains(word), "\(file.lastPathComponent): \(line)") }
            }
        }
    }
}
