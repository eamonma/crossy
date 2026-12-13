// The reaction key in the endgame room (owner rulings 2026-12-12). The endgame shows no cursor
// and no verb row, so the key lives in the glass the hand already holds:
//
//   the bar  a glass circle at the leading edge of the room's one bar (EndgameDock), in the same
//            frame in Paper, Story and the list. Opening it divides the transport's glass beside
//            it into the five emoji keys, the verb row's grammar in a room. It retired B (a
//            react segment inside the transport's capsule) and B' (a second key in Story's glass).
//   D        at rest (paused or finished), a press on a square opens the fan over it, landing
//            there. During play a press is the hold for 2x, so the fan never opens under it.
//
// Every home fires through one target rule, and a ring marks that square while the fan is open.
// The grammar stays ReactionFanModel's; this file holds the pure parts: the rule, D's gate and
// D's geometry, so the hit tests and the render cannot disagree.

import CoreGraphics

/// The numbers the prototype was tuned to (2026-12-12). The fan rides the chrome spring; the
/// bar's own numbers are EndgameDock's.
enum EndgameReactionMetrics {
    /// The ring on the target square.
    static let ring: CGFloat = 2.5
    static let ringCorner: CGFloat = 4
    /// D's floating fan: its distance from the screen's sides and from the pressed square.
    static let edge: CGFloat = 12
    static let drop: CGFloat = 10
}

// MARK: - Where a reaction lands

/// The square an endgame reaction lands on. In order: the pressed square (D); the open word in
/// Story, on the square it was opened from or its middle; on Paper, the word the line lights;
/// else the moment's word; the room's cursor as the last resort. Every candidate but the cursor
/// is a word's square, so the cell is always playable.
enum EndgameReactionTarget {
    static func cell(
        pressed: Int?, storyWord: [Int]?, storyFrom: Int?, lit: [Int], moment: [Int], cursor: Int
    ) -> Int {
        if let pressed { return pressed }
        if let storyWord, !storyWord.isEmpty {
            if let storyFrom, storyWord.contains(storyFrom) { return storyFrom }
            return middle(storyWord)
        }
        if !lit.isEmpty { return middle(lit) }
        if !moment.isEmpty { return middle(moment) }
        return cursor
    }

    /// The moment's word: the squares of the nearest row at or above the line that names any.
    /// At the end, the row that finished the board.
    static func momentWord(_ rows: [EndgameRow], line: Int) -> [Int] {
        let upTo = min(line, rows.count - 1)
        guard upTo >= 0 else { return [] }
        for i in stride(from: upTo, through: 0, by: -1) {
            let cells = EndgamePace.litCells(rows[i])
            if !cells.isEmpty { return cells }
        }
        return []
    }

    /// The middle square, the later of two: a sticker centred on the word.
    private static func middle(_ cells: [Int]) -> Int {
        cells[cells.count / 2]
    }
}

// MARK: - D, a press on a square at rest

enum EndgameReactionPress {
    /// How long a still press waits before the fan opens: longer than a tap, which opens the
    /// square's word.
    static let delay: Double = 0.35

    /// Whether a press on the board opens the fan. At rest only: during play a press is the hold
    /// for 2x. Never while a word is open (Story has the page) or while the key takes no touch.
    static func opens(playing: Bool, wordOpen: Bool, enabled: Bool) -> Bool {
        enabled && !playing && !wordOpen
    }

    /// The floating fan over a pressed square, clear of the finger; under it when the square is
    /// too near `top` (the board's top under the bar) to fit above. Kept off the sides.
    static func capsule(square: CGRect, bounds: CGRect, top: CGFloat, count: Int) -> CGRect {
        let size = CGSize(width: ReactionFanLayout.width(count: count), height: ReactionFanLayout.height)
        let edge = EndgameReactionMetrics.edge
        let drop = EndgameReactionMetrics.drop
        let x = min(max(square.midX - size.width / 2, bounds.minX + edge), bounds.maxX - edge - size.width)
        let above = square.minY - drop - size.height
        let y = above >= top ? above : square.maxY + drop
        return CGRect(x: x, y: y, width: size.width, height: size.height)
    }

    /// The slot under a point, both in the capsule's space's coordinates.
    static func slot(at point: CGPoint, in capsule: CGRect, count: Int) -> Int? {
        ReactionFanLayout.slot(atX: point.x - capsule.minX, y: point.y - capsule.minY, count: count)
    }

    /// One slot's frame inside the capsule, in the capsule's own coordinates.
    static func slotFrame(_ index: Int, count: Int) -> CGRect {
        let side = ReactionFanLayout.slotSize
        let x = ReactionFanLayout.slotCenterX(index: index, count: count)
        return CGRect(x: x - side / 2, y: ReactionFanLayout.capsulePadding, width: side, height: side)
    }
}

/// D's fan, open over a pressed square: the square, its frame and the capsule's, in the room's
/// space.
struct EndgameReactPress: Equatable {
    let cell: Int
    let square: CGRect
    let capsule: CGRect
    let count: Int

    func slot(at point: CGPoint) -> Int? {
        EndgameReactionPress.slot(at: point, in: capsule, count: count)
    }
}
