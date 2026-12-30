// A puzzle being made, as it is saved (design/studio/ARCHITECTURE.md, section 3): one JSON document,
// saved whole. Entries, numbers and crossings are worked out from the squares and never stored (INV-S3).
//
// Other versions of Crossy write the same document. A field this app does not know is kept and sent back
// (INV-S15), by how these types are made and not by care: each part of a document IS the JSON object it
// came as, and its properties read and write that object's fields. The few parts with a shape of their
// own (the document, the grid) keep their other fields in `other`.
//
// A document in hand is sound: it was opened by `open`, made by `create`, or came from `apply` or
// `merge`, which keep every check of section 8 (INV-S4).

/// An entry's direction.
public enum Dir: String, Sendable, Hashable, CaseIterable {
    case across
    case down
}

/// An entry's first square and direction. True for one grid pattern only.
public struct Place: Sendable, Hashable {
    public let dir: Dir
    public let row: Int
    public let col: Int

    public init(dir: Dir, row: Int, col: Int) {
        self.dir = dir
        self.row = row
        self.col = col
    }
}

public struct StudioDocument: Sendable, Equatable, Unlogged {
    public internal(set) var rules: Rules
    public internal(set) var grid: Grid
    /// What the maker has written about each answer, by its letters (INV-S1).
    public internal(set) var answers: [Letters: AnswerRecord]
    /// Published with the puzzle.
    public internal(set) var meta: Meta
    public internal(set) var autofill: AutofillSettings
    /// The schema version, the type, the notes, and any part this version does not know.
    var other: JSONObject

    /// The maker's private notes. Never published.
    public var notes: String? { other.string("notes") }

    public struct Grid: Sendable, Equatable, Unlogged {
        public internal(set) var rows: Int
        public internal(set) var cols: Int
        /// Row by row, like the rest of Crossy.
        public internal(set) var squares: [Square]
        /// Fields of the grid this version does not know.
        var other: JSONObject
    }
}

// MARK: - A part that is its JSON

/// A part of a document that is the JSON object it came as.
protocol JSONPart: Sendable, Equatable, Unlogged {
    var json: JSONObject { get set }
    init(json: JSONObject)
}

/// Reading a field that a check has already passed. Nil is a field that is not there.
extension JSONObject {
    func string(_ key: String) -> String? {
        guard case .string(let text)? = self[key] else { return nil }
        return text
    }

    func isTrue(_ key: String) -> Bool { self[key] == .bool(true) }

    func whole(_ key: String) -> Int? {
        guard case .number(let number)? = self[key] else { return nil }
        return number.whole
    }

    func list(_ key: String) -> [JSONValue] {
        guard case .array(let values)? = self[key] else { return [] }
        return values
    }

    func object(_ key: String) -> JSONObject {
        self[key]?.object ?? JSONObject()
    }

    /// True, or the field is not there: a mark is never false.
    mutating func mark(_ key: String, _ on: Bool) { self[key] = on ? .bool(true) : nil }

    mutating func set(_ key: String, _ text: String?) { self[key] = text.map(JSONValue.string) }
}

extension JSONValue {
    var object: JSONObject? {
        guard case .object(let object) = self else { return nil }
        return object
    }

    var string: String? {
        guard case .string(let text) = self else { return nil }
        return text
    }

    static func number(_ whole: Int) -> JSONValue { .number(JSONNumber(whole)) }

    static func object(_ fields: [(String, JSONValue)]) -> JSONValue { .object(JSONObject(fields)) }
}

// MARK: - Squares

public struct Square: JSONPart {
    public enum Kind: String, Sendable {
        case block
        /// Not part of the grid.
        case void
        case open
    }

    public internal(set) var json: JSONObject
    init(json: JSONObject) { self.json = json }

    init(_ kind: Kind) { json = JSONObject([("kind", .string(kind.rawValue))]) }

    public var kind: Kind { json.string("kind").flatMap(Kind.init) ?? .open }
    var isOpen: Bool { kind == .open }

