// What there is to draw, as `read` gives it (packages/studio-desk/src/host/view.ts and desk.ts). Every
// field is the desk's, under the desk's own name, and nothing is worked out here.

public enum DeskPart: String, Codable, Sendable, CaseIterable {
    case puzzle, place, hand, says, autofill, words, clues, review
}
public enum DeskStep: String, Codable, Sendable, CaseIterable {
    case theme, fill, clues, review
}
public struct DeskAt: Codable, Sendable, Hashable {
    public let dir: DeskDirection
    public let row: Int
    public let col: Int
}

// MARK: - The puzzle

public struct DeskPuzzle: Codable, Sendable, Equatable {
    public struct Entry: Codable, Sendable, Equatable {
        public struct Clue: Codable, Sendable, Equatable {
            public let id: String
            public let text: String
            public let state: String
            public let accepted: Bool
        }
        /// A clue the answer had when it was spelled another way.
        public struct Offer: Codable, Sendable, Equatable {
            public let letters: String
            public let text: String
        }
        public let dir: DeskDirection
        public let row: Int
        public let col: Int
        public let number: Int
        /// "17 Across", and "17A".
        public let name: String
        public let tag: String
        public let squares: [Int]
        /// Nil until every square has a letter.
        public let letters: String?
        /// "S?AR".
        public let pattern: String
        /// The entries that cross it, by their place among the entries.
        public let crossings: [Int]
        public let locked: Bool
        public let themeEntry: Bool
        public let revealer: Bool
        public let clue: Clue?
        public let offer: Offer?
    }
    public struct ThemeEntry: Codable, Sendable, Equatable, Identifiable {
        public let letters: String
        public let written: String
        public let revealer: Bool
        public let required: Bool
        /// Its place among the entries. Nil: it is not in the grid.
        public let entry: Int?
        public let tooLong: Bool
        public var id: String { letters }
    }
    /// How many things each step has left. No theme entries: `theme` is nil.
    public struct Left: Codable, Sendable, Equatable {
        public let theme: Int?
        public let fill: Int
        public let clues: Int
        public let review: Int
    }
    public struct Numbers: Codable, Sendable, Equatable {
        public let wordCount: Int
        public let blackSquares: Int
        public let openSquares: Int
        public let filledSquares: Int
        public let filledEntries: Int
        public let cluedEntries: Int
        public let suggestedSquares: Int
        public let uncheckedSquares: Int
    }
    public struct Rules: Codable, Sendable, Equatable {
        public let preset: String
        public let symmetry: String
        public let minEntryLength: Int
        public let uncheckedAllowed: Bool
        public let connected: Bool
        public let maxWordCount: Int?
        public let enumerations: Bool
    }
    /// A warning about the black squares alone.
    public struct PatternWarning: Codable, Sendable, Equatable {
        public let code: String
        public let text: String
        public let squares: [Int]
    }

    public let id: String
    public let editable: Bool
    public let cols: Int
    public let rows: Int
    public let blocks: Set<Int>
    public let voids: Set<Int>
    public let suggestedBlocks: Set<Int>
    /// By square. "" where there is none.
    public let letters: [String]
    public let suggested: Set<Int>
    public let circled: Set<Int>
    public let shaded: Set<Int>
    public let locked: Set<Int>
    public let theme: Set<Int>
    /// Across then down, each by number.
    public let entries: [Entry]
    public let themeEntries: [ThemeEntry]
    public let left: Left
    public let firstStep: DeskStep
    public let numbers: Numbers
    public let title: String
    public let byline: String
    public let rules: Rules
    public let minScore: Int
    public let excluded: [String]
    public let pattern: [PatternWarning]
}

// MARK: - The maker

public struct DeskPlace: Codable, Sendable, Equatable {
    public enum Tool: String, Codable, Sendable { case select, blackSquares }
    public struct Trying: Codable, Sendable, Equatable {
        public let squares: [Int]
        public let values: [String]
    }
    /// The grid is asked for an entry, for the clue of this one.
    public struct Asking: Codable, Sendable, Equatable {
        public struct Aim: Codable, Sendable, Equatable {
            public let square: Int
            public let direction: DeskDirection
        }
        public let aim: Aim?
    }
    public let cursor: Int
    public let direction: DeskDirection
    /// The entry the cursor is in and the one that crosses it there, by their place among the entries.
    public let entry: Int?
    public let crossing: Int?
    public let area: [Int]?
    public let selecting: Bool
    public let tool: Tool
    public let trying: Trying?
    public let rebus: String?
    public let asking: Asking?

    /// Before there is a puzzle.
    public static let start = DeskPlace(
        cursor: 0, direction: .across, entry: nil, crossing: nil, area: nil, selecting: false, tool: .select,
        trying: nil, rebus: nil, asking: nil)
}

