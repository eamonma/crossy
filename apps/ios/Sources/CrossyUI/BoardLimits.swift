// How far out a board zooms, how far it pans and where it opens, for one puzzle in one window. A board with nothing
// past its grid has GridCamera's own rules, asked here and nowhere changed. A maker's picture may lie past the grid
// (PROTOCOL.md section 12, "A picture on the board"), and then all of it can be brought into the same window:
//
// - Where fitting all of it costs the squares no more than a twentieth, the board opens fitted to the picture.
// - Where it costs more, the board opens fitted to the grid, and a pinch goes on out until the picture is whole.
//
// Out there a square can be smaller than the legibility floor, and so too small to press: a tap brings the board
// back in (`comingIn`).

import CoreGraphics

/// How far what is drawn goes past the grid on each side, in module units.
struct BoardReach: Equatable, Sendable {
    var left: CGFloat = 0
    var top: CGFloat = 0
    var right: CGFloat = 0
    var bottom: CGFloat = 0

    static let none = BoardReach()

    /// Room for both.
    func union(_ other: BoardReach) -> BoardReach {
        BoardReach(
            left: max(left, other.left), top: max(top, other.top), right: max(right, other.right),
            bottom: max(bottom, other.bottom))
    }
}

struct BoardLimits: Equatable {
    let viewport: CGSize
    let rows: Int
    let cols: Int
    let occlusion: GridOcclusion
    let reach: BoardReach

    /// What the squares may give up for the whole picture to be there as the board opens.
    static let mostGivenUp: CGFloat = 0.05

    private var isPlain: Bool { reach == .none }
    private var plain: BoardLimits {
        BoardLimits(viewport: viewport, rows: rows, cols: cols, occlusion: occlusion, reach: .none)
    }

    // MARK: - Out and in

    /// As far out as the grid alone goes.
    private var gridScale: CGFloat {
        GridCamera.minScale(viewport: viewport, rows: rows, cols: cols, occlusion: occlusion)
    }

    /// All of the picture in the window, and no farther out than the grid would be.
    private var wholeScale: CGFloat {
        let grid = GridCamera.boardSize(rows: rows, cols: cols)
        let width = grid.width + reach.left + reach.right
        let height = grid.height + reach.top + reach.bottom
        guard width > 0, height > 0 else { return gridScale }
        return min(gridScale, viewport.width / width, occlusion.windowHeight(of: viewport) / height)
    }

    /// The farthest out.
    var minScale: CGFloat { isPlain ? gridScale : wholeScale }

    private var openingScale: CGFloat {
        let (grid, whole) = (gridScale, wholeScale)
        guard whole >= grid * (1 - Self.mostGivenUp) else { return grid }
        return min(grid, max(whole, GridCamera.legibilityFloorScale))
    }

    /// Where the board is until somebody moves it.
    var opening: GridCamera {
        let grid = GridCamera.initial(viewport: viewport, rows: rows, cols: cols, occlusion: occlusion)
        guard !isPlain else { return grid }
        return clamped(GridCamera(scale: openingScale, offset: grid.offset))
    }

    func isResting(_ camera: GridCamera) -> Bool {
        let rest = opening
        return abs(camera.scale - rest.scale) < 0.001 && abs(camera.offset.x - rest.offset.x) < 0.5
            && abs(camera.offset.y - rest.offset.y) < 0.5
    }

    /// How solid what is drawn past each side of the grid is. A flower cut off at the bar is worse than no flower, so
    /// where most of it is out of the window there is none, and it comes up as a pinch or a pan makes room for it.
    func pastSeen(_ camera: GridCamera) -> PastSeen {
        func see(_ reach: CGFloat, _ room: CGFloat) -> Double {
            guard reach > 0 else { return 1 }
            let u = min(1, max(0, Double(room / (reach * camera.scale) - 0.75) / 0.2))
            return u * u * (3 - 2 * u)
        }
        let grid = GridCamera.boardSize(rows: rows, cols: cols)
        let foot = occlusion.top + occlusion.windowHeight(of: viewport)
        return PastSeen(
            left: see(reach.left, camera.offset.x), top: see(reach.top, camera.offset.y - occlusion.top),
            right: see(reach.right, viewport.width - camera.offset.x - grid.width * camera.scale),
            bottom: see(reach.bottom, foot - camera.offset.y - grid.height * camera.scale))
    }

    // MARK: - Moving

    func clamped(_ camera: GridCamera) -> GridCamera {
        guard !isPlain else {
            return camera.clamped(viewport: viewport, rows: rows, cols: cols, occlusion: occlusion)
        }
        let scale = min(max(camera.scale, minScale), GridCamera.maxScale)
        let grid = GridCamera.boardSize(rows: rows, cols: cols)
        return GridCamera(
            scale: scale,
            offset: CGPoint(
                x: Self.axis(
                    camera.offset.x, grid: grid.width * scale, before: reach.left * scale,
                    after: reach.right * scale, from: 0, window: viewport.width),
                y: Self.axis(
                    camera.offset.y, grid: grid.height * scale, before: reach.top * scale,
                    after: reach.bottom * scale, from: occlusion.top, window: occlusion.windowHeight(of: viewport))))
    }

