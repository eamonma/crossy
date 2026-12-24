// What a maker still has to see to: problems stop publishing (design/studio/ARCHITECTURE.md, section 5.1),
// warnings can be ignored. Each is a code with its facts; the words are the copy catalog's. Pinned by
// vectors/studio/check.json, warnings.json and publish.json; the twin of packages/studio/src/check.ts and
// `publishProblems`. Turning a puzzle into the one people solve is the server's.
import CrossyEngine

public enum ProblemCode: String, Sendable, CaseIterable {
    case squareEmpty = "SQUARE_EMPTY"
    /// A letter is still a suggestion (INV-S12).
    case suggestionNotAccepted = "SUGGESTION_NOT_ACCEPTED"
    /// A filled entry has no clue. An entry that is not filled is counted by its empty squares.
    case clueMissing = "CLUE_MISSING"
    /// An entry's clue came from elsewhere and was not accepted (INV-S12).
    case clueNotAccepted = "CLUE_NOT_ACCEPTED"
    /// A clue names an entry that has gone.
    case clueReferenceMissing = "CLUE_REFERENCE_MISSING"
    /// Counts are on and nobody has written the answer down.
    case answerFormGuessed = "ANSWER_FORM_GUESSED"
    case titleMissing = "TITLE_MISSING"
    /// A room cannot play these yet.
    case notPlayableBars = "NOT_PLAYABLE_BARS"
    case notPlayableGiven = "NOT_PLAYABLE_GIVEN"
    case oversizeGrid = "OVERSIZE_GRID"
}

public enum WarningCode: String, Sendable, CaseIterable {
    /// Black squares whose partner is not black.
    case notSymmetric = "NOT_SYMMETRIC"
    case tooManyWords = "TOO_MANY_WORDS"
    case entryTooShort = "ENTRY_TOO_SHORT"
    /// Squares in fewer than two entries.
    case squareUnchecked = "SQUARE_UNCHECKED"
    /// Squares cut off from the largest part of the grid.
    case notConnected = "NOT_CONNECTED"
    /// One for each answer in the grid more than once.
    case repeatedAnswer = "REPEATED_ANSWER"
    /// One for each word shared by different answers.
    case repeatedWord = "REPEATED_WORD"
    case themeEntryNotInGrid = "THEME_ENTRY_NOT_IN_GRID"
    /// A clue names an entry whose answer was another when the reference was made.
    case referenceChanged = "REFERENCE_CHANGED"
}

/// What some codes say beside where they are.
public enum FindingData: Sendable, Equatable, Unlogged {
    /// `OVERSIZE_GRID`.
    case size(rows: Int, cols: Int, max: Int)
    /// `TOO_MANY_WORDS`.
    case words(count: Int, max: Int)
    /// `ENTRY_TOO_SHORT`.
    case shortest(Int)
    /// `REPEATED_WORD`. `guessed` when one of the answers has not been written down, so its words are not
    /// known for certain.
    case word(String, guessed: Bool)
}

/// One for each code, with everything it is about. Nil is a kind of thing it is not about.
public struct Finding<Code: Sendable & Equatable>: Sendable, Equatable, Unlogged {
    public let code: Code
    public let squares: [Int]?
    public let entries: [Place]?
    public let letters: [Letters]?
    public let data: FindingData?

    init(
        _ code: Code, squares: [Int]? = nil, entries: [Place]? = nil, letters: [Letters]? = nil,
        data: FindingData? = nil
    ) {
        self.code = code
        self.squares = squares
        self.entries = entries
        self.letters = letters
        self.data = data
    }
}

/// Must be fixed before publishing.
public typealias Problem = Finding<ProblemCode>
/// Can be ignored.
public typealias PuzzleWarning = Finding<WarningCode>

public struct PublishProblems: Sendable, Equatable {
    /// Any of these stops it.
    public let errors: [Problem]
    public let warnings: [PuzzleWarning]
}

public func publishProblems(_ document: StudioDocument, _ view: PuzzleView) -> PublishProblems {
    PublishProblems(errors: check(document, view), warnings: warnings(document, view))
}

/// The most rows or columns a room plays (DESIGN.md, D13).
private let playableSide = 25

/// What stops the puzzle being published. `view` is the document's own.
public func check(_ document: StudioDocument, _ view: PuzzleView) -> [Problem] {
    let grid = document.grid
    var problems: [Problem] = []
    func forSquares(_ code: ProblemCode, _ test: (Square) -> Bool) {
        let found = grid.squares.indices.filter { grid.squares[$0].isOpen && test(grid.squares[$0]) }
        if !found.isEmpty { problems.append(Problem(code, squares: found)) }
    }
    func forEntries(_ code: ProblemCode, _ test: (EntryView) -> Bool) {
        let found = view.entries.filter { $0.letters != nil && test($0) }
        if !found.isEmpty { problems.append(Problem(code, entries: found.map(\.place))) }
    }

    forSquares(.squareEmpty) { $0.fill == nil }
    forSquares(.suggestionNotAccepted) { $0.suggested }
    forEntries(.clueMissing) { $0.clue == nil }
    forEntries(.clueNotAccepted) { $0.clue?.accepted == false }
    forEntries(.clueReferenceMissing) { entry in
        let places = references(document, entry).compactMap(\.place)
        return places.contains { view.slices.number(at: $0) == nil }
    }
    if document.rules.enumerations {
        forEntries(.answerFormGuessed) { recordOf(document, $0)?.count == nil }
    }
    if trimmed(document.meta.title).isEmpty { problems.append(Problem(.titleMissing)) }
    forSquares(.notPlayableBars) { $0.barRight || $0.barBelow }
    forSquares(.notPlayableGiven) { $0.given }
    if grid.rows > playableSide || grid.cols > playableSide {
        let size = FindingData.size(rows: grid.rows, cols: grid.cols, max: playableSide)
        problems.append(Problem(.oversizeGrid, data: size))
    }
    return problems
}

