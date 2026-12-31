// The grid as a constructor sees it, drawn at any size, and the hands on it.

#if os(iOS)
import CoreText
import CrossyCopy
import CrossyDesign
import CrossyStudioDesk
import CrossyUI
import SwiftUI
import UIKit

struct StudioPaint {
    let dark: Bool
    var board: BoardTokens { dark ? Ground.observatoryBoard : Ground.studioBoard }
    var ground: GroundTokens { dark ? Ground.observatory : Ground.studio }
    var canvas: Color { Color(rgb: ground.canvas) }
    var surface: Color { Color(rgb: ground.cell) }
    var ink: Color { Color(rgb: ground.ink) }
    var quiet: Color { Color(rgb: dark ? Ground.observatoryNumberIncreased : Ground.studioNumberIncreased) }
    var line: Color { Color(rgb: ground.gridLine) }
    var gold: Color { Color(.sRGB, red: 0.851, green: 0.643, blue: 0.227) }
    /// Gold dark enough to read as text on the ground.
    var goldText: Color { dark ? gold : Color(.sRGB, red: 0.48, green: 0.34, blue: 0.05) }
    var key: Color { dark ? Color(rgb: board.cell) : .white }
    var trouble: Color { dark ? Color(.sRGB, red: 1, green: 0.56, blue: 0.53) : Color(.sRGB, red: 0.72, green: 0.16, blue: 0.13) }
    var coat: Color { Color(rgb: board.check) }
    var theme: Color { dark ? Color(.sRGB, red: 0.20, green: 0.32, blue: 0.31) : Color(.sRGB, red: 0.85, green: 0.92, blue: 0.89) }
    var works: Color { dark ? Color(.sRGB, red: 0.56, green: 0.80, blue: 0.68) : Color(.sRGB, red: 0.13, green: 0.42, blue: 0.31) }
}

/// Where the grid's squares are. `turned`: rows and columns change places, so a Down entry reads
/// from left to right.
struct StudioFrame: Equatable {
    var x: CGFloat = 0, y: CGFloat = 0
    var w: CGFloat = 26, h: CGFloat = 26
    var turned = false

    func rect(_ square: Int, _ cols: Int) -> CGRect {
        let (r, c) = (square / cols, square % cols)
        let (u, v) = turned ? (r, c) : (c, r)
        return CGRect(x: x + CGFloat(u) * w, y: y + CGFloat(v) * h, width: w, height: h)
    }
    func square(at p: CGPoint, _ cols: Int, _ rows: Int) -> Int? {
        let u = Int(floor((p.x - x) / w)), v = Int(floor((p.y - y) / h))
        let (r, c) = turned ? (u, v) : (v, u)
        guard r >= 0, c >= 0, r < rows, c < cols else { return nil }
        return r * cols + c
    }
    /// The nearest square, for a finger that slid off the edge.
    func nearest(to p: CGPoint, _ cols: Int, _ rows: Int) -> Int {
        let u = Int(floor((p.x - x) / w)), v = Int(floor((p.y - y) / h))
        let (r, c) = turned ? (u, v) : (v, u)
        return max(0, min(rows - 1, r)) * cols + max(0, min(cols - 1, c))
    }
}

/// Everything drawn over the letters that is not part of the puzzle.
struct StudioMarks: Equatable {
    var cursor: Int?
    var entry: [Int] = []
    var crossing: [Int] = []
    var area: Set<Int> = []
    var stuck: Set<Int> = []
    var few: Set<Int> = []
    /// Squares about to turn black, or back.
    var ghosts: [Int: Bool] = [:]
    var placing: [Int: String] = [:]
    var clash: Set<Int> = []
    var ends: [Int] = []
    var outlined: Set<Int> = []
    var showsTheme = true
    /// A square about to turn whose outline something else draws: the lens, whose mark glides.
    var quiet: Int?
    /// Squares that can't be filled wear a cross as well as their wash. While the grid pattern is
    /// being made they wear the wash alone: half the grid can be short of words for a moment, and
    /// the card says what is wrong.
    var crosses = true
}

struct StudioGridCanvas: View, Animatable {
    let puzzle: StudioView
    var frame: StudioFrame
    var marks: StudioMarks
    var paint: StudioPaint
    var numbers = true
    /// The letters and black squares as they are this frame, when they are on their way.
    var scene: StudioScene?
    /// Reduce Motion: what arrives fades in where it is.
    var still = false

    nonisolated var animatableData: AnimatablePair<AnimatablePair<CGFloat, CGFloat>, AnimatablePair<CGFloat, CGFloat>> {
        get { .init(.init(frame.x, frame.y), .init(frame.w, frame.h)) }
        set {
            frame.x = newValue.first.first
            frame.y = newValue.first.second
            frame.w = newValue.second.first
            frame.h = newValue.second.second
        }
    }

    var body: some View {
        Canvas(rendersAsynchronously: false) { g, size in draw(&g, size) }
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }

