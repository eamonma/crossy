// The endgame room's stickers (ROADMAP 18.5.4). A sticker lands on the room's board, which the
// stage covers while it holds the board, so then the room draws the stickers over the stage, on
// the stage's own camera; otherwise the board's own sticker layer draws them, never both. The
// reaction key itself lives in the endgame's glass (EndgameReactions.swift, 2026-12-12), so
// Story and the list take the whole bay.

import CoreGraphics
import CrossyProtocol

public enum EndgameRoomReactions {
    /// Whether the stage covers the room's board: the room's own finish has settled and an
    /// answer gave it something to draw. Loading, an empty answer or neither route leave the
    /// room's board showing.
    public static func stageHoldsBoard(data: EndgameData, takesBoard: Bool) -> Bool {
        guard takesBoard else { return false }
        switch data {
        case .play: return true
        case .list(let picks): return !picks.isEmpty
        case .loading, .rest: return false
        }
    }

    /// The stage's camera: the solve board's opening fit, clamped, as the stage draws it.
    public static func stageCamera(layout: SolveLayout, rows: Int, cols: Int) -> GridCamera {
        let viewport = layout.gridViewport.size
        let occlusion = layout.gridOcclusion(rows: rows, cols: cols)
        return GridCamera.initial(viewport: viewport, rows: rows, cols: cols, occlusion: occlusion)
            .clamped(viewport: viewport, rows: rows, cols: cols, occlusion: occlusion)
    }
}
