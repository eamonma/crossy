// The board people solve on, where its maker had it drawn (PROTOCOL.md section 12, "A strip of boards"): the squares,
// what is drawn on them and what each open square holds back, drawn once into pictures. So a letter, a pan or a pinch
// costs the board one picture to lay, however much is drawn on it. They are drawn again for another ground or puzzle.

import CoreGraphics
import CrossyBoards
import CrossyProtocol
import SwiftUI

struct DrawnSheets: Sendable {
    struct Sheet: Sendable {
        let image: Image
        /// Its pixels to a square.
        let points: Int
    }

    /// The coarser first.
    private(set) var sheets: [Sheet]
    /// Where each lies, in module units: the grid, and as far as anything passes it.
    let frame: CGRect

    /// The one for a square that is this many pixels on the screen: the coarsest that is fine enough.
    func sheet(for points: CGFloat) -> Sheet? {
        sheets.first { CGFloat($0.points) >= points.rounded(.down) } ?? sheets.last
    }

    // MARK: - Drawn

    /// A puzzle's layers with its pictures open, ready to be drawn on any ground.
    struct Board: Sendable {
        let painter: DrawnPainter
        let moment: BoardMoment
        let squares: PictureSquares

        /// What is held back, for one ground.
        func held(on ground: GridGround) -> [Float] {
            DrawnMeasure(painter, on: ground, .solving).at(moment)
        }

        /// Away from the main thread, since a picture takes long to open.
        nonisolated static func open(
            _ layers: [DressedLayer], _ files: [Int: (ArtLayer, Data)], on puzzle: GridPuzzle, displayScale: CGFloat
        ) async -> Board {
            let pictures = files.compactMapValues { layer, data in
                PictureFile.open(data, across: layer.frame.w, down: layer.frame.h, displayScale: displayScale)
            }
            return Board(layers, pictures, on: puzzle)
        }

        /// A picture that did not come is not there.
        init(_ layers: [DressedLayer], _ pictures: [Int: CGImage], on puzzle: GridPuzzle) {
            var (things, at): ([DrawnThing], [ThingAt]) = ([], [])
            for (i, layer) in layers.enumerated() {
                let body: DrawnThing.Body
                var colors: BoardColors?
                switch layer {
                case .picture:
                    guard let image = pictures[i] else { continue }
                    body = .image(image)
                case .drawn(let layer):
                    body = .drawing(ReadDrawing(layer.drawing))
                    colors = layer.colors
                }
                things.append(DrawnThing(id: "\(i)", body: body, on: layer.on))
                at.append(ThingAt(id: "\(i)", strength: layer.strength ?? 1, colors: colors, frame: layer.frame))
            }
            painter = DrawnPainter(squares: DrawnSquares(puzzle), things: things)
            moment = BoardMoment(things: at)
            squares = PictureSquares(puzzle)
        }

        var isEmpty: Bool { painter.things.isEmpty }
        fileprivate var region: CGRect {
            moment.things.reduce(painter.squares.bounds) { $0.union($1.frame.rect) }
        }
    }

    /// As many pixels as the whole board has on a phone at rest, there as soon as the board is, and then as many as the
    /// closest zoom shows. Each has a most of its own, for a large grid and for what lies far past one.
    private static let coarse = (points: 96, pixels: 3_000_000.0)
    private static let finest = 12_000_000.0

    private static func points(_ region: CGRect, _ most: Int, _ pixels: Double) -> Int {
        let squares = Double(region.width * region.height) / Double(GridModule.unit * GridModule.unit)
        return max(8, min(most, Int((pixels / squares).squareRoot())))
    }

    private static func sheet(_ board: Board, _ ground: GridGround, _ held: [Float], points: Int) -> Sheet? {
        guard let canvas = DrawnCanvas.make(snapped(board.region), points: points) else { return nil }
        board.painter.under(canvas, board.moment, ground, veil: held)
        return canvas.makeImage().map {
            Sheet(image: Image(decorative: $0, scale: 1).interpolation(.high), points: points)
        }
    }

    /// To whole squares past the grid, which are whole pixels at any size, so that a square's edge is a pixel's.
    private static func snapped(_ region: CGRect) -> CGRect {
        let unit = GridModule.unit
        let x0 = (region.minX / unit).rounded(.down) * unit
        let y0 = (region.minY / unit).rounded(.down) * unit
        return CGRect(
            x: x0, y: y0, width: (region.maxX / unit).rounded(.up) * unit - x0,
            height: (region.maxY / unit).rounded(.up) * unit - y0)
    }

    /// The first of them, and what the second is made from.
    nonisolated static func first(_ board: Board, on ground: GridGround) async -> (DrawnSheets, held: [Float])? {
        let held = board.held(on: ground)
        let points = points(board.region, coarse.points, coarse.pixels)
        guard let sheet = sheet(board, ground, held, points: points) else { return nil }
        return (DrawnSheets(sheets: [sheet], frame: snapped(board.region)), held)
    }

    /// With the one for the closest zoom, where there is more to see in it.
    nonisolated func sharp(
        _ board: Board, on ground: GridGround, held: [Float], displayScale: CGFloat
    ) async -> DrawnSheets {
        let most = Int(GridCamera.maxCellPoints * displayScale)
        let points = Self.points(board.region, most, Self.finest)
        guard points > sheets[0].points, !Task.isCancelled,
            let sheet = Self.sheet(board, ground, held, points: points)
        else { return self }
        var all = self
        all.sheets.append(sheet)
        return all
    }
}
