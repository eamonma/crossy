// Putting theme entries in the grid, and moving them. The maker does it by hand, so it may change what is
// theirs. What closes an entry goes in as a suggestion: held while the entry stands, and taken along when it
// moves (design/studio/ARCHITECTURE.md, section 4.1). Pinned by vectors/studio/place.json; the twin of
// packages/studio/src/place.ts.

public struct ThemePlacement: Sendable, Equatable, Unlogged {
    public let letters: Letters
    public let to: Place
    /// Where it is now, for one that is in the grid already.
    public let from: Place?

    public init(_ letters: Letters, to: Place, from: Place? = nil) {
        self.letters = letters
        self.to = to
        self.from = from
    }
}

/// Why an entry cannot stand where it was put, and the squares that say so.
public struct CannotPlace: Error, Sendable, Equatable {
    public enum Why: String, Sendable {
        /// It would go past the edge, or over a square that is not part of the grid.
        case outside
        /// A locked letter is in the way, or in the entry that was to move.
        case locked
        /// A bar would cut it in two, or stand where it needs a black square.
        case bar
        /// Two of the entries need one square for different things.
        case overlap
        /// The black square that closes it has a partner inside an entry.
        case symmetry
    }

    public let why: Why
    public let squares: [Int]
}

/// The commands that put these entries where they are to go, together, so that two which are partners can
/// move as one. Run as one step. Letters and black squares in the way give way; nothing is changed when one
/// of the entries cannot stand.
public func placeThemeEntries(
    _ document: StudioDocument, _ placements: [ThemePlacement], view: PuzzleView? = nil
) -> Result<[StudioCommand], CannotPlace> {
    let view = view ?? derive(document)
    var plan = Plan(document: document, view: view)
    do throws(CannotPlace) {
        for placement in placements { try plan.add(placement) }
        return .success(try plan.commands())
    } catch {
        return .failure(error)
    }
}

private struct Plan {
    let document: StudioDocument
    let view: PuzzleView
    var lifted: [EntryView] = []
    /// The squares to fill, in order, and what each is to hold.
    var squares: [Int] = []
    var put: [Int: String] = [:]
    /// Squares that have to be black, where the entry does not end at the edge or a bar.
    var ends: [Int] = []

    init(document: StudioDocument, view: PuzzleView) {
        self.document = document
        self.view = view
    }

    private func hold(_ why: CannotPlace.Why, _ found: [Int]) throws(CannotPlace) {
        if !found.isEmpty { throw CannotPlace(why: why, squares: found) }
    }

    mutating func add(_ placement: ThemePlacement) throws(CannotPlace) {
        let grid = document.grid
        let (to, letters) = (placement.to, placement.letters)
        let old = view.entries.first { $0.place == placement.from && $0.letters == letters }
        if let old { lifted.append(old) }
        let values =
            old?.squares.map { view.slices.letters[$0] ?? "" } ?? letters.map { String($0) }

        let isAcross = to.dir == .across
        let start = isAcross ? to.col : to.row
        let side = isAcross ? grid.cols : grid.rows
        let isInside = (0..<grid.rows).contains(to.row) && (0..<grid.cols).contains(to.col)
        guard isInside, start + values.count <= side else {
            throw CannotPlace(why: .outside, squares: [])
        }
        let step = isAcross ? 1 : grid.cols
        let first = to.row * grid.cols + to.col
        let own = values.indices.map { first + $0 * step }
        try hold(.outside, own.filter { grid.squares[$0].kind == .void })

        func barAfter(_ i: Int) -> Bool {
            let square = grid.squares[i]
            return square.isOpen && (isAcross ? square.barRight : square.barBelow)
        }
        try hold(.bar, own.dropLast().filter(barAfter))
        let pairs = Array(zip(own, values))
        try hold(.overlap, pairs.filter { (put[$0.0] ?? $0.1) != $0.1 }.map(\.0))
        for (i, value) in pairs where put.updateValue(value, forKey: i) == nil {
            squares.append(i)
        }
        guard let last = own.last else { return }
        if start > 0, !barAfter(first - step) { ends.append(first - step) }
        if start + own.count < side, !barAfter(last) { ends.append(last + step) }
    }

    func commands() throws(CannotPlace) -> [StudioCommand] {
        try hold(.overlap, unique(ends.filter { put[$0] != nil }))
        let out = lettersToLift()
        let changed = squares.filter { isLocked($0) && view.slices.letters[$0] != put[$0] }
        try hold(.locked, out.filter(isLocked) + changed)

        var run = Commands(document: document)
        run.add(.clear(out))
        run.add(.removeBlock(squares.filter { run.kind($0) == .block }))

        let closing = unique(ends).filter { run.kind($0) == .open }
        let partners = { (i: Int) in view.slices.partners(of: i) }
        let around = closing.flatMap { [$0] + partners($0) }.filter { run.kind($0) == .open }
        try hold(.symmetry, closing.filter { partners($0).contains { put[$0] != nil } })
        try hold(.locked, around.filter(isLocked))
        run.add(.clear(around))
        run.add(.fill(squares, values: squares.map { put[$0] ?? "" }))
        run.add(.suggest([], values: [], blocks: closing))
        try hold(.bar, closing.filter { run.kind($0) == .open })

        // What closed the old place goes along, unless the maker drew it or something still holds it.
        let free = derive(run.document).slices.suggestedBlocks
        let closed = lifted.flatMap { view.slices.closingBlocks($0.place.dir, $0.squares) }
        run.add(.removeBlock(closed.filter(free.contains)))
        return run.commands
    }

    /// The letters that go with the entries. One that a crossing theme entry has too stays with it.
    private func lettersToLift() -> [Int] {
        let places = Set(lifted.map(\.place))
        let staying = view.entries.filter { entry in
            (entry.themeEntry || entry.revealer) && !places.contains(entry.place)
        }
        let kept = Set(staying.flatMap(\.squares))
        return lifted.flatMap(\.squares).filter { put[$0] == nil && !kept.contains($0) }
    }

    private func isLocked(_ i: Int) -> Bool { document.grid.squares[i].isLocked }

    private func unique(_ list: [Int]) -> [Int] {
        var seen: Set<Int> = []
        return list.filter { seen.insert($0).inserted }
    }
}

/// Commands, and the document they lead to. One that changes nothing is left out.
private struct Commands {
    var document: StudioDocument
    var commands: [StudioCommand] = []

    mutating func add(_ command: StudioCommand) {
        let next = document.applying(command)
        if next != document { commands.append(command) }
        document = next
    }

    func kind(_ i: Int) -> Square.Kind { document.grid.squares[i].kind }
}
