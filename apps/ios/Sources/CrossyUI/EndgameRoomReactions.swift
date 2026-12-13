// The reaction tray in the endgame room (ROADMAP 18.5.4). A finished room keeps the reaction
// key in the verb row and its fan (design/solve/UX.md: the key keeps its frame in every room
// state, deck or no deck), and the endgame room keeps them too. The key stands over Paper's page
// at the bottom leading corner, as the transport stands at the trailing one; the open tray
// crosses the transport's row, so the transport steps aside while it is open; Story and the
// Reduce Motion list stop above the row. A sticker lands on the room's board, which the stage
// covers while it holds the board, so then the room draws the stickers over the stage, on the
// stage's own camera; otherwise the board's own sticker layer draws them, never both.

import CoreGraphics
import CrossyProtocol

public enum EndgameRoomReactions {
    /// The bay in the endgame room: the clue slot and the letter rows, the space the keyboard left
    /// above the verb row. Story and the Reduce Motion list are measured from it, so they stop
    /// above the row the reaction key and its fan keep, and no glass stacks on glass (DESIGN.md
    /// section 4). Paper's page runs on to the bottom edge under both pieces of glass.
    public static func bay(in layout: SolveLayout) -> CGRect {
        layout.clueSlot.union(layout.letterDeck)
    }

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
