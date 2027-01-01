// What the board draws where its puzzle has pictures (PROTOCOL.md section 12, "A picture on the board"): plain
// data, so that the canvas reads it as it reads a GridFrame. The draw pass is CrossyGridView's.

import CrossyDesign
import SwiftUI

/// How solid what is drawn past each side of the grid is, 0 to 1.
struct PastSeen: Equatable, Sendable {
    var left = 1.0
    var top = 1.0
    var right = 1.0
    var bottom = 1.0

    static let all = PastSeen()

    /// What lies past each side of a grid this large, out of all that is drawn.
    func bands(of all: CGRect, past grid: CGSize) -> [(band: CGRect, see: Double)] {
        [
            (CGRect(x: all.minX, y: all.minY, width: all.width, height: -all.minY), top),
            (CGRect(x: all.minX, y: grid.height, width: all.width, height: all.maxY - grid.height), bottom),
            (CGRect(x: all.minX, y: 0, width: -all.minX, height: grid.height), left),
            (CGRect(x: grid.width, y: 0, width: all.maxX - grid.width, height: grid.height), right),
        ].filter { !$0.0.isEmpty && $0.1 > 0 }
    }
}

struct BoardArt: Sendable {
    struct Picture: Sendable {
        let image: Image
        /// In module units.
        let frame: CGRect
    }

    /// The first is drawn lowest.
    let pictures: [Picture]
    /// Where its maker had the board drawn: the squares and all that lies on them, in one (Drawn/). There are no
    /// `pictures` then, and each square has its own veil in it.
    var sheets: DrawnSheets?
    let squares: PictureSquares
    /// How strong the open squares' own colour lies over the pictures (PictureVeil).
    let veil: Double
    /// The outlines of the letters, a row in each (LetterRims).
    var letters: [Path] = []
    /// All that shows of the pictures, in module units; nil for all there is. The board that steps back draws in
    /// what passes its edge, since everyone stands there (Around/).
    var shown: CGRect?
    /// How solid what is drawn past the grid is (`BoardLimits.pastSeen`).
    var past = PastSeen.all

    /// With the pictures drawn in to the grid's edge as the board steps back: `depth` is 1 at its own size.
    func drawnIn(to puzzle: GridPuzzle, depth: Double) -> BoardArt {
        guard depth < 1 else { return self }
        let grid = CGRect(origin: .zero, size: GridCamera.boardSize(rows: puzzle.rows, cols: puzzle.cols))
        let reach = BoardReach(of: pictures.map(\.frame) + (sheets.map { [$0.frame] } ?? []), past: grid)
        let out = CGFloat(max(0, depth))
        var art = self
        art.shown = CGRect(
            x: -reach.left * out, y: -reach.top * out,
            width: grid.width + (reach.left + reach.right) * out,
            height: grid.height + (reach.top + reach.bottom) * out)
        return art
    }

    /// Ready for a board with these letters on it.
    @MainActor
    func with(_ rims: LetterRims, frame: GridFrame, ground: GridGround) -> BoardArt {
        var art = self
        // Over a drawing each square holds back what its letter needs, so only the faint ones stand on a rim.
        art.letters = rims.paths(for: frame, on: ground, pencilAlone: sheets != nil)
        return art
    }
}

/// The parts of a board that a picture lies between and that never change, found once.
struct PictureSquares: Sendable {
    /// Every open square.
    let open: Path
    /// The lines of the open squares. A picture runs over black ones that touch as over one.
    let lines: Path
    /// The outlines of the numbers.
    let numbers: Path

    init(_ puzzle: GridPuzzle) {
        let (rows, cols) = (puzzle.rows, puzzle.cols)
        func isOpen(_ row: Int, _ col: Int) -> Bool {
            row >= 0 && row < rows && col >= 0 && col < cols && !puzzle.blocks.contains(row * cols + col)
        }
        var open = Path()
        var lines = Path()
        for row in 0..<rows {
            for col in 0..<cols where isOpen(row, col) {
                open.addRect(GridModule.cellRect(row * cols + col, cols: cols))
            }
        }
        /// One line for each run of edges.
        func rule(_ along: Int, isEdge: (Int) -> Bool, point: (Int) -> CGPoint) {
            var at = 0
            while at < along {
                guard isEdge(at) else {
                    at += 1
                    continue
                }
                lines.move(to: point(at))
                while at < along, isEdge(at) { at += 1 }
                lines.addLine(to: point(at))
            }
        }
        let unit = GridModule.unit
        for row in 0...rows {
            rule(cols) { isOpen(row - 1, $0) || isOpen(row, $0) } point: {
                CGPoint(x: CGFloat($0) * unit, y: CGFloat(row) * unit)
            }
        }
        for col in 0...cols {
            rule(rows) { isOpen($0, col - 1) || isOpen($0, col) } point: {
                CGPoint(x: CGFloat(col) * unit, y: CGFloat($0) * unit)
            }
        }
        self.open = open
        self.lines = lines
        numbers = PictureRims.numbers(of: puzzle)
    }
}

extension BoardReach {
    /// How far these go past the grid.
    init(of frames: [CGRect], past grid: CGRect) {
        let all = frames.reduce(grid) { $0.union($1) }
        self.init(
            left: grid.minX - all.minX, top: grid.minY - all.minY, right: all.maxX - grid.maxX,
            bottom: all.maxY - grid.maxY)
    }
}
