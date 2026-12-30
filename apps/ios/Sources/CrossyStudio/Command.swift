// Every change a puzzle can take (design/studio/ARCHITECTURE.md, section 4.1). One command is one undo
// step. Commands are plain data, and ids and times arrive on them, so applying one is pure. Squares are
// indexes, row by row from 0. The twin of packages/studio/src/commands.ts.

/// A field an edit sets or takes out. An edit that leaves a field alone has nil for it.
public enum FieldEdit<Value: Sendable & Equatable>: Sendable, Equatable, Unlogged {
    case set(Value)
    case clear
}

/// A clue to add. Its text can be blank: one being typed.
public struct NewClue: Sendable, Equatable, Unlogged {
    public var id: String
    public var parts: [CluePart]
    public var source: Clue.Source
    public var from: Clue.Origin?
    public var difficulty: Int?

    public init(
        id: String, parts: [CluePart], source: Clue.Source, from: Clue.Origin? = nil,
        difficulty: Int? = nil
    ) {
        self.id = id
        self.parts = parts
        self.source = source
        self.from = from
        self.difficulty = difficulty
    }
}

public struct ClueEdit: Sendable, Equatable, Unlogged {
    public var parts: [CluePart]?
    public var difficulty: FieldEdit<Int>?
    public var ignoredWarnings: [String]?

    public init(
        parts: [CluePart]? = nil, difficulty: FieldEdit<Int>? = nil,
        ignoredWarnings: [String]? = nil
    ) {
        self.parts = parts
        self.difficulty = difficulty
        self.ignoredWarnings = ignoredWarnings
    }
}

/// What the maker says about an answer. "" takes a line out as `clear` does.
public struct AnswerEdit: Sendable, Equatable, Unlogged {
    public var answer: FieldEdit<String>?
    public var enumeration: FieldEdit<String>?
    public var explanation: FieldEdit<String>?
    public var note: FieldEdit<String>?
    public var required: FieldEdit<Bool>?
    public var revealer: FieldEdit<Bool>?

    public init(
        answer: FieldEdit<String>? = nil, enumeration: FieldEdit<String>? = nil,
        explanation: FieldEdit<String>? = nil, note: FieldEdit<String>? = nil,
        required: FieldEdit<Bool>? = nil, revealer: FieldEdit<Bool>? = nil
    ) {
        self.answer = answer
        self.enumeration = enumeration
        self.explanation = explanation
        self.note = note
        self.required = required
        self.revealer = revealer
    }
}

/// New values for some rules. One that makes no sense is not taken.
public struct RuleEdit: Sendable, Equatable, Unlogged {
    var json: JSONObject

    public init(
        preset: Preset? = nil, symmetry: Symmetry? = nil, minEntryLength: Int? = nil,
        uncheckedAllowed: Bool? = nil, connected: Bool? = nil,
        maxWordCount: FieldEdit<Int>? = nil, enumerations: Bool? = nil
    ) {
        json = JSONObject()
        json.set("preset", preset?.rawValue)
        json.set("symmetry", symmetry?.rawValue)
        json["minEntryLength"] = minEntryLength.map(JSONValue.number)
        json["uncheckedAllowed"] = uncheckedAllowed.map(JSONValue.bool)
        json["connected"] = connected.map(JSONValue.bool)
        switch maxWordCount {
        case .set(let most): json["maxWordCount"] = .number(most)
        case .clear: json["maxWordCount"] = .null
        case nil: break
        }
        json["enumerations"] = enumerations.map(JSONValue.bool)
    }

    init(json: JSONObject) { self.json = json }
}

/// New lines for the puzzle. "" takes an optional one out; the title and the byline stay, empty.
public struct MetaEdit: Sendable, Equatable, Unlogged {
    public var title: String?
    public var byline: String?
    public var editor: String?
    public var copyright: String?
    public var blurb: String?
    public var date: String?

    public init(
        title: String? = nil, byline: String? = nil, editor: String? = nil,
        copyright: String? = nil, blurb: String? = nil, date: String? = nil
    ) {
        self.title = title
        self.byline = byline
        self.editor = editor
        self.copyright = copyright
        self.blurb = blurb
        self.date = date
    }
}

public enum StudioCommand: Sendable, Equatable, Unlogged {
    public enum BarSide: String, Sendable {
        case right = "barRight"
        case below = "barBelow"
    }

    // The grid. None of these can change an answer or a clue (INV-S2).

    /// Letters the maker put in: one value a square, more than one letter for a rebus.
    case fill([Int], values: [String])
    case clear([Int])
    /// Make suggestions the maker's: letters and black squares.
    case accept([Int])
    case lock([Int])
    case unlock([Int])
    /// Black squares, with their partners under the puzzle's symmetry unless they are to go `alone`. These
    /// are the maker's own acts: one added over a suggestion is the maker's, and one taken out goes whoever
    /// put it there.
    case addBlock([Int], alone: Bool = false)
    case removeBlock([Int], alone: Bool = false)
    case setVoid([Int], on: Bool)
    case setCircle([Int], on: Bool)
    case setGiven([Int], on: Bool)
    case setShade([Int], shade: String?)
    case setBar(Int, side: BarSide, on: Bool)
    /// Squares come and go at the right and the bottom.
    case resize(rows: Int, cols: Int)
    /// What the Studio puts in, all of it as suggestions and in one step. It cannot change what is the
    /// maker's: their letters and black squares, those that are held (`GridSlices.suggestedBlocks`), and
    /// locks (INV-S16).
    ///
    /// `run` is what found the letters: it is recorded, and letters without one are not taken. `blocks` are
    /// black squares, each with its partners or not at all. Nil, as an autofill has it: no black square is
    /// put in or taken out. Earlier suggestions in the squares of `replacing` come out first.
    case suggest(
        [Int], values: [String], run: AutofillRun? = nil, blocks: [Int]? = nil,
        replacing: [Int] = [])

    // Answers and their clues, by the answer's letters. `at` is the entry the maker was on, so the
    // answer can be offered there later.

    case addClue(Letters, NewClue, at: Place? = nil)
    case editClue(Letters, id: String, ClueEdit, at: Place? = nil)
    case acceptClue(Letters, id: String)
    /// The clue must be accepted and have text. Nil: back to a draft.
    case setFinalClue(Letters, id: String?)
    case removeClue(Letters, id: String)
    /// Put a clue at a place in the maker's order, from 0.
    case moveClue(Letters, id: String, to: Int)
    case setAnswer(Letters, AnswerEdit, at: Place? = nil)
    /// Delete everything written about an answer.
    case removeAnswer(Letters)
    /// The answer as written; the letters follow from it.
    case addThemeEntry(String, required: Bool? = nil)
    case removeThemeEntry(Letters)

    // The puzzle's settings.

    case exclude(String)
    case allow(String)
    case setAutofill(minScore: Double? = nil, wordLists: [WordListRef]? = nil)
    case setRule(RuleEdit)
    case setMeta(MetaEdit)
    /// "" takes the notes out.
    case setNotes(String)
}
