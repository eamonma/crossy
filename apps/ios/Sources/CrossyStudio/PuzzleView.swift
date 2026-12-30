// Everything worked out from a document (INV-S3): what the grid draws and the entries the panels list.
// Pinned by vectors/studio/derive.json; the twin of packages/studio/src/derive.ts. The twin keeps the
// identity of what did not change, for a browser that compares by reference; these are values, and
// comparing them is the change test.
import CrossyEngine

/// What the grid draws.
public struct GridSlices: Sendable, Equatable, Unlogged {
    public let pattern: Pattern
    public let structure: Structure
    public let symmetry: Symmetry
    public fileprivate(set) var letters: [Int: String] = [:]
    /// Suggested letters.
    public fileprivate(set) var suggested: Set<Int> = []
    /// Black squares to draw gray: the Studio put them in, the maker has not accepted them, and nothing
    /// holds them. A black square is held, and drawn as the maker's own, while it or a partner of it closes
    /// an entry made only of the maker's letters, or while a partner of it is the maker's.
    public fileprivate(set) var suggestedBlocks: Set<Int> = []
    public fileprivate(set) var given: Set<Int> = []
    public fileprivate(set) var circled: Set<Int> = []
    public fileprivate(set) var shaded: Set<Int> = []
    /// The first square of each entry whose answer has a private note.
    public fileprivate(set) var notes: Set<Int> = []
    /// Entries whose every square is locked, and locked squares in none of them.
    public fileprivate(set) var lockedEntries: [Entry] = []
    public fileprivate(set) var loneLocks: Set<Int> = []
    /// Squares of theme entries and the revealer.
    public fileprivate(set) var themeSquares: Set<Int> = []

    public var rows: Int { pattern.rows }
    public var cols: Int { pattern.cols }

    /// Where a black square here would also go, under the puzzle's symmetry.
    public func partners(of square: Int) -> [Int] {
        partnersOf(rows: rows, cols: cols, symmetry, square)
    }

    /// The black squares that close an entry: the one before its first square and the one after its last.
    func closingBlocks(_ dir: Dir, _ squares: [Int]) -> [Int] {
        guard let first = squares.first, let last = squares.last else { return [] }
        var ends: [Int] = []
        if dir == .across {
            if first % cols > 0 { ends.append(first - 1) }
            if last % cols < cols - 1 { ends.append(last + 1) }
        } else {
            ends = [first - cols, last + cols]
        }
        return ends.filter { pattern.blocks.contains($0) }
    }

    /// `suggestedBlocks`, of the black squares that are suggestions.
    fileprivate func free(_ gray: Set<Int>) -> Set<Int> {
        if gray.isEmpty { return [] }
        // The black squares that hold their partners: the maker's, and those that close a word of theirs.
        var holds = pattern.blocks.subtracting(gray)
        for entry in structure.entries {
            let isMakers = entry.squares.allSatisfy {
                letters[$0] != nil && !suggested.contains($0)
            }
            if isMakers { holds.formUnion(closingBlocks(Dir(entry.direction), entry.squares)) }
        }
        return gray.filter { !holds.contains($0) && holds.isDisjoint(with: partners(of: $0)) }
    }

    /// The number of the entry that starts at a place today.
    public func number(at place: Place) -> Int? {
        guard place.row < rows, place.col < cols else { return nil }
        let square = place.row * cols + place.col
        let entry = structure.entry(at: square, place.dir.direction)
        return entry?.squares.first == square ? entry?.number : nil
    }
}

/// One entry, as a panel reads it.
public struct EntryView: Sendable, Equatable, Unlogged {
    public enum ClueState: String, Sendable {
        case draft
        case final
    }

    /// The clue an answer has (`shownClue`), as plain text.
    public struct ShownClue: Sendable, Equatable, Unlogged {
        public let id: String
        public let text: String
        public let state: ClueState
        public let accepted: Bool
    }

    public let place: Place
    public let number: Int
    public let squares: [Int]
    /// Nil until every square has a letter.
    public let letters: Letters?
    /// "??TL?N": a blank is a ?.
    public let pattern: String
    /// The entries that share a square with this one, square by square, as indexes into `entries`.
    public let crossings: [Int]
    public let locked: Bool
    public let themeEntry: Bool
    public let revealer: Bool
    public let clue: ShownClue?
    /// Letters of the answers last worked on here, whose clues can be offered.
    public let offers: [Letters]
}

/// The plain counts a panel shows.
public struct PuzzleNumbers: Sendable, Equatable {
    /// How many entries the grid has.
    public let wordCount: Int
    public let blackSquares: Int
    /// Squares that take a letter, and how many have one.
    public let openSquares: Int
    public let filledSquares: Int
    public let filledEntries: Int
    public let cluedEntries: Int
    public let suggestedSquares: Int
    /// Squares in only one entry.
    public let uncheckedSquares: Int
}

public struct PuzzleView: Sendable, Equatable, Unlogged {
    public let slices: GridSlices
    /// Across then down, each by number.
    public let entries: [EntryView]
    public let numbers: PuzzleNumbers
    /// Answers no entry spells, in letter order: theme entries waiting for a place, clues whose answer
    /// went.
    public let notInGrid: [Letters]
}

extension Dir {
    public var direction: Direction { self == .across ? .across : .down }
    var other: Dir { self == .across ? .down : .across }

    init(_ direction: Direction) { self = direction == .across ? .across : .down }
}