    /// One path for each color, not one for each square: a pinch draws all of this every frame.
    private func draw(_ g: inout GraphicsContext, _ size: CGSize) {
        let cols = puzzle.cols, count = puzzle.cols * puzzle.rows
        let side = min(frame.w, frame.h)
        let ends = Set(marks.ends)
        // The squares in sight, by row and column.
        let (us, vs) = (frame.turned ? puzzle.rows : cols, frame.turned ? cols : puzzle.rows)
        let u0 = max(0, Int(floor(-frame.x / frame.w))), u1 = min(us, Int(ceil((size.width - frame.x) / frame.w)))
        let v0 = max(0, Int(floor(-frame.y / frame.h))), v1 = min(vs, Int(ceil((size.height - frame.y) / frame.h)))
        guard u0 < u1, v0 < v1 else { return }
        let all = CGRect(x: frame.x + CGFloat(u0) * frame.w, y: frame.y + CGFloat(v0) * frame.h, width: CGFloat(u1 - u0) * frame.w, height: CGFloat(v1 - v0) * frame.h)
        func rects(_ list: some Sequence<Int>, inset: CGFloat = 0, open: Bool = true) -> Path {
            Path { p in
                for s in list where s >= 0 && s < count && !(open && isBlack(s)) {
                    let r = frame.rect(s, cols)
                    if r.intersects(all) { p.addRect(r.insetBy(dx: inset, dy: inset)) }
                }
            }
        }
        g.fill(Path(all), with: .color(Color(rgb: paint.board.cell)))
        if marks.showsTheme { g.fill(rects(puzzle.theme), with: .color(paint.theme)) }
        g.fill(rects(marks.stuck), with: .color(paint.coat))
        g.fill(rects(marks.entry), with: .color(paint.gold.opacity(paint.dark ? 0.24 : 0.2)))
        g.fill(rects(marks.crossing), with: .color(paint.ink.opacity(0.05)))
        g.fill(rects(puzzle.shaded), with: .color(paint.ink.opacity(0.16)))
        g.fill(rects(marks.placing.keys.filter { !marks.clash.contains($0) }), with: .color(paint.gold.opacity(0.55)))
        g.fill(rects(marks.placing.keys.filter { marks.clash.contains($0) }), with: .color(paint.coat))
        if !puzzle.circled.isEmpty {
            let rings = Path { p in
                for s in puzzle.circled where !isBlack(s) { p.addEllipse(in: frame.rect(s, cols).insetBy(dx: side * 0.05, dy: side * 0.05)) }
            }
            g.stroke(rings, with: .color(paint.quiet), lineWidth: max(0.8, side * 0.03))
        }
        // A square whose entry autofill just filled is lit for a moment.
        if let scene, scene.squares.count == count {
            for s in 0..<count where scene.squares[s].light > 0.02 {
                let r = frame.rect(s, cols)
                if r.intersects(all) { g.fill(Path(r), with: .color(paint.gold.opacity(Double(scene.squares[s].light) * (paint.dark ? 0.34 : 0.4)))) }
            }
        }
        let block = Color(rgb: paint.board.block)
        g.fill(rects(puzzle.blocks.filter { isBlack($0) && !isTile($0) }, open: false), with: .color(block))
        // A suggested black square is loose in its square, like a tile nobody has pressed home: gray by
        // day, and by night as dark as any other, where gray would be a light. It grows to fill the square
        // when it becomes the maker's. Any black square on its way in grows from its middle, and one on its
        // way out shrinks to it.
        if let scene, scene.squares.count == count {
            for s in 0..<count where marks.ghosts[s] == nil && marks.placing[s] == nil {
                let q = scene.squares[s]
                guard isTile(s), q.black > 0.01 else { continue }
                let r = frame.rect(s, cols)
                guard r.intersects(all) else { continue }
                let whole = still ? q.side / q.black : q.side
                let size = still ? whole : min(1.06, whole * (1 + 0.16 * q.pop))
                let tile = Path(r.insetBy(dx: r.width * (1 - size) / 2, dy: r.height * (1 - size) / 2))
                let ink = still ? Double(q.black) : min(1, Double(q.black) * 1.6)
                g.fill(tile, with: .color(block.opacity(ink)))
                if q.loose > 0, !paint.dark { g.fill(tile, with: .color(Color(rgb: paint.board.graphite).opacity(ink * Double(q.loose)))) }
            }
        }
        g.fill(rects(marks.ghosts.filter(\.value).keys, open: false), with: .color(Color(rgb: paint.board.block)))
        g.stroke(rects(marks.ghosts.keys.filter { $0 != marks.quiet }, inset: 1.5, open: false), with: .color(paint.gold), lineWidth: 2)
        if let c = marks.cursor {
            if puzzle.blocks.contains(c) { g.stroke(rects([c], inset: 1.5, open: false), with: .color(paint.gold), lineWidth: 2.5) }
            else { g.fill(rects([c], open: false), with: .color(paint.gold.opacity(paint.dark ? 0.7 : 0.78))) }
        }
        g.fill(rects(ends, inset: side * 0.16, open: false), with: .color(Color(rgb: paint.board.block).opacity(0.7)))
        g.fill(rects(marks.area, open: false), with: .color(paint.gold.opacity(0.3)))
        let lines = Path { p in
            for u in u0...u1 {
                p.move(to: CGPoint(x: frame.x + CGFloat(u) * frame.w, y: all.minY))
                p.addLine(to: CGPoint(x: frame.x + CGFloat(u) * frame.w, y: all.maxY))
            }
            for v in v0...v1 {
                p.move(to: CGPoint(x: all.minX, y: frame.y + CGFloat(v) * frame.h))
                p.addLine(to: CGPoint(x: all.maxX, y: frame.y + CGFloat(v) * frame.h))
            }
        }
        g.stroke(lines, with: .color(Color(rgb: paint.board.gridLine)), lineWidth: side < 14 ? 0.5 : 0.75)
        if side >= 9 { letters(&g, side, u0..<u1, v0..<v1) }
        if !marks.outlined.isEmpty {
            g.stroke(rects(marks.outlined, inset: 1.5, open: false), with: .color(paint.goldText), lineWidth: 2.5)
        }
    }
    private func isBlack(_ s: Int) -> Bool {
        marks.ghosts[s] == true || puzzle.blocks.contains(s) && marks.ghosts[s] != false && marks.placing[s] == nil
    }
    /// It is drawn by itself: a suggestion, or on its way.
    private func isTile(_ s: Int) -> Bool {
        guard let scene, s < scene.squares.count else { return false }
        let q = scene.squares[s]
        return q.black != (puzzle.blocks.contains(s) ? 1 : 0) || q.pop != 0 || q.loose != 0 && q.black != 0
    }

