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

    private var layers: [ArtLayer] = []
    private var opened: OpenedPictures?
    private var veils: [GridGround: Double] = [:]
    /// They were asked for and none came, or none would open.
    private var isMissing = false
    private var puzzle: GridPuzzle?
    @ObservationIgnored private let read: Read

    public init(read: @escaping Read) { self.read = read }

    /// The puzzle has come, with what was sent to be drawn on it. What cannot be read is passed over.
    public func lay(_ sent: SentJSON?, on puzzle: GridPuzzle) {
        let pictures = BoardReading.layers(sent).compactMap { layer -> ArtLayer? in
            if case .picture(let picture) = layer { picture } else { nil }
        }
        lay(pictures, on: puzzle)
    }

    /// The first layer is drawn lowest.
    public func lay(_ layers: [ArtLayer], on puzzle: GridPuzzle) {
        guard layers != self.layers || puzzle != self.puzzle else { return }
        self.puzzle = puzzle
        self.layers = layers
        opened = nil
        veils = [:]
        isMissing = false
    }

    /// How far they pass the grid, in module units. The puzzle says where each goes, so the board opens where it will
    /// stay and does not move as they come. One that does not come is not reached for.
    var reach: BoardReach {
        guard let puzzle, !isMissing else { return .none }
        let grid = CGRect(origin: .zero, size: GridCamera.boardSize(rows: puzzle.rows, cols: puzzle.cols))
        return BoardReach(of: opened?.pictures.map(\.frame) ?? layers.map { Self.place($0.frame) }, past: grid)
    }

    /// Where a picture lies, in module units.
    nonisolated fileprivate static func place(_ frame: ArtFrame) -> CGRect {
        let unit = Double(GridModule.unit)
        return CGRect(x: frame.x * unit, y: frame.y * unit, width: frame.w * unit, height: frame.h * unit)
    }

    /// The hashes of what there is to ask for.
    var names: [String] { layers.map(\.picture) }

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
        opened.map {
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
            return
        }
        let ground = Self.paper(ground)
        let asked = layers
        let ready: OpenedPictures
        if let opened {
            ready = opened
        } else {
            var files: [(ArtLayer, Data)] = []
            for layer in layers {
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
                    frame: BoardPictures.place(frame))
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
