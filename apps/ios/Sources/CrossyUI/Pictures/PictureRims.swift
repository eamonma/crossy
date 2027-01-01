// What is written on a square that a picture shows through stands on a rim of the square's own colour, so that
// a number and a pencilled letter, fainter than ink by design, have the contrast they have on a plain square
// (PictureVeil). The rim is the outline of the type itself, stroked: this finds the outlines. The canvas draws
// the letters, set as they are on any board.

import CoreText
import SwiftUI

#if canImport(UIKit)
    import UIKit
#elseif canImport(AppKit)
    import AppKit
#endif

enum PictureRims {
    /// How wide each is stroked, in module units, half of it outside the type (the website's own).
    static let letters = StrokeStyle(lineWidth: 4, lineJoin: .round)
    static let numbers = StrokeStyle(lineWidth: 2.5, lineJoin: .round)

    struct Line: Hashable {
        let text: String
        let size: CGFloat
        let weight: Int
        var tracking: CGFloat = 0
        /// Set from its middle, or from where it starts. Either way its height is centred, as the canvas does.
        var isCentred = true
    }

    /// The outline of a line of type, set about the origin.
    static func outline(_ line: Line) -> CGPath {
        let font = systemFont(line.size, weight: line.weight)
        return outline(
            line.text, in: font, tracking: line.tracking, baseline: (CTFontGetAscent(font) - CTFontGetDescent(font)) / 2,
            isCentred: line.isCentred)
    }

    /// The same in any face, with its foot `baseline` under the origin.
    static func outline(
        _ text: String, in font: CTFont, tracking: CGFloat, baseline: CGFloat, isCentred: Bool = true
    ) -> CGPath {
        let path = CGMutablePath()
        let set = CTLineCreateWithAttributedString(
            NSAttributedString(
                string: text,
                attributes: [
                    NSAttributedString.Key(kCTFontAttributeName as String): font,
                    NSAttributedString.Key(kCTKernAttributeName as String): tracking,
                ]))
        let start = isCentred ? -CGFloat(CTLineGetTypographicBounds(set, nil, nil, nil)) / 2 : 0
        for run in CTLineGetGlyphRuns(set) as! [CTRun] {
            let count = CTRunGetGlyphCount(run)
            var glyphs = [CGGlyph](repeating: 0, count: count)
            var places = [CGPoint](repeating: .zero, count: count)
            CTRunGetGlyphs(run, CFRange(), &glyphs)
            CTRunGetPositions(run, CFRange(), &places)
            // A letter the system's face lacks came with a face of its own.
            let attributes = CTRunGetAttributes(run) as NSDictionary
            let face = attributes[kCTFontAttributeName].map { $0 as! CTFont } ?? font
            for (glyph, place) in zip(glyphs, places) {
                // The type's own axis points up.
                let turned = CGAffineTransform(a: 1, b: 0, c: 0, d: -1, tx: start + place.x, ty: baseline)
                if let shape = CTFontCreatePathForGlyph(face, glyph, nil) { path.addPath(shape, transform: turned) }
            }
        }
        return path
    }

    /// Every number of a board, which never changes.
    static func numbers(of puzzle: GridPuzzle) -> Path {
        let path = CGMutablePath()
        for (cell, number) in puzzle.numbers where !puzzle.blocks.contains(cell) {
            let origin = GridModule.cellOrigin(cell, cols: puzzle.cols)
            let middle = GridModule.capCenterY(
                baseline: GridModule.numberBaseline, fontSize: GridModule.numberFontSize)
            path.addPath(
                outline(Line(text: "\(number)", size: GridModule.numberFontSize, weight: 600, isCentred: false)),
                transform: CGAffineTransform(translationX: origin.x + GridModule.numberLeading, y: origin.y + middle))
        }
        return Path(path)
    }

    /// What a square holds, set as the board sets it, about the square's corner.
    static func letter(_ value: String, weight: Int) -> CGPath {
        let all = CGMutablePath()
        for line in SquareText.lines(value, side: GridModule.unit, centre: SquareText.boardCentre(origin: .zero)) {
            all.addPath(
                outline(Line(text: line.text, size: line.size, weight: weight, tracking: line.tracking)),
                transform: CGAffineTransform(translationX: line.at.x + line.tracking / 2, y: line.at.y))
        }
        return all
    }