    /// The letter, or letters for a rebus.
    public internal(set) var fill: String? {
        get { json.string("fill") }
        set { json.set("fill", newValue) }
    }
    /// The Studio put it there, a letter or a black square, and the maker has not accepted it.
    public internal(set) var suggested: Bool {
        get { json.isTrue("suggested") }
        set { json.mark("suggested", newValue) }
    }
    /// Which autofill run placed it (`AutofillSettings.runs`).
    public internal(set) var run: Int? {
        get { json.whole("run") }
        set { json["run"] = newValue.map(JSONValue.number) }
    }
    /// Autofill and fixes leave it alone.
    public internal(set) var locked: Bool {
        get { json.isTrue("locked") }
        set { json.mark("locked", newValue) }
    }
    /// Shown to the solver from the start.
    public internal(set) var given: Bool {
        get { json.isTrue("given") }
        set { json.mark("given", newValue) }
    }
    public internal(set) var circle: Bool {
        get { json.isTrue("circle") }
        set { json.mark("circle", newValue) }
    }
    /// A named shade, or "#rrggbb" kept from an imported file.
    public internal(set) var shade: String? {
        get { json.string("shade") }
        set { json.set("shade", newValue) }
    }
    /// A bar between this square and the one to its right.
    public internal(set) var barRight: Bool {
        get { json.isTrue("barRight") }
        set { json.mark("barRight", newValue) }
    }
    public internal(set) var barBelow: Bool {
        get { json.isTrue("barBelow") }
        set { json.mark("barBelow", newValue) }
    }
}

// MARK: - Answers and clues

public struct AnswerRecord: JSONPart {
    public internal(set) var json: JSONObject
    init(json: JSONObject) { self.json = json }
    init() { json = JSONObject([("clues", .array([]))]) }

    /// The answer as written: "ice cream" for ICECREAM.
    public internal(set) var answer: String? {
        get { json.string("answer") }
        set { json.set("answer", newValue) }
    }
    /// Only to overrule the count worked out from `answer`.
    public internal(set) var enumeration: String? {
        get { json.string("enumeration") }
        set { json.set("enumeration", newValue) }
    }
    /// Candidates, in the maker's order.
    public internal(set) var clues: [Clue] {
        get { json.list("clues").compactMap(\.object).map(Clue.init) }
        set { json["clues"] = .array(newValue.map { .object($0.json) }) }
    }
    /// The id of the clue the maker is done with.
    public internal(set) var final: String? {
        get { json.string("final") }
        set { json.set("final", newValue) }
    }
    public internal(set) var themeEntry: Bool {
        get { json.isTrue("themeEntry") }
        set { json.mark("themeEntry", newValue) }
    }
    public internal(set) var revealer: Bool {
        get { json.isTrue("revealer") }
        set { json.mark("revealer", newValue) }
    }
    /// A theme entry that must be in the grid, or one to place if it fits.
    public internal(set) var required: Bool? {
        get { json["required"].map { $0 == .bool(true) } }
        set { json["required"] = newValue.map(JSONValue.bool) }
    }
    /// For the solver, after solving.
    public internal(set) var explanation: String? {
        get { json.string("explanation") }
        set { json.set("explanation", newValue) }
    }
    /// Private.
    public internal(set) var note: String? {
        get { json.string("note") }
        set { json.set("note", newValue) }
    }
    /// Where the maker last worked on this record: for offers only.
    public internal(set) var lastEntry: Place? {
        get { json["lastEntry"].flatMap(Place.init) }
        set { json["lastEntry"] = newValue?.json }
    }
}

public struct Clue: JSONPart {
    public enum Source: String, Sendable, CaseIterable {
        case maker, clueBook, dictionary, suggested
        case imported = "import"
    }

    /// Which book, dictionary or service it came from.
    public struct Origin: Sendable, Equatable {
        public let name: String
        public let version: String?
        public let at: String?

        public init(name: String, version: String? = nil, at: String? = nil) {
            self.name = name
            self.version = version
            self.at = at
        }
    }

    public internal(set) var json: JSONObject
    init(json: JSONObject) { self.json = json }

