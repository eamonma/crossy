// The Settings copy ratchet (docs/design/copy-catalog.md §9, "The ratchet"): every word
// the Settings screens show or speak comes from the catalog (copy/settings.yaml, read
// through `Copy.settings`), so a new user-facing string literal in a Settings source file
// fails here. A source scan, not a compiler pass: it reads each file line by line and
// flags a literal holding a letter that opens a UI text slot on that line.
//
// What it misses, on purpose (keep it simple; widen it when a miss lands):
// - a literal on a later line than the call that takes it (`Text(\n "Hi")`);
// - a literal held in a `let` or `var` first and passed in by name;
// - slots not in `uiSlot` below (a new custom view's `title:` argument, say);
// - files outside `scannedFiles` (the rest of CrossyUI and the app target);
// - a literal with no letters at all (numerals, interpolation-only like "\(n + 1)").

import XCTest

final class SettingsCopyRatchetTests: XCTestCase {
    // MARK: - The scan

    func test_noSettingsSourceFileCarriesAUserFacingLiteral_copyCatalog() throws {
        var findings: [String] = []
        for url in try Self.scannedFiles() {
            let source = try String(contentsOf: url, encoding: .utf8)
            for finding in SettingsLiteralScan.findings(in: source) {
                let entry = "\(url.lastPathComponent):\(finding.line): \(finding.text)"
                let allowed = Self.allowed.contains {
                    url.lastPathComponent == $0.file && finding.text == $0.text
                }
                if !allowed { findings.append(entry) }
            }
        }
        XCTAssertEqual(
            findings, [],
            "Settings copy comes from copy/settings.yaml through Copy.settings; add the key there "
                + "and run `pnpm copy:gen` (docs/design/copy-catalog.md).")
    }

    func test_theScanCoversEverySettingsSourceFile_copyCatalog() throws {
        let names = Set(try Self.scannedFiles().map(\.lastPathComponent))
        for name in [
            "SettingsScreen.swift", "SettingsChrome.swift", "SettingsProfilePage.swift",
            "SettingsReactionsPage.swift", "SettingsSolvingPage.swift",
            "SettingsAccountPage.swift", "SettingsCopyMaps.swift", "ReactionsStage.swift",
            "SolvingTraceView.swift", "SwipeTestPad.swift",
        ] {
            XCTAssertTrue(names.contains(name), "not scanned: \(name)")
        }
    }

    /// Literals the catalog leaves out on purpose (copy-catalog.md §8), by file and text.
    private static let allowed: [(file: String, text: String)] = [
        // The REBUS key legend on the stage's keyboard slice: a key deck legend that moves
        // with the solve surface, not Settings copy.
        ("ReactionsStage.swift", "REBUS")
    ]

    /// Every `Settings*.swift` in CrossyUI, plus the views only the Settings pages draw.
    private static func scannedFiles() throws -> [URL] {
        let ui = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent()  // CrossyUITests
            .deletingLastPathComponent()  // Tests
            .deletingLastPathComponent()  // apps/ios
            .appendingPathComponent("Sources/CrossyUI")
        let all = try FileManager.default.contentsOfDirectory(atPath: ui.path)
        let settingsOnly: Set<String> = [
            "ReactionsStage.swift", "SolvingTraceView.swift", "SwipeTestPad.swift",
        ]
        return all
            .filter {
                ($0.hasPrefix("Settings") && $0.hasSuffix(".swift")) || settingsOnly.contains($0)
            }
            .sorted()
            .map { ui.appendingPathComponent($0) }
    }

    // MARK: - The scanner holds its own line

    func test_theScannerFlagsALiteralInEveryUITextSlot_copyCatalog() {
        let flagged = [
            #"Text("Hi")"#,
            #"Text(verbatim: "Hi")"#,
            #"Label("Hi", systemImage: "plus")"#,
            #"Button("Hi") { go() }"#,
            #"TextField("Hi", text: $draft)"#,
            #"Toggle("Hi", isOn: $on)"#,
            #".accessibilityLabel("Hi")"#,
            #".accessibilityLabel(Text(verbatim: "Hi"))"#,
            #".accessibilityHint("Hi")"#,
            #".accessibilityValue(on ? "Hi" : "")"#,
            #".navigationTitle("Hi")"#,
            #".settingsPageTitle("Hi")"#,
            #".confirmationDialog("Hi", isPresented: $shown)"#,
            #"SettingsFooter(text: "Hi", g: g)"#,
            #"SettingsErrorLine(text: "Hi")"#,
            #"EmojiKeyboardField(text: $draft, placeholder: "Hi")"#,
            #"return "Hi""#,
            #"case .relaxed: return "Hi""#,
        ]
        for line in flagged {
            XCTAssertEqual(
                SettingsLiteralScan.findings(in: line).map(\.text), ["Hi"], "missed: \(line)")
        }
    }