    /// A picture that fits lies whole in the window with the grid as near its middle as that allows. One that does
    /// not leaves no gap between its edge and the window's.
    private static func axis(
        _ offset: CGFloat, grid: CGFloat, before: CGFloat, after: CGFloat, from start: CGFloat, window: CGFloat
    ) -> CGFloat {
        let first = start + before
        let last = start + window - grid - after
        if first <= last { return min(last, max(first, start + (window - grid) / 2)) }
        return min(first, max(last, offset))
    }

    func pinched(_ base: GridCamera, by magnification: CGFloat, from start: CGPoint, to live: CGPoint) -> GridCamera {
        guard !isPlain else {
            return base.pinched(
                by: magnification, startCentroid: start, centroid: live, viewport: viewport, rows: rows, cols: cols,
                occlusion: occlusion)
        }
        guard magnification > 0, base.scale > 0 else { return base }
        // The scale is settled first, as GridCamera's own pinch settles it, so that the point under the fingers
        // stays there at the scale that is drawn.
        let scale = min(max(base.scale * magnification, minScale), GridCamera.maxScale)
        let ratio = scale / base.scale
        return clamped(
            GridCamera(
                scale: scale,
                offset: CGPoint(
                    x: live.x - (start.x - base.offset.x) * ratio, y: live.y - (start.y - base.offset.y) * ratio)))
    }

    /// The board as it opened holds still, picture or none: a drag there is the swipe that turns to another word.
    func panned(_ base: GridCamera, by translation: CGSize) -> GridCamera {
        guard !isPlain else {
            return base.panned(by: translation, viewport: viewport, rows: rows, cols: cols, occlusion: occlusion)
        }
        guard !isResting(base) else { return base }
        return clamped(
            GridCamera(
                scale: base.scale,
                offset: CGPoint(x: base.offset.x + translation.width, y: base.offset.y + translation.height)))
    }

    /// The least pan that shows the word, or nil where nothing has to move.
    func following(
        _ camera: GridCamera, word: some Sequence<Int>, cursor: Int, keepClear: GridOcclusion
    ) -> GridCamera? {
        guard !isPlain else {
            return camera.following(
                word: word, cursor: cursor, viewport: viewport, rows: rows, cols: cols, occlusion: occlusion,
                keepClear: keepClear
            ).flatMap { isMove(from: camera, to: $0, by: 0.001) ? $0 : nil }
        }
        // Where the whole grid has room, a square in the window is seen well enough at its very edge. The margin
        // would push a board at rest off its place.
        let grid = GridCamera.boardSize(rows: rows, cols: cols)
        let margin = CGSize(
            width: grid.width * camera.scale <= viewport.width + 0.5 ? 0 : GridCamera.followMarginPoints,
            height: grid.height * camera.scale <= occlusion.windowHeight(of: viewport) + 0.5
                ? 0 : GridCamera.followMarginPoints)
        guard
            let target = camera.followed(
                word: word, cursor: cursor, viewport: viewport, rows: rows, cols: cols, margin: margin,
                occlusion: occlusion, keepClear: keepClear)
        else { return nil }
        let held = clamped(target)
        return isMove(from: camera, to: held, by: 0.5) ? held : nil
    }

    /// Less than this is arithmetic, and no reason to run a glide.
    private func isMove(from camera: GridCamera, to next: GridCamera, by points: CGFloat) -> Bool {
        abs(next.offset.x - camera.offset.x) > points || abs(next.offset.y - camera.offset.y) > points
    }

    // MARK: - Back in

    /// Where a tap takes the board from so far out that its squares are too small to press, or nil where they are
    /// not. What was under the finger comes in under it, as far as the grid has room to move.
    func comingIn(from camera: GridCamera, at point: CGPoint) -> GridCamera? {
        let scale = openingScale
        guard camera.scale < GridCamera.legibilityFloorScale - 0.0001, camera.scale < scale - 0.0001 else { return nil }
        return clamped(plain.clamped(pinched(camera, by: scale / camera.scale, from: point, to: point)))
    }

    /// Where this camera goes when the limits become others: a board at rest stays at rest, and one that somebody
    /// has moved goes only as far as it must.
    func landing(_ camera: GridCamera, in next: BoardLimits) -> GridCamera {
        isResting(camera) ? next.opening : next.clamped(camera)
    }
}

/// Where the board's own space is on the screen: its viewport, and how much of that something stands over.
struct BoardWindow: Equatable {
    let viewport: CGSize
    let occlusion: GridOcclusion

    /// The camera in this window, from where it was in the one before: a board at rest is at rest, and one somebody
    /// has zoomed keeps its zoom and moves as little as it can. `isHeld`: a finger has the board, and what
    /// stands over it then moves nothing.
    func refitted(
        _ camera: GridCamera, from was: BoardWindow, rows: Int, cols: Int, reach: BoardReach, isHeld: Bool
    ) -> GridCamera {
        guard viewport != was.viewport || !isHeld else { return camera }
        let before = was.limits(rows: rows, cols: cols, reach: reach)
        return before.landing(camera, in: limits(rows: rows, cols: cols, reach: reach))
    }

    private func limits(rows: Int, cols: Int, reach: BoardReach) -> BoardLimits {
        BoardLimits(viewport: viewport, rows: rows, cols: cols, occlusion: occlusion, reach: reach)
    }
}