    private static func systemFont(_ size: CGFloat, weight: Int) -> CTFont {
        #if canImport(UIKit)
            let weights: (UIFont.Weight, UIFont.Weight, UIFont.Weight, UIFont.Weight) = (
                .regular, .medium, .semibold, .bold)
        #else
            let weights: (NSFont.Weight, NSFont.Weight, NSFont.Weight, NSFont.Weight) = (
                .regular, .medium, .semibold, .bold)
        #endif
        // The same steps as Font.Weight(cssAxis:).
        let picked =
            weight < 450 ? weights.0 : weight < 550 ? weights.1 : weight < 650 ? weights.2 : weights.3
        #if canImport(UIKit)
            return UIFont.systemFont(ofSize: size, weight: picked) as CTFont
        #else
            return NSFont.systemFont(ofSize: size, weight: picked) as CTFont
        #endif
    }
}

/// The outlines of a board's letters, row by row. Only a row whose letters change is found again, so a letter
/// costs its own row, and a pan or a pinch costs nothing.
@MainActor
final class LetterRims {
    private struct Letter: Equatable {
        let cell: Int
        let value: String
        let isPencil: Bool
        let hand: BoardHand?
    }
    private struct Board: Equatable {
        let values: [Int: String]
        let pencil: Set<Int>
        let hands: [Int: BoardHand]
        let ground: GridGround
        let pencilAlone: Bool
    }
    private var board: Board?
    private var rows: [(letters: [Letter], path: Path)] = []
    private var outlines: [PictureRims.Line: CGPath] = [:]

    /// Each letter where it stands on a bare square. A square with anything else on it covers its own (the draw
    /// pass), so where the cursor is changes nothing here.
    func paths(for frame: GridFrame, on ground: GridGround, pencilAlone: Bool = false) -> [Path] {
        let now = Board(
            values: frame.values, pencil: frame.pencil, hands: frame.hands, ground: ground, pencilAlone: pencilAlone)
        guard now != board else { return rows.map(\.path) }
        let puzzle = frame.puzzle
        if board?.ground != ground || rows.count != puzzle.rows {
            rows = Array(repeating: ([], Path()), count: puzzle.rows)
        }
        board = now
        for row in 0..<puzzle.rows {
            let letters = (row * puzzle.cols..<(row + 1) * puzzle.cols).compactMap { cell -> Letter? in
                let hand = frame.hands[cell]
                // A drawing holds back what ink needs. A guess is fainter, and so is a hand in a friend's colour.
                if pencilAlone, !frame.pencil.contains(cell), hand?.color == nil { return nil }
                return frame.values[cell].map {
                    Letter(cell: cell, value: $0, isPencil: frame.pencil.contains(cell), hand: hand)
                }
            }
            guard letters != rows[row].letters else { continue }
            rows[row] = (letters, path(of: letters, cols: puzzle.cols, on: ground))
        }
        return rows.map(\.path)
    }

    private func path(of letters: [Letter], cols: Int, on ground: GridGround) -> Path {
        let all = CGMutablePath()
        for letter in letters {
            let origin = GridModule.cellOrigin(letter.cell, cols: cols)
            if let hand = letter.hand {
                all.addPath(hand.path.cgPath, transform: BoardHand.place(at: origin))
                continue
            }
            let centre = SquareText.boardCentre(origin: origin)
            let weight = letter.isPencil ? ground.pencilGlyphWeight : ground.glyphWeight
            for line in SquareText.lines(letter.value, side: GridModule.unit, centre: centre) {
                let key = PictureRims.Line(
                    text: line.text, size: line.size, weight: weight, tracking: line.tracking)
                let outline = outlines[key] ?? PictureRims.outline(key)
                outlines[key] = outline
                all.addPath(
                    outline, transform: CGAffineTransform(translationX: line.at.x + line.tracking / 2, y: line.at.y))
            }
        }
        return Path(all)
    }
}
