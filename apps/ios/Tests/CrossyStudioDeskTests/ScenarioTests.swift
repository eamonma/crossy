import XCTest

@testable import CrossyStudioDesk

// vectors/studio/desk (its README), played through the host an app uses: the desk in JavaScriptCore, and
// the filler and the definitions on their own queue, with real messages and real timers. QueueBeside
// stands in for the web view the app searches in: it can be told a word list, and asked whether anything is
// on its way. WebBesideTests holds the web view to the same answers.

@MainActor
final class ScenarioTests: XCTestCase {
    func testAutofill() async throws { try await play("autofill.json", 6) }
    func testClues() async throws { try await play("clues.json", 5) }
    func testCommands() async throws { try await play("commands.json", 3) }
    func testTheme() async throws { try await play("theme.json", 9) }
    func testUndo() async throws { try await play("undo.json", 6) }

    func testEveryFileIsPlayed() throws {
        let files = try FileManager.default.contentsOfDirectory(atPath: Self.folder.path)
        let played = ["README.md", "autofill.json", "clues.json", "commands.json", "theme.json", "undo.json"]
        XCTAssertEqual(files.filter { !$0.hasPrefix(".") }.sorted(), played.sorted())
    }

    private static let folder = ProgramHere.checkout.appending(path: "vectors/studio/desk")

    /// The count is written beside each call, so one that is added, lost or not read fails.
    private func play(_ name: String, _ count: Int) async throws {
        let data = try Data(contentsOf: Self.folder.appending(path: name))
        let list = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [JSON])
        XCTAssertEqual(list.count, count, name)
        for scenario in list { try await ScenarioPlayer(scenario).play() }
    }
}

typealias JSON = [String: Any]

@MainActor
private final class ScenarioPlayer {
    private let name: String
    private let given: JSON
    private let script: [JSON]
    private let desk: StudioDesk
    private let beside: QueueBeside
    private let outside = TestOutside()
    private var pressed: DeskPressed?

    /// Drawn, or read here: anything else in `given` is an option of `open`.
    private static let notOptions: Set = [
        "grid", "squares", "rules", "answers", "meta", "autofill", "theme", "words",
    ]
    private static let day = 1_798_632_000_000.0

    init(_ scenario: JSON) throws {
        name = try XCTUnwrap(scenario["name"] as? String)
        given = try XCTUnwrap(scenario["given"] as? JSON)
        script = try XCTUnwrap(scenario["script"] as? [JSON])
        let files = try ProgramHere.files()
        beside = QueueBeside(files: files)
        desk = try XCTUnwrap(
            StudioDesk(files: files, beside: beside, storage: MemoryStorage(), outside: outside.outside))
        let name = name
        desk.onFault = { XCTFail("\(name): \($0)") }
        desk.shows = Set(DeskPart.allCases)
    }

    func play() async throws {
        if let words = given["words"] { beside.loadWords(text(words)) } else { beside.holdWords() }
        outside.now = Self.day
        var options = given.filter { !Self.notOptions.contains($0.key) }
        options["id"] = "scenario"
        options["document"] = drawn(given)
        XCTAssertEqual(desk.open(text(options)), .open, name)
        for answer in given["theme"] as? [String] ?? [] { press(["do": "addTheme", "answer": answer]) }
        await settle()
        for (at, step) in script.enumerated() {
            let unknown = Set(step.keys).subtracting(["press", "way", "written", "wait", "then"])
            XCTAssertEqual(unknown, [], "\(name), step \(at)")
            if let one = step["press"] as? JSON { press(one) }
            if let label = step["way"] as? String {
                let said = try XCTUnwrap(desk.says.first { $0.way == label }, "\(name), step \(at): no \(label)")
                press(["do": "way", "key": said.key])
            }
            if step["wait"] != nil { await settle() }
            if let then = step["then"] as? JSON {
                check(then, written: step["written"] as? String, "\(name), step \(at)")
            }
        }
        desk.close()
    }

    /// Two presses are too far apart to be one step.
    private func press(_ one: JSON) {
        outside.now += 2000
        pressed = desk.press(json: text(one))
    }

    /// Until nothing is on its way: no message, no word, no short timer, in three turns one after another.
    private func settle() async {
        let from = Date()
        var quiet = 0
        while quiet < 3 {
            let timers = desk.timers.values.contains { $0 < TestOutside.long }
            quiet = beside.underWay == 0 && !desk.isLookingUp && !timers ? quiet + 1 : 0
            try? await Task.sleep(for: .milliseconds(1))
            if Date().timeIntervalSince(from) > 20 { return XCTFail("\(name): it never settled") }
        }
    }

