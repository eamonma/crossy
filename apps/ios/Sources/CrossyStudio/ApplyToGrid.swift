// The commands that change the grid. None of them touches `answers` (INV-S2).

extension StudioDocument {
    func applyingToGrid(_ command: StudioCommand) -> StudioDocument {
        var squares = grid.squares

        /// Change the open squares among some; the change gets each one's place in the list.
        func eachOpen(_ indexes: [Int], _ change: (inout Square, Int) -> Void) {
            for (n, i) in indexes.enumerated() where squares.indices.contains(i) {
                if squares[i].isOpen { change(&squares[i], n) }
            }
        }

        switch command {
        case .fill(let indexes, let values):
            eachOpen(indexes) { square, n in
                guard let letters = letters(values, n), !square.locked else { return }
                // The same letter keeps its standing, unless it was only suggested.
                if square.fill == letters && !square.suggested { return }
                square.removeLetter()
                square.fill = letters
            }
        case .clear(let indexes):
            eachOpen(indexes) { square, _ in if !square.locked { square.removeLetter() } }
        case .accept(let indexes):
            eachOpen(indexes) { square, _ in square.suggested = false }
            for i in indexes where squares.indices.contains(i) && squares[i].isSuggestedBlock {
                squares[i] = Square(.block)
            }
        case .lock(let indexes):
            eachOpen(indexes) { square, _ in
                guard square.fill != nil else { return }
                square.suggested = false
                square.locked = true
            }
        case .unlock(let indexes):
            eachOpen(indexes) { square, _ in square.locked = false }
        case .addBlock(let indexes, let alone):
            setBlocks(indexes, alone: alone, adding: true, &squares)
        case .removeBlock(let indexes, let alone):
            setBlocks(indexes, alone: alone, adding: false, &squares)
        case .setVoid(let indexes, let on):
            for i in indexes where squares.indices.contains(i) && !squares[i].isLocked {
                if (squares[i].kind == .void) != on { squares[i] = Square(on ? .void : .open) }
            }
        case .setCircle(let indexes, let on):
            eachOpen(indexes) { square, _ in square.circle = on }
        case .setGiven(let indexes, let on):
            eachOpen(indexes) { square, _ in square.given = on && square.fill != nil }
        case .setShade(let indexes, let shade):
            let kept = cut(shade ?? "", StudioLimits.line)
            eachOpen(indexes) { square, _ in square.shade = kept.isEmpty ? nil : kept }
        case .setBar(let index, .right, let on):
            eachOpen([index]) { square, _ in square.barRight = on }
        case .setBar(let index, .below, let on):
            eachOpen([index]) { square, _ in square.barBelow = on }
        case .resize(let rows, let cols):
            return resized(rows: clampSide(rows), cols: clampSide(cols))
        case .suggest(let indexes, let values, let run, let blocks, let replacing):
            suggest(blocks, replacing: replacing, &squares)
            guard let run, isRun(run.json) else { break }
            let number = (autofill.runs.keys.compactMap { Int($0) }.max() ?? 0) + 1
            eachOpen(indexes) { square, n in
                guard let letters = letters(values, n), square.takesLetter else { return }
                square.removeLetter()
                square.fill = letters
                square.suggested = true
                square.run = number
            }
            var runs = autofill.runs
            runs[String(number)] = .object(run.json)
            return with(squares: squares, runs: runs)
        default: return self
        }
        return with(squares: squares)
    }

    /// The Studio's black squares, once the suggestions they replace are out. With `takesLetter` this is the
    /// whole guard of INV-S16: the maker's letters, the black squares that are theirs or held, and with
    /// them every lock, are not free.
    private func suggest(_ blocks: [Int]?, replacing: [Int], _ squares: inout [Square]) {
        let free = blocks == nil ? [] : derive(self).slices.suggestedBlocks
        for i in replacing where squares.indices.contains(i) {
            if squares[i].isOpen, squares[i].suggested {
                squares[i].removeLetter()
            } else if free.contains(i) {
                // Its partners are black squares as free as it is, or none: otherwise it would be held.
                for n in withPartners(i) where free.contains(n) { squares[n] = Square(.open) }
            }
        }
        for i in blocks ?? [] where squares.indices.contains(i) && squares[i].kind != .void {
            let missing = withPartners(i).filter { squares[$0].kind != .block }
            guard missing.allSatisfy({ squares[$0].takesLetter && !hasBar($0, squares) })
            else { continue }
            for n in missing {
                squares[n] = Square(.block)
                squares[n].suggested = true
            }
        }
    }

