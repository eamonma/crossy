// How a flare paints the board (design/solve/FLARE.md F8, F9): the called word washed in
// the caller's colour, each caller's square solid in their colour with their initial, and,
// for a breath, the rest of the board's colour faded back (BoardDuck). No pulse, no ring, no flash:
// the salience is the board stepping back and two still marks. Every letter keeps 4.5:1 on
// whatever it sits on, held by FlareContrastTests over every ground and roster colour.

import CrossyDesign
import Foundation

/// The flare's marks as the grid draws them: plain data, resolved from the book once per
/// render. The viewer's own square keeps its own look where the word crosses it (F8).
public struct FlareMarks: Equatable, Sendable {
    public struct Square: Equatable, Sendable {
        public let cell: Int
        public let identity: IdentityColor
        public let initial: String
    }

    /// The washed squares, the viewer's cursor square excepted.
    public let wash: Set<Int>
    /// The wash's colour: the newest caller's (F14).
    public let washColor: IdentityColor
    /// The callers' squares, oldest first, the viewer's cursor square excepted.
    public let squares: [Square]

    /// Every square the call is marking, which a clue's step back keeps forward
    /// (design/solve/SALIENCE.md Y6).
    public var squaresMarked: Set<Int> { wash.union(squares.map(\.cell)) }

    public static func make(_ showing: FlareShowing?, viewerCell: Int?) -> FlareMarks? {
        guard let showing, let newest = showing.newest else { return nil }
        var wash = Set(showing.word.cells)
        if let viewerCell { wash.remove(viewerCell) }
        let squares = showing.callers
            .filter { $0.cell != viewerCell }
            .map { Square(cell: $0.cell, identity: $0.identity, initial: $0.initial) }
        return FlareMarks(wash: wash, washColor: newest.identity, squares: squares)
    }
}

/// The flare as the board draws it: the marks and their clock (F10, F17). Plain data, so the
/// Canvas reads it per frame with no actor hop.
public struct FlareBoard: Equatable, Sendable {
    public let marks: FlareMarks
    /// When the marks begin to fade.
    public let fadeStart: TimeInterval
    public let fadeSeconds: TimeInterval

    public init(marks: FlareMarks, fadeStart: TimeInterval, fadeSeconds: TimeInterval) {
        self.marks = marks
        self.fadeStart = fadeStart
        self.fadeSeconds = fadeSeconds
    }

    /// From the book: nil with nothing showing.
    public static func make(
        _ book: FlareBook, viewerCell: Int?, reduceMotion: Bool
    ) -> FlareBoard? {
        guard let showing = book.showing,
            let marks = FlareMarks.make(showing, viewerCell: viewerCell)
        else { return nil }
        return FlareBoard(
            marks: marks, fadeStart: showing.heldFrom + FlareBook.holdSeconds,
            fadeSeconds: reduceMotion ? FlareBook.reducedFadeSeconds : FlareBook.fadeSeconds)
    }

    public func opacity(at now: TimeInterval) -> Double {
        if now < fadeStart { return 1 }
        let progress = (now - fadeStart) / max(fadeSeconds, .leastNonzeroMagnitude)
        return progress >= 1 ? 0 : 1 - progress
    }

    public func isFading(at now: TimeInterval) -> Bool {
        now >= fadeStart && now < fadeStart + fadeSeconds
    }
}

public enum FlarePaint {
    /// The wash over the called word: louder than your own word's coat, so the call reads
    /// first, and quiet enough that ink and pencil keep 4.5:1 on every ground.
    public static let washAlpha: Double = 0.26

    /// The called square's solid: the caller's colour, deepened or lifted only as far as a
    /// letter on it needs for 4.5:1, toward whichever of ink and paper it already favours.
    public static func solid(_ color: RGBColor, on ground: GridGround) -> RGBColor {
        let ink = ground.tokens.ink
        let paper = ground.board.cell
        // Ink already reads on a light colour, so lift it toward the paper; paper reads on a
        // deep one, so deepen it toward the ink. Either way the letter's side gains.
        let inkReads = color.contrast(with: ink) > color.contrast(with: paper)
        for step in 0...100 {
            let candidate = color.mixed(
                toward: inkReads ? paper : ink, amount: Double(step) / 100)
            if glyph(on: candidate, ground: ground).contrast(with: candidate) >= letterFloor {
                return candidate
            }
        }
        return color
    }

    /// The letter and initial on a called square: paper or ink, whichever reads better.
    public static func glyph(on solid: RGBColor, ground: GridGround) -> RGBColor {
        let ink = ground.tokens.ink
        let paper = ground.board.cell
        return solid.contrast(with: paper) >= solid.contrast(with: ink) ? paper : ink
    }

    /// A pencil letter on the wash (D33's graphite): deepened toward ink only as far as the
    /// floor needs, since graphite is lighter than ink by design and sits near the floor on
    /// plain paper. Its lighter weight still says pencil. `wash` is the washed square's colour.
    public static func pencil(onWash wash: RGBColor, ground: GridGround) -> RGBColor {
        let graphite = ground.board.graphite
        for step in 0...100 {
            let candidate = graphite.mixed(toward: ground.tokens.ink, amount: Double(step) / 100)
            if candidate.contrast(with: wash) >= letterFloor { return candidate }
        }
        return ground.tokens.ink
    }

    /// WCAG's text floor, the one every letter keeps through a flare.
    public static let letterFloor: Double = 4.5
}