/// A theme entry held over the grid.
public struct DeskHand: Codable, Sendable, Equatable {
    public struct Pair: Codable, Sendable, Equatable {
        public let letters: String
        public let to: DeskAt
        public let squares: [Int]
    }
    public struct Effect: Codable, Sendable, Equatable {
        /// It can be put down here. When it cannot, `squares` are in the way.
        public let can: Bool
        public let clears: [Int]?
        public let changes: Int?
        public let adds: [Int]?
        public let removes: [Int]?
        public let leaves: [String]?
        public let squares: [Int]?
    }
    public let letters: String
    public let to: DeskAt
    public let squares: [Int]
    public let from: DeskAt?
    /// The theme entry that balances it, which goes where it goes.
    public let pair: Pair?
    public let effect: Effect
    /// What putting it down does, in words, or why it cannot be. "" when it only fills empty squares.
    public let says: String
    /// Entries it fits as they are, best first.
    public let places: [Int]
}

/// Something said: a refusal goes at the next press, news when another step is made, and what is so for
/// now when it is no longer so.
public struct DeskSaying: Codable, Sendable, Equatable, Identifiable {
    public enum Kind: String, Codable, Sendable { case refusal, news, now }
    public let kind: Kind
    public let key: String
    public let text: String
    /// The name of a button beside it.
    public let way: String?
    public var id: String { key }
}

/// A command as it stands where the maker is.
public struct DeskCommand: Codable, Sendable, Equatable, Identifiable {
    public let id: String
    public let title: String
    /// For a button where the place says what it acts on.
    public let short: String
    public let group: String
    public let target: String
    /// Why it cannot run. Nil when it can.
    public let reason: String?
    /// What else it does, in words.
    public let preview: String?
    /// The letters it would take out, by square.
    public let loses: [Int]
    /// On or off, for a switch.
    public let checked: Bool?
}

// MARK: - Filling

public struct DeskAutofill: Codable, Sendable, Equatable {
    public struct Run: Codable, Sendable, Equatable {
        public enum Status: String, Codable, Sendable { case working, ended }
        public enum Kind: String, Codable, Sendable { case fill, build }
        public struct Progress: Codable, Sendable, Equatable {
            public let filled: Int
            public let entries: Int
            public let hardest: [DeskAt]
            public let arrangements: Int
            public let patterns: Int
        }
        public let status: Status
        public let kind: Kind
        public let progress: Progress
        /// The squares it may fill, when it was asked for some of them.
        public let squares: [Int]?
        /// "filled", "cannotBeFilled", "ranOutOfTime", "stopped" or "failed".
        public let ending: String?
        /// The letters are in, or never will be.
        public let placed: Bool
        /// The grid has changed since it ended.
        public let stale: Bool
    }
    /// The word list.
    public struct Words: Codable, Sendable, Equatable {
        public enum Status: String, Codable, Sendable { case loading, failed, ready }
        public let status: Status
        public let share: Double?
    }
    public struct Survey: Codable, Sendable, Equatable {
        public let fillable: String
        /// By entry: the words left for one that is not filled.
        public let words: [Int?]
        /// By square: how many letters still fit.
        public let letters: [Int]
    }
    public struct Fixes: Codable, Sendable, Equatable {
        public enum Status: String, Codable, Sendable { case idle, looking, done }
        public struct Fix: Codable, Sendable, Equatable {
            public let text: String
            /// What it takes from the puzzle. "" when nothing.
            public let cost: String
            public let squares: [Int]
            public let works: String
        }
        public let status: Status
        public let list: [Fix]
        public let says: String?
    }
    public let run: Run?
    public let words: Words
    /// Nil until it is known, and while the black squares have changed since.
    public let survey: Survey?
    public let fixes: Fixes
}

public struct DeskWords: Codable, Sendable, Equatable {
    public struct Word: Codable, Sendable, Equatable, Identifiable {
        public enum Works: String, Codable, Sendable { case yes, notSure, no }
        public let word: String
        public let score: Int
        public let works: Works
        /// What it does to the entries that cross it.
        public let note: String?
        public var id: String { word }
    }
    /// The entry they are for, by its place among the entries.
    public let entry: Int
    /// "idle", "looking" or "done".
    public let status: String
    public let behind: Bool
    /// How many fit. Nil for an entry that is filled.
    public let heading: String?
    /// Why none does.
    public let why: String?
    /// What to say where the list is empty.
    public let none: String?
    public let list: [Word]
    /// The word last put in from the list.
    public let put: String?
}

// MARK: - Clues and Review

