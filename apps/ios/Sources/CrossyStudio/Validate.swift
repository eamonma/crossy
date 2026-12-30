// Whether a JSON value is a sound document: the checks D1 to D10 of design/studio/ARCHITECTURE.md,
// section 8, pinned by vectors/studio/document.json; the twin of packages/studio/src/validate.ts. Every
// command keeps them (INV-S4), so a break means a damaged file or a bug, never something a maker did.
// What a maker still has to do before publishing is `check`.

/// One broken rule, D1 to D10, and the address of the part that breaks it. An address can hold an
/// answer's letters, so none of it is printed (INV-S11).
public struct Violation: Sendable, Equatable, Unlogged {
    public let rule: String
    public let at: String

    public init(rule: String, at: String) {
        self.rule = rule
        self.at = at
    }
}

/// Every way a value breaks a rule, in document order; none for a sound document.
public func validate(_ value: JSONValue) -> [Violation] {
    guard let document = value.object else { return [Violation(rule: "D10", at: "")] }
    var checks = Checks()
    checks.check(document)
    return checks.broken
}

private struct Checks {
    var broken: [Violation] = []

    mutating func breaks(_ rule: String, _ at: String) {
        broken.append(Violation(rule: rule, at: at))
    }

    /// The rule holds, or the address breaks it.
    mutating func hold(_ ok: Bool, _ rule: String, _ at: String) {
        if !ok { breaks(rule, at) }
    }

    mutating func check(_ document: JSONObject) {
        let schema = document["schemaVersion"]
        hold(schema == .number(1) || schema == .number(2), "D10", "schemaVersion")
        hold(document["type"] == .string("crossword"), "D10", "type")
        hold(optional(document["notes"]) { isText($0, StudioLimits.notes) }, "D10", "notes")
        if let rules = document["rules"]?.object {
            for (key, ok) in ruleValues { hold(ok(rules[key]), "D10", "rules/\(key)") }
        } else {
            breaks("D10", "rules")
        }
        let autofill = document["autofill"]?.object
        let runs = autofill?["runs"]?.object ?? JSONObject()
        let used = check(grid: document["grid"]?.object, runs: runs)
        check(answers: document["answers"]?.object)
        check(meta: document["meta"]?.object)
        check(autofill: autofill, runs: runs, used: used)
    }

    // MARK: The grid

    /// The runs its squares name.
    mutating func check(grid: JSONObject?, runs: JSONObject) -> Set<String> {
        guard let grid, let rows = side(grid["rows"]), let cols = side(grid["cols"]),
            case .array(let squares)? = grid["squares"], squares.count == rows * cols
        else {
            breaks("D1", "grid")
            return []
        }
        var used: Set<String> = []
        func isOpen(_ i: Int) -> Bool { squares[i].object?.string("kind") == "open" }
        for (i, value) in squares.enumerated() {
            let at = "sq/\(i / cols)/\(i % cols)"
            guard let square = value.object, let kind = square.string("kind"),
                Square.Kind(rawValue: kind) != nil
            else {
                breaks("D2", at)
                continue
            }
            guard kind == "open" else {
                let gray = kind == "block" && square.isTrue("suggested")
                hold(square.count == (gray ? 2 : 1), "D2", at)
                continue
            }
            hold(isSoundLetter(square), "D3", at)
            if let run = square["run"] {
                let number = whole(run, 1, maxWhole).map { String($0) }
                if let number { used.insert(number) }
                hold(number.map { runs[$0] != nil } ?? false, "D4", at)
            }
            let endsRow = i % cols == cols - 1
            let lostRight = truthy(square["barRight"]) && (endsRow || !isOpen(i + 1))
            let endsColumn = i >= cols * (rows - 1)
            let lostBelow = truthy(square["barBelow"]) && (endsColumn || !isOpen(i + cols))
            hold(!lostRight && !lostBelow, "D5", at)
        }
        return used
    }

    /// Letters are A to Z and 0 to 9; a suggested, locked or given square has one; a mark is true or
    /// is not there.
    private func isSoundLetter(_ square: JSONObject) -> Bool {
        let fill = square["fill"]
        guard optional(fill, { $0.string.map(isFill) ?? false }) else { return false }
        let standing = ["suggested", "locked", "given", "run"]
        if fill == nil, standing.contains(where: { truthy(square[$0]) }) { return false }
        if truthy(square["suggested"]) && truthy(square["locked"]) { return false }
        let marks = ["suggested", "locked", "given", "circle", "barRight", "barBelow"]
        guard marks.allSatisfy({ optional(square[$0], isTrue) }) else { return false }
        return optional(square["shade"]) { isLine($0) && $0 != .string("") }
    }

    // MARK: Answers

