import XCTest

@testable import CrossyStudio

// A command as the vectors write one (packages/studio/src/commands.ts). Strict: a field a case has and
// this does not read is an error, so no part of a command is ignored.

private struct CommandFields {
    let json: JSONObject
    private(set) var read: Set<String> = ["type"]

    init(_ json: JSONObject) { self.json = json }

    mutating func value(_ key: String) -> JSONValue? {
        read.insert(key)
        return json[key]
    }

    mutating func text(_ key: String) throws -> String {
        guard let text = value(key)?.string else { throw missing(key) }
        return text
    }

    mutating func whole(_ key: String) throws -> Int {
        read.insert(key)
        guard let whole = json.whole(key) else { throw missing(key) }
        return whole
    }

    mutating func flag(_ key: String) throws -> Bool {
        guard case .bool(let flag)? = value(key) else { throw missing(key) }
        return flag
    }

    mutating func squares() throws -> [Int] {
        guard case .array(let list)? = value("squares") else { throw missing("squares") }
        return list.compactMap { if case .number(let n) = $0 { n.whole } else { nil } }
    }

    mutating func squares(orNil key: String) throws -> [Int]? {
        guard let value = value(key) else { return nil }
        guard case .array(let list) = value else { throw missing(key) }
        return list.compactMap { if case .number(let n) = $0 { n.whole } else { nil } }
    }

    mutating func place(_ key: String) -> Place? { value(key).flatMap(Place.init) }

    mutating func edit<T>(_ key: String, _ read: (JSONValue) -> T?) -> FieldEdit<T>? {
        guard let value = value(key) else { return nil }
        return read(value).map(FieldEdit.set) ?? .clear
    }

    func missing(_ key: String) -> VectorError {
        VectorError(description: "\(json["type"]?.text ?? "") has no \(key)")
    }
}

private func parts(_ value: JSONValue?) -> [CluePart]? {
    guard case .array(let list)? = value else { return nil }
    return list.compactMap(\.object).map(CluePart.init)
}

private func texts(_ value: JSONValue?) -> [String]? {
    guard case .array(let list)? = value else { return nil }
    return list.compactMap(\.string)
}

private func flag(_ value: JSONValue) -> Bool? {
    if case .bool(let flag) = value { return flag }
    return nil
}

private func whole(_ value: JSONValue) -> Int? {
    if case .number(let number) = value { return number.whole }
    return nil
}

func readCommands(_ json: [JSONValue]) throws -> [StudioCommand] {
    try json.map { value in
        var fields = CommandFields(value.object ?? JSONObject())
        let command = try read(&fields)
        let unread = Set(fields.json.keys).subtracting(fields.read)
        guard unread.isEmpty else { throw VectorError(description: "\(value.text): \(unread)") }
        return command
    }
}

private func read(_ c: inout CommandFields) throws -> StudioCommand {
    switch try c.text("type") {
    case "fill": return .fill(try c.squares(), values: texts(c.value("values")) ?? [])
    case "clear": return .clear(try c.squares())
    case "accept": return .accept(try c.squares())
    case "lock": return .lock(try c.squares())
    case "unlock": return .unlock(try c.squares())
    case "addBlock":
        return .addBlock(try c.squares(), alone: c.value("alone") == .bool(true))
    case "removeBlock":
        return .removeBlock(try c.squares(), alone: c.value("alone") == .bool(true))
    case "setVoid": return .setVoid(try c.squares(), on: try c.flag("on"))
    case "setCircle": return .setCircle(try c.squares(), on: try c.flag("on"))
    case "setGiven": return .setGiven(try c.squares(), on: try c.flag("on"))
    case "setShade": return .setShade(try c.squares(), shade: c.value("shade")?.string)
    case "setBar":
        let side = try XCTUnwrap(StudioCommand.BarSide(rawValue: c.text("side")))
        return .setBar(try c.whole("square"), side: side, on: try c.flag("on"))
    case "resize": return .resize(rows: try c.whole("rows"), cols: try c.whole("cols"))
    case "suggest":
        return .suggest(
            try c.squares(), values: texts(c.value("values")) ?? [],
            run: (c.value("run")?.object).map(AutofillRun.init),
            blocks: try c.squares(orNil: "blocks"), replacing: try c.squares(orNil: "replacing") ?? [])
    default: return try readOther(&c)
    }
}

