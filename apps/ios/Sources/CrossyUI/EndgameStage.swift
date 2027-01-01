// The stage (design/post-game/ENDGAME-SURFACE.md section 4): how a square is drawn while the play,
// a step or a word detail has the board. It is the solve board's own module (GridModule, the
// board tokens, SF Pro at the ground's glyph weight) drawn in the solve board's own frame, so the
// board never moves, shrinks or is covered when the endgame takes it. One Canvas pass a frame, no
// per-square views: a 21 by 21 at 120 Hz is a few hundred rect fills.
//
// What a square can show:
//   empty             the bare square
//   a correct letter  the letter over a wash of the square's owner's colour, whoever typed the
//                     standing letter
//   a wrong letter    the letter inside a ring in the typist's colour, no wash
// Right and wrong differ by fill against ring. Identity colours are the only chroma; nothing
// borrows red (R12). INV-6: every letter here came from the keystrokes route or, for a person
// without it, the finished board the room already shows; nothing reads a solution.

import CrossyDesign
import CrossyProtocol
import SwiftUI

/// One square's paint: what stands in it and how it is marked.
struct StagePaint: Equatable {
    let value: String
    /// The owner's colour under a correct letter.
    let wash: CrossyDesign.RGBColor?
    /// The typist's colour around a wrong letter.
    let ring: CrossyDesign.RGBColor?
    /// The letter that stands in the finished board, which is in the hand it was written in (D54). One that was
    /// written over since is in print: what was written then is not the board's to know.
    var isLast = false
}

/// The stage's numbers, in units of a 36-unit square (section 4).
enum StageModule {
    static let washAlpha = 0.3
    static let ringInset: CGFloat = 2.6
    static let ringStroke: CGFloat = 2.4
    static let ringRadius: CGFloat = 2
    static let outlineStroke: CGFloat = 2.6
    static func veil(strong: Bool, dark: Bool) -> Double {
        strong ? (dark ? 0.72 : 0.70) : (dark ? 0.42 : 0.36)
    }
    /// The veil over the rest of the board while play runs: none. The outlined squares are the
    /// highlight; the veil is for a moment the person has stopped on, and for a word open.
    static func veil(strong: Bool, dark: Bool, playing: Bool) -> Double {
        playing && !strong ? 0 : veil(strong: strong, dark: dark)
    }
    static let dotRadius: CGFloat = 2
    static let dotInset: CGFloat = 6.5
    static let dotAlpha = 0.85
    static let flashAlpha = 0.9
    /// More keystrokes than this in one frame is a jump, and a jump does not flash.
    static let flashMost = 3
}

/// What the board shows on one frame. Built by the surface from the player's frame.
struct StageFrame {
    /// Each square's paint, indexed by cell; nil for an empty square or a block.
    var paints: [StagePaint?]
    /// The lit squares, outlined together with the rest veiled. Empty lifts it.
    var lit: [Int]
    /// The word detail lights its word strongly.
    var strong: Bool
    /// The squares that carry a pick dot: at rest only.
    var dots: Set<Int>
    /// Under a finger: squares change with no fade.
    var instant: Bool
    /// The flashes this frame starts: a cell and the actor's colour.
    var flashes: [(cell: Int, color: CrossyDesign.RGBColor)]
    /// The frame's time, on the reference clock the fades run on.
    var now: TimeInterval
    /// While a word is open: how present Story is, 1 up and 0 gone. The word's spotlight shows in
    /// that measure and the log's own lit row (`beneath`) in the rest, so the board's dimming
    /// runs on the sheet's own timing. Nil when no word is open.
    var presence: Double? = nil
    /// What the log lights under Story.
    var beneath: [Int] = []
    /// Play runs: the lit squares are outlined with no veil.
    var playing = false
    /// One person's squares lit, on the finished board at rest (PersonalityLight).
    var light: PersonalityLight? = nil
}