    mutating func check(answers: JSONObject?) {
        guard let answers, answers.count <= StudioLimits.answers else {
            breaks("D10", "ans")
            return
        }
        var ids: Set<String> = []
        for (letters, value) in answers.fields {
            let at = "ans/\(letters)"
            guard let record = value.object, case .array(let clues)? = record["clues"] else {
                breaks("D10", at)
                continue
            }
            let written = optional(record["answer"]) { spells($0, letters) }
            hold(isLetters(letters) && written, "D6", at)
            hold(!isEmptyRecord(record), "D9", at)
            for clue in clues {
                if let rule = clueRule(clue) { breaks(rule, at) }
                // One JSON text for each value, so an id that is not text is still counted.
                let id = clue.object?["id"]?.text ?? ""
                hold(ids.insert(id).inserted, "D7", at)
            }
            if let final = record["final"] {
                let isThere = clues.compactMap(\.object).contains {
                    $0["id"] == final && $0.isTrue("accepted")
                }
                hold(isThere, "D7", at)
            }
            hold(clues.count <= StudioLimits.clues && isSoundRecord(record), "D10", at)
        }
    }

    private func isSoundRecord(_ record: JSONObject) -> Bool {
        optional(record["themeEntry"], isTrue) && optional(record["revealer"], isTrue)
            && optional(record["required"], isFlag) && optional(record["enumeration"], isLine)
            && optional(record["explanation"], isParagraph)
            && optional(record["note"], isParagraph) && optional(record["lastEntry"], isPlace)
    }

    // MARK: Settings

    mutating func check(meta: JSONObject?) {
        guard let meta else {
            breaks("D10", "meta")
            return
        }
        for key in ["title", "byline"] {
            hold(meta[key].map(isLine) ?? false, "D10", "meta/\(key)")
        }
        for key in ["editor", "copyright", "date"] {
            hold(optional(meta[key], isLine), "D10", "meta/\(key)")
        }
        hold(optional(meta["blurb"], isParagraph), "D10", "meta/blurb")
    }

    mutating func check(autofill: JSONObject?, runs: JSONObject, used: Set<String>) {
        guard let autofill else {
            breaks("D10", "autofill")
            return
        }
        hold(autofill["wordLists"].map(isWordLists) ?? false, "D10", "autofill/wordLists")
        hold(autofill["minScore"].map(isScore) ?? false, "D10", "autofill/minScore")
        hold(isExcluded(autofill["excluded"]), "D9", "autofill/excluded")
        let isSound =
            autofill["runs"]?.object != nil
            && runs.fields.allSatisfy { $0.value.object.map(isRun) ?? false }
        if !isSound {
            breaks("D10", "autofill/runs")
        } else {
            hold(runs.keys.allSatisfy(used.contains), "D4", "autofill/runs")
        }
    }

    /// In order, once each.
    private func isExcluded(_ value: JSONValue?) -> Bool {
        guard case .array(let values)? = value, values.count <= StudioLimits.excluded else {
            return false
        }
        let words = values.compactMap(\.string)
        guard words.count == values.count, words.allSatisfy(isLetters) else { return false }
        return zip(words, words.dropFirst()).allSatisfy(sortsBefore)
    }
}

// MARK: - Values

private let maxWhole = 9_007_199_254_740_991

private func optional(_ value: JSONValue?, _ ok: (JSONValue) -> Bool) -> Bool {
    value.map(ok) ?? true
}

private func isText(_ value: JSONValue, _ limit: Int) -> Bool {
    value.string.map { $0.utf16.count <= limit } ?? false
}
private func isLine(_ value: JSONValue) -> Bool { isText(value, StudioLimits.line) }
private func isParagraph(_ value: JSONValue) -> Bool { isText(value, StudioLimits.paragraph) }
private func isTrue(_ value: JSONValue) -> Bool { value == .bool(true) }
private func isFlag(_ value: JSONValue) -> Bool {
    if case .bool = value { return true }
    return false
}

private func whole(_ value: JSONValue?, _ from: Int, _ to: Int) -> Int? {
    guard case .number(let number)? = value, let whole = number.whole else { return nil }
    return (from...to).contains(whole) ? whole : nil
}

private func side(_ value: JSONValue?) -> Int? { whole(value, 1, StudioLimits.side) }

/// What JavaScript takes for true, which is how the other readers ask whether a mark is there.
private func truthy(_ value: JSONValue?) -> Bool {
    switch value {
    case nil, .null?, .bool(false)?: return false
    case .number(let number)?: return number.double != 0
    case .string(let text)?: return !text.isEmpty
    default: return true
    }
}

private func isPlace(_ value: JSONValue) -> Bool {
    Place(value).map(isPlace) ?? false
}

func isPlace(_ place: Place) -> Bool {
    let side = 0..<StudioLimits.side
    return side.contains(place.row) && side.contains(place.col)
}