    private func letters(_ g: inout GraphicsContext, _ side: CGFloat, _ us: Range<Int>, _ vs: Range<Int>) {
        let cols = puzzle.cols
        let small = max(5.5, min(13, side * 0.28)), drop = numbers && side >= 17 ? side * 0.08 : 0
        // Ink, on gold, gray, gray on gold, trouble.
        var letters = [CGMutablePath(), CGMutablePath(), CGMutablePath(), CGMutablePath(), CGMutablePath()]
        let colors = [paint.ink, .black, Color(rgb: paint.board.graphite), .black.opacity(0.6), paint.trouble]
        let counts = CGMutablePath(), countOnGold = CGMutablePath()
        var crosses = Path(), dots = Path(), corners = Path()
        /// Letters on their way: drawn one at a time, each as far in as it is.
        var moving: [(path: CGPath, color: Color, alpha: Double)] = []
        let live = scene.flatMap { $0.squares.count == puzzle.cols * puzzle.rows ? $0 : nil }
        func size(_ letter: String) -> CGFloat { side * (letter.utf8.count == 1 ? 0.62 : max(0.26, 0.86 / CGFloat(letter.count))) }
        for v in vs {
            for u in us {
                let s = frame.turned ? u * cols + v : v * cols + u
                let placed = marks.placing[s]
                let r = frame.rect(s, cols)
                let black = puzzle.blocks.contains(s)
                if numbers, side >= 17, !black || placed != nil, marks.ghosts[s] != true, let n = puzzle.numberAt[s] {
                    StudioType.number("\(n)").add(to: marks.cursor == s ? countOnGold : counts, small, topLeft: CGPoint(x: r.minX + side * 0.07, y: r.minY + side * 0.04))
                }
                let onGold = marks.cursor == s || placed != nil
                let at = CGPoint(x: r.midX, y: r.midY + drop)
                if let placed {
                    StudioType.letter(placed, false).add(to: letters[marks.clash.contains(s) ? 4 : 1], size(placed), center: at)
                } else if marks.ghosts[s] != true, let q = live?.squares[s], !q.isStill {
                    // A letter comes up into its square as it darkens, warm while it is new.
                    let rise = still ? 0 : (1 - q.ink) * side * 0.1
                    let grown = still ? 1 : 0.9 + 0.1 * q.ink
                    let ghost = Double(q.ghostInk * (1 - q.ink))
                    if ghost > 0.03, !q.ghost.isEmpty {
                        let p = CGMutablePath()
                        StudioType.letter(q.ghost, true).add(to: p, size(q.ghost), center: at)
                        moving.append((p, colors[2], ghost * 0.9))
                    }
                    if q.ink > 0.02, !q.letter.isEmpty {
                        let middle = CGPoint(x: at.x, y: at.y + rise)
                        for (gray, share) in [(true, 1 - q.own), (false, q.own)] where share > 0.02 {
                            let p = CGMutablePath()
                            StudioType.letter(q.letter, gray).add(to: p, size(q.letter) * grown, center: middle)
                            let base = onGold ? colors[gray ? 3 : 1] : colors[gray ? 2 : 0]
                            moving.append((p, base, Double(q.ink * share)))
                            // The warmth cools as the letter settles. The maker's own letters are never warm.
                            let warm = Double(q.fresh * (1 - q.own) * q.ink * share)
                            if warm > 0.03, !onGold { moving.append((p, paint.goldText, warm * 0.85)) }
                        }
                    }
                } else if !black, marks.ghosts[s] != true {
                    let letter = live?.squares[s].letter ?? puzzle.letters[s]
                    if !letter.isEmpty {
                        let gray = live.map { $0.squares[s].own == 0 } ?? puzzle.suggested.contains(s)
                        let kind = marks.clash.contains(s) ? 4 : gray ? (onGold ? 3 : 2) : onGold ? 1 : 0
                        StudioType.letter(letter, gray).add(to: letters[kind], size(letter), center: at)
                    }
                }
                guard side >= 14, !black, marks.ghosts[s] != true else { continue }
                let empty = (live?.squares[s].letter ?? puzzle.letters[s]).isEmpty
                if marks.stuck.contains(s) {
                    guard marks.crosses else { continue }
                    let q = CGRect(x: r.maxX - side * 0.24, y: r.minY + side * 0.1, width: side * 0.13, height: side * 0.13)
                    crosses.move(to: q.origin); crosses.addLine(to: CGPoint(x: q.maxX, y: q.maxY))
                    crosses.move(to: CGPoint(x: q.maxX, y: q.minY)); crosses.addLine(to: CGPoint(x: q.minX, y: q.maxY))
                } else if marks.few.contains(s), empty {
                    let d = max(3.5, side * 0.13)
                    dots.addEllipse(in: CGRect(x: r.maxX - d - side * 0.09, y: r.minY + side * 0.09, width: d, height: d))
                }
                if puzzle.locked.contains(s) {
                    corners.addLines([CGPoint(x: r.maxX, y: r.maxY), CGPoint(x: r.maxX - side * 0.24, y: r.maxY), CGPoint(x: r.maxX, y: r.maxY - side * 0.24)])
                    corners.closeSubpath()
                }
            }
        }
        g.fill(Path(counts), with: .color(paint.quiet))
        g.fill(Path(countOnGold), with: .color(.black.opacity(0.75)))
        for (path, color) in zip(letters, colors) where !path.isEmpty {
            g.fill(Path(path), with: .color(color))
        }
        for m in moving { g.fill(Path(m.path), with: .color(m.color.opacity(m.alpha))) }
        g.stroke(crosses, with: .color(paint.trouble.opacity(0.7)), lineWidth: max(1, side * 0.035))
        g.fill(dots, with: .color(paint.goldText))
        g.fill(corners, with: .color(paint.quiet))
    }
}

