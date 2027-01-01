// The pictures of a room's puzzle, from its layers to what the board draws (PROTOCOL.md section 12, "A picture on
// the board"). The board never waits for one: it is the plain grid until they have come, and stays it when they
// do not. The twin of apps/web/src/art/BoardArt.tsx.

import CrossyBoards
import CrossyCopy
import CrossyDesign
import CrossyProtocol
import Observation
import SwiftUI

@MainActor
@Observable
public final class BoardPictures {
    /// Brings the bytes of the picture with this hash, or nil.
    public typealias Read = @Sendable (_ hash: String) async -> Data?

    private var layers: [DressedLayer] = []
    /// Counts the puzzles that have come, for whoever asks for what is on them.
    private(set) var turn = 0
    private var opened: OpenedPictures?
    /// A board that its maker had drawn, and the sheets of it for the ground it lies on now.
    private var board: DrawnSheets.Board?
    private var drawn: (ground: GridGround, sheets: DrawnSheets)?
    private var veils: [GridGround: Double] = [:]
    /// They were asked for and none came, or none would open.
    private var isMissing = false
    private var puzzle: GridPuzzle?
    @ObservationIgnored private let read: Read

    public init(read: @escaping Read) { self.read = read }

    /// The puzzle has come, with what was sent to be drawn on it. What cannot be read is passed over.
    public func lay(_ sent: SentJSON?, on puzzle: GridPuzzle) {
        lay(BoardReading.layers(sent), on: puzzle)
    }

    /// The first layer is drawn lowest.
    func lay(_ layers: [ArtLayer], on puzzle: GridPuzzle) { lay(layers.map { .picture($0) }, on: puzzle) }
    func lay(_ layers: [DressedLayer], on puzzle: GridPuzzle) {
        guard layers != self.layers || puzzle != self.puzzle else { return }
        self.puzzle = puzzle
        self.layers = layers
        turn += 1
        (opened, board, drawn) = (nil, nil, nil)
        veils = [:]
        isMissing = false
    }

    /// How far they pass the grid, in module units. The puzzle says where each goes, so the board opens where it will
    /// stay and does not move as they come. One that does not come is not reached for.
    var reach: BoardReach {
        guard let puzzle, !isMissing else { return .none }
        let grid = CGRect(origin: .zero, size: GridCamera.boardSize(rows: puzzle.rows, cols: puzzle.cols))
        let came = opened?.pictures.map(\.frame) ?? board?.moment.things.map(\.frame.rect)
        return BoardReach(of: came ?? layers.map(\.frame.rect), past: grid)
    }

    /// Pictures alone, each laid as it is, are laid by the board itself. Where anything is a drawing, or keeps to some
    /// squares, all of it is one sheet (Drawn/).
    private var isDrawn: Bool {
        layers.contains { layer in
            if case .drawn = layer { true } else { layer.on != nil || layer.strength != nil }
        }
    }

    /// The puzzle has a picture on its board, whether or not it is drawn.
    var isPictured: Bool { !layers.isEmpty }

    /// What is said of them to somebody who cannot see them, drawn or not.
    var words: String? {
        var said: [String] = []
        for layer in layers {
            let words = layer.alt ?? Copy.solve.grid.picture
            if !said.contains(words) { said.append(words) }
        }
        return said.isEmpty ? nil : said.joined(separator: " ")
    }

    /// What to draw on this ground, or nil for the plain grid.
    func art(on ground: GridGround) -> BoardArt? {
        if let drawn, let board, drawn.ground == Self.paper(ground) {
            return BoardArt(pictures: [], sheets: drawn.sheets, squares: board.squares, veil: 0)
        }
        return opened.map {
            BoardArt(
                pictures: $0.pictures, squares: $0.squares, veil: veils[Self.paper(ground)] ?? PictureVeil.full)
        }
    }

    /// Reads and opens them once, and finds the veil for a ground the first time they lie on it. With Plain grid
    /// on it lets go of them instead.
    func prepare(on ground: GridGround, isPlain: Bool, displayScale: CGFloat) async {
        guard !isPlain, let puzzle, !layers.isEmpty else {
            // Most rooms have none, and are not drawn again for it.
            if opened != nil { (opened, veils) = (nil, [:]) }
            if board != nil { (board, drawn) = (nil, nil) }
            return
        }
        let ground = Self.paper(ground)
        let asked = layers
        if isDrawn { return await draw(on: ground, puzzle, displayScale: displayScale) }
        let ready: OpenedPictures
        if let opened {
            ready = opened
        } else {
            var files: [(ArtLayer, Data)] = []
            for case .picture(let layer) in layers {
                if let data = await read(layer.picture) { files.append((layer, data)) }
            }
            guard let new = await OpenedPictures.open(files, on: puzzle, displayScale: displayScale) else {
                if !Task.isCancelled, asked == layers { isMissing = true }
                return
            }
            ready = new
        }
        let veil: Double
        if let known = veils[ground] { veil = known } else { veil = await ready.veil(on: ground) }
        guard !Task.isCancelled, asked == layers else { return }
        veils[ground] = veil
        if opened == nil { (opened, isMissing) = (ready, false) }
    }