private func isScore(_ value: JSONValue) -> Bool {
    guard case .number(let number) = value else { return false }
    return number.double.isFinite
}

private func isWordLists(_ value: JSONValue) -> Bool {
    guard case .array(let lists) = value, lists.count <= StudioLimits.wordLists else {
        return false
    }
    return lists.allSatisfy { list in
        guard let id = list.object?["id"], let version = list.object?["version"] else {
            return false
        }
        return isLine(id) && isLine(version)
    }
}

func isWordLists(_ lists: [WordListRef]) -> Bool {
    isWordLists(.array(lists.map { .object($0.json) }))
}

func isRun(_ run: JSONObject) -> Bool {
    guard let at = run["at"], let engine = run["engine"], let seed = run["seed"],
        let lists = run["wordLists"], let score = run["minScore"]
    else { return false }
    return isLine(at) && isLine(engine) && isScore(seed) && isWordLists(lists) && isScore(score)
        && whole(run["ownWords"], 0, maxWhole) != nil
}

private func spells(_ written: JSONValue, _ letters: Letters) -> Bool {
    guard isText(written, StudioLimits.letters * 2), let text = written.string else { return false }
    return lettersOf(text) == letters
}

/// What each rule may be, in the order they are written.
let ruleValues: [(key: String, isValue: @Sendable (JSONValue?) -> Bool)] = [
    ("preset", { $0?.string.flatMap(Preset.init) != nil }),
    ("symmetry", { $0?.string.flatMap(Symmetry.init) != nil }),
    ("minEntryLength", { whole($0, 1, StudioLimits.side) != nil }),
    ("uncheckedAllowed", { $0.map(isFlag) ?? false }),
    ("connected", { $0.map(isFlag) ?? false }),
    ("maxWordCount", { $0 == .null || whole($0, 1, 10_000) != nil }),
    ("enumerations", { $0.map(isFlag) ?? false }),
]

// MARK: - Records and clues

/// A record with nothing the maker said in it. Where they last worked on it does not count.
func isEmptyRecord(_ record: JSONObject) -> Bool {
    record.fields.allSatisfy { key, value in
        key == "lastEntry" || (key == "clues" && value == .array([]))
    }
}

func isClue(_ clue: Clue) -> Bool { clueRule(.object(clue.json)) == nil }

/// The clue rules (D7, D8), apart from an id's uniqueness across the document.
private func clueRule(_ value: JSONValue) -> String? {
    guard let clue = value.object, hasSoundFields(clue) else { return "D10" }
    if clue.string("source") == Clue.Source.maker.rawValue, !clue.isTrue("accepted") { return "D7" }
    guard case .array(let parts)? = clue["parts"], parts.allSatisfy(isPart) else { return "D8" }
    let read = parts.compactMap(\.object).map(CluePart.init)
    return normalParts(read) == read ? nil : "D8"
}

private func hasSoundFields(_ clue: JSONObject) -> Bool {
    guard let id = clue["id"], isText(id, StudioLimits.id), isId(id.string ?? "") else {
        return false
    }
    guard clue.string("source").flatMap(Clue.Source.init) != nil,
        let accepted = clue["accepted"], isFlag(accepted)
    else { return false }
    guard optional(clue["edited"], isTrue),
        optional(clue["difficulty"], { whole($0, 1, 3) != nil }),
        optional(clue["ignoredWarnings"], isIgnoredList)
    else { return false }
    return optional(clue["from"], isOrigin)
}

private func isId(_ id: String) -> Bool {
    !id.isEmpty
        && id.utf8.allSatisfy { byte in
            switch byte {
            case 0x30...0x39, 0x41...0x5A, 0x61...0x7A: return true
            default: return byte == UInt8(ascii: "-") || byte == UInt8(ascii: "_")
            }
        }
}

private func isIgnoredList(_ value: JSONValue) -> Bool {
    guard case .array(let list) = value else { return false }
    return list.count <= StudioLimits.clues && list.allSatisfy(isLine)
}

private func isOrigin(_ value: JSONValue) -> Bool {
    guard let from = value.object, let name = from["name"] else { return false }
    return isLine(name) && optional(from["version"], isLine) && optional(from["at"], isLine)
}

private func isPart(_ value: JSONValue) -> Bool {
    guard let part = value.object else { return false }
    if let place = part["ref"] {
        return isPlace(place) && optional(part["short"], isTrue)
            && optional(part["was"]) { $0.string.map(isLetters) ?? false }
    }
    guard part.string("t") != nil else { return false }
    return optional(part["s"]) { styles in
        guard case .array(let list) = styles else { return false }
        return list.allSatisfy { $0.string.flatMap(CluePart.Style.init) != nil }
    }
}