/// The system font's own outlines, set once and drawn at any size.
@MainActor private enum StudioType {
    struct Shape {
        let path: CGPath, box: CGSize, set: CGFloat
        func add(to all: CGMutablePath, _ size: CGFloat, topLeft p: CGPoint) {
            all.addPath(path, transform: CGAffineTransform(a: size / set, b: 0, c: 0, d: size / set, tx: p.x, ty: p.y))
        }
        func add(to all: CGMutablePath, _ size: CGFloat, center p: CGPoint) {
            add(to: all, size, topLeft: CGPoint(x: p.x - box.width / 2 * size / set, y: p.y - box.height / 2 * size / set))
        }
    }
    private static var known: [String: Shape] = [:]
    static func letter(_ t: String, _ gray: Bool) -> Shape { shape(gray ? "g" + t : "i" + t, t, 16, gray ? .regular : .semibold) }
    static func number(_ t: String) -> Shape { shape(t, t, 7.5, .medium) }
    private static func shape(_ key: String, _ text: String, _ size: CGFloat, _ weight: UIFont.Weight) -> Shape {
        if let s = known[key] { return s }
        let font = UIFont.systemFont(ofSize: size, weight: weight)
        let line = CTLineCreateWithAttributedString(NSAttributedString(string: text, attributes: [.font: font]))
        let path = CGMutablePath()
        for run in CTLineGetGlyphRuns(line) as! [CTRun] {
            let n = CTRunGetGlyphCount(run)
            var glyphs = [CGGlyph](repeating: 0, count: n), at = [CGPoint](repeating: .zero, count: n)
            CTRunGetGlyphs(run, CFRange(), &glyphs)
            CTRunGetPositions(run, CFRange(), &at)
            for i in 0..<n {
                guard let one = CTFontCreatePathForGlyph(font, glyphs[i], nil) else { continue }
                path.addPath(one, transform: CGAffineTransform(a: 1, b: 0, c: 0, d: -1, tx: at[i].x, ty: font.ascender))
            }
        }
        let made = Shape(path: path, box: CGSize(width: CTLineGetTypographicBounds(line, nil, nil, nil), height: font.ascender - font.descender), set: size)
        known[key] = made
        return made
    }
}

extension StudioModel {
    /// The marks over the letters.
    var gridMarks: StudioMarks {
        var m = StudioMarks()
        m.cursor = cursor
        if !isDrawingBlack { m.entry = entry?.squares ?? [] }
        m.area = area.count > 1 || isSelecting ? area : []
        if step == .fill || step == .theme, let survey = desk.autofill?.survey {
            // Before the black squares are in, long empty entries have no words, which is no trouble.
            let patternIsSet = view.numbers.blackSquares * 100 >= view.cols * view.rows * 8 || view.cols < 8
            if patternIsSet {
                for i in view.entries.indices where isStuck(i) { m.stuck.formUnion(view.entries[i].squares) }
                for s in survey.letters.indices where s < view.letters.count && view.letters[s].isEmpty && !view.blocks.contains(s) {
                    if (1...3).contains(survey.letters[s]) { m.few.insert(s) }
                }
            }
        }
        if step != .clues, isDrawingBlack || hand != nil {
            m.stuck.formUnion(view.squares(of: ["ENTRY_TOO_SHORT", "NOT_CONNECTED"]))
            m.crosses = false
            if isDrawingBlack { m.few = [] }
        }
        // While autofill's letters arrive, nothing else on the grid asks to be looked at.
        if isBusy {
            m.cursor = nil
            m.entry = []
            m.few = []
        }
        if let hand { hold(hand, &m) }
        return m
    }
    /// A theme entry held over the grid: its letters, what they would change, and where an entry of the same
    /// length would balance it.
    private func hold(_ hand: DeskHand, _ m: inout StudioMarks) {
        func lay(_ squares: [Int], _ letters: String, _ from: DeskAt?) {
            // A rebus takes fewer squares than it has letters, so it is laid as it stood.
            let one = letters.count == squares.count ? letters.map(String.init) : nil
            let there = view.entries.first { $0.letters == letters }?.squares.map { view.letters[$0] }
            for (s, l) in zip(squares, one ?? there ?? []) { m.placing[s] = l }
        }
        lay(hand.squares, hand.letters, hand.from)
        if let pair = hand.pair { lay(pair.squares, pair.letters, nil) }
        m.clash = Set((hand.effect.clears ?? []) + (hand.effect.can ? [] : hand.effect.squares ?? []))
        m.ends = hand.effect.adds ?? []
        let leaving = Set(hand.effect.leaves ?? [])
        for e in view.entries where e.letters.map(leaving.contains) == true { m.stuck.formUnion(e.squares) }
        m.outlined = Set(hand.squares.flatMap(view.partners)).subtracting(hand.squares)
        m.cursor = nil
        m.entry = []
    }

