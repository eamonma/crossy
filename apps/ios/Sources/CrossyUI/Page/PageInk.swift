// The marks over the print: the marker, the lines through full clues, everybody's rings, and your notes.

import CrossyDesign
import CrossyPen
import SwiftUI

/// A marker over the clue you are on, and a lighter line under the one that crosses it. It is under the print, as a
/// marker's colour is.
struct PageMarker: View {
    let now: PageNow
    let yours: String?
    let crossing: String?
    let color: CrossyDesign.RGBColor
    let ground: GridGround

    var body: some View {
        let color = Color(rgb: color)
        Canvas { context, _ in
            if let yours, let item = now.item(yours) {
                var hand = PageHand("marker \(yours)")
                var lines = item.words
                // The number as well.
                if let first = lines.first { lines[0] = first.union(item.print.number) }
                // Each line by itself: where they overlap it is darker, as it would be.
                for shape in hand.marker(lines) {
                    var path = Path()
                    path.addLines(shape)
                    path.closeSubpath()
                    context.fill(path, with: .color(color.opacity(ground.isDark ? 0.42 : 0.25)))
                }
            }
            if let crossing, let item = now.item(crossing) {
                var hand = PageHand("under \(crossing)")
                for line in item.words {
                    let under = hand.strike(CGRect(x: line.minX, y: line.maxY - 6, width: line.width, height: 7))
                    context.fill(
                        PagePath.ink([under], unit: 44), with: .color(color.opacity(ground.isDark ? 0.6 : 0.4)))
                }
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

struct PageInk: View {
    let page: Paper
    let now: PageNow
    let color: (String?) -> CrossyDesign.RGBColor
    let ground: GridGround
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        ZStack {
            TimelineView(.animation(paused: !page.isMoving)) { frame in
                let time = ProcessInfo.processInfo.systemUptime + frame.date.timeIntervalSinceNow
                Canvas { context, _ in
                    strikes(&context, at: time)
                    friends(&context, at: time)
                }
            }
            .task(id: page.isMoving) {
                while page.isMoving, !Task.isCancelled {
                    try? await Task.sleep(for: .milliseconds(300))
                    page.settle()
                }
            }
            PageNotes(marks: page.marks, now: now, ground: ground).equatable()
            PageLine(page: page, ink: Color(rgb: ground.tokens.ink))
            ForEach(page.fading) { one in
                PageFading(path: one.path, color: Color(rgb: ground.tokens.ink), isStill: reduceMotion)
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    private func strikes(_ context: inout GraphicsContext, at time: Double) {
        for item in now.items {
            guard let clue = item.clue, let strike = page.strikes.all[clue.id] else { continue }
            var hand = PageHand("full \(clue.id)")
            let color = Color(rgb: color(strike.by)).opacity(0.85)
            for (at, line) in item.words.enumerated() {
                let stroke = hand.strike(line)
                // One line of words after another.
                let shown = strike.since.map { (time - $0) / 0.24 - Double(at) * 1.15 } ?? 1
                guard shown > 0 else { continue }
                context.fill(PagePath.ink(stroke, unit: PagePath.strike, shown: shown), with: .color(color))
            }
        }
    }

    /// A question is a ring that fits the clue on this page, whatever line was drawn on the asker's.
    private func friends(_ context: inout GraphicsContext, at time: Double) {
        for ring in page.friends {
            guard let item = now.item(ring.clue) ?? (now.head?.id == ring.clue ? now.head : nil) else { continue }
            var hand = PageHand(ring.id)
            let shown = ring.since.map { max(0.01, (time - $0) / 0.95) } ?? 1
            context.fill(
                PagePath.ink(hand.ring(item.print.all), unit: PagePath.friend, shown: shown),
                with: .color(Color(rgb: ground.rosterColor(ring.person.identity))))
        }
    }
}

/// Your own rings and notes. They are drawn again only when one changes or the page does.
private struct PageNotes: View, Equatable {
    let marks: PageMarks
    let now: PageNow
    let ground: GridGround

    var body: some View {
        let (ink, paper) = (Color(rgb: ground.tokens.ink), Color(rgb: ground.board.cell))
        Canvas { context, _ in
            let places = marks.places(on: now)
            for mark in marks.all {
                guard let place = places[mark.id] else { continue }
                let (strokes, path) = (place.strokes, PagePath.ink(place.strokes, unit: PagePath.note * Double(place.scale)))
                if let tag = place.tag {
                    context.draw(
                        Text(verbatim: tag.text).font(.system(size: PageMarks.tagType, weight: .bold, design: .serif))
                            .foregroundStyle(ink),
                        at: CGPoint(x: tag.place.minX, y: tag.place.midY), anchor: .leading)
                }
                // Where a note runs on to the board it has a little paper round it, or it would be lost on a black
                // square.
                if mark.ringed == nil, strokes.frame.intersects(now.board) {
                    context.stroke(path, with: .color(paper), style: StrokeStyle(lineWidth: 3, lineJoin: .round))
                }
                context.fill(path, with: .color(ink))
            }
        }
    }
}

/// The line under the pen. Nothing else is drawn again for it.
private struct PageLine: View {
    let page: Paper
    let ink: Color

    var body: some View {
        let line = page.line
        Canvas { context, _ in
            if let line { context.fill(PagePath.ink([line]), with: .color(ink)) }
        }
    }
}

private struct PageFading: View {
    let path: Path
    let color: Color
    let isStill: Bool
    @State private var isGone = false

    var body: some View {
        path.fill(color)
            .opacity(isGone ? 0 : 1)
            .onAppear { withAnimation(isStill ? nil : .easeOut(duration: Paper.fade)) { isGone = true } }
    }
}