/// The board's memory between frames: what each square showed and when it changed, so a change
/// fades in, and the flashes in flight. A cache the draw reads, never state a view observes.
@MainActor
final class StageMemory {
    private(set) var shown: [StagePaint?] = []
    private(set) var previous: [StagePaint?] = []
    private(set) var changedAt: [TimeInterval] = []
    private(set) var flashes: [Int: (color: CrossyDesign.RGBColor, at: TimeInterval)] = [:]
    private(set) var lit: [Int] = []
    private(set) var litBefore: [Int] = []
    private(set) var litChangedAt: TimeInterval = -.infinity
    private(set) var litStrong = false
    private var light: PersonalityLight?
    private var lightBefore: PersonalityLight?
    private var lightChangedAt: TimeInterval = -.infinity
    /// The last frame's presence: a word closed with Story fully gone hands the board back to
    /// the log with nothing left to fade.
    private var presence: Double?
    /// Keystrokes landed on the last frame drawn, for the flash's "how many this frame".
    var index = 0
    /// The word detail's step on the last frame drawn.
    var detailStep = 0

    /// Fold a frame in and return the snapshot to draw.
    func take(_ frame: StageFrame) -> StageSnapshot {
        // Fades run on the wall clock, not the frame's: a paused timeline hands its content a
        // stale date, and a change drawn at that date would never finish fading.
        let now = max(frame.now, Date().timeIntervalSinceReferenceDate)
        if shown.count != frame.paints.count {
            shown = frame.paints
            previous = frame.paints
            changedAt = Array(repeating: -.infinity, count: frame.paints.count)
        } else {
            for cell in frame.paints.indices where frame.paints[cell] != shown[cell] {
                previous[cell] = frame.instant ? frame.paints[cell] : shown[cell]
                shown[cell] = frame.paints[cell]
                changedAt[cell] = frame.instant ? -.infinity : now
            }
        }
        for flash in frame.flashes { flashes[flash.cell] = (flash.color, now) }
        flashes = flashes.filter { now - $0.value.at < EndgameTiming.flash }
        if frame.lit != lit || frame.strong != litStrong {
            // Story gone: its spotlight is already at nothing and the log's at full, so the
            // change is made, not faded.
            let handedBack = frame.presence == nil && (presence ?? 1) < 0.02
            litBefore = handedBack ? [] : lit
            lit = frame.lit
            litStrong = frame.strong
            litChangedAt = frame.instant || handedBack ? -.infinity : now
        }
        presence = frame.presence
        if frame.light != light {
            lightBefore = light
            light = frame.light
            lightChangedAt = now
        }
        return StageSnapshot(
            shown: shown, previous: previous, changedAt: changedAt, flashes: flashes, lit: lit,
            litBefore: litBefore, litChangedAt: litChangedAt, strong: litStrong, dots: frame.dots,
            now: now, presence: frame.presence, beneath: frame.beneath, playing: frame.playing,
            light: light, lightBefore: lightBefore, lightChangedAt: lightChangedAt)
    }

    /// Whether anything is still fading, so the timeline must keep running.
    func settling(at now: TimeInterval) -> Bool {
        !flashes.isEmpty || now - litChangedAt < EndgameTiming.squareFade
            || now - lightChangedAt < PersonalityLight.fade
            || changedAt.contains { now - $0 < EndgameTiming.squareFade }
    }
}

struct StageSnapshot {
    let shown: [StagePaint?]
    let previous: [StagePaint?]
    let changedAt: [TimeInterval]
    let flashes: [Int: (color: CrossyDesign.RGBColor, at: TimeInterval)]
    let lit: [Int]
    let litBefore: [Int]
    let litChangedAt: TimeInterval
    let strong: Bool
    let dots: Set<Int>
    let now: TimeInterval
    var presence: Double? = nil
    var beneath: [Int] = []
    var playing = false
    /// Whose squares are lit, and whose were, while the one fades into the other.
    var light: PersonalityLight? = nil
    var lightBefore: PersonalityLight? = nil
    var lightChangedAt: TimeInterval = -.infinity