    /// A square in words, for VoiceOver.
    func spoken(_ s: Int) -> String {
        let place = Copy.studioPhone.square.place(row: s / view.cols + 1, column: s % view.cols + 1), words = Copy.studioGrid.square.self
        if view.voids.contains(s) { return "\(place), \(words.outside)" }
        if view.blocks.contains(s) {
            return [place, words.blackSquare, view.suggestedBlocks.contains(s) ? words.suggested : nil].compactMap(\.self).joined(separator: ", ")
        }
        var parts = [place]
        let i = view.entryIndex(at: s, dir)
        if let i {
            let e = view.entries[i]
            parts.append(Copy.studioPhone.square.entry(entry: e.name, index: (e.squares.firstIndex(of: s) ?? 0) + 1, count: e.squares.count))
        }
        parts.append(view.letters[s].isEmpty ? words.blank : view.letters[s])
        if view.suggested.contains(s) { parts.append(words.suggested) }
        if view.locked.contains(s) { parts.append(words.locked) }
        if view.circled.contains(s) { parts.append(words.circled) }
        if view.shaded.contains(s) { parts.append(words.shaded) }
        if let i, isStuck(i) { parts.append(Copy.studioWords.todo.noWords) }
        return parts.joined(separator: ", ")
    }
}

/// The squares as VoiceOver finds them, over the drawing.
struct StudioSquaresSpoken: ViewModifier {
    let model: StudioModel
    let frame: StudioFrame
    let size: CGSize
    /// Every square, in sight or not: a zoom takes none of them from VoiceOver.
    var all = false
    func body(content: Content) -> some View {
        content.accessibilityElement(children: .ignore).accessibilityChildren {
            ZStack(alignment: .topLeading) {
                ForEach(0..<(model.view.cols * model.view.rows), id: \.self) { s in
                    let r = frame.rect(s, model.view.cols)
                    if all || CGRect(origin: .zero, size: size).contains(CGPoint(x: r.midX, y: r.midY)) {
                        Rectangle().frame(width: r.width, height: r.height)
                            .position(x: r.midX, y: r.midY)
                            .accessibilityElement()
                            .accessibilityIdentifier("square-\(s)")
                            .accessibilityLabel(model.spoken(s))
                            .accessibilityAddTraits(s == model.cursor ? [.isButton, .isSelected] : .isButton)
                            .accessibilityAction { model.press(.square(s)) }
                            .accessibilityAction(named: model.view.blocks.contains(s) ? Copy.studioControls.removeBlack : Copy.studioControls.addBlack) {
                                model.press(.draw(adding: !model.view.blocks.contains(s), squares: [s]))
                            }
                            .accessibilityAction(named: Copy.studioControls.switchEntry) {
                                model.goTo(s)
                                model.turn()
                            }
                    }
                }
            }
            .frame(width: size.width, height: size.height)
        }
    }
}

// MARK: - Hands

enum StudioTouch { case began, moved, ended, cancelled }

/// UIKit's recognizers over the drawing, and a first responder for a hardware keyboard, a shake and
/// the system's three-finger undo.
struct StudioHands: UIViewRepresentable {
    var model: StudioModel
    /// The finger aims: every move is told at once, and lifting is the press.
    var aims = false
    var onTap: ((CGPoint) -> Void)?
    var onAim: ((StudioTouch, CGPoint) -> Void)?
    /// The aiming finger was held still.
    var onHold: ((CGPoint) -> Void)?
    var onDrag: ((StudioTouch, CGPoint, CGPoint) -> Void)?
    /// Two fingers drawn across the grid.
    var onTwoFingers: ((StudioTouch, CGPoint, CGPoint) -> Void)?
    var onPinch: ((StudioTouch, CGFloat, CGPoint, CGFloat) -> Void)?
    /// A grid whose camera two fingers move. It takes the place of the two above.
    var zoom: StudioZoom?
    var menu: ((CGPoint) -> (menu: UIMenu, around: CGRect)?)?

    func makeUIView(context: Context) -> StudioHandsView { StudioHandsView() }
    func updateUIView(_ v: StudioHandsView, context: Context) {
        v.hands = self
        v.update()
    }
}

