// A new puzzle, pinned by vectors/studio/create.json; the twin of packages/studio/src/create.ts.

public struct NewPuzzle: Sendable, Equatable, Unlogged {
    public var rows: Int
    public var cols: Int
    public var preset: Preset
    /// Replaces the preset's own.
    public var symmetry: Symmetry?
    public var title: String
    public var byline: String
    /// Answers as written: "ice cream".
    public var themeEntries: [String]
    public var wordLists: [WordListRef]

    public init(
        rows: Int, cols: Int, preset: Preset, symmetry: Symmetry? = nil, title: String = "",
        byline: String = "", themeEntries: [String] = [], wordLists: [WordListRef] = []
    ) {
        self.rows = rows
        self.cols = cols
        self.preset = preset
        self.symmetry = symmetry
        self.title = title
        self.byline = byline
        self.themeEntries = themeEntries
        self.wordLists = wordLists
    }
}

extension StudioDocument {
    public static func create(_ new: NewPuzzle) -> StudioDocument {
        let rows = clampSide(new.rows)
        let cols = clampSide(new.cols)
        var rules = presetRules(new.preset, rows: rows, cols: cols)
        if let symmetry = new.symmetry { rules.json.set("symmetry", symmetry.rawValue) }
        var answers: [Letters: AnswerRecord] = [:]
        for written in new.themeEntries {
            let letters = lettersOf(written)
            guard isLetters(letters) else { continue }
            answers[letters] = (answers[letters] ?? AnswerRecord()).asThemeEntry(written)
        }
        let meta = JSONObject([
            ("title", .string(cut(new.title, StudioLimits.line))),
            ("byline", .string(cut(new.byline, StudioLimits.line))),
        ])
        let autofill = JSONObject([
            ("wordLists", .array(new.wordLists.map { .object($0.json) })), ("minScore", .number(50)),
            ("excluded", .array([])), ("runs", .object(JSONObject())),
        ])
        return StudioDocument(
            rules: rules,
            grid: Grid(
                rows: rows, cols: cols,
                squares: Array(repeating: Square(.open), count: rows * cols), other: JSONObject()),
            answers: answers, meta: Meta(json: meta), autofill: AutofillSettings(json: autofill),
            other: JSONObject([
                ("schemaVersion", .number(schemaVersion)), ("type", .string("crossword")),
            ]))
    }
}

func clampSide(_ side: Int) -> Int { max(1, min(StudioLimits.side, side)) }

/// A preset's rules for a size. They are copied into the puzzle, so changing a preset here never changes a
/// puzzle that exists. The limits are the common ones; outlets differ.
public func presetRules(_ preset: Preset, rows: Int, cols: Int) -> Rules {
    let isDaily = rows == 15 && cols == 15
    let isSunday = rows == 21 && cols == 21
    var symmetry = Symmetry.rotational
    var shortest = 3
    var isBritish = false
    var mostWords: Int?
    switch preset {
    case .american: mostWords = isDaily ? 78 : isSunday ? 140 : nil
    case .themeless: mostWords = isDaily ? 72 : nil
    case .mini:
        symmetry = .none
        shortest = 2
    case .britishBlocked, .britishBarred: isBritish = true
    case .custom: break
    }
    return Rules(
        json: JSONObject([
            ("preset", .string(preset.rawValue)), ("symmetry", .string(symmetry.rawValue)),
            ("minEntryLength", .number(shortest)), ("uncheckedAllowed", .bool(isBritish)),
            ("connected", .bool(true)), ("maxWordCount", mostWords.map(JSONValue.number) ?? .null),
            ("enumerations", .bool(isBritish)),
        ]))
}

extension AnswerRecord {
    /// The record marked as a theme entry. The written form is kept when it says more than its letters.
    func asThemeEntry(_ written: String, required: Bool? = nil) -> AnswerRecord {
        let answer = cut(trimmed(written), StudioLimits.letters * 2)
        var record = self
        record.themeEntry = true
        if answer != lettersOf(answer) { record.answer = answer }
        if let required { record.required = required }
        return record
    }
}