/// Work out the view.
public func derive(_ document: StudioDocument) -> PuzzleView {
    let marks = Marks(document.grid.squares)
    let pattern = Pattern(
        cols: document.grid.cols, rows: document.grid.rows, blocks: marks.blocks,
        voids: marks.voids, bars: marks.bars)
    var slices = GridSlices(
        pattern: pattern, structure: numberGrid(pattern), symmetry: document.rules.symmetry)
    slices.letters = marks.letters
    slices.suggested = marks.suggested
    slices.given = marks.given
    slices.circled = marks.circled
    slices.shaded = marks.shaded
    slices.suggestedBlocks = slices.free(marks.gray)

    let offers = offersByPlace(document)
    var spelled: Set<Letters> = []
    let entries = slices.structure.entries.map { entry in
        let view = EntryView(entry, slices, document, locked: marks.locked, offers: offers)
        if let letters = view.letters { spelled.insert(letters) }
        return view
    }
    for (entry, view) in zip(slices.structure.entries, entries) {
        if view.themeEntry || view.revealer { slices.themeSquares.formUnion(entry.squares) }
        if view.letters.flatMap({ document.answers[$0]?.note }) != nil {
            slices.notes.insert(entry.squares[0])
        }
        if view.locked { slices.lockedEntries.append(entry) }
    }
    slices.loneLocks = marks.locked.subtracting(slices.lockedEntries.flatMap(\.squares))

    let notInGrid = document.answers.keys.filter { !spelled.contains($0) }
    return PuzzleView(
        slices: slices, entries: entries, numbers: PuzzleNumbers(slices, entries),
        notInGrid: notInGrid.sorted(by: sortsBefore))
}

/// What the squares hold, by kind.
private struct Marks {
    var blocks: Set<Int> = []
    var gray: Set<Int> = []
    var voids: Set<Int> = []
    var bars: [Int: Pattern.Bars] = [:]
    var letters: [Int: String] = [:]
    var suggested: Set<Int> = []
    var given: Set<Int> = []
    var circled: Set<Int> = []
    var shaded: Set<Int> = []
    var locked: Set<Int> = []

    init(_ squares: [Square]) {
        for (i, square) in squares.enumerated() {
            switch square.kind {
            case .block:
                blocks.insert(i)
                if square.suggested { gray.insert(i) }
            case .void: voids.insert(i)
            case .open: add(square, i)
            }
        }
    }

    private mutating func add(_ square: Square, _ i: Int) {
        var sides: Pattern.Bars = []
        if square.barRight { sides.insert(.right) }
        if square.barBelow { sides.insert(.below) }
        if !sides.isEmpty { bars[i] = sides }
        letters[i] = square.fill
        if square.suggested { suggested.insert(i) }
        if square.given { given.insert(i) }
        if square.circle { circled.insert(i) }
        if square.shade != nil { shaded.insert(i) }
        if square.locked { locked.insert(i) }
    }
}

/// The answers with clues last worked on at each place, in letter order.
private func offersByPlace(_ document: StudioDocument) -> [Place: [Letters]] {
    var offers: [Place: [Letters]] = [:]
    for letters in document.answers.keys.sorted(by: sortsBefore) {
        guard let record = document.answers[letters], let place = record.lastEntry,
            !record.clues.isEmpty
        else { continue }
        offers[place, default: []].append(letters)
    }
    return offers
}

extension EntryView {
    fileprivate init(
        _ entry: Entry, _ slices: GridSlices, _ document: StudioDocument, locked: Set<Int>,
        offers: [Place: [Letters]]
    ) {
        let first = entry.squares[0]
        let dir = Dir(entry.direction)
        let place = Place(dir: dir, row: first / slices.cols, col: first % slices.cols)
        let values = entry.squares.map { slices.letters[$0] }
        let word = values.contains(nil) ? nil : values.compactMap { $0 }.joined()
        let record = word.flatMap { document.answers[$0] }
        let shown = record?.shownClue.map { clue in
            ShownClue(
                id: clue.id, text: clueText(clue.parts, numberOf: slices.number),
                state: clue.id == record?.final ? .final : .draft, accepted: clue.accepted)
        }
        let crossing = dir.other.direction
        self.init(
            place: place, number: entry.number, squares: entry.squares, letters: word,
            pattern: values.map { $0 ?? "?" }.joined(),
            crossings: entry.squares.compactMap {
                slices.structure.entryIndex(at: $0, crossing)
            },
            locked: entry.squares.allSatisfy(locked.contains),
            themeEntry: record?.themeEntry ?? false, revealer: record?.revealer ?? false,
            clue: shown, offers: record == nil ? offers[place] ?? [] : [])
    }
}

extension PuzzleNumbers {
    fileprivate init(_ slices: GridSlices, _ entries: [EntryView]) {
        let pattern = slices.pattern
        let squares = pattern.rows * pattern.cols
        let unchecked = (0..<squares).filter { square in
            let across = slices.structure.entryIndex(at: square, .across)
            let down = slices.structure.entryIndex(at: square, .down)
            return (across == nil) != (down == nil)
        }
        self.init(
            wordCount: entries.count, blackSquares: pattern.blocks.count,
            openSquares: squares - pattern.blocks.count - pattern.voids.count,
            filledSquares: slices.letters.count,
            filledEntries: entries.count { $0.letters != nil },
            cluedEntries: entries.count { $0.clue != nil },
            suggestedSquares: slices.suggested.count, uncheckedSquares: unchecked.count)
    }
}