    public var id: String { json.string("id") ?? "" }
    public internal(set) var parts: [CluePart] {
        get { json.list("parts").compactMap(\.object).map(CluePart.init) }
        set { json["parts"] = .array(newValue.map { .object($0.json) }) }
    }
    public var source: Source { json.string("source").flatMap(Source.init) ?? .maker }
    /// True for the maker's own; otherwise set by accepting it.
    public internal(set) var accepted: Bool {
        get { json.isTrue("accepted") }
        set { json["accepted"] = .bool(newValue) }
    }
    public var from: Origin? {
        guard let from = json["from"]?.object, let name = from.string("name") else { return nil }
        return Origin(name: name, version: from.string("version"), at: from.string("at"))
    }
    /// The maker changed the text after it arrived.
    public internal(set) var edited: Bool {
        get { json.isTrue("edited") }
        set { json.mark("edited", newValue) }
    }
    /// 1 to 3.
    public internal(set) var difficulty: Int? {
        get { json.whole("difficulty") }
        set { json["difficulty"] = newValue.map(JSONValue.number) }
    }
    public internal(set) var ignoredWarnings: [String] {
        get { json.list("ignoredWarnings").compactMap(\.string) }
        set {
            json["ignoredWarnings"] =
                newValue.isEmpty ? nil : .array(newValue.map(JSONValue.string))
        }
    }
}

/// A run of styled text (PROTOCOL.md section 12), or another entry, read with today's number.
public struct CluePart: JSONPart {
    public enum Style: String, Sendable, CaseIterable {
        case bold = "b"
        case italic = "i"
        case subscripted = "sub"
        case superscripted = "sup"
    }

    public internal(set) var json: JSONObject
    init(json: JSONObject) { self.json = json }

    public static func text(_ text: String, _ styles: [Style] = []) -> CluePart {
        var json = JSONObject([("t", .string(text))])
        if !styles.isEmpty { json["s"] = .array(styles.map { .string($0.rawValue) }) }
        return CluePart(json: json)
    }

    /// `was` is the answer it had when the reference was made. A `short` one is the number alone, so
    /// "20- and 53 Across" keeps both numbers right.
    public static func reference(_ place: Place, was: Letters? = nil, short: Bool = false) -> CluePart
    {
        var json = JSONObject([("ref", place.json)])
        json.set("was", was)
        json.mark("short", short)
        return CluePart(json: json)
    }

    var isReference: Bool { json["ref"] != nil }
    /// Nil for a run of text.
    public var place: Place? { json["ref"].flatMap(Place.init) }
    public var was: Letters? { json.string("was") }
    public var short: Bool { json.isTrue("short") }
    /// Nil for a reference.
    public var text: String? { isReference ? nil : json.string("t") }
    public var styles: [Style] { json.list("s").compactMap(\.string).compactMap(Style.init) }
}

extension Place {
    init?(_ value: JSONValue) {
        guard let place = value.object, let dir = place.string("dir").flatMap(Dir.init),
            let row = place.whole("row"), let col = place.whole("col")
        else { return nil }
        self.init(dir: dir, row: row, col: col)
    }

    var json: JSONValue {
        .object([("dir", .string(dir.rawValue)), ("row", .number(row)), ("col", .number(col))])
    }
}

// MARK: - The puzzle's settings

public struct Meta: JSONPart {
    public internal(set) var json: JSONObject
    init(json: JSONObject) { self.json = json }

    public var title: String { json.string("title") ?? "" }
    public var byline: String { json.string("byline") ?? "" }
    public var editor: String? { json.string("editor") }
    public var copyright: String? { json.string("copyright") }
    /// A note shown to solvers.
    public var blurb: String? { json.string("blurb") }
    /// An ISO date.
    public var date: String? { json.string("date") }
}

public enum Preset: String, Sendable, CaseIterable {
    case american, mini, themeless, britishBlocked, britishBarred, custom
}

public enum Symmetry: String, Sendable, CaseIterable {
    case none, rotational, quarterTurn, leftRight, upDown, diagonal, antiDiagonal
}

/// What the grid should be. Breaking a rule is a warning and never stops an edit.
public struct Rules: JSONPart {
    public internal(set) var json: JSONObject
    init(json: JSONObject) { self.json = json }

