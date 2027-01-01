// A show as it plays on the board that was solved (PROTOCOL.md section 12, "A show"): that board as it stood, the
// squares that are no longer as it has them, and what has left its square. Three canvases, and each is drawn again only
// when what is on it has changed. It lies exactly on the board, at its size, so its first moment is the board. What goes
// past the grid is shown as far as there is room. The twin of apps/web/src/art/ending/StagedBoard.tsx.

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

    var body: some View {
        let (moment, ground) = (painter.moment(at: ms), painter.ground)
        ZStack {
            ZStack {
                Sheet(camera: camera, ground: ground, holds: 0) { [painter] in painter.drawBoard($0) }.equatable()
                Sheet(camera: camera, ground: ground, holds: moment.floor) { [painter] in
                    painter.drawFloor($0, moment.floor)
                }
                .equatable()
            }
            .transformEffect(turned(moment.board))
            Sheet(camera: camera, board: pose(moment.board), ground: ground, holds: moment.over) {
                [painter, startedAt, ms] context in
                EndingFrames.drawn(startedAt, ms) { painter.drawOver(context, moment.over) }
            }
            .equatable()
        }
        .clipShape(Path(room))
    }

    /// The whole board turns and grows about its middle, in module units.
    private func pose(_ pose: StagePose) -> CGAffineTransform {
        guard pose != ShowMoment.home else { return .identity }
        let size = GridCamera.boardSize(rows: painter.puzzle.rows, cols: painter.puzzle.cols)
        let unit = GridModule.unit
        return CGAffineTransform(translationX: size.width / 2 + pose.x * unit, y: size.height / 2 + pose.y * unit)
            .rotated(by: pose.turn * .pi / 180)
            .scaledBy(x: pose.size, y: pose.size)
            .translatedBy(x: -size.width / 2, y: -size.height / 2)
    }
    /// The same, in this view's points.
    private func turned(_ board: StagePose) -> CGAffineTransform {
        let pose = pose(board)
        guard pose != .identity else { return .identity }
        let place = CGAffineTransform(
            a: camera.scale, b: 0, c: 0, d: camera.scale, tx: camera.offset.x, ty: camera.offset.y)
        return place.inverted().concatenating(pose).concatenating(place)
    }

    /// A canvas in module units, which is drawn again only for something else to draw.
    private struct Sheet<Holds: Equatable & Sendable>: View, Equatable {
        let camera: GridCamera
        var board = CGAffineTransform.identity
        let ground: GridGround
        let holds: Holds
        let draw: (CGContext) -> Void

        nonisolated static func == (one: Self, other: Self) -> Bool {
            one.camera == other.camera && one.board == other.board && one.ground == other.ground
                && one.holds == other.holds
        }

        var body: some View {
            Canvas { context, _ in
                context.translateBy(x: camera.offset.x, y: camera.offset.y)
                context.scaleBy(x: camera.scale, y: camera.scale)
                context.concatenate(board)
                context.withCGContext(content: draw)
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
