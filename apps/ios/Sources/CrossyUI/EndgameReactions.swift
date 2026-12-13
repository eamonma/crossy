// The reaction key in the endgame room (owner ruling 2026-12-12, "B with D optionally"). The
// endgame shows no cursor and no verb row, so the key lives in the glass the hand already holds:
//
//   B    the key leads Paper's one piece of transport glass (react, speed, previous, play, next),
//        and the list's (react, previous, next). Opening it re-divides that glass into the five
//        emoji keys, the verb row's grammar in a room (ReactionKeyFan).
//   B'   while a word is open, the key leads Story's glass; opening it swaps Back and the tape
//        for the five.
//   D    at rest (paused or finished), a press on a square opens the fan over it, landing there.
//        During play a press is the hold for 2x, so the fan never opens under it.
//
// Every home fires through one target rule, and a ring marks that square while the fan is open.
// The grammar stays ReactionFanModel's; this file holds the pure parts: the rule, D's gate and
// the geometry, so the hit tests and the render cannot disagree.

import CoreGraphics

/// The numbers the prototype was tuned to (2026-12-12). The fan rides the chrome spring.
enum EndgameReactionMetrics {
    /// The react segment's width, in the transport and in Story's glass.
    static let segment: CGFloat = 52
    /// The gap between the transport's pieces while it stands divided.
    static let transportGap: CGFloat = 4
    /// Story's glass: the space after the segment, and between the five.
    static let storySpacing: CGFloat = 8
    static let storyGap: CGFloat = 6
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

// MARK: - B, the transport re-divides

/// The transport with the react segment leading it, trailing-anchored. Closed, the segment and
/// the controls are one piece of glass. Open, the segment keeps its width and the rest divides
/// into the five keys; five keys of the 44 pt floor need more than the controls give, so the
/// open glass grows leading-ward by what they lack. The span is the wider of the two, so
/// nothing beside it moves.
struct EndgameReactTransportLayout: Equatable {
    let controls: CGFloat
    let height: CGFloat
    var count = 5
    var segment = EndgameReactionMetrics.segment
    var gap = EndgameReactionMetrics.transportGap

    init(controls: CGFloat, height: CGFloat, count: Int = 5) {
        self.controls = controls
        self.height = height
        self.count = count
    }

    var closedWidth: CGFloat { segment + controls }
    var slotWidth: CGFloat {
        let n = CGFloat(max(1, count))
        return max(ReactionFanLayout.slotSize, (closedWidth - segment - gap * n) / n)
    }
    var openWidth: CGFloat { segment + CGFloat(count) * (slotWidth + gap) }
    var width: CGFloat { max(closedWidth, openWidth) }

    var controlsFrame: CGRect { CGRect(x: width - controls, y: 0, width: controls, height: height) }

    func segmentFrame(open: Bool) -> CGRect {
        CGRect(x: width - (open ? openWidth : closedWidth), y: 0, width: segment, height: height)
    }

    /// The react piece's glass: closed, the whole transport, so the two read as one surface; open,
    /// the segment alone.
    func glassFrame(open: Bool) -> CGRect {
        open ? segmentFrame(open: true) : segmentFrame(open: false).union(controlsFrame)
    }

    /// An emoji key's frame: inside the controls while closed, its own place while open.
    func slotFrame(_ index: Int, open: Bool) -> CGRect {
        guard open else { return controlsFrame }
        let x = width - CGFloat(count - index) * (slotWidth + gap) + gap
        return CGRect(x: x, y: 0, width: slotWidth, height: height)
    }

    /// The key under a finger, through the open geometry from the first touch. The row has the
    /// fan's slack above and below and past its trailing end; the segment is no key.
    func slot(at point: CGPoint) -> Int? {
        guard count > 0 else { return nil }
        let first = slotFrame(0, open: true)
        let last = slotFrame(count - 1, open: true)
        let slack = ReactionFanLayout.holdSlack
        guard point.y >= -slack, point.y <= height + slack, point.x >= first.minX - gap,
            point.x <= last.maxX + slack
        else { return nil }
        let index = Int(((point.x - first.minX) / (slotWidth + gap)).rounded(.down))
        return min(max(index, 0), count - 1)
    }
}

// MARK: - B', Story's glass

/// Story's glass at the thumb with the react segment leading it. Open, the five keys take the
/// space Back and the tape leave, from after the segment to the row's end.
struct EndgameStoryReactLayout: Equatable {
    /// The row's width: the segment, the space after it, and the rest.
    let row: CGFloat
    let bar: CGFloat
    var count = 5
    var segment = EndgameReactionMetrics.segment
    var spacing = EndgameReactionMetrics.storySpacing
    var gap = EndgameReactionMetrics.storyGap

    init(row: CGFloat, bar: CGFloat, count: Int = 5) {
        self.row = row
        self.bar = bar
        self.count = count
    }

    var segmentFrame: CGRect { CGRect(x: 0, y: 0, width: segment, height: bar) }
    private var fanX: CGFloat { segment + spacing }
    private var slotWidth: CGFloat {
        let n = CGFloat(max(1, count))
        return max(0, (row - fanX - gap * (n - 1)) / n)
    }

    func slotFrame(_ index: Int) -> CGRect {
        CGRect(x: fanX + CGFloat(index) * (slotWidth + gap), y: 0, width: slotWidth, height: bar)
    }

    func slot(at point: CGPoint) -> Int? {
        guard count > 0 else { return nil }
        let slack = ReactionFanLayout.holdSlack
        guard point.y >= -slack, point.y <= bar + slack, point.x >= fanX - spacing / 2,
            point.x <= row + slack
        else { return nil }
        let index = Int(((point.x - fanX) / (slotWidth + gap)).rounded(.down))
        return min(max(index, 0), count - 1)
    }
}
