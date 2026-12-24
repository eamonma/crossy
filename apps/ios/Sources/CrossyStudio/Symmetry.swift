// The twin of packages/studio/src/symmetry.ts.

/// The other squares a black square goes in, under a symmetry: ascending, and never the square itself. A
/// turn or a diagonal needs a square grid. On any other, a quarter turn is a half turn and a diagonal has
/// no partners.
func partnersOf(rows: Int, cols: Int, _ symmetry: Symmetry, _ square: Int) -> [Int] {
    let row = square / cols
    let col = square % cols
    let isSquare = rows == cols
    func at(_ row: Int, _ col: Int) -> Int { row * cols + col }
    let halfTurn = at(rows - 1 - row, cols - 1 - col)
    let partners: [Int]
    switch symmetry {
    case .none: partners = []
    case .rotational: partners = [halfTurn]
    case .quarterTurn:
        let turns = isSquare ? [at(col, rows - 1 - row), at(cols - 1 - col, row)] : []
        partners = turns + [halfTurn]
    case .leftRight: partners = [at(row, cols - 1 - col)]
    case .upDown: partners = [at(rows - 1 - row, col)]
    case .diagonal: partners = isSquare ? [at(col, row)] : []
    case .antiDiagonal: partners = isSquare ? [at(cols - 1 - col, rows - 1 - row)] : []
    }
    return Set(partners).subtracting([square]).sorted()
}