public struct DeskClues: Codable, Sendable, Equatable {
    public struct Counts: Codable, Sendable, Equatable {
        public let total: Int
        public let noClue: Int
        public let suggested: Int
        public let warning: Int
        public let draft: Int
        public let final: Int
        public let notFilled: Int
    }
    public struct Warning: Codable, Sendable, Equatable, Identifiable {
        public let id: String
        public let text: String
        public let entry: Int?
    }
    /// The clue being written. Nil where the entry is not filled.
    public struct Field: Codable, Sendable, Equatable {
        public let text: String
        public let final: Bool
        public let accepted: Bool
        /// Where the caret goes, when the desk has just changed the text.
        public let caret: Int?
    }
    public struct Definition: Codable, Sendable, Equatable {
        public struct Meaning: Codable, Sendable, Equatable {
            public struct Group: Codable, Sendable, Equatable {
                public struct Sense: Codable, Sendable, Equatable { public let text: String }
                public let headword: String
                public let senses: [Sense]
            }
            public struct Name: Codable, Sendable, Equatable {
                public let title: String
                public let text: String
            }
            public let groups: [Group]
            public let names: [Name]
        }
        /// "loading", "failed" or "ready".
        public let status: String
        public let definition: Meaning?
    }
    /// How far the clues are.
    public let heading: String
    public let counts: Counts
    /// By entry: "notFilled", "noClue", "suggested", "warning", "draft" or "final".
    public let states: [String]
    /// By entry.
    public let warnings: [[Warning]]
    public let field: Field?
    public let definition: Definition?
}

public struct DeskReview: Codable, Sendable, Equatable {
    public struct Row: Codable, Sendable, Equatable, Identifiable {
        public enum Kind: String, Codable, Sendable { case error, toFinish, warning }
        public struct Place: Codable, Sendable, Equatable {
            public let square: Int
            public let dir: DeskDirection?
        }
        public let id: String
        public let kind: Kind
        public let text: String
        public let advice: String?
        /// The step where it is put right.
        public let about: DeskStep
        public let places: [Place]
        public let ignored: Bool
    }
    public let ready: Bool
    public let heading: String
    public let toDo: String?
    /// What is wrong, then what is not done yet, then warnings.
    public let list: [Row]
    /// How many clues have warnings, in words.
    public let clues: String?
}

/// What a search did to the letters, step by step (packages/studio-desk/src/host/story.ts).
public struct DeskStory: Codable, Sendable, Equatable {
    /// Numbers end to end.
    public let steps: [Int]
    /// The step to ask from next.
    public let next: Int
    /// The squares of each entry the steps name. Told with the first step.
    public let entries: [[Int]]?
    /// By square: the step that gave it the letter it ended with, or -1. Told once the search is over.
    public let settled: [Int]?
}

/// What would become of what has been written so far as a new theme entry.
public struct DeskWritten: Codable, Sendable, Equatable {
    public let letters: Int
    public let can: Bool
    public let says: String
}

// MARK: - An answer

/// A part is in the answer when it has changed since the versions the host said it had. `hand` and `words`
/// may be there and be nothing.
struct DeskAnswer: Decodable {
    let versions: [String: Int]
    let puzzle: DeskPuzzle?
    let place: DeskPlace?
    let hand: DeskHand??
    let says: [DeskSaying]?
    let autofill: DeskAutofill?
    let words: DeskWords??
    let clues: DeskClues?
    let review: DeskReview?
    let commands: [DeskCommand]?
    let story: DeskStory?
    let written: DeskWritten?

    private enum Key: String, CodingKey {
        case versions, puzzle, place, hand, says, autofill, words, clues, review, commands, story, written
    }
    init(from decoder: any Decoder) throws {
        let answer = try decoder.container(keyedBy: Key.self)
        func maybe<T: Decodable>(_ key: Key) throws -> T?? {
            answer.contains(key) ? .some(try answer.decodeIfPresent(T.self, forKey: key)) : .none
        }
        versions = try answer.decode([String: Int].self, forKey: .versions)
        puzzle = try answer.decodeIfPresent(DeskPuzzle.self, forKey: .puzzle)
        place = try answer.decodeIfPresent(DeskPlace.self, forKey: .place)
        hand = try maybe(.hand)
        says = try answer.decodeIfPresent([DeskSaying].self, forKey: .says)
        autofill = try answer.decodeIfPresent(DeskAutofill.self, forKey: .autofill)
        words = try maybe(.words)
        clues = try answer.decodeIfPresent(DeskClues.self, forKey: .clues)
        review = try answer.decodeIfPresent(DeskReview.self, forKey: .review)
        commands = try answer.decodeIfPresent([DeskCommand].self, forKey: .commands)
        story = try answer.decodeIfPresent(DeskStory.self, forKey: .story)
        written = try answer.decodeIfPresent(DeskWritten.self, forKey: .written)
    }
}
