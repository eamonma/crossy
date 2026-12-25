import CrossyStudio

@testable import CrossyStudioAccount

/// A document from drawn rows: "." empty, "#" black, a letter filled.
func drawn(_ rows: String..., title: String = "") -> StudioDocument { drawn(rows, title: title) }

func drawn(_ rows: [String], title: String = "") -> StudioDocument {
    let squares = Array(rows.joined())
    let blank = StudioDocument.create(
        NewPuzzle(
            rows: rows.count, cols: rows[0].count, preset: .custom, symmetry: Symmetry.none,
            title: title))
    let letters = squares.indices.filter { squares[$0].isLetter }
    return blank.applying(.addBlock(squares.indices.filter { squares[$0] == "#" }, alone: true))
        .applying(.fill(letters, values: letters.map { String(squares[$0]) }))
}

/// The grid as drawn rows. A rebus shows its first letter.
func drawing(_ document: StudioDocument) -> [String] {
    let grid = document.grid
    let all = grid.squares.map { square in
        square.kind == .open ? square.fill?.first ?? "." : "#"
    }
    return (0..<grid.rows).map { String(all[$0 * grid.cols..<($0 + 1) * grid.cols]) }
}

func letter(_ square: Int, _ value: String) -> StudioCommand {
    .fill([square], values: [value])
}

/// The merge that merges nothing.
@MainActor let alwaysClash: Merge = { _, _, _ in .clash }
/// The Studio's own.
@MainActor let realMerge: Merge = { merge(base: $0, mine: $1, theirs: $2) }