    /// Twice: what the program says, and the values a screen has, written out again. The second is what
    /// proves that every field is read, by its own name.
    private func check(_ then: JSON, written: String?, _ path: String) {
        var wanted = then
        if let grid = wanted.removeValue(forKey: "grid") as? [String] {
            XCTAssertEqual(drawing(desk.document()), grid, path)
        }
        if let answer = wanted.removeValue(forKey: "pressed") {
            match(object(pressed), answer, "\(path).pressed")
        }
        if let rows = wanted.removeValue(forKey: "commands") as? JSON {
            for (id, row) in rows { match(object(desk.commands([id]).first), row, "\(path).commands.\(id)") }
            // And as a button on screen has them.
            desk.watches = Array(rows.keys)
            for (id, row) in rows { match(object(desk.commands[id]), row, "\(path).watched.\(id)") }
        }
        if let what = wanted.removeValue(forKey: "written") {
            match(object(desk.written(written ?? "")), what, "\(path).written")
        }
        let names = wanted.keys.sorted()
        let raw = object(desk.raw(text(["parts": names])))
        let typed: [String: Any?] = [
            "puzzle": object(desk.puzzle), "place": object(desk.place), "hand": object(desk.hand),
            "says": object(desk.says), "autofill": object(desk.autofill), "words": object(desk.words),
            "clues": object(desk.clues), "review": object(desk.review),
        ]
        for name in names {
            guard let value = typed[name] else { return XCTFail("\(path): no part is called \(name)") }
            match((raw as? JSON)?[name], wanted[name]!, "\(path).\(name), as told")
            match(value, wanted[name]!, "\(path).\(name), as read")
        }
    }
}

// MARK: - JSON

func text(_ value: Any) -> String {
    let data = try! JSONSerialization.data(withJSONObject: value, options: [.fragmentsAllowed, .sortedKeys])
    return String(decoding: data, as: UTF8.self)
}
private func object(_ text: String) -> Any? {
    try? JSONSerialization.jsonObject(with: Data(text.utf8), options: .fragmentsAllowed)
}
private func object(_ value: (some Encodable)?) -> Any? {
    guard let value, let data = try? JSONEncoder().encode(value) else { return nil }
    return try? JSONSerialization.jsonObject(with: data, options: .fragmentsAllowed)
}

/// An expected object constrains the fields it lists, and a list is exact (vectors/README.md). A null is
/// the same as nothing.
private func match(_ actual: Any?, _ wanted: Any, _ path: String) {
    if let wanted = wanted as? JSON, let actual = actual as? JSON {
        for (key, value) in wanted { match(actual[key], value, "\(path).\(key)") }
    } else if let wanted = wanted as? [Any], let actual = actual as? [Any], wanted.count == actual.count {
        for (i, value) in wanted.enumerated() { match(actual[i], value, "\(path)[\(i)]") }
    } else {
        XCTAssertEqual(text(actual ?? NSNull()), text(wanted), path)
    }
}

// MARK: - A puzzle, drawn (vectors/studio/README.md)

private func drawn(_ given: JSON) -> JSON {
    let rows = given["grid"] as! [String]
    let more = given["squares"] as? [String: JSON] ?? [:]
    let squares = rows.joined().enumerated().map { at, letter -> JSON in
        var square: JSON
        switch letter {
        case "#": square = ["kind": "block"]
        case "_": square = ["kind": "void"]
        case ".": square = ["kind": "open"]
        default: square = ["kind": "open", "fill": String(letter)]
        }
        square.merge(more["\(at)"] ?? [:]) { $1 }
        return square
    }
    func with(_ key: String, _ usual: JSON) -> JSON { usual.merging(given[key] as? JSON ?? [:]) { $1 } }
    let rules: JSON = [
        "preset": "custom", "symmetry": "none", "minEntryLength": 2, "uncheckedAllowed": true,
        "connected": false, "maxWordCount": NSNull(), "enumerations": false,
    ]
    let autofill: JSON = ["wordLists": [Any](), "minScore": 50, "excluded": [Any](), "runs": JSON()]
    return [
        "schemaVersion": 2, "type": "crossword", "rules": with("rules", rules),
        "grid": ["rows": rows.count, "cols": rows[0].count, "squares": squares] as JSON,
        "answers": given["answers"] ?? JSON(), "meta": with("meta", ["title": "", "byline": ""]),
        "autofill": with("autofill", autofill),
    ]
}
private func drawing(_ document: String) -> [String] {
    guard let grid = (object(document) as? JSON)?["grid"] as? JSON, let cols = grid["cols"] as? Int,
        let squares = grid["squares"] as? [JSON]
    else { return [] }
    let letters = squares.map { square -> String in
        switch square["kind"] as? String {
        case "block": "#"
        case "void": "_"
        default: square["fill"] as? String ?? "."
        }
    }
    return stride(from: 0, to: letters.count, by: cols).map { letters[$0..<($0 + cols)].joined() }
}
