import CrossyStore
import Foundation
import XCTest

@testable import CrossyUI

// The hardware keyboard against the navigation vectors themselves (PROTOCOL section 13):
// every case in vectors/v1/navigation that a key can express runs as a key press through
// HardwareKeyMap into the real SelectionModel, so a Bluetooth keyboard on iOS is pinned
// to the same normative ground the web's keyEffect passes. The ops, as keys:
//
// - advance (canEscapeWord absent or true): the arrow along the case's axis and heading.
// - advance (canEscapeWord false, forward): Space, which clears and advances inside the word.
// - space: Space with the case's prefs: clear and advance, or switch direction in place.
// - tab: Tab, or Shift-Tab for toward backward.
// - typing: a lowercase letter (folded ASCII-only, INV-1) with the case's prefs.
// - backspace: Backspace, and again Delete, with the case's prefs.
//
// wordBounds is internal, not a key. A backward advance with canEscapeWord false has no key
// (Space only moves forward); none exists on disk today, and one would fail here loudly
// rather than be skipped.
//
// A case whose start square the model can never hold (out of range: the clamp cases) runs
// the mapped action through InputActions with the raw environment instead, the transform
// the model itself calls, because SelectionModel.jump refuses an illegal cursor.

@MainActor
final class HardwareKeyVectorTests: XCTestCase {
    private static let navigationDir = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyUITests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // repo root
        .appendingPathComponent("vectors/v1/navigation", isDirectory: true)

    private static let knownWhenKeys: Set<String> = [
        "op", "direction", "from", "toward", "canEscapeWord", "hadLetter", "prefs",
    ]
    private static let knownPrefsKeys: Set<String> = [
        "skipFilledInWord", "endOfWord", "backspaceIntoPreviousWord", "space",
        "skipFinishedClues",
    ]

    /// Where one key press left the cursor and what it sent.
    private struct Outcome {
        let selection: GridSelection
        let mutations: [GridMutation]
    }

    /// One case's board: geometry, fills, the starting cursor and the person's prefs.
    private struct Setup {
        let puzzle: GridPuzzle
        let filled: Set<Int>
        let start: GridSelection
        let prefs: BoardNavigation.NavigationPrefs

        var startIsLegal: Bool {
            start.cell >= 0 && start.cell < puzzle.cellCount
                && !puzzle.blocks.contains(start.cell)
        }
    }

    /// Presses one key on a fresh board and reports the outcome.
    private func press(
        _ key: HardwareKey, shift: Bool = false, on setup: Setup, name: String
    ) -> Outcome? {
        let keyPress = HardwareKeyPress(
            key: key, shift: shift, command: false, control: false, option: false)
        guard let action = HardwareKeyMap.action(for: keyPress, in: HardwareKeyContext()) else {
            XCTFail("\(name): \(key) is not a board key")
            return nil
        }
        guard setup.startIsLegal else { return rawEffect(action, setup: setup, name: name) }

        var filled = setup.filled
        var mutations: [GridMutation] = []
        let model = SelectionModel(
            puzzle: setup.puzzle,
            renderValue: { filled.contains($0) ? "X" : nil },
            isFrozen: { false },
            sendPlace: { cell, value, _, _ in
                mutations.append(.place(cell: cell, value: value))
                filled.insert(cell)
            },
            sendClear: { cell in
                mutations.append(.clear(cell: cell))
                filled.remove(cell)
            },
            navigationPrefs: { setup.prefs })
        model.jump(to: setup.start)
        XCTAssertEqual(model.selection, setup.start, "\(name): the start must be held")
        XCTAssertTrue(model.perform(action), "\(name): \(key) must be the model's")
        return Outcome(selection: model.selection, mutations: mutations)
    }

    /// The mapped action through the transform SelectionModel calls, for a start square the
    /// model cannot hold.
    private func rawEffect(_ action: HardwareKeyAction, setup: Setup, name: String) -> Outcome? {
        let env = InputEnv(
            puzzle: setup.puzzle, filled: setup.filled, selection: setup.start, frozen: false,
            navigationPrefs: setup.prefs)
        let effect: InputEffect
        switch action {
        case .deck(.letter(let glyph)): effect = InputActions.letter(env, glyph)
        case .deck(.backspace): effect = InputActions.backspace(env)
        case .arrow(let isAcross, let forward):
            effect = InputActions.arrow(env, isAcross: isAcross, forward: forward)
        case .word(let forward):
            effect = forward ? InputActions.nextWord(env) : InputActions.previousWord(env)
        case .space: effect = InputActions.space(env)
        default:
            XCTFail("\(name): \(action) is not a selection action")
            return nil
        }
        return Outcome(selection: effect.selection, mutations: effect.mutations)
    }

    func test_hardwareKeys_matchEveryKeyExpressibleNavigationVector_PROTOCOL13() throws {
        let files = try FileManager.default
            .contentsOfDirectory(at: Self.navigationDir, includingPropertiesForKeys: nil)
            .filter { $0.pathExtension == "json" }
            .sorted { $0.lastPathComponent < $1.lastPathComponent }
        XCTAssertFalse(files.isEmpty, "no navigation vectors found")

        var ran: [String: Int] = [:]
        for file in files {
            let data = try Data(contentsOf: file)
            guard let cases = try JSONSerialization.jsonObject(with: data) as? [[String: Any]]
            else { return XCTFail("\(file.lastPathComponent): not an array of cases") }
            for raw in cases {
                if let family = runCase(raw, file: file.lastPathComponent) {
                    ran[family, default: 0] += 1
                }
            }
        }
        // Every key family must have run, or the loader missed the files.
        for family in ["arrow", "space", "tab", "typing", "backspace"] {
            XCTAssertGreaterThan(ran[family] ?? 0, 0, "no \(family) vectors ran")
        }
    }