    public var preset: Preset { json.string("preset").flatMap(Preset.init) ?? .custom }
    public var symmetry: Symmetry { json.string("symmetry").flatMap(Symmetry.init) ?? .none }
    public var minEntryLength: Int { json.whole("minEntryLength") ?? 1 }
    public var uncheckedAllowed: Bool { json.isTrue("uncheckedAllowed") }
    /// Every part of the grid can be reached from every other.
    public var connected: Bool { json.isTrue("connected") }
    public var maxWordCount: Int? { json.whole("maxWordCount") }
    /// Print (3,5) after each clue.
    public var enumerations: Bool { json.isTrue("enumerations") }
}

public struct WordListRef: JSONPart {
    public internal(set) var json: JSONObject
    init(json: JSONObject) { self.json = json }

    public init(id: String, version: String) {
        json = JSONObject([("id", .string(id)), ("version", .string(version))])
    }

    public var id: String { json.string("id") ?? "" }
    public var version: String { json.string("version") ?? "" }
}

public struct AutofillRun: JSONPart {
    public internal(set) var json: JSONObject
    init(json: JSONObject) { self.json = json }

    /// `engine` is the filler's name and version. `ownWords` is the revision of the maker's own word
    /// edits at the time.
    public init(
        at: String, engine: String, seed: Int, wordLists: [WordListRef], minScore: Double,
        ownWords: Int
    ) {
        json = JSONObject([
            ("at", .string(at)), ("engine", .string(engine)), ("seed", .number(seed)),
            ("wordLists", .array(wordLists.map { .object($0.json) })),
            ("minScore", JSONNumber(minScore).map(JSONValue.number) ?? .null),
            ("ownWords", .number(ownWords)),
        ])
    }

    public var at: String { json.string("at") ?? "" }
    public var engine: String { json.string("engine") ?? "" }
}

public struct AutofillSettings: JSONPart {
    public internal(set) var json: JSONObject
    init(json: JSONObject) { self.json = json }

    /// In priority order: the first list that has a word gives its score.
    public var wordLists: [WordListRef] {
        json.list("wordLists").compactMap(\.object).map(WordListRef.init)
    }
    public var minScore: Double {
        guard case .number(let number)? = json["minScore"] else { return 0 }
        return number.double
    }
    /// Words autofill may not use in this puzzle, sorted.
    public internal(set) var excluded: [Letters] {
        get { json.list("excluded").compactMap(\.string) }
        set { json["excluded"] = .array(newValue.map(JSONValue.string)) }
    }
    /// The runs that still have letters in the grid, by number.
    var runs: JSONObject {
        get { json.object("runs") }
        set { json["runs"] = .object(newValue) }
    }
    public func run(_ number: Int) -> AutofillRun? {
        runs[String(number)]?.object.map(AutofillRun.init)
    }
}

// MARK: - The whole document as JSON

extension StudioDocument {
    /// A JSON value that has passed every check.
    init(sound json: JSONObject) {
        let grid = json.object("grid")
        var answers: [Letters: AnswerRecord] = [:]
        for (letters, record) in json.object("answers").fields {
            answers[letters] = record.object.map(AnswerRecord.init)
        }
        self.init(
            rules: Rules(json: json.object("rules")),
            grid: Grid(
                rows: grid.whole("rows") ?? 0, cols: grid.whole("cols") ?? 0,
                squares: grid.list("squares").compactMap(\.object).map(Square.init),
                other: grid.without("rows", "cols", "squares")),
            answers: answers, meta: Meta(json: json.object("meta")),
            autofill: AutofillSettings(json: json.object("autofill")),
            other: json.without("rules", "grid", "answers", "meta", "autofill"))
    }

    /// The document to save, with every field it came with.
    public var json: JSONValue {
        var grid = self.grid.other
        grid["rows"] = .number(self.grid.rows)
        grid["cols"] = .number(self.grid.cols)
        grid["squares"] = .array(self.grid.squares.map { .object($0.json) })
        var records = JSONObject()
        for (letters, record) in answers.sorted(by: { sortsBefore($0.key, $1.key) }) {
            records[letters] = .object(record.json)
        }
        var document = other
        document["rules"] = .object(rules.json)
        document["grid"] = .object(grid)
        document["answers"] = .object(records)
        document["meta"] = .object(meta.json)
        document["autofill"] = .object(autofill.json)
        return .object(document)
    }
}
