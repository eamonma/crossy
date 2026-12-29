// Stepping back from a finished board (Around/). It is the endgame's own board that gets smaller, with
// its colours, its lit squares, its glazed tiles and its animals, so nothing is swapped for anything. One
// pinch and one press on the faces, the same as while the puzzle is solved (CrossyGridView).

import SwiftUI

extension AroundModel {
    /// The picture while the board is stepped back or on its way; nil with it at its own size.
    func picture(_ camera: GridCamera, _ puzzle: GridPuzzle) -> AroundPicture? {
        guard isShown, let back else { return nil }
        return AroundPicture(
            motion: motion,
            board: camera.steppedBack(back, depth: motion.depth, cols: puzzle.cols)
                .frame(rows: puzzle.rows, cols: puzzle.cols), back: back, colours: colours)
    }
}

/// When a finished board can be stepped back from: at rest, with nothing of the finish still to come. The
/// website's rule (apps/web/src/LiveApp.tsx, `clear`).
enum AroundFinish {
    static func rests(isCompleted: Bool, showsEndgame: Bool, isAtRest: Bool, titlesPlaying: Bool) -> Bool {
        isCompleted && showsEndgame && isAtRest && !titlesPlaying
    }
}

/// The finished board's fingers: a pinch steps back from it and comes back, and while it is back a press is
/// for whoever stands there, or the way back.
struct StageStepsBack: ViewModifier {
    let around: AroundBoard?
    let camera: GridCamera
    let puzzle: GridPuzzle

    /// This pinch is ours, settled as it begins to go one way.
    @State private var isTaken: Bool?
    /// Two fingers are down. It resets on a system cancel too, where a gesture's end never runs.
    @GestureState private var isPinching = false

    func body(content: Content) -> some View {
        content
            .overlay {
                if let around, around.model.isShown {
                    Color.clear
                        .contentShape(Rectangle())
                        .onTapGesture(coordinateSpace: .local) { point in
                            guard around.model.isOpen, let picture = around.model.picture(camera, puzzle) else { return }
                            around.press(point, in: picture)
                        }
                        .accessibilityHidden(true)
                }
            }
            .simultaneousGesture(
                MagnifyGesture()
                    .updating($isPinching) { _, pinching, _ in pinching = true }
                    .onChanged { value in
                        guard takes(value.magnification) else { return }
                        around?.model.pinch(value.magnification)
                    }
                    .onEnded { _ in lift() },
                including: around == nil ? .subviews : .all
            )
            .onChange(of: isPinching) { _, pinching in if !pinching { lift() } }
    }

    private func takes(_ magnification: CGFloat) -> Bool {
        if let isTaken { return isTaken }
        guard magnification != 1, let around, let back = around.model.back else { return false }
        let taken = around.model.takesPinch(smaller: magnification < 1, fromWholeBoard: true)
        isTaken = taken
        if taken { around.model.hold(ratio: camera.ratio(to: back, cols: puzzle.cols)) }
        return taken
    }

    private func lift() {
        isTaken = nil
        around?.model.release()
    }
}

/// What lies over the finished board in its own points goes with it as it steps back.
struct StepsBackWithBoard: ViewModifier {
    let around: AroundBoard?
    let camera: GridCamera
    let puzzle: GridPuzzle

    func body(content: Content) -> some View {
        let picture = around?.model.picture(camera, puzzle)
        let board = camera.frame(rows: puzzle.rows, cols: puzzle.cols)
        let scale = picture.map { $0.board.width / max(1, board.width) } ?? 1
        content
            .scaleEffect(scale, anchor: .topLeading)
            .offset(
                x: picture.map { $0.board.minX - board.minX * scale } ?? 0,
                y: picture.map { $0.board.minY - board.minY * scale } ?? 0
            )
            .opacity(picture?.motion.opacity ?? 1)
    }
}

/// The room's stickers over the finished board, each on the square it names as the board steps back.
struct StageStickers: View {
    let reactions: ReactionModel
    let puzzle: GridPuzzle
    let camera: GridCamera
    let around: AroundModel
    let reduceMotion: Bool

    var body: some View {
        let picture = around.picture(camera, puzzle)
        ReactionStickerLayer(
            reactions: reactions, puzzle: puzzle,
            camera: picture.map { camera.steppedBack($0.back, depth: $0.motion.depth, cols: puzzle.cols) } ?? camera,
            reduceMotion: reduceMotion
        )
        .opacity(picture?.motion.opacity ?? 1)
    }
}