private func readOther(_ c: inout CommandFields) throws -> StudioCommand {
    switch try c.text("type") {
    case "addClue":
        let clue = c.value("clue")?.object ?? JSONObject()
        let from = clue.object("from")
        let origin = from.string("name").map {
            Clue.Origin(name: $0, version: from.string("version"), at: from.string("at"))
        }
        let new = NewClue(
            id: clue.string("id") ?? "", parts: parts(clue["parts"]) ?? [],
            source: try XCTUnwrap(Clue.Source(rawValue: clue.string("source") ?? "")),
            from: origin, difficulty: clue.whole("difficulty"))
        let known: Set = ["id", "parts", "source", "from", "difficulty"]
        XCTAssertTrue(known.isSuperset(of: clue.keys))
        return .addClue(try c.text("letters"), new, at: c.place("at"))
    case "editClue":
        let edit = ClueEdit(
            parts: parts(c.value("parts")), difficulty: c.edit("difficulty", whole),
            ignoredWarnings: texts(c.value("ignoredWarnings")))
        return .editClue(
            try c.text("letters"), id: try c.text("clueId"), edit, at: c.place("at"))
    case "acceptClue": return .acceptClue(try c.text("letters"), id: try c.text("clueId"))
    case "setFinalClue":
        return .setFinalClue(try c.text("letters"), id: c.value("clueId")?.string)
    case "removeClue": return .removeClue(try c.text("letters"), id: try c.text("clueId"))
    case "moveClue":
        return .moveClue(
            try c.text("letters"), id: try c.text("clueId"), to: try c.whole("to"))
    case "setAnswer":
        var fields = CommandFields(c.value("fields")?.object ?? JSONObject())
        let edit = AnswerEdit(
            answer: fields.edit("answer", \.string),
            enumeration: fields.edit("enumeration", \.string),
            explanation: fields.edit("explanation", \.string),
            note: fields.edit("note", \.string), required: fields.edit("required", flag),
            revealer: fields.edit("revealer", flag))
        return .setAnswer(try c.text("letters"), edit, at: c.place("at"))
    case "removeAnswer": return .removeAnswer(try c.text("letters"))
    case "addThemeEntry":
        return .addThemeEntry(try c.text("answer"), required: c.value("required").flatMap(flag))
    case "removeThemeEntry": return .removeThemeEntry(try c.text("letters"))
    case "exclude": return .exclude(try c.text("word"))
    case "allow": return .allow(try c.text("word"))
    case "setAutofill":
        let settings = c.value("settings")?.object ?? JSONObject()
        var score: Double?
        if case .number(let number)? = settings["minScore"] { score = number.double }
        let lists = settings["wordLists"].map { _ in
            settings.list("wordLists").compactMap(\.object).map(WordListRef.init)
        }
        return .setAutofill(minScore: score, wordLists: lists)
    case "setRule": return .setRule(RuleEdit(json: c.value("rules")?.object ?? JSONObject()))
    case "setMeta":
        let meta = c.value("meta")?.object ?? JSONObject()
        return .setMeta(
            MetaEdit(
                title: meta.string("title"), byline: meta.string("byline"),
                editor: meta.string("editor"), copyright: meta.string("copyright"),
                blurb: meta.string("blurb"), date: meta.string("date")))
    case "setNotes": return .setNotes(try c.text("notes"))
    case let other: throw VectorError(description: "a command this reader does not know: \(other)")
    }
}