final class StudioHandsView: UIView, UIGestureRecognizerDelegate, UIContextMenuInteractionDelegate {
    var hands: StudioHands!
    private var holdTimer: Timer?
    private var aimedFrom = CGPoint.zero
    private var twoFrom = CGPoint.zero
    private var pinchAt = CGPoint.zero
    private let bridge = StudioUndoBridge()
    private lazy var aim = UILongPressGestureRecognizer(target: self, action: #selector(aimed))
    private lazy var tap = UITapGestureRecognizer(target: self, action: #selector(tapped))
    private lazy var drag = UIPanGestureRecognizer(target: self, action: #selector(dragged))
    private lazy var two = UIPanGestureRecognizer(target: self, action: #selector(twoDragged))
    private lazy var pinch = UIPinchGestureRecognizer(target: self, action: #selector(pinched))
    private let zoom = StudioTwoFingers()
    private lazy var undoTap = UITapGestureRecognizer(target: self, action: #selector(undoTapped))
    private lazy var menus = UIContextMenuInteraction(delegate: self)

    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = .clear
        isAccessibilityElement = false
        isMultipleTouchEnabled = true
        aim.minimumPressDuration = 0
        drag.maximumNumberOfTouches = 1
        two.minimumNumberOfTouches = 2
        two.maximumNumberOfTouches = 2
        undoTap.numberOfTouchesRequired = 2
        for g in [aim, tap, drag, two, pinch, zoom, undoTap] as [UIGestureRecognizer] {
            g.delegate = self
            addGestureRecognizer(g)
        }
        addInteraction(menus)
        zoom.onTouch = { [weak self] in self?.hands.zoom?.touch($0) }
        zoom.onMove = { [weak self] in self?.hands.zoom?.pinch($0, $1, $2, $3, $4) }
        zoom.onSecond = { [weak self] in
            guard let self else { return }
            // What one finger had begun is let go, and changes nothing.
            for g in [aim, drag] where g.isEnabled {
                g.isEnabled = false
                g.isEnabled = true
            }
        }
    }
    required init?(coder: NSCoder) { fatalError() }

    func update() {
        aim.isEnabled = hands.aims
        tap.isEnabled = !hands.aims && hands.onTap != nil
        drag.isEnabled = !hands.aims && hands.onDrag != nil
        two.isEnabled = hands.onTwoFingers != nil
        pinch.isEnabled = hands.onPinch != nil
        zoom.isEnabled = hands.zoom != nil
        bridge.model = hands.model
        bridge.sync()
    }
    override func didMoveToWindow() {
        super.didMoveToWindow()
        if window != nil { DispatchQueue.main.async { self.becomeFirstResponder() } }
    }
    override var canBecomeFirstResponder: Bool { true }
    override var undoManager: UndoManager? { bridge.manager }
    /// The letter keys are in the app, so the system's keyboard never comes up for the grid.
    override var inputView: UIView? { noKeyboard }
    private let noKeyboard = UIView(frame: .zero)

    func gestureRecognizer(_ g: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith o: UIGestureRecognizer) -> Bool {
        let pair: Set<UIGestureRecognizer> = [g, o]
        return pair == [two, pinch] || pair == [zoom, aim] || pair == [zoom, drag]
    }

    private func phase(_ g: UIGestureRecognizer) -> StudioTouch {
        switch g.state {
        case .began: .began
        case .changed: .moved
        case .ended: .ended
        default: .cancelled
        }
    }
    @objc private func aimed(_ g: UILongPressGestureRecognizer) {
        let p = g.location(in: self)
        let state = phase(g)
        if state == .began {
            if zoom.isEnabled, zoom.isPair {
                g.isEnabled = false
                g.isEnabled = true
                return
            }
            becomeFirstResponder()
            aimedFrom = p
            holdTimer = Timer.scheduledTimer(withTimeInterval: 0.32, repeats: false) { [weak self] _ in
                MainActor.assumeIsolated { self.map { $0.hands.onHold?($0.aim.location(in: $0)) } }
            }
        } else if state != .moved || hypot(p.x - aimedFrom.x, p.y - aimedFrom.y) > 9 {
            holdTimer?.invalidate()
        }
        hands.onAim?(state, p)
    }
    @objc private func tapped(_ g: UITapGestureRecognizer) {
        becomeFirstResponder()
        hands.onTap?(g.location(in: self))
    }
    @objc private func dragged(_ g: UIPanGestureRecognizer) {
        let t = g.translation(in: self), p = g.location(in: self)
        hands.onDrag?(phase(g), CGPoint(x: p.x - t.x, y: p.y - t.y), p)
    }
    @objc private func twoDragged(_ g: UIPanGestureRecognizer) {
        if g.state == .began {
            let t = g.translation(in: self), p = g.location(in: self)
            twoFrom = CGPoint(x: p.x - t.x, y: p.y - t.y)
        }
        let t = g.translation(in: self)
        hands.onTwoFingers?(phase(g), twoFrom, CGPoint(x: twoFrom.x + t.x, y: twoFrom.y + t.y))
    }
    @objc private func pinched(_ g: UIPinchGestureRecognizer) {
        if g.numberOfTouches > 1 || g.state == .began { pinchAt = g.location(in: self) }
        hands.onPinch?(phase(g), g.scale, pinchAt, g.velocity)
    }
    @objc private func undoTapped(_ g: UITapGestureRecognizer) { hands.model.undo() }

    // MARK: The system's context menu, on the entry pressed

    func contextMenuInteraction(
        _ interaction: UIContextMenuInteraction, configurationForMenuAtLocation p: CGPoint
    ) -> UIContextMenuConfiguration? {
        guard !hands.aims, let found = hands.menu?(p) else { return nil }
        menuRect = found.around
        return UIContextMenuConfiguration(identifier: nil, previewProvider: nil) { _ in found.menu }
    }
    private var menuRect = CGRect.zero
    func contextMenuInteraction(
        _ interaction: UIContextMenuInteraction, configuration: UIContextMenuConfiguration,
        highlightPreviewForItemWithIdentifier identifier: any NSCopying
    ) -> UITargetedPreview? { preview() }
    func contextMenuInteraction(
        _ interaction: UIContextMenuInteraction, previewForHighlightingMenuWithConfiguration c: UIContextMenuConfiguration
    ) -> UITargetedPreview? { preview() }
    private func preview() -> UITargetedPreview? {
        let rect = menuRect.intersection(bounds)
        guard let window, !rect.isEmpty,
            let shot = window.resizableSnapshotView(
                from: convert(rect, to: window), afterScreenUpdates: false, withCapInsets: .zero)
        else { return nil }
        shot.frame = CGRect(origin: .zero, size: rect.size)
        let look = UIPreviewParameters()
        look.visiblePath = UIBezierPath(roundedRect: shot.bounds, cornerRadius: 6)
        return UITargetedPreview(
            view: shot, parameters: look,
            target: UIPreviewTarget(container: self, center: CGPoint(x: rect.midX, y: rect.midY)))
    }

    // MARK: A hardware keyboard

    override func pressesBegan(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
        var taken = false
        for case let key? in presses.map(\.key) where !key.modifierFlags.contains(.command) {
            let m = hands.model
            taken = true
            guard let name = Self.name(key) else {
                taken = false
                continue
            }
            // Alone, Escape begins a rebus on the website, where a square can show one being typed.
            if name == "Escape", !m.isAsking, m.area.isEmpty { continue }
            m.press(.key(name, shift: key.modifierFlags.contains(.shift)))
        }
        if !taken { super.pressesBegan(presses, with: event) }
    }
    /// A key as the desk names it, which is as a browser does.
    private static func name(_ key: UIKey) -> String? {
        switch key.keyCode {
        case .keyboardLeftArrow: "ArrowLeft"
        case .keyboardRightArrow: "ArrowRight"
        case .keyboardUpArrow: "ArrowUp"
        case .keyboardDownArrow: "ArrowDown"
        case .keyboardDeleteOrBackspace: "Backspace"
        case .keyboardSpacebar: " "
        case .keyboardTab, .keyboardReturnOrEnter: "Tab"
        case .keyboardHome: "Home"
        case .keyboardEnd: "End"
        case .keyboardPeriod: "."
        case .keyboardEscape: "Escape"
        default:
            plain(key.charactersIgnoringModifiers.uppercased())
        }
    }
    private static func plain(_ c: String) -> String? {
        let isPlain = c.unicodeScalars.allSatisfy { ("A"..."Z").contains($0) || ("0"..."9").contains($0) }
        return c.count == 1 && isPlain ? c : nil
    }
}

/// The puzzle's own undo steps, offered to the system: a shake, three fingers to the left, and
/// Command Z all reach them, and the system names them.
@MainActor
final class StudioUndoBridge {
    let manager = UndoManager()
    weak var model: StudioModel?
    private var known = (false, false)
    private var filling = false
    init() { manager.groupsByEvent = false }

    func sync(force: Bool = false) {
        guard let model, !manager.isUndoing, !manager.isRedoing else { return }
        let now = (model.can("history.undo"), model.can("history.redo"))
        guard force || now != known else { return }
        known = now
        manager.removeAllActions()
        if now.0 { add() }
        if now.1 {
            add()
            filling = true
            manager.undo()
            filling = false
        }
    }
    private func add() {
        manager.beginUndoGrouping()
        manager.registerUndo(withTarget: self) { $0.act() }
        manager.endUndoGrouping()
    }
    private func act() {
        let back = manager.isUndoing
        manager.registerUndo(withTarget: self) { $0.act() }
        guard !filling else { return }
        let model = model
        DispatchQueue.main.async { [weak self] in
            if back { model?.undo() } else { model?.redo() }
            self?.sync(force: true)
        }
    }
}

// MARK: - The lens

/// A finger aiming at a square: where the finger is, which square it means, and whether it is
/// down. Only the lens reads the finger, so a finger's move redraws the lens and nothing else.
@MainActor @Observable
final class StudioAim {
    /// In the grid's window.
    private(set) var finger = CGPoint.zero
    private(set) var square = 0
    private(set) var on = false
    @ObservationIgnored private let tick = UISelectionFeedbackGenerator()
    @ObservationIgnored private var link: CADisplayLink?

    func move(_ p: CGPoint, _ s: Int) {
        if !on {
            on = true
            square = s
            tick.prepare()
            // The screen stays at its full rate while a finger aims: the glass moves every frame.
            let l = CADisplayLink(target: StudioTick { _ in }, selector: #selector(StudioTick.tick))
            l.preferredFrameRateRange = CAFrameRateRange(minimum: 80, maximum: 120, preferred: 120)
            l.add(to: .main, forMode: .common)
            link = l
        }
        if finger != p { finger = p }
        guard s != square else { return }
        square = s
        // One tick for each new square.
        tick.selectionChanged()
        tick.prepare()
    }
    func end() {
        guard on else { return }
        on = false
        link?.invalidate()
        link = nil
    }
}

/// The lens, over everything in the window: it may rise over the top bar, as the system's text
/// loupe does, so that it can stand over a finger on the grid's first rows.
struct StudioLensLayer: View {
    let aim: StudioAim
    let model: StudioModel
    let zoom: StudioZoom
    let marks: StudioMarks
    let paint: StudioPaint
    let still: Bool
    /// The grid's window in this layer, and the highest the glass may go, in the grid's window.
    var origin = CGPoint.zero
    var room = CGSize.zero
    var top: CGFloat = 0

    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.clear
            // Squares large enough to press need no lens; the square itself is marked.
            if aim.on, zoom.frame.w < StudioLensPlace.largest {
                StudioLensGlass(aim: aim, model: model, frame: zoom.frame, marks: marks, paint: paint, still: still, room: room, top: top)
                    .offset(x: origin.x, y: origin.y)
                    .transition(still ? .opacity : .scale(scale: 0.45, anchor: .bottom).combined(with: .opacity))
            }
        }
        // It comes up out of the finger and goes back quicker than it came.
        .animation(still ? .easeOut(duration: 0.12) : aim.on ? .spring(response: 0.26, dampingFraction: 0.74) : .easeIn(duration: 0.11), value: aim.on)
        .ignoresSafeArea()
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

/// The grid under the finger, larger, over the finger. The glass follows the finger and not the
/// squares: what it shows slides under it as the finger moves, and the square the finger means is
/// marked in it. The mark glides from square to square; the glass never waits for it. The system's
/// text loupe follows a caret and marks no square, so this one is ours, in the loupe's shape.
private struct StudioLensGlass: View {
    let aim: StudioAim
    let model: StudioModel
    let frame: StudioFrame
    let marks: StudioMarks
    let paint: StudioPaint
    let still: Bool
    let room: CGSize
    let top: CGFloat

    var body: some View {
        let cols = model.view.cols, rows = model.view.rows
        let grid = CGRect(x: frame.x, y: frame.y, width: CGFloat(frame.turned ? rows : cols) * frame.w, height: CGFloat(frame.turned ? cols : rows) * frame.h)
        let place = StudioLensPlace(finger: aim.finger, grid: grid, cell: frame.w, bounds: CGRect(x: 0, y: top, width: room.width, height: max(0, room.height - top)))
        let size = place.glass.size, k = place.scale
        // The grid as the glass draws it: the point under the finger at the glass's middle.
        let inside = StudioFrame(
            x: size.width / 2 - (place.middle.x - frame.x) * k, y: size.height / 2 - (place.middle.y - frame.y) * k,
            w: frame.w * k, h: frame.h * k, turned: frame.turned)
        let t = inside.rect(aim.square, cols)
        let drawn = quiet(marks, aim.square)
        let shape = RoundedRectangle(cornerRadius: StudioLensPlace.corner, style: .continuous)
        ZStack(alignment: .topLeading) {
            StudioGridCanvas(puzzle: model.view, frame: inside, marks: drawn, paint: paint, scene: model.ink.scene)
            // The mark is placed by its square and eased there; the grid under the glass is
            // placed by the finger and never eased.
            Rectangle().fill(paint.gold.opacity(0.24))
                .overlay { Rectangle().strokeBorder(paint.gold, lineWidth: 3) }
                .frame(width: t.width, height: t.height)
                .offset(x: t.minX - inside.x, y: t.minY - inside.y)
                .animation(still ? nil : .spring(response: 0.17, dampingFraction: 0.84), value: aim.square)
                .offset(x: inside.x, y: inside.y)
        }
        .frame(width: size.width, height: size.height, alignment: .topLeading)
        .background(paint.canvas)
        .clipShape(shape)
        .overlay { shape.strokeBorder(paint.ink.opacity(paint.dark ? 0.34 : 0.16), lineWidth: 1) }
        .shadow(color: .black.opacity(paint.dark ? 0.5 : 0.2), radius: 12, y: 5)
        .offset(x: place.glass.minX, y: place.glass.minY)
    }
    private func quiet(_ marks: StudioMarks, _ s: Int) -> StudioMarks {
        var m = marks
        m.quiet = s
        return m
    }
}

/// Where the lens is asked for: the grid's window. The glass itself is drawn in the window that
/// holds the screen, over the top bar.
struct StudioLensWindow: UIViewRepresentable {
    let layer: StudioLensLayer
    func makeUIView(context: Context) -> StudioLensAnchor { StudioLensAnchor() }
    func updateUIView(_ v: StudioLensAnchor, context: Context) { v.show(layer) }
    static func dismantleUIView(_ v: StudioLensAnchor, coordinator: ()) { v.close() }
}
final class StudioLensAnchor: UIView {
    private var host: UIHostingController<StudioLensLayer>?
    private var lens: StudioLensLayer?

    override init(frame: CGRect) {
        super.init(frame: frame)
        isUserInteractionEnabled = false
        isAccessibilityElement = false
    }
    required init?(coder: NSCoder) { fatalError() }

    func show(_ l: StudioLensLayer) {
        lens = l
        place()
    }
    func close() {
        host?.view.removeFromSuperview()
        host = nil
    }
    override func didMoveToWindow() {
        super.didMoveToWindow()
        if window == nil { close() } else { place() }
    }
    override func layoutSubviews() {
        super.layoutSubviews()
        place()
    }
    private func place() {
        guard let window, var l = lens else { return }
        let origin = convert(CGPoint.zero, to: window)
        l.origin = origin
        l.room = bounds.size
        // Up to the status bar, and no further: the island would be in the glass.
        l.top = window.safeAreaInsets.top + 2 - origin.y
        if let host {
            host.rootView = l
        } else {
            let h = UIHostingController(rootView: l)
            h.safeAreaRegions = []
            h.view.backgroundColor = .clear
            h.view.isUserInteractionEnabled = false
            h.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            window.addSubview(h.view)
            host = h
        }
        if host?.view.frame != window.bounds { host?.view.frame = window.bounds }
    }
}

/// Aiming and painting black squares, shared by every version whose grid is under a finger.
@MainActor @Observable
final class StudioBrush {
    private(set) var target: Int?
    private(set) var finger = CGPoint.zero
    private(set) var painting = false
    private(set) var squares: [Int] = []
    private(set) var ghosts: [Int: Bool] = [:]
    private var on = true

    func aim(_ state: StudioTouch, _ p: CGPoint, _ frame: StudioFrame, _ model: StudioModel) {
        finger = p
        let s = frame.nearest(to: p, model.view.cols, model.view.rows)
        switch state {
        case .began:
            on = !model.view.blocks.contains(s)
            squares = [s]
            target = s
            show(model)
        case .moved:
            guard s != target else { return }
            if painting { line(from: target ?? s, to: s, model.view.cols) } else {
                on = !model.view.blocks.contains(s)
                squares = [s]
            }
            target = s
            show(model)
        case .ended:
            if !squares.isEmpty { model.press(.draw(adding: on, squares: squares)) }
            clear()
        case .cancelled: clear()
        }
    }
    /// Held still: from here the finger paints.
    func hold(_ model: StudioModel) {
        guard target != nil, !painting else { return }
        painting = true
        StudioHaptic.set(partner: false)
    }
    private func line(from a: Int, to b: Int, _ cols: Int) {
        let (r0, c0, r1, c1) = (a / cols, a % cols, b / cols, b % cols)
        let n = max(abs(r1 - r0), abs(c1 - c0), 1)
        for i in 1...n {
            let s = (r0 + (r1 - r0) * i / n) * cols + c0 + (c1 - c0) * i / n
            if !squares.contains(s) { squares.append(s) }
        }
    }
    private func show(_ model: StudioModel) {
        ghosts = [:]
        for s in squares {
            ghosts[s] = on
            for p in model.view.partners(s) { ghosts[p] = on }
        }
    }
    func clear() {
        target = nil
        painting = false
        squares = []
        ghosts = [:]
    }
}
#endif
