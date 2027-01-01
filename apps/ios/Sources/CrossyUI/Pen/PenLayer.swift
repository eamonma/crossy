// What a pen puts on the board, over the board and under its camera: the line under the pen, the letters not yet read, what
// is being rubbed out, and what a letter was read as. The board is not drawn again for any of it.

import CrossyDesign
import CrossyHand
import CrossyPen
import SwiftUI

/// The pen on a board, as the room gives it.
struct PenOnBoard {
    let pen: BoardPen
    /// The pen writes. Otherwise it does what a finger does, and only what is already under way is drawn.
    let writes: Bool
    /// A line on a board that is stepped back from.
    let comeBack: () -> Void
    /// A fingertip on this square while the pen was out.
    let onFinger: (Int) -> Void
}

struct PenLayer: View {
    let on: PenOnBoard
    let puzzle: GridPuzzle
    let camera: GridCamera
    let window: CGRect
    let ground: GridGround
    /// The squares are where they are pressed: not while the board is stepped back from.
    let isNear: Bool
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var pen: BoardPen { on.pen }
    private var side: CGFloat { camera.scale * GridModule.unit }
    private var board: CGRect {
        CGRect(
            x: camera.offset.x, y: camera.offset.y, width: side * CGFloat(puzzle.cols),
            height: side * CGFloat(puzzle.rows))
    }

    var body: some View {
        let reading = isNear ? pen.reading : nil
        let row = reading.map {
            ReadingPlace.frame(
                count: $0.choices.count, square: RebusLensLayer.squareRect($0.square, puzzle: puzzle, camera: camera),
                window: window)
        }
        ZStack(alignment: .topLeading) {
            Color.clear.allowsHitTesting(false)
            #if os(iOS)
                if on.writes {
                    PenTouches(
                        pen: pen, camera: camera, puzzle: puzzle, window: window, row: row,
                        comeBack: isNear ? nil : on.comeBack)
                    if pen.isOut, isNear {
                        HandRest { press($0, at: $1) }
                            .stands(in: board.intersection(window))
                    }
                }
            #endif
            PenInk(pen: pen, camera: camera, ground: ground)
            ForEach(pen.fading) { one in
                FadingInk(path: one.path.applying(place), color: color(isGuess: one.isGuess), isStill: reduceMotion)
            }
            .allowsHitTesting(false)
            PenDoubts(pen: pen, puzzle: puzzle, camera: camera, ground: ground)
            if let reading, let row {
                ReadingRow(reading: reading, ground: ground) { pen.choose($0) }
                    .position(x: row.midX, y: row.midY)
                    .transition(.opacity)
            }
        }
        .animation(.easeOut(duration: 0.14), value: reading)
        .onChange(of: puzzle, initial: true) { _, puzzle in pen.stands(over: puzzle) }
    }

    /// From squares to this view's points.
    private var place: CGAffineTransform {
        CGAffineTransform(a: side, b: 0, c: 0, d: side, tx: camera.offset.x, ty: camera.offset.y)
    }

    private func color(isGuess: Bool) -> Color { Color(rgb: isGuess ? ground.board.graphite : ground.tokens.ink) }

    /// A fingertip, from the corner of what of the board is in the window.
    private func press(_ point: CGPoint, at time: Double) {
        guard pen.isClear(at: time) else { return }
        let corner = board.intersection(window).origin
        let at = CGPoint(x: point.x + corner.x, y: point.y + corner.y)
        guard let cell = camera.cell(at: at, rows: puzzle.rows, cols: puzzle.cols), !puzzle.blocks.contains(cell) else {
            return
        }
        // A written square says what it was read as, so it cannot also put the pen away.
        if pen.ask(cell) { return }
        pen.putAway()
        on.onFinger(cell)
    }
}

/// The letters not yet read, and the one being written.
private struct PenInk: View {
    let pen: BoardPen
    let camera: GridCamera
    let ground: GridGround

    var body: some View {
        let (line, open, unread, isGuess) = (pen.line, pen.open, pen.unread, pen.isGuess)
        let cols = pen.cols
        Canvas { context, _ in
            context.translateBy(x: camera.offset.x, y: camera.offset.y)
            context.scaleBy(x: camera.scale * GridModule.unit, y: camera.scale * GridModule.unit)
            func draw(_ path: Path, in square: Int?, isGuess: Bool) {
                var place = context
                if let square { place.translateBy(x: CGFloat(square % cols), y: CGFloat(square / cols)) }
                place.fill(path, with: .color(Color(rgb: isGuess ? ground.board.graphite : ground.tokens.ink)))
            }
            for one in unread.values { draw(one.path, in: one.square, isGuess: one.isGuess) }
            if let open { draw(open.path, in: open.square, isGuess: isGuess) }
            if let line { draw(line.path, in: nil, isGuess: isGuess) }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

/// Ink that goes as it comes into sight here.
private struct FadingInk: View {
    let path: Path
    let color: Color
    let isStill: Bool
    @State private var isGone = false

    var body: some View {
        path.fill(color)
            .opacity(isGone ? 0 : 1)
            .onAppear { withAnimation(isStill ? nil : .easeOut(duration: BoardPen.fade)) { isGone = true } }
            .accessibilityHidden(true)
    }
}

/// What the letters nobody is sure of were read as, small in the square's corner, for the writer alone.
private struct PenDoubts: View {
    let pen: BoardPen
    let puzzle: GridPuzzle
    let camera: GridCamera
    let ground: GridGround

    var body: some View {
        let doubts = pen.doubts
        Canvas { context, _ in
            for (cell, letter) in doubts {
                let square = RebusLensLayer.squareRect(cell, puzzle: puzzle, camera: camera)
                let side = square.width * 0.34
                let tab = CGRect(x: square.maxX - side, y: square.maxY - side, width: side, height: side)
                // A black square of its own, which is what says that it can be pressed.
                context.fill(
                    Path(roundedRect: tab, cornerRadii: .init(topLeading: side * 0.24)),
                    with: .color(Color(rgb: ground.tokens.ink)))
                context.draw(
                    Text(verbatim: letter).font(.system(size: side * 0.8, weight: .bold))
                        .foregroundStyle(Color(rgb: ground.board.cell)),
                    at: CGPoint(x: tab.midX, y: tab.midY), anchor: .center)
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

/// The letter a square was read as, and to its writer the others it may be.
private struct ReadingRow: View {
    let reading: BoardPen.Shown
    let ground: GridGround
    let choose: (Character) -> Void

    var body: some View {
        HStack(spacing: 0) {
            ForEach(reading.choices, id: \.self) { letter in
                let isIt = letter == reading.letter
                Button {
                    choose(letter)
                } label: {
                    Text(verbatim: String(letter))
                        .font(.system(size: 22, weight: isIt ? .bold : .medium))
                        .foregroundStyle(Color(rgb: isIt ? ground.board.cell : ground.tokens.ink))
                        .frame(width: ReadingPlace.key.width, height: ReadingPlace.key.height)
                        .background {
                            if isIt {
                                RoundedRectangle(cornerRadius: 10, style: .continuous).fill(Color(rgb: ground.tokens.ink))
                            }
                        }
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .allowsHitTesting(reading.isMine)
                .accessibilityAddTraits(isIt ? .isSelected : [])
            }
        }
        .padding(4)
        // The board's paper behind the glass: a black square under a letter would hide it.
        .background(Color(rgb: ground.board.cell).opacity(0.9), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .modifier(ChromeGlassSurface(cornerRadius: 14))
        // The board's own name goes to everything in it, and each of these has one.
        .accessibilityElement(children: .contain)
    }
}
