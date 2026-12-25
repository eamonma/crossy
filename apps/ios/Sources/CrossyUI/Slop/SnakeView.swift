// Snake as it is played and drawn, exactly over the board's squares. The rules are CrossySlop's. Nothing in it is
// a letter or a number, since on this grid one could be taken for an answer.

#if os(iOS)
import CrossyDesign
import CrossySlop
import SwiftUI

extension SnakeWay {
    var look: CGPoint {
        switch self {
        case .up: CGPoint(x: 0, y: -1)
        case .right: CGPoint(x: 1, y: 0)
        case .down: CGPoint(x: 0, y: 1)
        case .left: CGPoint(x: -1, y: 0)
        }
    }
}

/// A game as it is being played: the rules and the time between two squares. Nothing moves unless somebody is
/// looking, since whoever draws it says how much time has gone by.
@MainActor
@Observable
final class SnakeGame {
    @ObservationIgnored private(set) var snake: Snake
    /// Where every square of it was one step ago.
    @ObservationIgnored private(set) var before: [Int]
    /// Share of the way to the next square.
    @ObservationIgnored private(set) var part = 0.0
    private let pattern: SlopPattern
    private(set) var hasMoved = false
    private(set) var isFrozen = false
    /// Counts the times it was put on another square, so that it is drawn there.
    private(set) var placings = 0
    /// The longest it has been.
    private(set) var best = Snake.firstLength
    @ObservationIgnored fileprivate var atAte = Date.distantPast
    @ObservationIgnored fileprivate var atCrash = Date.distantPast
    @ObservationIgnored fileprivate var lost: [Int] = []

    init(pattern: SlopPattern) {
        self.pattern = pattern
        snake = Snake(size: pattern.size, walls: pattern.blocks, roll: Self.roll)
        before = snake.cells
    }
    private static func roll() -> Double { .random(in: 0..<1) }

    var goes: Bool { snake.way != nil && !isFrozen }
    /// Squares a second. A larger board has longer runs.
    private var pace: Double { pattern.size == 9 ? 5 : 6 }

    func steer(_ way: SnakeWay) {
        guard !isFrozen, snake.turn(way) else { return }
        if !hasMoved {
            // The first swipe is answered at once.
            hasMoved = true
            part = 1
        }
        SlopHand.shared.turn()
    }
    /// Somebody would rather begin on another square. Only before the first move.
    func press(_ cell: Int) -> Bool {
        guard !hasMoved, !isFrozen, pattern.isOpen(cell) else { return false }
        snake = Snake(size: pattern.size, walls: pattern.blocks, at: cell, roll: Self.roll)
        before = snake.cells
        placings += 1
        SlopHand.shared.press()
        return true
    }
    func advance(_ seconds: Double) {
        guard goes else { return }
        part += seconds * pace
        while part >= 1 {
            part -= 1
            let was = snake
            snake.step(roll: Self.roll)
            let hurt = snake.crashes > was.crashes
            before = hurt ? snake.cells : was.cells
            if snake.isStalled, !was.isStalled { SlopHand.shared.wall() }
            if hurt {
                lost = snake.lost
                atCrash = .now
                SlopHand.shared.crash()
            }
            if snake.eaten > was.eaten {
                atAte = .now
                SlopHand.shared.eat()
            }
            if snake.best > best { best = snake.best }
        }
    }
    /// The puzzle is ready. It answers with the square to start on, or nil for somebody who never played.
    func freeze() -> Int? {
        isFrozen = true
        return hasMoved ? snake.cells[0] : nil
    }
}

/// The snake, drawn exactly over the board's squares.
struct SnakeView: View {
    let game: SnakeGame
    let color: Color
    var isLeaving = false