private func recordOf(_ document: StudioDocument, _ entry: EntryView) -> AnswerRecord? {
    entry.letters.flatMap { document.answers[$0] }
}

/// The references in the clue an entry shows.
private func references(_ document: StudioDocument, _ entry: EntryView) -> [CluePart] {
    recordOf(document, entry)?.shownClue?.parts.filter(\.isReference) ?? []
}

/// Where the puzzle breaks its own rules, and other things a maker would want to know.
public func warnings(_ document: StudioDocument, _ view: PuzzleView) -> [PuzzleWarning] {
    let rules = document.rules
    let entries = view.entries
    let blocks = view.slices.pattern.blocks
    var found: [PuzzleWarning] = []

    let lopsided = blocks.sorted().filter { square in
        !blocks.isSuperset(of: view.slices.partners(of: square))
    }
    if !lopsided.isEmpty { found.append(.init(.notSymmetric, squares: lopsided)) }

    if let most = rules.maxWordCount, entries.count > most {
        found.append(.init(.tooManyWords, data: .words(count: entries.count, max: most)))
    }
    let short = entries.filter { $0.squares.count < rules.minEntryLength }
    if !short.isEmpty {
        let shortest = FindingData.shortest(rules.minEntryLength)
        found.append(.init(.entryTooShort, entries: short.map(\.place), data: shortest))
    }
    if !rules.uncheckedAllowed {
        let structure = view.slices.structure
        let unchecked = openSquares(document).filter {
            structure.entryIndex(at: $0, .across) == nil
                || structure.entryIndex(at: $0, .down) == nil
        }
        if !unchecked.isEmpty { found.append(.init(.squareUnchecked, squares: unchecked)) }
    }
    if rules.connected {
        let cutOff = squaresCutOff(document, view)
        if !cutOff.isEmpty { found.append(.init(.notConnected, squares: cutOff)) }
    }
    found += repeats(document, entries)

    let waiting = view.notInGrid.filter { letters in
        let record = document.answers[letters]
        return record?.themeEntry == true && record?.required == true
    }
    if !waiting.isEmpty { found.append(.init(.themeEntryNotInGrid, letters: waiting)) }

    let changed = entries.filter { entry in
        references(document, entry).contains { part in
            // An entry that is empty for now has not changed its answer yet.
            guard let was = part.was, let place = part.place,
                let now = entries.first(where: { $0.place == place })?.letters
            else { return false }
            return now != was
        }
    }
    if !changed.isEmpty { found.append(.init(.referenceChanged, entries: changed.map(\.place))) }
    return found
}

private func openSquares(_ document: StudioDocument) -> [Int] {
    document.grid.squares.indices.filter { document.grid.squares[$0].isOpen }
}

/// Squares outside the largest part of the grid; entries join squares into parts.
private func squaresCutOff(_ document: StudioDocument, _ view: PuzzleView) -> [Int] {
    let structure = view.slices.structure
    var seen: Set<Int> = []
    var parts: [[Int]] = []
    for start in openSquares(document) where seen.insert(start).inserted {
        var part = [start]
        var next = 0
        while next < part.count {
            let square = part[next]
            next += 1
            let across = structure.entry(at: square, .across)?.squares ?? []
            let down = structure.entry(at: square, .down)?.squares ?? []
            part += (across + down).filter { seen.insert($0).inserted }
        }
        parts.append(part)
    }
    // The first of equals.
    let most = parts.map(\.count).max() ?? 0
    if let largest = parts.firstIndex(where: { $0.count == most }) { parts.remove(at: largest) }
    return parts.flatMap { $0 }.sorted()
}

/// Words too small to matter when they repeat.
private let smallWords: Set<String> = ["THE", "AND", "FOR"]

/// The words of an answer as written: "hot dog" is HOT and DOG, "abby's" is ABBYS.
private func wordsOf(_ written: String) -> [String] {
    let words = written.unicodeScalars.split { scalar in
        switch scalar {
        case "A"..."Z", "a"..."z", "0"..."9", "'", "\u{2019}": return false
        default: return true
        }
    }
    return words.map { lettersOf(String($0)) }.filter { $0.count > 2 && !smallWords.contains($0) }
}

/// Lists by key, in the order the keys first came.
private struct Grouped<Value> {
    private(set) var keys: [String] = []
    private var lists: [String: [Value]] = [:]

    subscript(key: String) -> [Value] { lists[key] ?? [] }

    mutating func add(_ value: Value, to key: String) {
        if lists[key] == nil { keys.append(key) }
        lists[key, default: []].append(value)
    }
}

private func repeats(_ document: StudioDocument, _ entries: [EntryView]) -> [PuzzleWarning] {
    var places = Grouped<Place>()
    for entry in entries {
        if let letters = entry.letters { places.add(entry.place, to: letters) }
    }
    var answers = Grouped<Letters>()
    for letters in places.keys {
        for word in wordsOf(document.answers[letters]?.answer ?? letters)
        where !answers[word].contains(letters) {
            answers.add(letters, to: word)
        }
    }
    var found: [PuzzleWarning] = []
    for letters in places.keys where places[letters].count > 1 {
        found.append(.init(.repeatedAnswer, entries: places[letters], letters: [letters]))
    }
    for word in answers.keys where answers[word].count > 1 {
        let shared = answers[word]
        let guessed = shared.contains { document.answers[$0]?.answer == nil }
        found.append(
            .init(
                .repeatedWord, entries: shared.flatMap { places[$0] }, letters: shared,
                data: .word(word, guessed: guessed)))
    }
    return found
}
