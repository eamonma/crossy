import CrossyStore
import Foundation
import XCTest

@testable import CrossyUI

// The selection layer against the navigation vectors themselves (PROTOCOL §13), the
// vector-runner pattern applied to InputActions: every tab, typing, and backspace
// case from vectors/v1/navigation runs through the input transform that carries it
// on iOS, so the layer is pinned to the shared normative ground, not just to the
// engine port. The ops the deck cannot reach are skipped by op here: the advance
// and space cases (arrows and Space) run as hardware key presses in HardwareKeyVectorTests,
// and word-bounds is internal. An unknown op in a consumed file fails loudly rather
// than silently (vectors/README.md).

final class NavigationVectorParityTests: XCTestCase {
    private static let navigationDir = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyUITests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // repo root
        .appendingPathComponent("vectors/v1/navigation", isDirectory: true)

    /// The ops the I2b input layer carries, and the deck/gesture transform each one
    /// runs through.
    private static let boundOps: Set<String> = ["tab", "typing", "backspace"]

    /// The `when` keys this consumer reads. Anything else fails loudly, so a new vector
    /// input can never be silently ignored here (vectors/README.md closed shapes).
    private static let knownWhenKeys: Set<String> = [
        "op", "direction", "from", "toward", "canEscapeWord", "hadLetter", "prefs",
    ]
    private static let knownPrefsKeys: Set<String> = [
        "skipFilledInWord", "endOfWord", "backspaceIntoPreviousWord", "space",
        "skipFinishedClues",
    ]

    func test_inputActions_matchNavigationVectors_tabTypingBackspace_PR30() throws {
        let files = try FileManager.default
            .contentsOfDirectory(at: Self.navigationDir, includingPropertiesForKeys: nil)
            .filter { $0.pathExtension == "json" }
            .sorted { $0.lastPathComponent < $1.lastPathComponent }
        XCTAssertFalse(files.isEmpty, "no navigation vectors found")

        var boundCases = 0
        for file in files {
            let data = try Data(contentsOf: file)
            guard let cases = try JSONSerialization.jsonObject(with: data) as? [[String: Any]]
            else {
                return XCTFail("\(file.lastPathComponent): not an array of cases")
            }
            for raw in cases {
                if try runCase(raw, file: file.lastPathComponent) { boundCases += 1 }
            }
        }
        // The three families are non-empty on disk; a zero count means the loader
        // silently missed everything, which the manifest rules forbid.
        XCTAssertGreaterThan(boundCases, 0)
    }

