// Everything a maker does, as the desk takes it (`Press` in packages/studio-desk/src/host/desk.ts).
import Foundation

public enum DeskDirection: String, Codable, Sendable, Hashable {
    case across, down
}

public enum DeskPress: Sendable, Equatable {
    /// A button or a menu's row, by its id: "fill.accept".
    case command(String)
    /// A key by the name a browser gives it: "A", "Backspace", ".", "ArrowLeft", "Tab", " ".
    case key(String, shift: Bool = false)
    case square(Int)
    case area(anchor: Int, focus: Int)
    /// Black squares, in or out.
    case draw(adding: Bool, squares: [Int])
    /// Go to an entry, by its place in the puzzle's entries.
    case entry(Int)
    case nextEntry(by: Int)
    case nextClue
    /// The button beside something that is said, and putting it away.
    case way(String)
    case dismiss(String)

    // A theme entry
    case lift(String)
    case hold(row: Int, col: Int)
    case addTheme(String)
    case removeTheme(String)

    // Words that fit, and fixes
    case listWords(limit: Int?)
    case word(String)
    case excludeWord(String)
    case findFixes
    case fix(Int)
    case retryWords
    /// The letters that were found have been drawn, and can go in.
    case placed

    // Clues
    case writeClue(String)
    case leaveClue
    case useOffer
    case ignoreClueWarning(String)
    case nameEntry(caret: Int)

    /// A warning in Review.
    case ignore(String, Bool)

    // What a screen of its own changes
    case symmetry(String)
    case minScore(Int)
    case allowWord(String)
    case title(String)
    case byline(String)
    case revealer(String, Bool)

    var json: String {
        let data = try? JSONSerialization.data(withJSONObject: object)
        return data.map { String(decoding: $0, as: UTF8.self) } ?? "{}"
    }

    private var object: [String: Any] {
        switch self {
        case .command(let id): ["do": "command", "id": id]
        case .key(let key, let shift): ["do": "key", "key": key, "shift": shift]
        case .square(let square): ["do": "square", "square": square]
        case .area(let anchor, let focus): ["do": "area", "anchor": anchor, "focus": focus]
        case .draw(let adding, let squares): ["do": "draw", "adding": adding, "squares": squares]
        case .entry(let entry): ["do": "entry", "entry": entry]
        case .nextEntry(let by): ["do": "nextEntry", "by": by]
        case .nextClue: ["do": "nextClue"]
        case .way(let key): ["do": "way", "key": key]
        case .dismiss(let key): ["do": "dismiss", "key": key]
        case .lift(let letters): ["do": "lift", "letters": letters]
        case .hold(let row, let col): ["do": "hold", "row": row, "col": col]
        case .addTheme(let answer): ["do": "addTheme", "answer": answer]
        case .removeTheme(let letters): ["do": "removeTheme", "letters": letters]
        case .listWords(let limit): ["do": "listWords", "limit": limit as Any? ?? NSNull()]
        case .word(let word): ["do": "word", "word": word]
        case .excludeWord(let word): ["do": "excludeWord", "word": word]
        case .findFixes: ["do": "findFixes"]
        case .fix(let fix): ["do": "fix", "fix": fix]
        case .retryWords: ["do": "retryWords"]
        case .placed: ["do": "placed"]
        case .writeClue(let text): ["do": "writeClue", "text": text]
        case .leaveClue: ["do": "leaveClue"]
        case .useOffer: ["do": "useOffer"]
        case .ignoreClueWarning(let id): ["do": "ignoreClueWarning", "id": id]
        case .nameEntry(let caret): ["do": "nameEntry", "caret": caret]
        case .ignore(let id, let ignored): ["do": "ignore", "id": id, "ignored": ignored]
        case .symmetry(let symmetry):
            Self.change(["type": "setRule", "rules": ["symmetry": symmetry]])
        case .minScore(let score):
            Self.change(["type": "setAutofill", "settings": ["minScore": score]])
        case .allowWord(let word): Self.change(["type": "allow", "word": word])
        // One step for as long as somebody goes on typing.
        case .title(let title): Self.change(["type": "setMeta", "meta": ["title": title]], join: "title")
        case .byline(let byline): Self.change(["type": "setMeta", "meta": ["byline": byline]], join: "byline")
        case .revealer(let letters, let on):
            Self.change([
                "type": "setAnswer", "letters": letters, "fields": ["revealer": on ? true as Any : NSNull()],
            ])
        }
    }
    private static func change(_ command: [String: Any], join: String? = nil) -> [String: Any] {
        var press: [String: Any] = ["do": "change", "command": command]
        if let join { press["join"] = join }
        return press
    }
}

/// How the cursor moves as someone types: the same choices as in a room, by the desk's names.
public struct DeskTyping: Codable, Sendable, Equatable {
    public enum EndOfWord: String, Codable, Sendable {
        case firstBlank = "first-blank"
        case nextClue = "next-clue"
    }
    public enum Space: String, Codable, Sendable {
        case clearAndAdvance = "clear-and-advance"
        case switchDirection = "switch-direction"
    }
    public var skipFilledInWord: Bool
    public var endOfWord: EndOfWord
    public var backspaceIntoPreviousWord: Bool
    public var space: Space
    public var skipFinishedClues: Bool

    public init(
        skipFilledInWord: Bool, endOfWord: EndOfWord, backspaceIntoPreviousWord: Bool, space: Space,
        skipFinishedClues: Bool
    ) {
        self.skipFilledInWord = skipFilledInWord
        self.endOfWord = endOfWord
        self.backspaceIntoPreviousWord = backspaceIntoPreviousWord
        self.space = space
        self.skipFinishedClues = skipFinishedClues
    }
}

/// A new puzzle, for `StudioDesk.create`.
public struct DeskNewPuzzle: Codable, Sendable {
    public var rows: Int
    public var cols: Int
    public var preset: String
    public var symmetry: String
    /// As a maker writes them.
    public var themeEntries: [String]

    public init(rows: Int, cols: Int, preset: String, symmetry: String, themeEntries: [String]) {
        self.rows = rows
        self.cols = cols
        self.preset = preset
        self.symmetry = symmetry
        self.themeEntries = themeEntries
    }
}

public struct DeskPressed: Codable, Sendable, Equatable {
    public let changed: Bool
    /// What was refused, in words.
    public let refused: String?

    /// It came to nothing, and nothing was said.
    public static let nothing = DeskPressed(changed: false, refused: nil)
}