    /// The looks to draw a square in and how much of each: one at rest, two while the light changes.
    var looks: [(light: PersonalityLight?, weight: Double)] {
        let x = min(1, max(0, (now - lightChangedAt) / PersonalityLight.fade))
        guard x < 1, light != lightBefore else { return [(light, 1)] }
        let f = EndgamePlayer.easeOut(x)
        return [(lightBefore, 1 - f), (light, f)]
    }

    /// The same board with no one's colour on it: its letters, outline and dots, but no wash, ring
    /// or flash. The quiet phone's board while the TV says the names (ENDGAME.md ruling 50).
    /// Nothing on the board is on its way to being something else.
    private var isSettled: Bool {
        flashes.isEmpty && now - litChangedAt >= EndgameTiming.squareFade
            && now - lightChangedAt >= PersonalityLight.fade
            && !changedAt.contains { now - $0 < EndgameTiming.squareFade }
    }

    /// Both settled, and on the same board.
    func isDrawn(as other: StageSnapshot) -> Bool {
        isSettled && other.isSettled && shown == other.shown && lit == other.lit && strong == other.strong
            && dots == other.dots && presence == other.presence && beneath == other.beneath
            && playing == other.playing && light == other.light
    }

    var plain: StageSnapshot {
        func strip(_ paint: StagePaint?) -> StagePaint? {
            paint.map { StagePaint(value: $0.value, wash: nil, ring: nil, isLast: $0.isLast) }
        }
        return StageSnapshot(
            shown: shown.map(strip), previous: previous.map(strip), changedAt: changedAt, flashes: [:],
            lit: lit, litBefore: litBefore, litChangedAt: litChangedAt, strong: strong, dots: dots,
            now: now, presence: presence, beneath: beneath, playing: playing)
    }
}

/// Paints a square from the keystroke standing in it: a correct letter wears its square's owner,
/// whoever typed it; a wrong one is ringed in its typist's colour.
struct StagePainter {
    let log: EndgamePlayLog?
    let colorOf: (String) -> CrossyDesign.RGBColor

    func paint(_ e: EndgameKeystroke?, cell: Int) -> StagePaint? {
        guard let e, let value = e.value else { return nil }
        let isLast = log.map { $0.standing(cell, $0.count) == e } ?? false
        if e.correct {
            return StagePaint(
                value: value, wash: colorOf(log?.ownerOf(cell) ?? e.userId), ring: nil, isLast: isLast)
        }
        return StagePaint(value: value, wash: nil, ring: colorOf(e.userId), isLast: isLast)
    }

    /// Every square at a whole number of keystrokes landed.
    func board(index: Int, puzzle: GridPuzzle) -> [StagePaint?] {
        guard let log else { return Array(repeating: nil, count: puzzle.cellCount) }
        return (0..<puzzle.cellCount).map { cell in
            puzzle.blocks.contains(cell) ? nil : paint(log.standing(cell, index), cell: cell)
        }
    }

    /// The flashes forward play shows between two positions: a keystroke that erased a letter or
    /// landed on another person's. A scrub or a jump passes `forward` false; more than a few in
    /// one frame is a jump too.
    func flashes(from: Int, to: Int) -> [(cell: Int, color: CrossyDesign.RGBColor)] {
        guard let log, to > from, to - from <= StageModule.flashMost else { return [] }
        return (from..<to).compactMap { i in
            let e = log.events[i]
            guard let before = log.standing(e.cell, i),
                e.value == nil || before.userId != e.userId
            else { return nil }
            return (e.cell, colorOf(e.userId))
        }
    }
}

/// The board as drawn on one frame. Lives in the solve board's frame: the same camera fit, the
/// same module, so the swap from the solve board to the stage moves nothing.
struct EndgameStageCanvas: View, Equatable {
    let puzzle: GridPuzzle
    let ground: GridGround
    let camera: GridCamera
    let snapshot: StageSnapshot
    @Environment(\.writtenHands) private var hands

    /// A board that has settled is drawn once, however often the page under it moves.
    nonisolated static func == (a: Self, b: Self) -> Bool {
        a.ground == b.ground && a.camera == b.camera && a.puzzle == b.puzzle && a.snapshot.isDrawn(as: b.snapshot)
    }