    /// The same for a board that is drawn. Its shapes came with the puzzle, so it waits for nothing but its pictures.
    private func draw(on ground: GridGround, _ puzzle: GridPuzzle, displayScale: CGFloat) async {
        guard drawn?.ground != ground else { return }
        let (asked, was) = (layers, board)
        let board: DrawnSheets.Board
        if let was {
            board = was
        } else {
            var files: [Int: (ArtLayer, Data)] = [:]
            for (i, layer) in layers.enumerated() {
                guard case .picture(let layer) = layer else { continue }
                files[i] = await read(layer.picture).map { (layer, $0) }
            }
            board = await DrawnSheets.Board.open(layers, files, on: puzzle, displayScale: displayScale)
        }
        let first = board.isEmpty ? nil : await DrawnSheets.first(board, on: ground)
        guard !Task.isCancelled, asked == layers else { return }
        guard let (sheets, held) = first else {
            isMissing = true
            return
        }
        self.board = board
        drawn = (ground, sheets)
        isMissing = false
        let sharp = await sheets.sharp(board, on: ground, held: held, displayScale: displayScale)
        guard !Task.isCancelled, asked == layers, drawn?.ground == ground else { return }
        drawn = (ground, sharp)
    }

    /// Increase Contrast changes the numbers alone.
    private static func paper(_ ground: GridGround) -> GridGround { ground.withIncreasedContrast(false) }
}

/// Pictures that are ready to draw, and what is needed to measure them on any ground.
private struct OpenedPictures: Sendable {
    let pictures: [BoardArt.Picture]
    let squares: PictureSquares
    /// The pictures alone, small: `points` to a square each way.
    private let sample: [UInt8]
    private let puzzle: GridPuzzle

    /// Points measured across a square. The ones at its very edge are left out: they hold its line.
    private static let points = 12

    /// Nil when none of them will open. Nonisolated and async, so none of this is on the main thread.
    nonisolated static func open(
        _ files: [(ArtLayer, Data)], on puzzle: GridPuzzle, displayScale: CGFloat
    ) async -> OpenedPictures? {
        let images = files.compactMap { layer, data in
            PictureFile.open(data, across: layer.frame.w, down: layer.frame.h, displayScale: displayScale)
                .map { (frame: layer.frame, image: $0) }
        }
        guard !images.isEmpty else { return nil }
        let (width, height) = (puzzle.cols * points, puzzle.rows * points)
        let sample = PictureFile.pixels(width: width, height: height) { context in
            context.interpolationQuality = .high
            for (frame, image) in images {
                let side = Double(points)
                // This context's axis points up.
                context.draw(
                    image,
                    in: CGRect(
                        x: frame.x * side, y: Double(height) - (frame.y + frame.h) * side,
                        width: frame.w * side, height: frame.h * side))
            }
        }
        return OpenedPictures(
            pictures: images.map { frame, image in
                BoardArt.Picture(
                    image: Image(decorative: image, scale: 1).interpolation(.high),
                    frame: frame.rect)
            },
            squares: PictureSquares(puzzle), sample: sample ?? [], puzzle: puzzle)
    }

    nonisolated func veil(on ground: GridGround) async -> Double {
        guard !sample.isEmpty else { return PictureVeil.full }
        let square = ground.board.cell
        // The pictures as they lie on the square's colour.
        var laid = sample
        let paper = [Int(square.red), Int(square.green), Int(square.blue)]
        for at in stride(from: 0, to: laid.count, by: 4) {
            let clear = 255 - Int(laid[at + 3])
            guard clear > 0 else { continue }
            for part in 0..<3 {
                laid[at + part] = UInt8(min(255, Int(laid[at + part]) + (paper[part] * clear + 127) / 255))
            }
        }
        let (cols, points) = (puzzle.cols, Self.points)
        func isInside(_ along: Int) -> Bool { (1..<(points - 1)).contains(along % points) }
        let colours = PictureVeil.colours(of: laid) { at in
            let (x, y) = (at % (cols * points), at / (cols * points))
            return isInside(x) && isInside(y) && !puzzle.blocks.contains(y / points * cols + x / points)
        }
        return PictureVeil.strength(over: colours, square: square, letter: ground.tokens.ink)
    }
}