    /// Runs one case as key presses; returns the key family it ran as, or nil when the op
    /// is not a key (wordBounds).
    private func runCase(_ raw: [String: Any], file: String) -> String? {
        guard let given = raw["given"] as? [String: Any],
            let when = raw["when"] as? [String: Any],
            let then = raw["then"] as? [String: Any]
        else {
            XCTFail("\(file): case missing given/when/then")
            return nil
        }
        let name = "\(file): \((raw["name"] as? String) ?? "unnamed")"
        for key in when.keys where !Self.knownWhenKeys.contains(key) {
            XCTFail("\(name): unknown when key \"\(key)\"")
        }
        let op = (when["op"] as? String) ?? "advance"
        let puzzle = GridPuzzle(
            rows: intValue(given["rows"]) ?? 0,
            cols: intValue(given["cols"]) ?? 0,
            blocks: Set((given["blocks"] as? [Any] ?? []).compactMap(intValue)))
        let fills = Set(((given["fills"] as? [String: Any]) ?? [:]).keys.compactMap(Int.init))
        let isAcross = (when["direction"] as? String) != "down"
        let from = intValue(when["from"]) ?? 0
        let forward = (when["toward"] as? String) != "backward"
        let expectedCell = intValue(then["cell"])
        let expectedAcross = (then["direction"] as? String).map { $0 != "down" } ?? isAcross
        let prefs = navigationPrefs(when["prefs"], name: name)
        func setup(_ filled: Set<Int>) -> Setup {
            Setup(
                puzzle: puzzle, filled: filled,
                start: GridSelection(cell: from, isAcross: isAcross), prefs: prefs)
        }

        switch op {
        case "wordBounds":
            return nil
        case "advance":
            if (when["canEscapeWord"] as? Bool) ?? true {
                // The arrow on the case's own axis moves; it never toggles here.
                let key: HardwareKey =
                    isAcross
                    ? (forward ? .rightArrow : .leftArrow) : (forward ? .downArrow : .upArrow)
                guard let out = press(key, on: setup(fills), name: name) else { return nil }
                XCTAssertEqual(out.selection.cell, expectedCell, name)
                XCTAssertEqual(out.selection.isAcross, isAcross, name)
                XCTAssertEqual(out.mutations, [], "\(name): arrows never mutate")
                return "arrow"
            }
            guard forward else {
                XCTFail("\(name): a backward in-word advance has no key; bind one or drop it")
                return nil
            }
            guard let out = press(.space, on: setup(fills), name: name) else { return nil }
            XCTAssertEqual(out.selection.cell, expectedCell, name)
            XCTAssertEqual(out.selection.isAcross, isAcross, "\(name): Space never toggles")
            XCTAssertEqual(
                out.mutations, fills.contains(from) ? [.clear(cell: from)] : [],
                "\(name): Space clears the square it leaves, and only a filled one")
            return "space"
        case "tab":
            guard let out = press(.tab, shift: !forward, on: setup(fills), name: name)
            else { return nil }
            XCTAssertEqual(out.selection.cell, expectedCell, name)
            XCTAssertEqual(out.selection.isAcross, expectedAcross, name)
            XCTAssertEqual(out.mutations, [], name)
            return "tab"
        case "typing":
            // The vector's fills are the board after the keystroke; the key lands on the
            // board before it.
            var before = fills
            if (when["hadLetter"] as? Bool) != true { before.remove(from) }
            guard let out = press(.character("q"), on: setup(before), name: name)
            else { return nil }
            XCTAssertEqual(out.selection.cell, expectedCell, name)
            XCTAssertEqual(out.selection.isAcross, expectedAcross, name)
            XCTAssertEqual(out.mutations, [.place(cell: from, value: "Q")], name)
            return "typing"
        case "backspace":
            for key: HardwareKey in [.backspace, .deleteForward] {
                guard let out = press(key, on: setup(fills), name: name) else { return nil }
                XCTAssertEqual(out.selection.cell, expectedCell, "\(name) (\(key))")
                XCTAssertEqual(out.selection.isAcross, expectedAcross, "\(name) (\(key))")
                if let landed = expectedCell {
                    XCTAssertEqual(
                        out.mutations, fills.contains(landed) ? [.clear(cell: landed)] : [],
                        "\(name) (\(key))")
                }
            }
            return "backspace"
        case "space":
            guard let out = press(.space, on: setup(fills), name: name) else { return nil }
            XCTAssertEqual(out.selection.cell, expectedCell, name)
            XCTAssertEqual(out.selection.isAcross, expectedAcross, name)
            let clears = (then["clear"] as? Bool) == true && fills.contains(from)
            XCTAssertEqual(
                out.mutations, clears ? [.clear(cell: from)] : [],
                "\(name): Space clears only the square it leaves, only when the case clears")
            return "space"
        default:
            XCTFail("\(name): unknown navigation op \"\(op)\"")
            return nil
        }
    }

    private func navigationPrefs(_ raw: Any?, name: String) -> BoardNavigation.NavigationPrefs {
        let d = BoardNavigation.NavigationPrefs.default
        guard let prefs = raw as? [String: Any] else { return d }
        for key in prefs.keys where !Self.knownPrefsKeys.contains(key) {
            XCTFail("\(name): unknown when.prefs key \"\(key)\"")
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
