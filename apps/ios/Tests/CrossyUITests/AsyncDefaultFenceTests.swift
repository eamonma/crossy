import Foundation
import XCTest

// No parameter that takes an async function has a default but nil. Swift writes a default out again in each
// module that leaves the argument off, and in a debug build the copies do not agree on how much room the function
// needs (swiftlang/swift#92017). The linker of a package's tests may then keep one module's function beside
// another's smaller size, and the function writes past its room: "freed pointer was not the last allocation", at
// whichever wait comes back next. With nil for the default and the function in the body, there is one copy.
// A source scan, line by line, the CopyRatchetTests pattern.

final class AsyncDefaultFenceTests: XCTestCase {
    private static let sources = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyUITests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .appendingPathComponent("Sources", isDirectory: true)

    private static func defaults(in text: String) throws -> [Int] {
        let pattern = try NSRegularExpression(
            pattern: #"\basync\b(?:\s+throws(?:\([^)]*\))?)?\s*->[^={}]*=(?!=)(?!\s*nil\b)"#)
        return text.components(separatedBy: "\n").enumerated().compactMap { index, line in
            let line = line.components(separatedBy: "//")[0]
            // A stored function is written once, where it is.
            if line.range(of: #"^\s*(?:@?\w+(?:\(\w+\))?\s+)*(?:let|var)\s"#, options: .regularExpression) != nil { return nil }
            return pattern.firstMatch(in: line, range: NSRange(line.startIndex..., in: line)) == nil ? nil : index + 1
        }
    }

    func test_theScan_knowsADefaultFromWhatIsNotOne() throws {
        let text = """
            sleep: @escaping (Duration) async throws -> Void = { try await Task.sleep(for: $0) },
            start: @escaping (Card) async -> Result<String, Failure> = { _ in
            port: any Port, sleep: @escaping (Duration) async throws -> Void = Model.pause,
            sleep: (@MainActor (Duration) async throws -> Void)? = nil,
            @ObservationIgnored private let read: () async -> Bool = { true }
            func read() async -> Bool { a == b }
            """
        XCTAssertEqual(try Self.defaults(in: text), [1, 2, 3])
    }

    func test_noAsyncFunctionIsADefaultArgument() throws {
        let files = FileManager.default.enumerator(at: Self.sources, includingPropertiesForKeys: nil)?
            .compactMap { $0 as? URL }.filter { $0.pathExtension == "swift" } ?? []
        XCTAssertGreaterThan(files.count, 100)
        let found = try files.flatMap { file in
            try Self.defaults(in: String(contentsOf: file, encoding: .utf8)).map { "\(file.lastPathComponent):\($0)" }
        }
        XCTAssertEqual(found.sorted(), [], "make the default nil, and use `?? { ... }` in the body")
    }
}