    var body: some View {
        Canvas { context, size in
            Self.draw(
                puzzle: puzzle, ground: ground, camera: camera, snapshot: snapshot, hands: hands,
                context: &context, viewport: size)
        }
    }

    private static func fade(_ snapshot: StageSnapshot, since: TimeInterval) -> Double {
        let x = min(1, max(0, (snapshot.now - since) / EndgameTiming.squareFade))
        return EndgamePlayer.easeOut(x)
    }

    static func draw(
        puzzle: GridPuzzle, ground: GridGround, camera: GridCamera, snapshot: StageSnapshot, hands: [Int: BoardHand] = [:],
        context: inout GraphicsContext, viewport: CGSize
    ) {
        let board = ground.board
        let ink = Color(rgb: ground.tokens.ink)
        context.translateBy(x: camera.offset.x, y: camera.offset.y)
        context.scaleBy(x: camera.scale, y: camera.scale)
        let visible = camera.visibleCells(viewport: viewport, rows: puzzle.rows, cols: puzzle.cols)
        let glyphWeight = Font.Weight(cssAxis: ground.glyphWeight)
        let looks = snapshot.looks
        let letters = SquareTextSet()

        // Paper and the squares' fills: the wash under a correct letter, crossfading on change.
        for row in visible.rows {
            for col in visible.cols {
                let cell = row * puzzle.cols + col
                let rect = GridModule.cellRect(cell, cols: puzzle.cols)
                let block = puzzle.blocks.contains(cell)
                context.fill(Path(rect), with: .color(Color(rgb: block ? board.block : board.cell)))
                guard !block, cell < snapshot.shown.count else { continue }
                let f = fade(snapshot, since: snapshot.changedAt[cell])
                func wash(_ paint: StagePaint?, _ opacity: Double) {
                    for look in looks {
                        guard let (color, alpha) = Self.wash(paint, cell: cell, light: look.light, ground) else {
                            continue
                        }
                        context.fill(
                            Path(rect), with: .color(Color(rgb: color).opacity(alpha * opacity * look.weight)))
                    }
                }
                if f < 1 { wash(snapshot.previous[cell], 1 - f) }
                wash(snapshot.shown[cell], f)
            }
        }

        // The hairline lattice.
        if !visible.rows.isEmpty, !visible.cols.isEmpty {
            var lines = Path()
            let unit = GridModule.unit
            let top = CGFloat(visible.rows.lowerBound) * unit
            let bottom = CGFloat(visible.rows.upperBound) * unit
            let leading = CGFloat(visible.cols.lowerBound) * unit
            let trailing = CGFloat(visible.cols.upperBound) * unit
            for col in visible.cols.lowerBound...visible.cols.upperBound {
                lines.move(to: CGPoint(x: CGFloat(col) * unit, y: top))
                lines.addLine(to: CGPoint(x: CGFloat(col) * unit, y: bottom))
            }
            for row in visible.rows.lowerBound...visible.rows.upperBound {
                lines.move(to: CGPoint(x: leading, y: CGFloat(row) * unit))
                lines.addLine(to: CGPoint(x: trailing, y: CGFloat(row) * unit))
            }
            context.stroke(
                lines, with: .color(Color(rgb: board.gridLine)), lineWidth: GridModule.hairline)
        }

        // Numbers, letters, rings.
        for row in visible.rows {
            for col in visible.cols {
                let cell = row * puzzle.cols + col
                if puzzle.blocks.contains(cell) { continue }
                let origin = GridModule.cellOrigin(cell, cols: puzzle.cols)
                if puzzle.circles.contains(cell) || puzzle.shadedCircles.contains(cell) {
                    let r = GridModule.circleRadius
                    let c = CGPoint(x: origin.x + GridModule.unit / 2, y: origin.y + GridModule.unit / 2)
                    let ellipse = Path(ellipseIn: CGRect(x: c.x - r, y: c.y - r, width: r * 2, height: r * 2))
                    if puzzle.shadedCircles.contains(cell) {
                        context.fill(
                            ellipse,
                            with: .color(Color(rgb: board.number).opacity(GridModule.shadeAlpha)))
                    } else {
                        context.stroke(
                            ellipse, with: .color(Color(rgb: board.number)),
                            lineWidth: GridModule.circleStroke)
                    }
                }
                if let number = puzzle.numbers[cell] {
                    context.draw(
                        Text(verbatim: "\(number)")
                            .font(.system(size: GridModule.numberFontSize, weight: .semibold))
                            .foregroundStyle(Color(rgb: board.number)),
                        at: CGPoint(
                            x: origin.x + GridModule.numberLeading,
                            y: origin.y
                                + GridModule.capCenterY(
                                    baseline: GridModule.numberBaseline,
                                    fontSize: GridModule.numberFontSize)),
                        anchor: .leading)
                }
                guard cell < snapshot.shown.count else { continue }
                let f = fade(snapshot, since: snapshot.changedAt[cell])
                func letter(_ paint: StagePaint, _ opacity: Double) {
                    for look in looks {
                        let (glyph, alpha) = Self.ink(cell, light: look.light, ground)
                        drawLetter(
                            paint, hand: paint.isLast ? hands[cell] : nil, origin: origin, opacity: opacity * alpha * look.weight,
                            ink: Color(rgb: glyph), weight: glyphWeight, letters, &context)
                    }
                }
                if f < 1, let old = snapshot.previous[cell] { letter(old, 1 - f) }
                if let now = snapshot.shown[cell] { letter(now, f) }
            }
        }

        // The spotlight: every other white square veiled by the ground, the lit squares outlined
        // in ink taken together. Black squares keep their full weight.
        let lf = fade(snapshot, since: snapshot.litChangedAt)
        let canvas = Color(rgb: ground.tokens.canvas)
        func spotlight(_ cells: [Int], weight: Double, strong: Bool = snapshot.strong) {
            let veil = StageModule.veil(strong: strong, dark: ground.isDark, playing: snapshot.playing)
            guard !cells.isEmpty, weight > 0 else { return }
            let set = Set(cells)
            var veiled = Path()
            for row in visible.rows {
                for col in visible.cols {
                    let cell = row * puzzle.cols + col
                    if puzzle.blocks.contains(cell) || set.contains(cell) { continue }
                    veiled.addRect(GridModule.cellRect(cell, cols: puzzle.cols))
                }
            }
            context.fill(veiled, with: .color(canvas.opacity(veil * weight)))
            context.stroke(
                outline(set, cols: puzzle.cols), with: .color(ink.opacity(weight)),
                style: StrokeStyle(
                    lineWidth: StageModule.outlineStroke, lineCap: .round, lineJoin: .round))
        }
        if let presence = snapshot.presence {
            // A word open: its spotlight as Story is present, the log's lit row as it goes.
            spotlight(snapshot.beneath, weight: 1 - presence, strong: false)
            if snapshot.litBefore != snapshot.beneath {
                spotlight(snapshot.litBefore, weight: (1 - lf) * presence)
            }
            spotlight(snapshot.lit, weight: lf * presence)
        } else {
            spotlight(snapshot.litBefore, weight: 1 - lf)
            spotlight(snapshot.lit, weight: lf)
        }

        // The pick dots, at rest only, and not while one person's squares are lit.
        let dots = looks.reduce(0) { $0 + ($1.light == nil ? $1.weight : 0) }
        for cell in snapshot.dots where dots > 0 && !puzzle.blocks.contains(cell) {
            let origin = GridModule.cellOrigin(cell, cols: puzzle.cols)
            let r = StageModule.dotRadius
            let c = CGPoint(
                x: origin.x + GridModule.unit - StageModule.dotInset, y: origin.y + StageModule.dotInset)
            context.fill(
                Path(ellipseIn: CGRect(x: c.x - r, y: c.y - r, width: r * 2, height: r * 2)),
                with: .color(ink.opacity(StageModule.dotAlpha * dots)))
        }

        // The flash: the actor's colour over the square, fading out on the flash's own curve.
        for (cell, flash) in snapshot.flashes {
            let x = (snapshot.now - flash.at) / EndgameTiming.flash
            guard x >= 0, x < 1 else { continue }
            let opacity = StageModule.flashAlpha * (1 - EndgamePlayer.easeOut(x))
            context.fill(
                Path(GridModule.cellRect(cell, cols: puzzle.cols)),
                with: .color(Color(rgb: flash.color).opacity(opacity)))
        }

        // The closing frame.
        let size = GridCamera.boardSize(rows: puzzle.rows, cols: puzzle.cols)
        context.stroke(
            Path(
                CGRect(origin: .zero, size: size).insetBy(
                    dx: GridModule.frameStroke / 2, dy: GridModule.frameStroke / 2)),
            with: .color(Color(rgb: board.gridLine)), lineWidth: GridModule.frameStroke)
    }

