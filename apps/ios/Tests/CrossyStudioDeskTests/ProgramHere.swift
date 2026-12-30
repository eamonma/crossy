import Foundation

@testable import CrossyStudioDesk

/// The program as this checkout has it, built once for a run of tests, so no test can pass on an older one.
enum ProgramHere {
    static let checkout = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyStudioDeskTests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // repo root

    struct NotBuilt: Error, CustomStringConvertible { let description: String }

    static func text() throws -> String { try built.get() }
    private static let built = Result { try build() }

    private static func build() throws -> String {
        // Somewhere with no node, such as a simulator, is given the file.
        if let file = ProcessInfo.processInfo.environment["STUDIO_DESK_FILE"] {
            return try String(contentsOfFile: file, encoding: .utf8)
        }
        #if os(macOS)
        let to = FileManager.default.temporaryDirectory.appending(path: "studio-desk-\(UUID().uuidString).js")
        defer { try? FileManager.default.removeItem(at: to) }
        let run = Process()
        run.executableURL = URL(filePath: "/usr/bin/env")
        run.arguments = ["pnpm", "--filter", "@crossy/studio-desk", "bundle", to.path]
        run.currentDirectoryURL = checkout
        let said = Pipe()
        (run.standardOutput, run.standardError) = (said, said)
        try run.run()
        let words = said.fileHandleForReading.readDataToEndOfFile()
        run.waitUntilExit()
        guard run.terminationStatus == 0 else {
            throw NotBuilt(
                description: "The desk could not be built. Run `pnpm install`.\n" + String(decoding: words, as: UTF8.self))
        }
        return try String(contentsOf: to, encoding: .utf8)
        #else
        throw NotBuilt(description: "Set STUDIO_DESK_FILE to a file made by the studio-desk package's bundle script.")
        #endif
    }

    /// The program, no word list, and definitions that know no word.
    static func files(words: Data? = nil) throws -> StudioFiles {
        let index = Data(#"{"complete":true,"words":0,"shards":{}}"#.utf8)
        return StudioFiles(
            program: try text(), words: { words }, definitions: { $0 == "index.json" ? index : nil })
    }
}

@MainActor
final class MemoryStorage: DeskStorage {
    var kept: [String: String] = [:]
    func keep(_ key: String, _ value: String) { kept[key] = value }
}

/// A clock that stands still between presses, ids and seeds in order, and timers that are real when they
/// are short. A long one is for something that never came.
@MainActor
final class TestOutside {
    var now: Double = 0
    private var ids = 0
    var outside: DeskOutside {
        let device = DeskOutside.device
        return DeskOutside(
            now: { self.now }, elapsed: device.elapsed,
            newId: {
                self.ids += 1
                return "id-\(self.ids)"
            }, newSeed: { 1 },
            after: { ms, run in if ms < Self.long { device.after(ms, run) } })
    }
    static let long = 1000.0
}
