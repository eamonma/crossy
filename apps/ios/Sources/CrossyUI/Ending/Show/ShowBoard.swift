// A show as it plays on the board that was solved (PROTOCOL.md section 12, "A show"): that board as it stood, the
// squares that are no longer as it has them, and what has left its square. The board at rest is one picture, drawn once,
// and a moment draws that and what has changed. It lies exactly on the board, at its size, so its first moment is the
// board. What goes past the grid is shown as far as there is room. The twin of apps/web/src/art/ending/StagedBoard.tsx.
//
// One canvas and not one for each, since a screen waits for every canvas of a frame by itself, and it is drawn away from
// the main thread, which has the finish to get ready.

import CoreGraphics
import CrossyStage
import SwiftUI

struct ShowBoard: View {
    let painter: ShowPainter
    /// How far in the show is.
    let ms: Double
    /// When it began, for what counts its frames.
    let startedAt: TimeInterval
    /// Where the board stands.
    let camera: GridCamera
    /// What of this view a show may be seen in.
    let room: CGRect

    @Environment(\.displayScale) private var displayScale

    var body: some View {
        let moment = EndingFrames.drawn(startedAt, ms) { painter.moment(at: ms) }
        // Whole points, so that no line of it is between two of the screen's own.
        let frame = room.integral
        Sheet(painter: painter, moment: moment, frame: frame, camera: camera, displayScale: displayScale)
            .equatable()
            .frame(width: frame.width, height: frame.height)
            .offset(x: frame.minX, y: frame.minY)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }

    /// Drawn again only for something else to draw.
    private struct Sheet: View, Equatable {
        let painter: ShowPainter
        let moment: ShowMoment
        /// What it covers of the view.
        let frame: CGRect
        let camera: GridCamera
        let displayScale: CGFloat

        nonisolated static func == (one: Self, other: Self) -> Bool {
            one.painter === other.painter && one.moment == other.moment && one.frame == other.frame
                && one.camera == other.camera && one.displayScale == other.displayScale
        }

        var body: some View {
            Canvas(opaque: true, rendersAsynchronously: true) { [self] context, size in
                EndingFrames.also {
                    context.fill(
                        Path(CGRect(origin: .zero, size: size)), with: .color(Color(rgb: painter.ground.tokens.canvas)))
                    context.translateBy(x: -frame.minX, y: -frame.minY)
                    // From here in this view's points, and then in module units.
                    var whole = context
                    whole.concatenate(painter.turned(moment.board, camera))
                    if let board = painter.picture(camera, displayScale) {
                        whole.draw(Image(decorative: board.image, scale: displayScale), in: board.frame)
                    }
                    whole.translateBy(x: camera.offset.x, y: camera.offset.y)
                    whole.scaleBy(x: camera.scale, y: camera.scale)
                    whole.withCGContext { context in
                        painter.drawFloor(context, moment.floor)
                        painter.drawOver(context, moment.over)
                    }
                }
            }
        }
    }
}

extension ShowBoard {
    /// Round the board where it stands, as far as a show is seen and `place` has room for it.
    static func room(round board: CGRect, in place: CGRect, _ reach: Double, unit: CGFloat) -> CGRect {
        board.insetBy(dx: -reach * unit, dy: -reach * unit).intersection(place.union(board))
    }
}

extension ShowPainter {
    /// The whole board turns and grows about its middle, here in the points of a view that it stands in.
    fileprivate func turned(_ pose: StagePose, _ camera: GridCamera) -> CGAffineTransform {
        guard pose != ShowMoment.home else { return .identity }
        let size = GridCamera.boardSize(rows: puzzle.rows, cols: puzzle.cols)
        let middle = CGPoint(
            x: camera.offset.x + size.width * camera.scale / 2, y: camera.offset.y + size.height * camera.scale / 2)
        let unit = GridModule.unit * camera.scale
        return CGAffineTransform(translationX: middle.x + pose.x * unit, y: middle.y + pose.y * unit)
            .rotated(by: pose.turn * .pi / 180)
            .scaledBy(x: pose.size, y: pose.size)
            .translatedBy(x: -middle.x, y: -middle.y)
    }
}
