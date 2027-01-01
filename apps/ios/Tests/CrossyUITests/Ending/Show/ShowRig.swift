import CrossyBoards
import CrossyProtocol
import CrossyStage
import Foundation
import SwiftUI

@testable import CrossyUI

/// A solved board and the show it puts on, for the tests of how one is drawn and heard.
struct ShowRig {
    let puzzle: GridPuzzle
    let letters: [Int: String]
    let show: StageShow
    var part: ShowPart { ShowPart(show, letters: letters, on: puzzle) }

    /// `rebus` are the squares that hold more than one letter.
    init(_ rows: [String], _ show: String, rebus: [Int: String] = [:]) {
        let all = rows.joined().map(String.init)
        puzzle = GridPuzzle(
            rows: rows.count, cols: rows[0].count, blocks: Set(all.indices.filter { all[$0] == "#" }),
            numbers: [0: 1, 1: 2])
        letters = Dictionary(uniqueKeysWithValues: all.enumerated().filter { $0.1 != "#" }.map { ($0, $1) })
            .merging(rebus) { $1 }
        self.show = StageReading.show(SentJSON(Data(show.utf8)))!
    }

    func painter(_ ground: GridGround = .studio) -> ShowPainter { part.painter(on: ground) }

    #if canImport(AppKit)
        /// At its place, the real way: as the screen draws it. The board is `side` wide with `air` round it.
        @MainActor
        func pixels(_ ms: Double, _ ground: GridGround = .studio, side: CGFloat = 360, air: CGFloat = 0) -> Pixels {
            Self.pixels(painter(ground), ms, side: side, air: air)
        }
        @MainActor
        static func pixels(
            _ painter: ShowPainter, _ ms: Double, side: CGFloat = 360, air: CGFloat = 0, scale: CGFloat = 2
        ) -> Pixels {
            let (puzzle, ground) = (painter.puzzle, painter.ground)
            let camera = GridCamera(
                scale: side / (CGFloat(puzzle.cols) * GridModule.unit), offset: CGPoint(x: air, y: air))
            let size = CGSize(
                width: side + 2 * air, height: side * CGFloat(puzzle.rows) / CGFloat(puzzle.cols) + 2 * air)
            return Pixels(
                ShowBoard(
                    painter: painter, ms: ms, startedAt: 0, camera: camera, room: CGRect(origin: .zero, size: size)
                ).background(Color(rgb: ground.tokens.canvas)),
                size, scale: scale, dark: ground.isDark)
        }
    #endif
}