    var body: some View {
        TimelineView(.animation(minimumInterval: nil, paused: game.isFrozen || !game.hasMoved)) { beat in
            Canvas { [placings = game.placings] context, size in
                _ = placings
                draw(&context, side: size.width, now: beat.date)
            }
            .onChange(of: beat.date) { was, now in
                // A screen that was away comes back to where it was.
                game.advance(min(0.1, now.timeIntervalSince(was)))
            }
        }
        .opacity(isLeaving ? 0 : 1)
        .animation(.easeOut(duration: 0.3), value: isLeaving)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    private func draw(_ outer: inout GraphicsContext, side: CGFloat, now: Date) {
        let snake = game.snake
        let size = snake.size
        // In the web's units: 36 to a square.
        var g = outer
        g.scaleBy(x: side / CGFloat(size * 36), y: side / CGFloat(size * 36))
        let wide = CGFloat(size * 36)
        func middle(_ cell: Int) -> CGPoint {
            CGPoint(x: (CGFloat(cell % size) + 0.5) * 36, y: (CGFloat(cell / size) + 0.5) * 36)
        }
        func near(_ d: CGFloat) -> CGFloat { abs(d) > wide / 2 ? d - (d < 0 ? -wide : wide) : d }
        func between(_ a: Int, _ b: Int, _ share: CGFloat) -> CGPoint {
            let (p, q) = (middle(a), middle(b))
            return CGPoint(x: p.x + near(q.x - p.x) * share, y: p.y + near(q.y - p.y) * share)
        }
        let ink = Color(red: 0.106, green: 0.075, blue: 0.047)
        for food in snake.food { treat(food.treat, at: middle(food.cell), &g) }
        // What a crash cost, going.
        let since = now.timeIntervalSince(game.atCrash)
        if since < 0.42 {
            let t = since / 0.42
            for (i, cell) in game.lost.enumerated() {
                let p = middle(cell)
                let w = 18 * (1 - t)
                let at = CGPoint(x: p.x + sin(Double(i) * 2.4) * 16 * t, y: p.y + cos(Double(i) * 1.7) * 16 * t)
                g.fill(Path(CGRect(x: at.x - w / 2, y: at.y - w / 2, width: w, height: w)), with: .color(color.opacity(1 - t)))
            }
        }
        let share = game.goes ? min(1, game.part) : 1
        let before = snake.isStalled || snake.way == nil ? snake.cells : game.before
        let head =
            before.first == nil || before.first == snake.cells[0]
            ? middle(snake.cells[0]) : between(before[0], snake.cells[0], share)
        var line = [head] + snake.cells.dropFirst().map(middle)
        if let tail = before.last, let end = snake.cells.last, tail != end, snake.cells.count > 1 {
            line.append(between(end, tail, 1 - share))
        }
        var body = Path()
        for (i, p) in line.enumerated() {
            guard i > 0 else {
                body.move(to: p)
                continue
            }
            let was = line[i - 1]
            let d = CGPoint(x: near(p.x - was.x), y: near(p.y - was.y))
            body.addLine(to: CGPoint(x: was.x + d.x, y: was.y + d.y))
            // Out at one side, and in at the other.
            if abs(d.x - (p.x - was.x)) > 1 || abs(d.y - (p.y - was.y)) > 1 {
                body.move(to: CGPoint(x: p.x - d.x, y: p.y - d.y))
                body.addLine(to: p)
            }
        }
        g.stroke(body, with: .color(ink), style: StrokeStyle(lineWidth: 23, lineCap: .round, lineJoin: .round))
        g.stroke(body, with: .color(color), style: StrokeStyle(lineWidth: 19.5, lineCap: .round, lineJoin: .round))
        func over(_ at: CGFloat) -> CGFloat { at < 18 ? wide : at > wide - 18 ? -wide : 0 }
        for at in [head, CGPoint(x: head.x + over(head.x), y: head.y + over(head.y))] {
            var h = g
            h.translateBy(x: at.x, y: at.y)
            let ate = now.timeIntervalSince(game.atAte)
            if ate < 0.26 {
                let r = 17 * (1 + ate / 0.26 * 1.1)
                h.stroke(
                    Path(ellipseIn: CGRect(x: -r, y: -r, width: r * 2, height: r * 2)),
                    with: .color(.slopGold2.opacity(1 - ate / 0.26)), lineWidth: 3)
            }
            if since < 0.42 { h.rotate(by: .degrees(sin(since / 0.42 * .pi * 2) * -11)) }
            let square = Path(roundedRect: CGRect(x: -15.5, y: -15.5, width: 31, height: 31), cornerRadius: 6)
            h.fill(square, with: .color(color))
            h.stroke(square, with: .color(ink), lineWidth: 2)
            let look = snake.way?.look ?? .zero
            for x in [-7.2, 7.2] {
                h.fill(Path(ellipseIn: CGRect(x: x - 6.2, y: -8.2, width: 12.4, height: 12.4)), with: .color(Color(red: 1, green: 0.98, blue: 0.94)))
                h.fill(
                    Path(ellipseIn: CGRect(x: x - 3.1 + look.x * 3.4, y: -5.1 + look.y * 3.4, width: 6.2, height: 6.2)),
                    with: .color(ink))
            }
        }
    }

    private func treat(_ kind: SnakeTreat, at: CGPoint, _ outer: inout GraphicsContext) {
        func hex(_ value: Int) -> Color {
            Color(red: Double(value >> 16 & 255) / 255, green: Double(value >> 8 & 255) / 255, blue: Double(value & 255) / 255)
        }
        func oval(_ x: Double, _ y: Double, _ rx: Double, _ ry: Double) -> Path {
            Path(ellipseIn: CGRect(x: x - rx, y: y - ry, width: rx * 2, height: ry * 2))
        }
        var g = outer
        g.translateBy(x: at.x, y: at.y)
        let line = hex(0x3a1804)
        switch kind {
        case .ham:
            g.rotate(by: .degrees(-29))
            var bone = Path(roundedRect: CGRect(x: 7, y: -2.6, width: 9, height: 5.2), cornerRadius: 1)
            bone.addPath(oval(16.6, -2.6, 2.9, 2.9))
            bone.addPath(oval(16.6, 2.6, 2.9, 2.9))
            g.stroke(bone, with: .color(line), lineWidth: 3)
            g.fill(bone, with: .color(hex(0xfff6e0)))
            g.fill(oval(-2, 0, 12.5, 9.5), with: .color(hex(0xc23a4a)))
            g.stroke(oval(-2, 0, 12.5, 9.5), with: .color(line), lineWidth: 1.6)
            g.fill(oval(-4.5, 0, 8.6, 7.6), with: .color(hex(0xffe3d8)))
            g.fill(oval(-4.5, 0, 6.6, 5.7), with: .color(hex(0xff8f9f)))
            g.fill(oval(-4.5, 0, 1.9, 1.9), with: .color(hex(0xfff6e0)))
        case .shrimp:
            var shell = Path()
            shell.addArc(center: CGPoint(x: 0.6, y: 1), radius: 7.6, startAngle: .degrees(-146), endAngle: .degrees(102), clockwise: false)
            g.stroke(shell, with: .color(line), style: StrokeStyle(lineWidth: 10.6, lineCap: .round))
            g.stroke(shell, with: .color(hex(0xff7a4d)), style: StrokeStyle(lineWidth: 7.8, lineCap: .round))
            var ribs = Path()
            for degrees in [-90.0, -45, 0, 45] {
                let a = degrees * .pi / 180
                ribs.move(to: CGPoint(x: 0.6 + cos(a) * 4.2, y: 1 + sin(a) * 4.2))
                ribs.addLine(to: CGPoint(x: 0.6 + cos(a) * 11, y: 1 + sin(a) * 11))
            }
            g.stroke(ribs, with: .color(hex(0xffd0b8)), lineWidth: 1.5)
            var tail = Path()
            tail.addLines([CGPoint(x: -1.5, y: 8.6), CGPoint(x: -9, y: 5.6), CGPoint(x: -6.6, y: 9), CGPoint(x: -9.6, y: 12.6)])
            tail.closeSubpath()
            g.fill(tail, with: .color(hex(0xe6452a)))
            g.stroke(tail, with: .color(line), lineWidth: 1.6)
            var feelers = Path()
            feelers.move(to: CGPoint(x: -7, y: -4.6))
            feelers.addQuadCurve(to: CGPoint(x: -12, y: -13), control: CGPoint(x: -13, y: -8))
            feelers.move(to: CGPoint(x: -6, y: -5))
            feelers.addQuadCurve(to: CGPoint(x: -5, y: -14), control: CGPoint(x: -9, y: -11))
            g.stroke(feelers, with: .color(line), lineWidth: 1.3)
            g.fill(oval(-4.6, -5.2, 1.5, 1.5), with: .color(line))
        case .can:
            var tin = Path()
            tin.move(to: CGPoint(x: -9, y: -8))
            tin.addLine(to: CGPoint(x: -9, y: 9))
            tin.addQuadCurve(to: CGPoint(x: 9, y: 9), control: CGPoint(x: 0, y: 15))
            tin.addLine(to: CGPoint(x: 9, y: -8))
            tin.closeSubpath()
            g.fill(tin, with: .color(hex(0xc80f22)))
            g.fill(Path(CGRect(x: -9, y: -2.6, width: 18, height: 7)), with: .color(hex(0xffd84d)))
            g.stroke(tin, with: .color(line), lineWidth: 1.6)
            g.fill(oval(0, -8, 9, 3.4), with: .color(hex(0xe8edf2)))
            g.stroke(oval(0, -8, 9, 3.4), with: .color(line), lineWidth: 1.6)
            g.stroke(oval(1.5, -8.2, 3.2, 1.3), with: .color(hex(0x7c8894)), lineWidth: 1.6)
        }
    }
}
#endif