    func test_theScannerLetsCodesSymbolsAndNumeralsThrough_copyCatalog() {
        let clean = [
            #"Image(systemName: "arrow.up.right")"#,
            #"case "RATE_LIMITED": return Copy.settings.errors.rateLimited"#,
            #"Text(verbatim: "\(index + 1)")"#,
            #"Text(verbatim: Copy.settings.title)"#,
            #"// Text("a comment names a literal")"#,
            #"/// The row reads "Add your name" when there is no name."#,
            #"UserDefaults(suiteName: "preview.settings")"#,
            #"previewSettings(name: "Ada Lovelace")"#,
        ]
        for line in clean {
            XCTAssertEqual(
                SettingsLiteralScan.findings(in: line).map(\.text), [], "flagged: \(line)")
        }
    }
}

/// The line scanner behind the ratchet: string literals with a letter in them whose
/// preceding text on the line ends in a UI text slot.
enum SettingsLiteralScan {
    struct Finding: Equatable {
        let line: Int
        let text: String
    }

    /// What may sit right before a literal for it to count as shown or spoken text: a
    /// text-taking view or modifier's opening, a text-ish argument label, a ternary arm
    /// inside one, or a `return` (a copy map handing back English).
    private static let uiSlot = try! NSRegularExpression(
        pattern: #"""
            (?x)
            (?: \b(?:Text|Label|Button|TextField|SecureField|Toggle|Picker|Link|Section|Menu)
                  \( (?:\s*verbatim:)?
              | \.(?:accessibilityLabel|accessibilityHint|accessibilityValue|navigationTitle
                    |settingsPageTitle|confirmationDialog|alert|help)
                  \( (?:\s*Text\((?:\s*verbatim:)?)?
              | \b(?:text|label|title|placeholder|prompt|message|mark):
              | \breturn
            )
            (?:[^"]*[?:]\s*)?   # a ternary arm before the literal, `on ? "a" : "b"`
            \s*$
            """#)

    static func findings(in source: String) -> [Finding] {
        var found: [Finding] = []
        for (index, rawLine) in source.components(separatedBy: "\n").enumerated() {
            let line = stripComment(rawLine)
            for literal in literals(in: line) where hasLetter(literal.body) {
                let before = String(line[..<literal.start])
                let range = NSRange(before.startIndex..., in: before)
                if uiSlot.firstMatch(in: before, range: range) != nil {
                    found.append(Finding(line: index + 1, text: literal.body))
                }
            }
        }
        return found
    }

    /// The line up to a `//` that sits outside any literal.
    private static func stripComment(_ line: String) -> String {
        var inLiteral = false
        var previous: Character = " "
        var index = line.startIndex
        while index < line.endIndex {
            let c = line[index]
            if c == "\"" && previous != "\\" { inLiteral.toggle() }
            if !inLiteral && c == "/" && previous == "/" {
                return String(line[..<line.index(before: index)])
            }
            previous = c
            index = line.index(after: index)
        }
        return line
    }

    /// Each one-line `"..."` literal: where it opens, and its body.
    private static func literals(in line: String) -> [(start: String.Index, body: String)] {
        var result: [(String.Index, String)] = []
        var open: String.Index?
        var previous: Character = " "
        var index = line.startIndex
        while index < line.endIndex {
            let c = line[index]
            if c == "\"" && previous != "\\" {
                if let start = open {
                    result.append((start, String(line[line.index(after: start)..<index])))
                    open = nil
                } else {
                    open = index
                }
            }
            previous = c
            index = line.index(after: index)
        }
        return result
    }

    /// A letter outside any `\( ... )` interpolation.
    private static func hasLetter(_ body: String) -> Bool {
        let withoutInterpolation = body.replacingOccurrences(
            of: #"\\\([^)]*\)"#, with: "", options: .regularExpression)
        return withoutInterpolation.unicodeScalars.contains {
            CharacterSet.letters.contains($0)
        }
    }
}
