import Foundation
import XCTest

// How letters are put in and how a wide window is laid out know nothing of each other (design/solve/UX.md, "A wide
// window"). A layout in Wide/ is told whether there are keys and never why, so it names no keyboard, no pen and no
// device; and the rule in Keys/LetterKeys.swift stands on nothing at all. A source scan, the RoomFenceTests pattern.

final class WideFenceTests: XCTestCase {
    private static let sources = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // Wide
        .deletingLastPathComponent()  // CrossyUITests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .appendingPathComponent("Sources/CrossyUI", isDirectory: true)

    private static let strangers: Set<String> = [
        "keyboard", "hardware", "controller", "pen", "stylus", "pencilkit", "idiom", "voice",
    ]
    private static let wholeNames: Set<String> = ["LetterKeys", "LetterKeysFeed", "UIDevice"]

    /// The names in the code that a layout may not know, its comments left out.
    private static func strangers(in text: String) throws -> [String] {
        let code = text.components(separatedBy: "\n").map { $0.components(separatedBy: "//")[0] }.joined(separator: "\n")
        let name = try NSRegularExpression(pattern: "[A-Za-z_][A-Za-z0-9_]*")
        let word = try NSRegularExpression(pattern: "[A-Z]?[a-z0-9]+|[A-Z]+(?![a-z])")
        func all(_ pattern: NSRegularExpression, in text: String) -> [String] {
            pattern.matches(in: text, range: NSRange(text.startIndex..., in: text))
                .compactMap { Range($0.range, in: text).map { String(text[$0]) } }
        }
        return all(name, in: code).filter { one in
            wholeNames.contains(one) || strangers.contains(one.lowercased())
                || all(word, in: one).contains { strangers.contains($0.lowercased()) }
        }
    }

    func test_theScan_knowsWhatALayoutMayNotName() throws {
        XCTAssertEqual(
            try Self.strangers(
                in: """
                    import GameController
                    let has = GCKeyboard.coalesced != nil // keyboard
                    if UIDevice.current.userInterfaceIdiom == .pad, isPenWriting { keys = LetterKeys() }
                    // The pen and the keyboard are somebody else's.
                    let open = places.keysButton, pencilKey = layout.pencilKey, of = layout.deviceClass
                    """),
            ["GameController", "GCKeyboard", "UIDevice", "userInterfaceIdiom", "isPenWriting", "LetterKeys"])
    }

    func test_noLayoutKnowsWhyThereAreKeys() throws {
        let folder = Self.sources.appendingPathComponent("Wide")
        let files = FileManager.default.enumerator(at: folder, includingPropertiesForKeys: nil)?
            .compactMap { $0 as? URL }.filter { $0.pathExtension == "swift" } ?? []
        XCTAssertTrue(files.contains { $0.lastPathComponent == "WideWindow.swift" })
        let found = try files.flatMap { file in
            try Self.strangers(in: String(contentsOf: file, encoding: .utf8)).map { "\(file.lastPathComponent): \($0)" }
        }
        XCTAssertEqual(found, [], "tell a layout `holds`, and leave the reason in Keys/")
    }

    func test_theRuleOfTheKeysImportsNothing() throws {
        let rule = try String(contentsOf: Self.sources.appendingPathComponent("Keys/LetterKeys.swift"), encoding: .utf8)
        XCTAssertFalse(rule.components(separatedBy: "\n").contains { $0.hasPrefix("import ") })
    }
}