    /// A square's wash: its owner's, or while one person is lit theirs near solid and everyone else's
    /// stepped back.
    private static func wash(_ paint: StagePaint?, cell: Int, light: PersonalityLight?, _ ground: GridGround)
        -> (CrossyDesign.RGBColor, Double)?
    {
        guard let light else { return paint?.wash.map { ($0, StageModule.washAlpha) } }
        if light.cells.contains(cell) { return (light.color, PersonalityPaint.wash(ground)) }
        return paint?.wash.map { ($0, PersonalityLight.restWash) }
    }

    private static func ink(_ cell: Int, light: PersonalityLight?, _ ground: GridGround)
        -> (CrossyDesign.RGBColor, Double)
    {
        guard let light else { return (ground.tokens.ink, 1) }
        return light.cells.contains(cell)
            ? (PersonalityPaint.litInk(ground), 1) : (ground.tokens.ink, PersonalityLight.restInk)
    }

    private static func drawLetter(
        _ paint: StagePaint, hand: BoardHand?, origin: CGPoint, opacity: Double, ink: Color, weight: Font.Weight,
        _ letters: SquareTextSet, _ context: inout GraphicsContext
    ) {
        guard opacity > 0 else { return }
        if let ring = paint.ring {
            let rect = CGRect(origin: origin, size: CGSize(width: GridModule.unit, height: GridModule.unit))
                .insetBy(
                    dx: StageModule.ringInset + StageModule.ringStroke / 2,
                    dy: StageModule.ringInset + StageModule.ringStroke / 2)
            context.stroke(
                Path(roundedRect: rect, cornerRadius: StageModule.ringRadius),
                with: .color(Color(rgb: ring).opacity(opacity)), lineWidth: StageModule.ringStroke)
        }
        if let hand { return context.drawHand(hand, at: origin, color: ink.opacity(opacity)) }
        // A rebus sets on the type ladder, as on the solve board (design/solve/REBUS.md R24).
        context.drawSquareValue(
            paint.value, side: GridModule.unit, centre: SquareText.boardCentre(origin: origin),
            weight: weight, color: ink.opacity(opacity), set: letters)
    }

    /// The edges of a set of squares that face a square outside it: one outline around the lit
    /// squares taken together, never a box per square.
    static func outline(_ cells: Set<Int>, cols: Int) -> Path {
        var path = Path()
        let unit = GridModule.unit
        for cell in cells {
            let x = CGFloat(cell % cols) * unit
            let y = CGFloat(cell / cols) * unit
            let col = cell % cols
            if !cells.contains(cell - cols) {
                path.move(to: CGPoint(x: x, y: y))
                path.addLine(to: CGPoint(x: x + unit, y: y))
            }
            if !cells.contains(cell + cols) {
                path.move(to: CGPoint(x: x, y: y + unit))
                path.addLine(to: CGPoint(x: x + unit, y: y + unit))
            }
            if col == 0 || !cells.contains(cell - 1) {
                path.move(to: CGPoint(x: x, y: y))
                path.addLine(to: CGPoint(x: x, y: y + unit))
            }
            if col == cols - 1 || !cells.contains(cell + 1) {
                path.move(to: CGPoint(x: x + unit, y: y))
                path.addLine(to: CGPoint(x: x + unit, y: y + unit))
            }
        }
        return path
    }
}