    /// A bar on any side of a square. A black square there would take it off.
    private func hasBar(_ i: Int, _ squares: [Square]) -> Bool {
        let cols = grid.cols
        if squares[i].barRight || squares[i].barBelow { return true }
        if i % cols > 0, squares[i - 1].barRight { return true }
        return i >= cols && squares[i - cols].barBelow
    }

    /// A square and its partners, without those outside the grid.
    private func withPartners(_ i: Int) -> [Int] {
        let partners = partnersOf(rows: grid.rows, cols: grid.cols, rules.symmetry, i)
        return ([i] + partners).filter { grid.squares[$0].kind != .void }
    }

    private func setBlocks(
        _ indexes: [Int], alone: Bool, adding: Bool, _ squares: inout [Square]
    ) {
        for i in indexes where squares.indices.contains(i) {
            // A square outside the grid has no black square to place, nor its partners.
            guard squares[i].kind != .void else { continue }
            let group = alone ? [i] : withPartners(i)
            // Together or not at all, so a lock never leaves the pattern lopsided.
            if adding && group.contains(where: { squares[$0].isLocked }) { continue }
            for n in group
            where (squares[n].kind == .block) != adding || squares[n].isSuggestedBlock {
                squares[n] = Square(adding ? .block : .open)
            }
        }
    }

    /// The top left corner stays.
    private func resized(rows: Int, cols: Int) -> StudioDocument {
        guard rows != grid.rows || cols != grid.cols else { return self }
        let squares = (0..<rows * cols).map { i in
            square(row: i / cols, col: i % cols) ?? Square(.open)
        }
        return with(squares: squares, rows: rows, cols: cols)
    }

    func square(row: Int, col: Int) -> Square? {
        guard (0..<grid.rows).contains(row), (0..<grid.cols).contains(col) else { return nil }
        return grid.squares[row * grid.cols + col]
    }

    /// The document with a changed grid: bars that lost a side come off (check D5) and runs with no
    /// letters left are forgotten (D4).
    private func with(
        squares: [Square], rows: Int? = nil, cols: Int? = nil, runs: JSONObject? = nil
    ) -> StudioDocument {
        var next = self
        next.grid.rows = rows ?? grid.rows
        next.grid.cols = cols ?? grid.cols
        next.grid.squares = squares
        let cols = next.grid.cols
        for i in squares.indices where squares[i].isOpen {
            if squares[i].barRight, i % cols == cols - 1 || !squares[i + 1].isOpen {
                next.grid.squares[i].barRight = false
            }
            if squares[i].barBelow, i + cols >= squares.count || !squares[i + cols].isOpen {
                next.grid.squares[i].barBelow = false
            }
        }
        // A bar put where it cannot be has come off again, and an autofill that placed nothing records
        // nothing.
        guard next.grid != grid else { return self }
        next.keepRunsInUse(runs ?? autofill.runs)
        return next
    }

    /// Keep only the runs that still have letters in the grid (D4).
    mutating func keepRunsInUse(_ runs: JSONObject) {
        let used = Set(grid.squares.compactMap(\.run).map { String($0) })
        autofill.runs = JSONObject(runs.fields.filter { used.contains($0.key) }.map { ($0, $1) })
    }
}

extension Square {
    var isLocked: Bool { isOpen && locked }
    /// The Studio put it there and the maker has not accepted it.
    var isSuggestedBlock: Bool { kind == .block && suggested }
    /// Empty, or with a letter that is only suggested.
    fileprivate var takesLetter: Bool { isOpen && (fill == nil || suggested) }

    /// No letter, and so no standing for one. Its marks stay.
    fileprivate mutating func removeLetter() {
        json = json.without("fill", "suggested", "run", "locked", "given")
    }
}

/// The letters for the nth square, ten at most; nil for none.
private func letters(_ values: [String], _ n: Int) -> String? {
    guard values.indices.contains(n) else { return nil }
    let letters = lettersOf(values[n]).prefix(StudioLimits.fill)
    return letters.isEmpty ? nil : String(letters)
}