    /// Runs one case if its op is bound; returns whether it ran.
    private func runCase(_ raw: [String: Any], file: String) throws -> Bool {
        guard let given = raw["given"] as? [String: Any],
            let when = raw["when"] as? [String: Any],
            let then = raw["then"] as? [String: Any]
        else {
            XCTFail("\(file): case missing given/when/then")
            return false
        }
        let name = (raw["name"] as? String) ?? "unnamed"
        for key in when.keys where !Self.knownWhenKeys.contains(key) {
            XCTFail("\(file): \(name): unknown when key \"\(key)\"")
        }
        let op = (when["op"] as? String) ?? "advance"
        guard Self.boundOps.contains(op) else {
            // advance and wordBounds are engine-internal or I4 surface; anything
            // else in these files is a vector this suite does not know.
            if op != "advance" && op != "wordBounds" && op != "space" {
                XCTFail("\(file): unknown navigation op \"\(op)\"")
            }
            return false
        }

        let puzzle = GridPuzzle(
            rows: intValue(given["rows"]) ?? 0,
            cols: intValue(given["cols"]) ?? 0,
            blocks: Set((given["blocks"] as? [Any] ?? []).compactMap(intValue)))
        let fills = Set(((given["fills"] as? [String: Any]) ?? [:]).keys.compactMap(Int.init))
        let isAcross = (when["direction"] as? String) != "down"
        let from = intValue(when["from"]) ?? 0
        let expectedCell = intValue(then["cell"])
        // The landing axis: asserted when the case pins it, else the axis holds.
        let expectedAcross = (then["direction"] as? String).map { $0 != "down" } ?? isAcross
        let prefs = try navigationPrefs(when["prefs"], file: file, name: name)

        switch op {
        case "tab":
            let forward = (when["toward"] as? String) != "backward"
            let env = InputEnv(
                puzzle: puzzle, filled: fills,
                selection: GridSelection(cell: from, isAcross: isAcross), frozen: false,
                navigationPrefs: prefs)
            let effect = forward ? InputActions.nextWord(env) : InputActions.previousWord(env)
            XCTAssertEqual(effect.selection.cell, expectedCell, "\(file): \(name)")
            if let direction = then["direction"] as? String {
                XCTAssertEqual(
                    effect.selection.isAcross, direction != "down", "\(file): \(name)")
            }
            XCTAssertEqual(effect.mutations, [], "\(file): \(name)")
        case "typing":
            // The vector's `fills` is the board after the keystroke (`from` is
            // filled); the input env carries the board before it, and letter()
            // re-adds the typed cell. `hadLetter` says `from` was already filled.
            var before = fills
            if (when["hadLetter"] as? Bool) != true { before.remove(from) }
            let env = InputEnv(
                puzzle: puzzle, filled: before,
                selection: GridSelection(cell: from, isAcross: isAcross), frozen: false,
                navigationPrefs: prefs)
            let effect = InputActions.letter(env, "A")
            XCTAssertEqual(effect.selection.cell, expectedCell, "\(file): \(name)")
            XCTAssertEqual(effect.selection.isAcross, expectedAcross, "\(file): \(name)")
            XCTAssertEqual(
                effect.mutations, [.place(cell: from, value: "A")], "\(file): \(name)")
        case "backspace":
            let env = InputEnv(
                puzzle: puzzle, filled: fills,
                selection: GridSelection(cell: from, isAcross: isAcross), frozen: false,
                navigationPrefs: prefs)
            let effect = InputActions.backspace(env)
            XCTAssertEqual(effect.selection.cell, expectedCell, "\(file): \(name)")
            XCTAssertEqual(effect.selection.isAcross, expectedAcross, "\(file): \(name)")
            if let landed = expectedCell {
                let wanted: [GridMutation] = fills.contains(landed) ? [.clear(cell: landed)] : []
                XCTAssertEqual(effect.mutations, wanted, "\(file): \(name)")
            }
        default:
            XCTFail("unreachable op \(op)")
        }
        return true
    }

    /// `when.prefs` over the engine defaults (`.default`): an absent key keeps its default.
    private func navigationPrefs(
        _ raw: Any?, file: String, name: String
    ) throws -> BoardNavigation.NavigationPrefs {
        let d = BoardNavigation.NavigationPrefs.default
        guard let prefs = raw as? [String: Any] else { return d }
        for key in prefs.keys where !Self.knownPrefsKeys.contains(key) {
            XCTFail("\(file): \(name): unknown when.prefs key \"\(key)\"")
        }
        let endOfWord: BoardNavigation.EndOfWord
        switch prefs["endOfWord"] as? String {
        case "nextClue": endOfWord = .nextClue
        case "firstBlank": endOfWord = .firstBlank
        default: endOfWord = d.endOfWord
        }
        let space: BoardNavigation.Space
        switch prefs["space"] as? String {
        case "switchDirection": space = .switchDirection
        case "clearAndAdvance": space = .clearAndAdvance
        default: space = d.space
        }
        return BoardNavigation.NavigationPrefs(
            skipFilledInWord: (prefs["skipFilledInWord"] as? Bool) ?? d.skipFilledInWord,
            endOfWord: endOfWord,
            backspaceIntoPreviousWord: (prefs["backspaceIntoPreviousWord"] as? Bool)
                ?? d.backspaceIntoPreviousWord,
            space: space,
            skipFinishedClues: (prefs["skipFinishedClues"] as? Bool) ?? d.skipFinishedClues)
    }

    private func intValue(_ any: Any?) -> Int? {
        if let int = any as? Int { return int }
        if let number = any as? NSNumber { return number.intValue }
        return nil
    }
}
